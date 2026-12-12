// src/pages/admin/TagsPage.tsx
import { useState, useEffect } from "react";
import { appendExtraLanguages, mergeTranslations, patchLang, readLang } from "../../utils/langFields";
import { useTranslation } from "react-i18next";
import { notifyEntityChanged } from "../../hooks/useAdminCache";
import { useConfirm } from "../../hooks/useConfirm";
import { useAdminSite } from "../../contexts/useAdminSite";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useToast } from "../../contexts/ToastContext";
import { getTags, createTag, updateTag, deleteTag, reorderTags } from "../../api/admin.api";
import { LanguageAwareForm } from "../../components/LanguageAwareForm";
import { AdminActiveToggle } from "../../components/AdminActiveToggle";
import { AdminFieldInfo } from "../../components/AdminFieldInfo";
import { TipTapEditorWithUpload } from "../../components/TipTapEditorWithUpload";
import { AdminResponsiveTable, type CardField } from "../../components/AdminResponsiveTable";
import { reorderRows } from "../../components/reorderRows";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { findTranslation } from "../../utils/langHelpers";
import type { Lang } from "../../types/enums";

interface Tag {
  id: string;
  siteId: string | null;
  /** Auto from name; unique within global or one region. */
  slug: string;
  isActive: boolean;
  sortOrder?: number;
  site?: {
    id: string;
    slug: string;
    translations?: Array<{ lang: string; name: string }>;
  } | null;
  translations: Array<{
    id?: string;
    lang: string;
    name: string;
    description: string | null;
  }>;
}

/** Client preview of server generateSlug (diacritics stripped loosely). */
function previewTagSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Exclusive list/form scope: global catalog or one region. */
type TagScope = "global" | string;

export function TagsPage() {
  const { t, i18n } = useTranslation();
  const { selectedSiteId, sites, isLoading: isSiteLoading } = useAdminSite();
  const { showToast } = useToast();
  const confirm = useConfirm();
  usePageTitle("admin.tags");
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<TagScope>(() => selectedSiteId || "global");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [formData, setFormData] = useState({
    nameHu: "",
    nameEn: "",
    nameDe: "",
    descriptionHu: "",
    descriptionEn: "",
    descriptionDe: "",
    isActive: true,
    siteId: "" as string, // "" = global
    slug: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  // Live preview from name; server allocates the final unique-per-scope slug on save.
  const autoSlugPreview =
    previewTagSlug(formData.nameHu || formData.nameEn || formData.nameDe) ||
    formData.slug ||
    "—";

  const siteLabel = (siteId: string) => {
    const site = sites.find((s) => s.id === siteId);
    if (!site) return siteId;
    const lang = (i18n.language || "hu").split("-")[0];
    const name =
      site.translations?.find((row) => row.lang === lang)?.name ||
      site.translations?.find((row) => row.lang === "hu")?.name;
    return name || site.slug || siteId;
  };

  useEffect(() => {
    if (selectedSiteId) {
      setScopeFilter((prev) => (prev === "global" ? prev : selectedSiteId));
      setPagination((prev) => ({ ...prev, page: 1 }));
    }
  }, [selectedSiteId]);

  useEffect(() => {
    void loadTags();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeFilter, pagination.page, pagination.limit]);

  const loadTags = async (scope: TagScope = scopeFilter, page = pagination.page) => {
    setIsLoading(true);
    try {
      const response = await getTags(undefined, page, pagination.limit, { scope });
      setTags(response.tags || []);
      setPagination(
        response.pagination || { page, limit: pagination.limit, total: 0, totalPages: 0 }
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("admin.errors.loadTagsFailed"), "error");
    } finally {
      setIsLoading(false);
    }
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!formData.nameHu.trim()) errors.nameHu = t("admin.validation.hungarianNameRequired");
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const buildTranslations = () => {
    const translations: Array<{ lang: string; name: string; description: string | null }> = [
      { lang: "hu", name: formData.nameHu, description: formData.descriptionHu || null },
    ];
    if (formData.nameEn.trim()) {
      translations.push({
        lang: "en",
        name: formData.nameEn,
        description: formData.descriptionEn || null,
      });
    }
    if (formData.nameDe.trim()) {
      translations.push({
        lang: "de",
        name: formData.nameDe,
        description: formData.descriptionDe || null,
      });
    }
    appendExtraLanguages(translations, formData, "name", ["description"]);
    return translations;
  };

  const handleCreate = async () => {
    if (!validateForm()) return;
    try {
      const nextScope: TagScope = formData.siteId.trim() || "global";
      await createTag({
        siteId: formData.siteId.trim() || null,
        translations: buildTranslations(),
        isActive: formData.isActive,
      });
      setIsCreating(false);
      resetForm();
      setScopeFilter(nextScope);
      setPagination((prev) => ({ ...prev, page: 1 }));
      await loadTags(nextScope, 1);
      notifyEntityChanged("tags");
      showToast(t("admin.messages.tagCreated"), "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("admin.errors.createTagFailed"), "error");
    }
  };

  const handleUpdate = async (id: string) => {
    if (!validateForm()) return;
    try {
      const nextScope: TagScope = formData.siteId.trim() || "global";
      await updateTag(id, {
        siteId: formData.siteId.trim() || null,
        translations: buildTranslations(),
        isActive: formData.isActive,
      });
      setEditingId(null);
      resetForm();
      setScopeFilter(nextScope);
      setPagination((prev) => ({ ...prev, page: 1 }));
      await loadTags(nextScope, 1);
      notifyEntityChanged("tags");
      showToast(t("admin.messages.tagUpdated"), "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("admin.errors.updateTagFailed"), "error");
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = await confirm({
      title: t("admin.confirmations.deleteTag") || "Delete Tag",
      message:
        t("admin.confirmations.deleteTag") ||
        "Are you sure you want to delete this tag? This action cannot be undone.",
      confirmLabel: t("common.delete") || "Delete",
      cancelLabel: t("common.cancel") || "Cancel",
      confirmVariant: "danger",
      size: "medium",
    });
    if (!confirmed) return;
    try {
      await deleteTag(id);
      await loadTags();
      notifyEntityChanged("tags");
      showToast(t("admin.messages.tagDeleted"), "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("admin.errors.deleteTagFailed"), "error");
    }
  };

  const startEdit = (tag: Tag) => {
    setEditingId(tag.id);
    const hu = findTranslation(tag.translations, "hu" as Lang);
    const en = tag.translations.find((row) => row.lang === "en");
    const de = tag.translations.find((row) => row.lang === "de");
    setFormData({
      nameHu: hu?.name || "",
      nameEn: en?.name || "",
      nameDe: de?.name || "",
      descriptionHu: hu?.description || "",
      descriptionEn: en?.description || "",
      descriptionDe: de?.description || "",
      isActive: tag.isActive,
      siteId: tag.siteId || "",
      slug: tag.slug || "",
    });
    setFormData((current) =>
      mergeTranslations(current, tag.translations, ["name", "description"])
    );
  };

  const resetForm = () => {
    setFormData({
      nameHu: "",
      nameEn: "",
      nameDe: "",
      descriptionHu: "",
      descriptionEn: "",
      descriptionDe: "",
      isActive: true,
      siteId: scopeFilter === "global" ? "" : scopeFilter,
      slug: "",
    });
    setFormErrors({});
  };

  const scopeSelect = (value: string, onChange: (next: string) => void, id?: string) => (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: "auto",
        minWidth: "11rem",
        maxWidth: "18rem",
        fontSize: 16,
        border: "1px solid #ddd",
        borderRadius: 8,
        boxSizing: "border-box",
      }}
    >
      <option value="">{t("admin.categoryScopeGlobal")}</option>
      {sites.map((site) => (
        <option key={site.id} value={site.id}>
          {siteLabel(site.id)}
        </option>
      ))}
    </select>
  );

  const scopeFilterBar = (
    <div
      className="admin-list-filters admin-list-filters--in-surface"
      role="search"
      aria-label={t("admin.categoryScope")}
    >
      <div className="admin-list-filters__field">
        <label htmlFor="tag-scope-filter">{t("admin.categoryScope")}</label>
        {scopeSelect(
          scopeFilter === "global" ? "" : scopeFilter,
          (next) => {
            setScopeFilter(next.trim() ? next : "global");
            setPagination((prev) => ({ ...prev, page: 1 }));
          },
          "tag-scope-filter"
        )}
      </div>
    </div>
  );

  if (isSiteLoading) {
    return null;
  }

  return (
    <div className="admin-page-content">
      <AdminPageHeader
        title={t("admin.tags")}
        newButtonLabel={t("admin.forms.newTag")}
        onNewClick={() => {
          setEditingId(null);
          setIsCreating(true);
          resetForm();
        }}
        showNewButton={!isCreating && !editingId}
        isCreatingOrEditing={isCreating || !!editingId}
        onSave={() => (editingId ? handleUpdate(editingId) : handleCreate())}
        onCancel={() => {
          setIsCreating(false);
          setEditingId(null);
          resetForm();
        }}
        saveLabel={editingId ? t("common.update") : t("common.create")}
      />

      {(isCreating || editingId) && (
        <div
          className="admin-form-shell"
          style={{
            padding: "clamp(24px, 5vw, 32px)",
            background: "white",
            borderRadius: 16,
            marginBottom: 32,
            boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)",
            border: "1px solid rgba(37, 99, 235, 0.1)",
          }}
        >
          <h2
            style={{
              marginBottom: 24,
              color: "var(--admin-primary)",
              fontSize: "clamp(18px, 4vw, 22px)",
              fontWeight: 700,
              fontFamily: "var(--admin-font-display)",
            }}
          >
            {editingId ? t("admin.forms.editTag") : t("admin.forms.newTag")}
          </h2>

          <LanguageAwareForm
            header={(languageSelect, selectedLang) => (
              <div className="admin-form-compact-row">
                <div className="admin-field admin-field--md">
                  <label htmlFor="tag-name-form">
                    {t("common.name")} ({selectedLang.toUpperCase()}) *
                  </label>
                  <input
                    id="tag-name-form"
                    type="text"
                    value={readLang(formData, "name", selectedLang)}
                    onChange={(e) => {
                      setFormData(patchLang(formData, "name", selectedLang, e.target.value));
                    }}
                    style={{
                      border: readLang(formErrors, "name", selectedLang)
                        ? "1px solid #dc3545"
                        : undefined,
                    }}
                  />
                  {readLang(formErrors, "name", selectedLang) ? (
                    <div className="admin-field__error">
                      {readLang(formErrors, "name", selectedLang)}
                    </div>
                  ) : null}
                </div>

                <div className="admin-field admin-field--sm">
                  <label htmlFor="tag-scope-form">
                    {t("admin.categoryScope")} *
                    <AdminFieldInfo text={t("admin.categoryScopeHint")} />
                  </label>
                  {scopeSelect(
                    formData.siteId,
                    (next) => {
                      const nextScope: TagScope = next.trim() ? next : "global";
                      setFormData({ ...formData, siteId: next });
                      setScopeFilter(nextScope);
                      setPagination((prev) => ({ ...prev, page: 1 }));
                    },
                    "tag-scope-form"
                  )}
                </div>

                <div className="admin-field admin-field--sm">
                  <label htmlFor="tag-slug-form">
                    {t("admin.slug", { defaultValue: "Slug" })}
                    <AdminFieldInfo
                      text={t("admin.tagSlugHint", {
                        defaultValue:
                          "Generated automatically from the name. Unique within global or the selected region.",
                      })}
                    />
                  </label>
                  <input
                    id="tag-slug-form"
                    type="text"
                    value={autoSlugPreview}
                    readOnly
                    disabled
                    style={{ opacity: 0.85, cursor: "default" }}
                  />
                </div>

                <div className="admin-field admin-field--xs">
                  <label htmlFor="tag-lang-form">{t("admin.language")}</label>
                  <div id="tag-lang-form">{languageSelect}</div>
                </div>

                <AdminActiveToggle
                  checked={formData.isActive}
                  onChange={(isActive) => setFormData({ ...formData, isActive })}
                />
              </div>
            )}
          >
            {(selectedLang) => (
              <div style={{ marginBottom: 16 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 4,
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("common.description")}
                </label>
                <TipTapEditorWithUpload
                  value={readLang(formData, "description", selectedLang)}
                  onChange={(value) => {
                    setFormData(patchLang(formData, "description", selectedLang, value));
                  }}
                  placeholder={t("common.description")}
                  height={200}
                  uploadFolder="editor/tags"
                  aiDraft={{
                    kind: "tag",
                    field: "description",
                    lang: selectedLang,
                    siteId: formData.siteId.trim() || undefined,
                    name: readLang(formData, "name", selectedLang),
                  }}
                />
              </div>
            )}
          </LanguageAwareForm>
        </div>
      )}

      {!isCreating && !editingId && (
        <>
          {scopeFilterBar}
          <AdminResponsiveTable<Tag>
            data={tags}
            getItemId={(tag) => tag.id}
            onReorder={(ids) => {
              setTags((prev) => reorderRows(prev, ids));
              void reorderTags(
                scopeFilter,
                ids.map((id, sortOrder) => ({ id, sortOrder }))
              );
            }}
            searchQuery={searchQuery}
            searchPlaceholder={t("admin.searchPlaceholders.tags")}
            onSearchChange={(query) => {
              setSearchQuery(query);
              setPagination((prev) => ({ ...prev, page: 1 }));
            }}
            isLoading={isLoading}
            filterFn={(tag, query) => {
              const lowerQuery = query.toLowerCase();
              const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
              const translation =
                findTranslation(tag.translations, currentLang) ||
                findTranslation(tag.translations, "hu" as Lang);
              return (
                translation?.name.toLowerCase().includes(lowerQuery) ||
                tag.slug?.toLowerCase().includes(lowerQuery) ||
                false
              );
            }}
            columns={[
              {
                key: "name",
                label: t("common.name"),
                render: (tag) => {
                  const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
                  const translation =
                    tag.translations.find((row) => row.lang === currentLang) ||
                    tag.translations.find((row) => row.lang === "hu");
                  return translation?.name || "-";
                },
              },
              {
                key: "slug",
                label: t("admin.slug", { defaultValue: "Slug" }),
                render: (tag) => tag.slug || "—",
              },
              {
                key: "scope",
                label: t("admin.categoryScope"),
                render: (tag) =>
                  tag.siteId ? siteLabel(tag.siteId) : t("admin.categoryScopeGlobal"),
              },
              {
                key: "status",
                label: t("admin.table.status"),
                render: (tag) => (
                  <span
                    style={{
                      padding: "4px 8px",
                      borderRadius: 4,
                      background: tag.isActive
                        ? "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)"
                        : "#6c757d",
                      color: "var(--hl-on-dark-strong, #ffffff)",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {tag.isActive ? t("common.active") : t("common.inactive")}
                  </span>
                ),
              },
            ]}
            cardTitle={(tag) => {
              const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
              const translation =
                findTranslation(tag.translations, currentLang) ||
                findTranslation(tag.translations, "hu" as Lang);
              return translation?.name || "-";
            }}
            cardSubtitle={(tag) =>
              [
                tag.slug || null,
                tag.siteId ? siteLabel(tag.siteId) : t("admin.categoryScopeGlobal"),
              ]
                .filter(Boolean)
                .join(" · ")
            }
            cardMeta={(tag) => (
              <span
                style={{
                  display: "inline-block",
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: tag.isActive
                    ? "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)"
                    : "#6c757d",
                  color: "var(--hl-on-dark-strong, #ffffff)",
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: 1.3,
                }}
              >
                {tag.isActive ? t("common.active") : t("common.inactive")}
              </span>
            )}
            cardFields={[] as CardField<Tag>[]}
            onEdit={startEdit}
            onDelete={(tag) => handleDelete(tag.id)}
            error={null}
            pagination={{
              page: pagination.page,
              limit: pagination.limit,
              total: pagination.total,
              totalPages: pagination.totalPages,
              onPageChange: (page) => setPagination((prev) => ({ ...prev, page })),
              onLimitChange: (limit) => setPagination((prev) => ({ ...prev, limit, page: 1 })),
            }}
          />
        </>
      )}
    </div>
  );
}
