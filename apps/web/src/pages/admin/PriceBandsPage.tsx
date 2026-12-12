// src/pages/admin/PriceBandsPage.tsx
import { useState, useEffect } from "react";
import { appendExtraLanguages, patchLang, readLang } from "../../utils/langFields";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { notifyEntityChanged } from "../../hooks/useAdminCache";
import { useConfirm } from "../../hooks/useConfirm";
import { useAdminSite } from "../../contexts/useAdminSite";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useToast } from "../../contexts/ToastContext";
import {
  getPriceBands,
  createPriceBand,
  updatePriceBand,
  deletePriceBand,
  reorderAdminList,
} from "../../api/admin.api";
import { LanguageAwareForm } from "../../components/LanguageAwareForm";
import { AdminActiveToggle } from "../../components/AdminActiveToggle";
import { TipTapEditorWithUpload } from "../../components/TipTapEditorWithUpload";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Pagination } from "../../components/Pagination";
import {
  AdminResponsiveTable,
  type TableColumn,
  type CardField,
} from "../../components/AdminResponsiveTable";
import { reorderRows } from "../../components/reorderRows";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { useAdminFormSaveGate } from "../../hooks/useAdminFormSaveGate";
import { findTranslation } from "../../utils/langHelpers";
import type { Lang} from "../../types/enums";

interface PriceBand {
  id: string;
  tenantId: string;
  isActive: boolean;
  translations: Array<{
    id: string;
    lang: string;
    name: string;
    description: string | null;
  }>;
}

export function PriceBandsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { selectedSiteId, isLoading: isSiteLoading } = useAdminSite();
  const selectedTenantId = selectedSiteId; // Alias for backward compatibility
  const isTenantLoading = isSiteLoading;
  const { showToast } = useToast();
  const confirm = useConfirm();
  usePageTitle("admin.priceBands");
  const [priceBands, setPriceBands] = useState<PriceBand[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [isCreating, setIsCreating] = useState(false);
  const [formData, setFormData] = useState({
    nameHu: "",
    nameEn: "",
    nameDe: "",
    descriptionHu: "",
    descriptionEn: "",
    descriptionDe: "",
    isActive: true,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const formActive = isCreating || !!editingId;
  const { saveDisabled } = useAdminFormSaveGate({
    active: formActive,
    mode: editingId ? "update" : "create",
    sessionKey: editingId || (isCreating ? "new" : null),
    value: formData,
    requiredValid: Boolean(formData.nameHu.trim()) && Boolean(selectedTenantId),
  });

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (selectedTenantId) {
      // Reset to first page when site changes
      setPagination((prev) => ({ ...prev, page: 1 }));
    } else {
      // Reset loading state if no site
      setIsLoading(false);
    }
  }, [selectedTenantId]);

  useEffect(() => {
    if (selectedTenantId) {
      loadPriceBands();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTenantId, pagination.page, pagination.limit]);

  const loadPriceBands = async () => {
    if (!selectedTenantId) return;
    setIsLoading(true);
    try {
      const response = await getPriceBands(selectedTenantId, pagination.page, pagination.limit);
      // Backend always returns paginated response now
      if (Array.isArray(response)) {
        // Fallback for backward compatibility (should not happen)
        setPriceBands(response);
        setPagination((prev) => ({ ...prev, total: response.length, totalPages: 1 }));
      } else {
        setPriceBands(response.priceBands || []);
        const total = response.pagination?.total ?? 0;
        setPagination((prev) => ({
          page: prev.page,
          limit: prev.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / prev.limit) || 1),
        }));
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t("admin.errors.loadPriceBandsFailed"),
        "error"
      );
    } finally {
      setIsLoading(false);
    }
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!formData.nameHu.trim()) errors.nameHu = t("admin.validation.hungarianNameRequired");
    // English and German are optional
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreate = async () => {
    if (!selectedTenantId) return;
    if (!validateForm()) return;

    try {
      const translations: Array<{
        lang: Lang;
        name: string;
        description: string | null;
      }> = [{ lang: "hu", name: formData.nameHu, description: formData.descriptionHu || null }];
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
      await createPriceBand({
        tenantId: selectedTenantId,
        translations,
        isActive: formData.isActive,
      });
      setIsCreating(false);
      resetForm();
      await loadPriceBands();
      // Notify global cache manager that price bands have changed
      notifyEntityChanged("priceBands");
      showToast(t("admin.messages.priceBandCreated"), "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t("admin.errors.createPriceBandFailed"),
        "error"
      );
    }
  };

  const handleUpdate = async (id: string) => {
    if (!validateForm()) return;

    try {
      const translations: Array<{
        lang: Lang;
        name: string;
        description: string | null;
      }> = [{ lang: "hu", name: formData.nameHu, description: formData.descriptionHu || null }];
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
      await updatePriceBand(
        id,
        {
          translations,
          isActive: formData.isActive,
        },
        selectedTenantId || undefined
      );
      setEditingId(null);
      resetForm();
      await loadPriceBands();
      // Notify global cache manager that price bands have changed
      notifyEntityChanged("priceBands");
      showToast(t("admin.messages.priceBandUpdated"), "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t("admin.errors.updatePriceBandFailed"),
        "error"
      );
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = await confirm({
      title: t("admin.confirmations.deletePriceBand") || "Delete Price Band",
      message:
        t("admin.confirmations.deletePriceBand") ||
        "Are you sure you want to delete this price band? This action cannot be undone.",
      confirmLabel: t("common.delete") || "Delete",
      cancelLabel: t("common.cancel") || "Cancel",
      confirmVariant: "danger",
      size: "medium",
    });

    if (!confirmed) return;

    try {
      await deletePriceBand(id, selectedTenantId || undefined);
      await loadPriceBands();
      // Notify global cache manager that price bands have changed
      notifyEntityChanged("priceBands");
      showToast(t("admin.messages.priceBandDeleted"), "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t("admin.errors.deletePriceBandFailed"),
        "error"
      );
    }
  };

  const startEdit = (priceBand: PriceBand) => {
    setEditingId(priceBand.id);
    const hu = findTranslation(priceBand.translations, "hu" as Lang);
    const en = findTranslation(priceBand.translations, "en" as Lang);
    const de = findTranslation(priceBand.translations, "de" as Lang);
    setFormData({
      nameHu: hu?.name || "",
      nameEn: en?.name || "",
      nameDe: de?.name || "",
      descriptionHu: hu?.description || "",
      descriptionEn: en?.description || "",
      descriptionDe: de?.description || "",
      isActive: priceBand.isActive,
    });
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
    });
    setFormErrors({});
  };

  // Wait for site context to initialize
  if (isSiteLoading) {
    return null;
  }

  if (!selectedSiteId) {
    return <div style={{ padding: 24 }}>{t("admin.table.pleaseSelectSite")}</div>;
  }

  return (
    <div className="admin-page-content">
      <AdminPageHeader
        title={t("admin.priceBands")}
        newButtonLabel={t("admin.forms.newPriceBand")}
        onNewClick={() => {
          setEditingId(null);
          setIsCreating(true);
          resetForm();
        }}
        showNewButton={!isCreating && !editingId}
        isCreatingOrEditing={formActive}
        onSave={() => (editingId ? handleUpdate(editingId) : handleCreate())}
        saveDisabled={saveDisabled}
        onCancel={() => {
          setIsCreating(false);
          setEditingId(null);
          resetForm();
          // Back button will handle navigation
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
              fontFamily:
                "var(--admin-font-display)",
            }}
          >
            {editingId ? t("admin.forms.editPriceBand") : t("admin.forms.newPriceBand")}
          </h2>

          <LanguageAwareForm
            header={(languageSelect, selectedLang) => (
              <div className="admin-form-compact-row">
                <div className="admin-field admin-field--md">
                  <label>
                    {t("common.name")} ({selectedLang.toUpperCase()}) *
                  </label>
                  <input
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
                <div className="admin-field admin-field--xs">
                  <label>{t("admin.language")}</label>
                  {languageSelect}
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
                  uploadFolder="editor/price-bands"
                  aiDraft={{
                    kind: "priceBand",
                    field: "description",
                    lang: selectedLang,
                    name: readLang(formData, "name", selectedLang),
                  }}
                />
              </div>
            )}
          </LanguageAwareForm>
        </div>
      )}

      {!isCreating && !editingId && (
        <AdminResponsiveTable<PriceBand>
          data={priceBands}
          getItemId={(priceBand) => priceBand.id}
          onReorder={(ids) => {
            setPriceBands((prev) => reorderRows(prev, ids));
            void reorderAdminList("priceBand", ids);
          }}
          searchQuery={searchQuery}
          searchPlaceholder={t("admin.searchPlaceholders.priceBands")}
          onSearchChange={(query) => {
            setSearchQuery(query);
            setPagination((prev) => ({ ...prev, page: 1 }));
          }}
          isLoading={isLoading}
          filterFn={(priceBand, query) => {
            const lowerQuery = query.toLowerCase();
            const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
            const translation =
              findTranslation(priceBand.translations, currentLang) ||
              findTranslation(priceBand.translations, "hu" as Lang);
            return translation?.name.toLowerCase().includes(lowerQuery);
          }}
          columns={[
            {
              key: "name",
              label: t("common.name"),
              render: (priceBand) => {
                const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
                const translation =
                  priceBand.translations.find((t) => t.lang === currentLang) ||
                  findTranslation(priceBand.translations, "hu" as Lang);
                return translation?.name || "-";
              },
            },
            {
              key: "status",
              label: t("admin.table.status"),
              render: (priceBand) => (
                <span
                  style={{
                    padding: "4px 8px",
                    borderRadius: 4,
                    background: priceBand.isActive
                      ? "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)"
                      : "#6c757d",
                    color: "white",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {priceBand.isActive ? t("common.active") : t("common.inactive")}
                </span>
              ),
            },
          ]}
          cardTitle={(priceBand) => {
            const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
            const translation =
              findTranslation(priceBand.translations, currentLang) ||
              findTranslation(priceBand.translations, "hu" as Lang);
            return translation?.name || "-";
          }}
          cardSubtitle={(priceBand) => priceBand.id.slice(0, 8)}
          cardMeta={(priceBand) => (
            <span
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: 999,
                background: priceBand.isActive
                  ? "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)"
                  : "#6c757d",
                color: "white",
                fontSize: 12,
                fontWeight: 600,
                lineHeight: 1.3,
              }}
            >
              {priceBand.isActive ? t("common.active") : t("common.inactive")}
            </span>
          )}
          cardFields={[]}
          onEdit={startEdit}
          onDelete={(priceBand) => handleDelete(priceBand.id)}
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
      )}
    </div>
  );
}
