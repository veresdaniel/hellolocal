// src/pages/admin/TagsPage.tsx — layout mirrors CategoriesPage (toolbar, form shell, desktop table, mobile cards).
import { useState, useEffect } from "react";
import { appendExtraLanguages, mergeTranslations, patchLang, readLang } from "../../utils/langFields";
import { useTranslation } from "react-i18next";
import { notifyEntityChanged } from "../../hooks/useAdminCache";
import { useConfirm } from "../../hooks/useConfirm";
import { useAdminSite } from "../../contexts/useAdminSite";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useToast } from "../../contexts/ToastContext";
import { Pagination } from "../../components/Pagination";
import { AdminRowActions } from "../../components/AdminRowActions";
import {
  AdminResponsiveTable,
  type CardField,
} from "../../components/AdminResponsiveTable";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { useIsMobileAdmin } from "../../hooks/useIsMobileAdmin";
import { useAdminFormSaveGate } from "../../hooks/useAdminFormSaveGate";
import { getTags, createTag, updateTag, deleteTag, reorderTags } from "../../api/admin.api";
import { LanguageAwareForm } from "../../components/LanguageAwareForm";
import { TipTapEditorWithUpload } from "../../components/TipTapEditorWithUpload";
import { AiAssistantPanel } from "../../components/AiAssistantPanel";
import { AdminActiveToggle } from "../../components/AdminActiveToggle";
import { AdminFieldInfo } from "../../components/AdminFieldInfo";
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
  usePageTitle("admin.tags");
  const { selectedSiteId, sites, isLoading: isSiteLoading } = useAdminSite();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const isMobile = useIsMobileAdmin();
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<TagScope>(() => selectedSiteId || "global");
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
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

  const formActive = isCreating || !!editingId;
  const { saveDisabled } = useAdminFormSaveGate({
    active: formActive,
    mode: editingId ? "update" : "create",
    sessionKey: editingId || (isCreating ? "new" : null),
    value: formData,
    requiredValid: Boolean(formData.nameHu.trim()),
  });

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

  const persistOrder = async (orderedIds: string[]) => {
    const updates = orderedIds.map((id, sortOrder) => ({ id, sortOrder }));
    setTags((prev) => {
      const byId = new Map(prev.map((tag) => [tag.id, tag]));
      return orderedIds
        .map((id, sortOrder) => {
          const row = byId.get(id);
          return row ? { ...row, sortOrder } : null;
        })
        .filter(Boolean) as Tag[];
    });
    try {
      await reorderTags(scopeFilter, updates);
      notifyEntityChanged("tags");
      showToast(t("admin.messages.tagsReordered", { defaultValue: t("admin.messages.categoriesReordered") }), "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t("admin.errors.reorderFailed") || "Reorder failed",
        "error"
      );
      await loadTags();
    }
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
        fontFamily:
          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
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
        isCreatingOrEditing={formActive}
        onSave={() => (editingId ? handleUpdate(editingId) : handleCreate())}
        saveDisabled={saveDisabled}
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

                <div className="admin-field admin-field--xs">
                  <label htmlFor="tag-lang-form">{t("admin.language")}</label>
                  <div id="tag-lang-form">{languageSelect}</div>
                </div>
              </div>
            )}
          >
            {(selectedLang) => {
              const tagSiteId = formData.siteId.trim() || undefined;
              return (
                <>
                  <AiAssistantPanel
                    kind="tag"
                    lang={selectedLang}
                    siteId={tagSiteId}
                    name={readLang(formData, "name", selectedLang)}
                    storageKey={`hl-ai-assistant:tag:${editingId || "new"}`}
                    values={{
                      name: readLang(formData, "name", selectedLang),
                      description: readLang(formData, "description", selectedLang),
                    }}
                    onApply={(field, text) => {
                      if (field !== "description") return;
                      setFormData((prev) => patchLang(prev, "description", selectedLang, text));
                    }}
                  />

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
                        siteId: tagSiteId,
                        name: readLang(formData, "name", selectedLang),
                      }}
                    />
                  </div>
                </>
              );
            }}
          </LanguageAwareForm>

          <div className="admin-form-pair">
            <div className="admin-field">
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
          </div>

          <div className="admin-form-meta">
            <div className="admin-toggles-row">
              <AdminActiveToggle
                checked={formData.isActive}
                onChange={(isActive) => setFormData({ ...formData, isActive })}
              />
            </div>
          </div>
        </div>
      )}

      {/* Desktop: Drag & Drop Table (same shell as Categories) */}
      {!isCreating && !editingId && !isMobile && (
        <div
          style={{
            background: "white",
            borderRadius: 8,
            overflow: "hidden",
            border: "1px solid #ddd",
          }}
        >
          {scopeFilterBar}
          <div
            style={{
              padding: 12,
              background: "#f5f5f5",
              borderBottom: "1px solid #ddd",
              fontSize: 12,
              color: "var(--hl-muted, #665d78)",
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
          >
            {t("admin.dragToReorder") || "Húzd a sorokat a rendezéshez."}
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "auto" }}>
            <thead>
              <tr style={{ background: "#f5f5f5" }}>
                <th
                  style={{
                    padding: 12,
                    textAlign: "left",
                    borderBottom: "2px solid #ddd",
                    width: 40,
                  }}
                ></th>
                <th style={{ padding: 12, textAlign: "left", borderBottom: "2px solid #ddd" }}>
                  {t("common.name")}
                </th>
                <th style={{ padding: 12, textAlign: "left", borderBottom: "2px solid #ddd" }}>
                  {t("admin.slug", { defaultValue: "Slug" })}
                </th>
                <th style={{ padding: 12, textAlign: "left", borderBottom: "2px solid #ddd" }}>
                  {t("admin.categoryScope")}
                </th>
                <th style={{ padding: 12, textAlign: "left", borderBottom: "2px solid #ddd" }}>
                  {t("admin.table.status")}
                </th>
                <th
                  style={{
                    padding: 12,
                    textAlign: "right",
                    borderBottom: "2px solid #ddd",
                    width: "1%",
                    whiteSpace: "nowrap",
                  }}
                >
                  {t("admin.table.actions")}
                </th>
              </tr>
            </thead>
            <tbody>
              {tags.map((tag) => {
                const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
                const translation =
                  tag.translations.find((row) => row.lang === currentLang) ||
                  tag.translations.find((row) => row.lang === "hu");
                const isDragging = draggedId === tag.id;
                const isDragOver = dragOverId === tag.id;
                return (
                  <tr
                    key={tag.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedId(tag.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", tag.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverId !== tag.id && draggedId !== tag.id) {
                        setDragOverId(tag.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverId === tag.id) setDragOverId(null);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      const draggedTagId = e.dataTransfer.getData("text/plain");
                      if (!draggedTagId || draggedTagId === tag.id) {
                        setDraggedId(null);
                        setDragOverId(null);
                        return;
                      }
                      const from = tags.findIndex((row) => row.id === draggedTagId);
                      const to = tags.findIndex((row) => row.id === tag.id);
                      if (from < 0 || to < 0) {
                        setDraggedId(null);
                        setDragOverId(null);
                        return;
                      }
                      const next = [...tags];
                      const [moved] = next.splice(from, 1);
                      next.splice(to, 0, moved);
                      setDraggedId(null);
                      setDragOverId(null);
                      await persistOrder(next.map((row) => row.id));
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    style={{
                      borderBottom: "1px solid #eee",
                      opacity: isDragging ? 0.5 : 1,
                      background: isDragOver ? "#e3f2fd" : "transparent",
                      cursor: "move",
                    }}
                  >
                    <td style={{ padding: 12, textAlign: "center", color: "var(--hl-muted, #665d78)" }}>
                      <span style={{ fontSize: 18 }}>⋮⋮</span>
                    </td>
                    <td style={{ padding: 12 }}>{translation?.name || "-"}</td>
                    <td style={{ padding: 12 }}>{tag.slug || "—"}</td>
                    <td style={{ padding: 12 }}>
                      {tag.siteId ? siteLabel(tag.siteId) : t("admin.categoryScopeGlobal")}
                    </td>
                    <td style={{ padding: 12 }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          borderRadius: 4,
                          background: tag.isActive ? "#28a745" : "#dc3545",
                          color: "var(--hl-on-dark-strong, #ffffff)",
                          fontSize: 12,
                        }}
                      >
                        {tag.isActive ? t("common.active") : t("common.inactive")}
                      </span>
                    </td>
                    <td style={{ padding: 12, textAlign: "right" }}>
                      <AdminRowActions
                        onEdit={() => startEdit(tag)}
                        onDelete={() => handleDelete(tag.id)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {tags.length === 0 && !isLoading && (
            <div style={{ padding: 48, textAlign: "center", color: "var(--hl-muted, #665d78)" }}>
              {t("admin.table.noData")}
            </div>
          )}
          {pagination.total > 0 && (
            <Pagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              onPageChange={(page) => setPagination((prev) => ({ ...prev, page }))}
              onLimitChange={(limit) => setPagination((prev) => ({ ...prev, limit, page: 1 }))}
            />
          )}
        </div>
      )}

      {/* Mobile: AdminResponsiveTable (same shell as Categories) */}
      {!isCreating && !editingId && isMobile && (
        <div
          style={{
            background: "white",
            borderRadius: 8,
            overflow: "hidden",
            border: "1px solid #ddd",
          }}
        >
          {scopeFilterBar}
          <AdminResponsiveTable<Tag>
            data={tags}
            getItemId={(tag) => tag.id}
            searchQuery={searchQuery}
            searchPlaceholder={t("admin.searchPlaceholders.tags")}
            onSearchChange={(query) => {
              setSearchQuery(query);
              setPagination((prev) => ({ ...prev, page: 1 }));
            }}
            filterFn={(tag, query) => {
              const lowerQuery = query.toLowerCase();
              const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
              const translation =
                tag.translations.find((row) => row.lang === currentLang) ||
                tag.translations.find((row) => row.lang === "hu");
              return (
                translation?.name.toLowerCase().includes(lowerQuery) ||
                tag.slug?.toLowerCase().includes(lowerQuery) ||
                false
              );
            }}
            isLoading={isLoading}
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
                tag.translations.find((row) => row.lang === currentLang) ||
                tag.translations.find((row) => row.lang === "hu");
              return translation?.name || "-";
            }}
            cardSubtitle={(tag) =>
              tag.siteId ? siteLabel(tag.siteId) : t("admin.categoryScopeGlobal")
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
            onReorder={(ids) => {
              void persistOrder(ids);
            }}
            error={null}
          />
        </div>
      )}
    </div>
  );
}
