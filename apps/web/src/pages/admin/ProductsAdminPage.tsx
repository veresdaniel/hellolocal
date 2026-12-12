import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { useAdminFormSaveGate } from "../../hooks/useAdminFormSaveGate";
import { AdminFilterableList } from "../../components/AdminFilterableList";
import { AdminHierarchyFilters } from "../../components/AdminHierarchyFilters";
import { AiPostfixField } from "../../components/AiGeneratePostfixButton";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { useAdminSite } from "../../contexts/useAdminSite";
import { useToast } from "../../contexts/ToastContext";
import { useAdminHierarchyFilters } from "../../hooks/useAdminHierarchyFilters";
import {
  createProduct,
  deleteProduct,
  getAdminProducts,
  updateProduct,
  type AdminProduct,
  type ProductWriteInput,
} from "../../api/products.api";
import { reorderAdminList } from "../../api/admin.api";
import { AdminImageField } from "../../components/AdminImageField";
import { AdminAutocomplete } from "../../components/AdminAutocomplete";
import { reorderRows } from "../../components/reorderRows";
import { type Lang } from "../../app/config";
import { useContentLanguages } from "../../hooks/useContentLanguages";
import "../../styles/products.css";
import { formatMoneyForLang } from "../../utils/formatMoney";

type Draft = {
  id?: string;
  price: string;
  currency: string;
  imageUrl: string;
  category: string;
  placeId: string;
  isActive: boolean;
  names: Record<string, string>;
  descriptions: Record<string, string>;
};

type FormErrors = {
  placeId?: string;
  name?: string;
};

type VisibilityFilter = "all" | "visible" | "hidden";

const PAGE_SIZE_DEFAULT = 10;

function emptyDraft(languages: string[] = ["hu", "en", "de"]): Draft {
  const names: Record<string, string> = {};
  const descriptions: Record<string, string> = {};
  for (const lang of languages) {
    names[lang] = "";
    descriptions[lang] = "";
  }
  return {
    price: "",
    currency: "HUF",
    imageUrl: "",
    category: "",
    placeId: "",
    isActive: true,
    names,
    descriptions,
  };
}

function draftFrom(product: AdminProduct, languages: string[]): Draft {
  const draft = emptyDraft(languages);
  draft.id = product.id;
  draft.price = String(product.price);
  draft.currency = product.currency;
  draft.imageUrl = product.imageUrl || "";
  draft.category = product.category;
  draft.placeId = product.placeId || "";
  draft.isActive = product.isActive;
  for (const row of product.translations) {
    draft.names[row.lang] = row.name;
    draft.descriptions[row.lang] = row.description || "";
  }
  return draft;
}

function productName(product: AdminProduct, lang: Lang): string {
  return (
    product.translations.find((row) => row.lang === lang)?.name ||
    product.translations.find((row) => row.lang === "hu")?.name ||
    product.translations[0]?.name ||
    product.id
  );
}

export function ProductsAdminPage() {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const { selectedSiteId } = useAdminSite();
  const {
    siteId,
    townId,
    placeId: placeFilter,
    setSiteId,
    setTownId,
    setPlaceId: setPlaceFilter,
    clearFilters: clearHierarchyFilters,
    siteOptions,
    townOptions,
    placeOptions,
    allPlaceOptions,
    matchingPlaceIds,
    filtersActive: hierarchyFiltersActive,
    isLoadingOptions,
    canPickSite,
  } = useAdminHierarchyFilters();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const contentLanguages = useContentLanguages();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [langTab, setLangTab] = useState<Lang>("hu");
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [categoryFilter, setCategoryFilter] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT);
  const contentLang = (i18n.language || "hu").split("-")[0] as Lang;

  useEffect(() => {
    if (!contentLanguages.length) return;
    if (!contentLanguages.includes(langTab)) {
      setLangTab(contentLanguages[0] as Lang);
    }
  }, [contentLanguages, langTab]);
  const urlPlaceId = searchParams.get("placeId") || "";
  const urlEditId = searchParams.get("edit") || "";
  const wantNew = searchParams.get("new") === "true";

  const productsQuery = useQuery({
    queryKey: ["adminProducts", selectedSiteId, placeFilter || null],
    queryFn: () => getAdminProducts(selectedSiteId || "", undefined, placeFilter || undefined),
    enabled: Boolean(selectedSiteId),
  });

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const product of productsQuery.data || []) {
      const category = product.category?.trim();
      if (category) set.add(category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, contentLang));
  }, [productsQuery.data, contentLang]);

  const filteredProducts = useMemo(() => {
    const placeIdSet =
      townId || placeFilter ? new Set(matchingPlaceIds) : null;
    return (productsQuery.data || []).filter((product) => {
      if (placeIdSet && (!product.placeId || !placeIdSet.has(product.placeId))) return false;
      if (categoryFilter && product.category !== categoryFilter) return false;
      if (visibilityFilter === "visible" && !product.isActive) return false;
      if (visibilityFilter === "hidden" && product.isActive) return false;
      return true;
    });
  }, [
    productsQuery.data,
    placeFilter,
    townId,
    matchingPlaceIds,
    categoryFilter,
    visibilityFilter,
  ]);

  const filtersActive =
    hierarchyFiltersActive ||
    Boolean(categoryFilter) ||
    visibilityFilter !== "all";

  function resetFilters() {
    clearHierarchyFilters();
    setCategoryFilter("");
    setVisibilityFilter("all");
    setPage(1);
  }

  function openDraft(next: Draft) {
    setFormErrors({});
    setDraft(next);
  }

  useEffect(() => {
    if (!productsQuery.isSuccess) return;
    if (urlEditId) {
      const product = (productsQuery.data || []).find((row) => row.id === urlEditId);
      if (product) openDraft(draftFrom(product, contentLanguages));
      return;
    }
    if (wantNew) {
      const next = emptyDraft(contentLanguages);
      if (urlPlaceId) next.placeId = urlPlaceId;
      openDraft(next);
    }
  }, [productsQuery.isSuccess, productsQuery.data, urlEditId, wantNew, urlPlaceId, contentLanguages]);

  function patchDraft(patch: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }

  const { saveDisabled } = useAdminFormSaveGate({
    active: Boolean(draft),
    mode: draft?.id ? "update" : "create",
    sessionKey: draft ? draft.id || "new" : null,
    value: draft,
    requiredValid: Boolean(
      draft &&
        draft.placeId.trim() &&
        contentLanguages.some((lang) => (draft.names[lang] || "").trim())
    ),
  });

  async function save() {
    if (!draft || !selectedSiteId) return;

    const errors: FormErrors = {};
    if (!draft.placeId.trim()) {
      errors.placeId = t("admin.catalog.placeRequired");
    }
    const translations = contentLanguages
      .filter((lang) => (draft.names[lang] || "").trim())
      .map((lang) => ({
      lang,
      name: draft.names[lang].trim(),
      description: (draft.descriptions[lang] || "").trim(),
    }));
    if (translations.length === 0) {
      errors.name = t("admin.catalog.nameRequired");
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const payload: ProductWriteInput = {
      placeId: draft.placeId.trim(),
      price: Math.max(0, Math.round(Number(draft.price) || 0)),
      currency: draft.currency || "HUF",
      imageUrl: draft.imageUrl || null,
      category: draft.category,
      isActive: draft.isActive,
      translations,
    };
    setSaving(true);
    try {
      if (draft.id) await updateProduct(selectedSiteId, draft.id, payload);
      else await createProduct(selectedSiteId, payload);
      await queryClient.invalidateQueries({ queryKey: ["adminProducts", selectedSiteId] });
      setDraft(null);
      setFormErrors({});
      showToast(t("admin.catalog.saved"), "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("admin.catalog.saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(product: AdminProduct) {
    if (!selectedSiteId) return;
    if (!window.confirm(t("admin.catalog.deleteConfirm"))) return;
    try {
      await deleteProduct(selectedSiteId, product.id);
      await queryClient.invalidateQueries({ queryKey: ["adminProducts", selectedSiteId] });
      if (draft?.id === product.id) {
        setDraft(null);
        setFormErrors({});
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("admin.catalog.saveFailed"), "error");
    }
  }

  return (
    <div className="catalog-admin">
      <AdminPageHeader
        title={t("admin.dashboardCards.products")}
        subtitle={t("admin.dashboardCards.productsDesc")}
        newButtonLabel={t("admin.catalog.new")}
        onNewClick={() => openDraft(emptyDraft(contentLanguages))}
        showNewButton={!draft}
        isCreatingOrEditing={Boolean(draft)}
        onSave={save}
        saveDisabled={saveDisabled || saving}
        onCancel={() => {
          setDraft(null);
          setFormErrors({});
        }}
        saveLabel={
          saving
            ? t("admin.catalog.saving")
            : draft?.id
              ? t("common.update")
              : t("common.create")
        }
      />
      {!selectedSiteId ? <p>{t("admin.catalog.pickSite")}</p> : null}
      {productsQuery.isLoading && !draft ? <LoadingSpinner isLoading /> : null}
      {draft ? (
        <form
          className="catalog-admin__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h2 className="catalog-admin__title">
            {draft.id ? t("admin.catalog.edit") : t("admin.catalog.new")}
          </h2>

          <div className="catalog-admin__field catalog-admin__field--place">
            <AdminAutocomplete
              id="catalog-place"
              label={
                <>
                  {t("admin.catalog.place")} <span className="catalog-admin__required">*</span>
                </>
              }
              required
              value={draft.placeId}
              options={allPlaceOptions.map((place) => ({ value: place.id, label: place.label }))}
              placeholder={isLoadingOptions ? "…" : t("admin.catalog.selectPlace")}
              clearOptionLabel={t("admin.catalog.selectPlace")}
              error={formErrors.placeId}
              onChange={(placeId) => {
                setFormErrors((current) => ({ ...current, placeId: undefined }));
                patchDraft({ placeId });
              }}
            />
          </div>

          <div className="catalog-admin__langs" role="tablist" aria-label="Language">
            {contentLanguages.map((lang) => (
              <button
                key={lang}
                type="button"
                role="tab"
                aria-selected={langTab === lang}
                className={`catalog-admin__lang${langTab === lang ? " is-on" : ""}`}
                onClick={() => setLangTab(lang as Lang)}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="catalog-admin__field">
            <label htmlFor="catalog-name">{t("admin.catalog.name")}</label>
                  <input
              id="catalog-name"
              value={draft.names[langTab]}
              aria-invalid={Boolean(formErrors.name)}
              onChange={(event) => {
                setFormErrors((current) => ({ ...current, name: undefined }));
                setDraft({
                  ...draft,
                  names: { ...draft.names, [langTab]: event.target.value },
                });
              }}
            />

            {formErrors.name ? <p className="catalog-admin__error">{formErrors.name}</p> : null}
          </div>

          <div className="catalog-admin__field">
            <label htmlFor="catalog-description">{t("admin.catalog.description")}</label>
            <AiPostfixField
              draft={{
                kind: "product",
                field: "description",
                lang: langTab,
                siteId: selectedSiteId || undefined,
                placeId: draft.placeId || undefined,
                name: draft.names[langTab],
                contextHints: draft.category || undefined,
              }}
              value={draft.descriptions[langTab]}
              onApply={(text) => {
                const plain = text
                  .replace(/<[^>]*>/g, " ")
                  .replace(/\s+/g, " ")
                  .trim();
                setDraft({
                  ...draft,
                  descriptions: { ...draft.descriptions, [langTab]: plain },
                });
              }}
              variant="textarea"
            >
            <textarea
              id="catalog-description"
              value={draft.descriptions[langTab]}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  descriptions: { ...draft.descriptions, [langTab]: event.target.value },
                })
              }
            />
            </AiPostfixField>
          </div>

          <div className="catalog-admin__grid catalog-admin__grid--3">
            <div className="catalog-admin__field">
              <label htmlFor="catalog-price">{t("admin.catalog.price")}</label>
              <input
                id="catalog-price"
                inputMode="numeric"
                value={draft.price}
                onChange={(event) => patchDraft({ price: event.target.value })}
              />
            </div>
            <div className="catalog-admin__field">
              <label htmlFor="catalog-currency">{t("admin.catalog.currency")}</label>
              <input
                id="catalog-currency"
                value={draft.currency}
                onChange={(event) => patchDraft({ currency: event.target.value })}
              />
            </div>
            <div className="catalog-admin__field">
              <label htmlFor="catalog-category">{t("admin.catalog.category")}</label>
              <input
                id="catalog-category"
                value={draft.category}
                onChange={(event) => patchDraft({ category: event.target.value })}
              />
            </div>
          </div>

          <AdminImageField
            label={t("admin.catalog.image")}
            value={draft.imageUrl}
            onChange={(url) => patchDraft({ imageUrl: url })}
            folder="products"
            placeholder="https://"
          />

          <div className="catalog-admin__grid catalog-admin__grid--meta">
            <label className="catalog-admin__check" htmlFor="catalog-active">
              <input
                id="catalog-active"
                type="checkbox"
                checked={draft.isActive}
                onChange={(event) => patchDraft({ isActive: event.target.checked })}
              />
              <span>{t("admin.catalog.active")}</span>
            </label>
          </div>
        </form>
      ) : null}

      {!draft && selectedSiteId ? (
        <AdminFilterableList
          items={filteredProducts}
          getItemId={(product) => product.id}
          isLoading={productsQuery.isLoading}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(limit) => {
            setPageSize(limit);
            setPage(1);
          }}
          emptyMessage={
            filtersActive
              ? t("admin.catalog.filters.noResults")
              : t("admin.catalog.filters.empty")
          }
          onRowClick={(product) => openDraft(draftFrom(product, contentLanguages))}
          filters={
            <AdminHierarchyFilters
              idPrefix="catalog-filter"
              variant="fields"
              requireSite
              allowClearSite={canPickSite}
              siteId={siteId}
              townId={townId}
              placeId={placeFilter}
              onSiteChange={(next) => {
                setSiteId(next);
                setPage(1);
              }}
              onTownChange={(next) => {
                setTownId(next);
                setPage(1);
              }}
              onPlaceChange={(next) => {
                setPlaceFilter(next);
                setPage(1);
              }}
              siteOptions={siteOptions}
              townOptions={townOptions}
              placeOptions={placeOptions}
              onClear={resetFilters}
              clearDisabled={!filtersActive}
            >
              <div className="admin-flist__filter">
                <AdminAutocomplete
                  id="catalog-filter-category"
                  label={t("admin.catalog.filters.category")}
                  value={categoryFilter}
                  options={categories.map((category) => ({ value: category, label: category }))}
                  clearOptionLabel={t("admin.catalog.filters.allCategories")}
                  placeholder={t("admin.catalog.filters.allCategories")}
                  inputStyle={{ padding: "8px 12px", fontSize: 14 }}
                  onChange={(next) => {
                    setCategoryFilter(next);
                    setPage(1);
                  }}
                />
              </div>
              <div className="admin-flist__filter">
                <AdminAutocomplete
                  id="catalog-filter-visibility"
                  label={t("admin.catalog.filters.visibility")}
                  value={visibilityFilter}
                  options={[
                    { value: "all", label: t("admin.catalog.filters.visibilityAll") },
                    { value: "visible", label: t("admin.catalog.filters.visibilityVisible") },
                    { value: "hidden", label: t("admin.catalog.filters.visibilityHidden") },
                  ]}
                  inputStyle={{ padding: "8px 12px", fontSize: 14 }}
                  onChange={(next) => {
                    setVisibilityFilter(next as VisibilityFilter);
                    setPage(1);
                  }}
                />
              </div>
            </AdminHierarchyFilters>
          }
          columns={[
            {
              key: "name",
              label: t("admin.catalog.name"),
              render: (product) => productName(product, contentLang),
            },
            {
              key: "place",
              label: t("admin.catalog.place"),
              render: (product) => product.placeName || t("admin.catalog.noPlace"),
            },
            {
              key: "category",
              label: t("admin.catalog.category"),
              render: (product) => product.category || "—",
            },
            {
              key: "price",
              label: t("admin.catalog.price"),
              render: (product) => formatMoneyForLang(product.price, i18n.language, product.currency),
            },
            {
              key: "visibility",
              label: t("admin.catalog.filters.visibility"),
              render: (product) =>
                product.isActive ? t("admin.catalog.active") : t("admin.catalog.hidden"),
            },
            {
              key: "clicks",
              label: t("admin.catalog.clicks"),
              render: (product) => String(product.clicks ?? 0),
              align: "right",
            },
          ]}
          cardTitle={(product) => productName(product, contentLang)}
          cardSubtitle={(product) => (
            <>
              <span>
                {formatMoneyForLang(product.price, i18n.language, product.currency)}
              </span>
              {product.category ? <span>{product.category}</span> : null}
              {product.placeName ? <span>{product.placeName}</span> : null}
              <span>
                {product.isActive ? t("admin.catalog.active") : t("admin.catalog.hidden")}
              </span>
            </>
          )}
          onDelete={(product) => void remove(product)}
          onReorder={(ids) => {
            queryClient.setQueryData<AdminProduct[]>(
              ["adminProducts", selectedSiteId, placeFilter || null],
              (prev) => (prev ? reorderRows(prev, ids) : prev)
            );
            void reorderAdminList("product", ids);
          }}
        />
      ) : null}
    </div>
  );
}
