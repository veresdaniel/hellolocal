import { AdminAutocomplete } from "../../components/AdminAutocomplete";
// src/pages/admin/CollectionEditPage.tsx
import { useState, useEffect, useContext, useRef, useCallback, useMemo } from "react";
import { MetaPixelField } from "../../components/MetaPixelField";
import { FbAppIdField } from "../../components/FbAppIdField";
import { isValidMetaPixelIdInput } from "../../lib/metaPixelId";
import { isValidFbAppIdInput } from "../../lib/fbAppId";
import { FbAppSecretField } from "../../components/FbAppSecretField";
import { appendExtraLanguages, patchLang, readLang } from "../../utils/langFields";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useToast } from "../../contexts/ToastContext";
import { AuthContext } from "../../contexts/AuthContext";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { useAdminFormSaveGate } from "../../hooks/useAdminFormSaveGate";
import { LanguageAwareForm } from "../../components/LanguageAwareForm";
import { TipTapEditorWithUpload } from "../../components/TipTapEditorWithUpload";
import { SlugInput } from "../../components/SlugInput";
import { DomainInput } from "../../components/DomainInput";
import { CrawlableToggle } from "../../components/CrawlableToggle";
import { AdminActiveToggle } from "../../components/AdminActiveToggle";
import { AdminImageField } from "../../components/AdminImageField";
import { KeywordTags, parseKeywordList } from "../../components/KeywordTags";
import { TagAutocomplete } from "../../components/TagAutocomplete";
import {
  getCollection,
  createCollection,
  updateCollection,
  updateCollectionItems,
  getSites,
  getCollectionPicker,
  getTags,
  type Collection,
} from "../../api/admin.api";
import { findTranslation } from "../../utils/langHelpers";
import { notifyEntityChanged } from "../../hooks/useAdminCache";
import { useConfirm } from "../../hooks/useConfirm";
import { useIsMobileAdmin, ADMIN_RESPONSIVE_2COL } from "../wizard/useIsMobileAdmin";
import type { Lang } from "../../types/enums";

type TabId = "content" | "items";

type ContentPick = {
  kind: "place" | "event";
  id: string;
  translations: Array<{ lang: string; name: string }>;
};

function contentKey(item: {
  placeId?: string | null;
  eventId?: string | null;
  kind?: string | null;
  target?: { id: string; kind: string } | null;
}): string {
  if (item.placeId) return `place:${item.placeId}`;
  if (item.eventId) return `event:${item.eventId}`;
  if (item.target) return `${item.target.kind}:${item.target.id}`;
  if (item.kind) return `${item.kind}:`;
  return "";
}

export function CollectionEditPage() {
  const { t, i18n } = useTranslation();
  const { id: urlId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const isMobile = useIsMobileAdmin();
  const authContext = useContext(AuthContext);
  const currentUser = authContext?.user ?? null;

  // Use local state for id to avoid navigation/reload when creating new collection
  const [localId, setLocalId] = useState<string | undefined>(urlId);
  const id = localId || urlId;
  const isNew = !id || id === "new";
  const [collection, setCollection] = useState<Collection | null>(null);
  const [missing, setMissing] = useState(false);

  // Dynamic page title based on collection name
  useEffect(() => {
    const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
    const currentTranslation = collection
      ? findTranslation(collection.translations, currentLang)
      : null;
    const collectionTitle = currentTranslation?.title;
    const adminSuffix = t("admin.titleSuffix", { defaultValue: "Admin" });

    let title: string;
    if (isNew) {
      title = `${t("admin.dashboardCards.collections")} - ${t("common.new")} | ${adminSuffix}`;
    } else if (collectionTitle) {
      title = `${collectionTitle} | ${adminSuffix}`;
    } else {
      title = `${t("admin.dashboardCards.collections")} | ${adminSuffix}`;
    }

    // Truncate if too long (browser tabs typically show ~30-40 chars)
    if (title.length > 50) {
      const truncatedTitle = title.substring(0, 47) + "...";
      document.title = truncatedTitle;
    } else {
      document.title = title;
    }
  }, [collection, isNew, t, i18n.language]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("content");
  const autoSaveCompletedRef = useRef(false);
  const [tags, setTags] = useState<
    Array<{ id: string; siteId?: string | null; translations: Array<{ lang: string; name: string }> }>
  >([]);
  const [formData, setFormData] = useState({
    slug: "",
    domain: "",
    domainEnabled: false,
    faviconUrl: "",
    domainLang: "hu",
    isActive: true,
    isCrawlable: true,
    tagIds: [] as string[],
    titleHu: "",
    titleEn: "",
    titleDe: "",
    descriptionHu: "",
    descriptionEn: "",
    descriptionDe: "",
    heroImageHu: "",
    heroImageEn: "",
    heroImageDe: "",
    seoTitleHu: "",
    seoTitleEn: "",
    seoTitleDe: "",
    seoDescriptionHu: "",
    seoDescriptionEn: "",
    seoDescriptionDe: "",
    seoImageHu: "",
    seoImageEn: "",
    seoImageDe: "",
    seoKeywordsHu: "",
    seoKeywordsEn: "",
    seoKeywordsDe: "",
    metaPixelId: "",
    fbAppId: "",
    fbAppSecret: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  // Store pending items changes (additions, deletions, reordering) - only save on explicit save button click
  const [pendingItems, setPendingItems] = useState<Collection["items"] | null>(null);

  // Helper function to build translations array from form data
  const buildTranslations = useCallback(() => {
    const translations: Array<{
      lang: Lang;
      title: string;
      description?: string | null;
      heroImage?: string | null;
      seoTitle?: string | null;
      seoDescription?: string | null;
      seoImage?: string | null;
      seoKeywords?: string[];
    }> = [];

    if (formData.titleHu) {
      translations.push({
        lang: "hu",
        title: formData.titleHu,
        description: formData.descriptionHu || null,
        heroImage: formData.heroImageHu || null,
        seoTitle: formData.seoTitleHu || null,
        seoDescription: formData.seoDescriptionHu || null,
        seoImage: formData.seoImageHu || null,
        seoKeywords: formData.seoKeywordsHu
          ? formData.seoKeywordsHu
              .split(",")
              .map((k) => k.trim())
              .filter(Boolean)
          : [],
      });
    }
    if (formData.titleEn) {
      translations.push({
        lang: "en",
        title: formData.titleEn,
        description: formData.descriptionEn || null,
        heroImage: formData.heroImageEn || null,
        seoTitle: formData.seoTitleEn || null,
        seoDescription: formData.seoDescriptionEn || null,
        seoImage: formData.seoImageEn || null,
        seoKeywords: formData.seoKeywordsEn
          ? formData.seoKeywordsEn
              .split(",")
              .map((k) => k.trim())
              .filter(Boolean)
          : [],
      });
    }
    if (formData.titleDe) {
      translations.push({
        lang: "de",
        title: formData.titleDe,
        description: formData.descriptionDe || null,
        heroImage: formData.heroImageDe || null,
        seoTitle: formData.seoTitleDe || null,
        seoDescription: formData.seoDescriptionDe || null,
        seoImage: formData.seoImageDe || null,
        seoKeywords: formData.seoKeywordsDe
          ? formData.seoKeywordsDe
              .split(",")
              .map((k) => k.trim())
              .filter(Boolean)
          : [],
      });
    }
    appendExtraLanguages(translations, formData, "title", [
      "description",
      "heroImage",
      "seoTitle",
      "seoDescription",
      "seoImage",
      "seoKeywords",
    ]);

    return translations;
  }, [formData]);

  useEffect(() => {
    // Update localId when urlId changes (e.g., direct navigation)
    if (urlId && urlId !== localId) {
      setLocalId(urlId);
    }
  }, [urlId, localId]);

  useEffect(() => {
    // Only load if we don't already have the collection data (avoid reload after create)
    if (!isNew && id && (!collection || collection.id !== id)) {
      loadCollection(true); // Show loading spinner
    } else {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew]);

  // Curator pages are not region-scoped — catalog is global tags (create-on-type stays global).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await getTags(undefined, 1, 500, { scope: "global" });
        if (!cancelled) {
          setTags(Array.isArray(response) ? response : response?.tags || []);
        }
      } catch (err) {
        console.error("Failed to load tags for collection form", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-switch to items tab after successful save (for new collections)
  // This is now handled directly in handleTabChange, but keeping as backup
  useEffect(() => {
    if (id && !isNew && autoSaveCompletedRef.current && collection && activeTab === "content") {
      // Collection was just created, switch to items tab
      setActiveTab("items");
      setIsAutoSaving(false);
      autoSaveCompletedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, collection, activeTab]);

  const loadCollection = async (showLoading = false) => {
    if (!id || id === "new") {
      return;
    }
    if (showLoading) {
      setIsLoading(true);
    }
    try {
      setMissing(false);
      const data = await getCollection(id);
      setCollection(data);
      // Clear pending items when collection is reloaded from server
      setPendingItems(null);

      const translationHu = data.translations.find((t) => t.lang === "hu");
      const translationEn = data.translations.find((t) => t.lang === "en");
      const translationDe = data.translations.find((t) => t.lang === "de");

      setFormData({
        slug: data.slug,
        domain: data.domain || "",
        metaPixelId: data.metaPixelId || "",
        fbAppId: data.fbAppId || "",
        fbAppSecret: data.fbAppSecret || "",
        domainEnabled: !!data.domain,
        domainLang: data.domainLang || "hu",
        faviconUrl: data.faviconUrl || "",
        isActive: data.isActive,
        isCrawlable: data.isCrawlable ?? true,
        tagIds: (data.tags || []).map((row) => row.tag.id),
        titleHu: translationHu?.title || "",
        titleEn: translationEn?.title || "",
        titleDe: translationDe?.title || "",
        descriptionHu: translationHu?.description || "",
        descriptionEn: translationEn?.description || "",
        descriptionDe: translationDe?.description || "",
        heroImageHu: translationHu?.heroImage || "",
        heroImageEn: translationEn?.heroImage || "",
        heroImageDe: translationDe?.heroImage || "",
        seoTitleHu: translationHu?.seoTitle || "",
        seoTitleEn: translationEn?.seoTitle || "",
        seoTitleDe: translationDe?.seoTitle || "",
        seoDescriptionHu: translationHu?.seoDescription || "",
        seoDescriptionEn: translationEn?.seoDescription || "",
        seoDescriptionDe: translationDe?.seoDescription || "",
        seoImageHu: translationHu?.seoImage || "",
        seoImageEn: translationEn?.seoImage || "",
        seoImageDe: translationDe?.seoImage || "",
        seoKeywordsHu: (translationHu?.seoKeywords || []).join(", "),
        seoKeywordsEn: (translationEn?.seoKeywords || []).join(", "),
        seoKeywordsDe: (translationDe?.seoKeywords || []).join(", "),
      });
    } catch (err) {
      console.error("loadCollection: error", err);
      const status = (err as { status?: number })?.status;
      if (status === 404) {
        setMissing(true);
        setCollection(null);
      } else {
        showToast(t("admin.errors.loadCollectionFailed"), "error");
      }
    } finally {
      if (showLoading) {
        setIsLoading(false);
      }
    }
  };

  const formHydrated = isNew || Boolean(collection && id && collection.id === id);
  const { saveDisabled } = useAdminFormSaveGate({
    active: formHydrated,
    mode: isNew ? "create" : "update",
    sessionKey: isNew ? "new" : formHydrated ? id || null : null,
    value: { formData, pendingItems },
    requiredValid:
      Boolean(formData.slug?.trim()) &&
      Boolean(formData.titleHu?.trim() || formData.titleEn?.trim() || formData.titleDe?.trim()) &&
      isValidMetaPixelIdInput(formData.metaPixelId) &&
      isValidFbAppIdInput(formData.fbAppId),
  });

  // Validate form - required fields: slug and at least one title
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!formData.slug || !formData.slug.trim()) {
      errors.slug = t("admin.validation.slugRequired") || "Slug is required";
    }

    if (!isValidMetaPixelIdInput(formData.metaPixelId)) {
      errors.metaPixelId = t("admin.metaPixel.invalid");
    }
    if (!isValidFbAppIdInput(formData.fbAppId)) {
      errors.fbAppId = t("admin.fbAppId.invalid");
    }

    if (!formData.titleHu?.trim() && !formData.titleEn?.trim() && !formData.titleDe?.trim()) {
      errors.titleHu =
        t("admin.validation.atLeastOneTitleRequired") ||
        "At least one title (HU, EN, or DE) is required";
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Auto-save function (used when switching to items tab)
  const handleAutoSave = async (): Promise<boolean> => {
    if (!validateForm()) {
      return false;
    }

    setIsAutoSaving(true);
    setFormErrors({});

    try {
      const translations = buildTranslations();

      if (isNew || !id) {
        const newCollection = await createCollection({
          slug: formData.slug,
          domain: formData.domainEnabled ? formData.domain || null : null,
          domainLang: formData.domainEnabled ? formData.domainLang || "hu" : null,
          faviconUrl: formData.domainEnabled ? formData.faviconUrl || null : null,
          metaPixelId: formData.metaPixelId.trim() || null,
        fbAppId: formData.fbAppId.trim() || null,
        fbAppSecret: formData.fbAppSecret.trim() || null,
          isActive: formData.isActive,
          isCrawlable: formData.isCrawlable,
          tagIds: formData.tagIds,
          translations,
        });
        // Update form data from the new collection
        const translationHu = newCollection.translations.find((t) => t.lang === "hu");
        const translationEn = newCollection.translations.find((t) => t.lang === "en");
        const translationDe = newCollection.translations.find((t) => t.lang === "de");

        setFormData({
          slug: newCollection.slug,
          domain: newCollection.domain || "",
          domainEnabled: !!newCollection.domain,
          domainLang: newCollection.domainLang || "hu",
          faviconUrl: newCollection.faviconUrl || "",
          isActive: newCollection.isActive,
          isCrawlable: newCollection.isCrawlable ?? true,
          tagIds: (newCollection.tags || []).map((row) => row.tag.id),
          titleHu: translationHu?.title || "",
          titleEn: translationEn?.title || "",
          titleDe: translationDe?.title || "",
          descriptionHu: translationHu?.description || "",
          descriptionEn: translationEn?.description || "",
          descriptionDe: translationDe?.description || "",
          heroImageHu: translationHu?.heroImage || "",
          heroImageEn: translationEn?.heroImage || "",
          heroImageDe: translationDe?.heroImage || "",
          seoTitleHu: translationHu?.seoTitle || "",
          seoTitleEn: translationEn?.seoTitle || "",
          seoTitleDe: translationDe?.seoTitle || "",
          seoDescriptionHu: translationHu?.seoDescription || "",
          seoDescriptionEn: translationEn?.seoDescription || "",
          seoDescriptionDe: translationDe?.seoDescription || "",
          seoImageHu: translationHu?.seoImage || "",
          seoImageEn: translationEn?.seoImage || "",
          seoImageDe: translationDe?.seoImage || "",
          seoKeywordsHu: (translationHu?.seoKeywords || []).join(", "),
          seoKeywordsEn: (translationEn?.seoKeywords || []).join(", "),
          seoKeywordsDe: (translationDe?.seoKeywords || []).join(", "),
        });

        showToast(t("admin.messages.collectionCreated"), "success");
        notifyEntityChanged("collections");

        // Update local ID and collection state without navigation to avoid page reload
        setLocalId(newCollection.id);
        setCollection(newCollection);

        // Mark that auto-save completed - will switch tab after state update
        autoSaveCompletedRef.current = true;
        setIsAutoSaving(false);

        // Update URL silently without navigation/reload
        const lang = (i18n.language || "hu").split("-")[0];
        window.history.replaceState({}, "", `/${lang}/admin/collections/${newCollection.id}/edit`);

        return true;
      } else if (id) {
        await updateCollection(id, {
          slug: formData.slug,
          domain: formData.domainEnabled ? formData.domain || null : null,
          domainLang: formData.domainEnabled ? formData.domainLang || "hu" : null,
          faviconUrl: formData.domainEnabled ? formData.faviconUrl || null : null,
          metaPixelId: formData.metaPixelId.trim() || null,
        fbAppId: formData.fbAppId.trim() || null,
        fbAppSecret: formData.fbAppSecret.trim() || null,
          isActive: formData.isActive,
          isCrawlable: formData.isCrawlable,
          tagIds: formData.tagIds,
          translations,
        });
        showToast(t("admin.messages.collectionUpdated"), "success");
        notifyEntityChanged("collections");
        await loadCollection();
        setIsAutoSaving(false);
        return true;
      }
      setIsAutoSaving(false);
      return false;
    } catch (err: any) {
      console.error("handleAutoSave: error creating/updating collection", err);
      const errorMessage =
        err?.response?.data?.message || err?.message || t("admin.errors.saveCollectionFailed");
      console.error("handleAutoSave: error message", errorMessage);
      showToast(errorMessage, "error");
      if (err?.response?.data?.errors) {
        console.error("handleAutoSave: validation errors", err.response.data.errors);
        setFormErrors(err.response.data.errors);
      }
      setIsAutoSaving(false);
      return false;
    }
  };

  const handleSave = async () => {
    if (!validateForm()) {
      return;
    }

    setIsSaving(true);
    setFormErrors({});

    try {
      const translations = buildTranslations();

      if (isNew) {
        const newCollection = await createCollection({
          slug: formData.slug,
          domain: formData.domainEnabled ? formData.domain || null : null,
          domainLang: formData.domainEnabled ? formData.domainLang || "hu" : null,
          faviconUrl: formData.domainEnabled ? formData.faviconUrl || null : null,
          metaPixelId: formData.metaPixelId.trim() || null,
        fbAppId: formData.fbAppId.trim() || null,
        fbAppSecret: formData.fbAppSecret.trim() || null,
          isActive: formData.isActive,
          isCrawlable: formData.isCrawlable,
          tagIds: formData.tagIds,
          translations,
        });
        showToast(t("admin.messages.collectionCreated"), "success");
        notifyEntityChanged("collections");
        // Navigate back one step in history
        navigate(-1);
      } else if (id) {
        await updateCollection(id, {
          slug: formData.slug,
          domain: formData.domainEnabled ? formData.domain || null : null,
          domainLang: formData.domainEnabled ? formData.domainLang || "hu" : null,
          faviconUrl: formData.domainEnabled ? formData.faviconUrl || null : null,
          metaPixelId: formData.metaPixelId.trim() || null,
        fbAppId: formData.fbAppId.trim() || null,
        fbAppSecret: formData.fbAppSecret.trim() || null,
          isActive: formData.isActive,
          isCrawlable: formData.isCrawlable,
          tagIds: formData.tagIds,
          translations,
        });

        // Save pending items changes if any (additions, deletions, reordering)
        if (pendingItems) {
          await saveItems();
        }

        showToast(t("admin.messages.collectionUpdated"), "success");
        notifyEntityChanged("collections");
        await loadCollection();
        // Navigate back one step in history after update
        navigate(-1);
      }
    } catch (err: any) {
      const errorMessage =
        err?.response?.data?.message || err?.message || t("admin.errors.saveCollectionFailed");
      showToast(errorMessage, "error");
      if (err?.response?.data?.errors) {
        setFormErrors(err.response.data.errors);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Handle tab change - auto-save if switching to items tab and collection is new
  const handleTabChange = async (newTab: TabId) => {
    if (newTab === "items" && (isNew || !id)) {
      // Validate and auto-save before switching to items tab
      const saved = await handleAutoSave();
      if (!saved) {
        // Don't switch tab if save failed - stay on content tab
        return;
      }
      // After successful save, switch to items tab immediately
      // The collection state is already updated in handleAutoSave
      setActiveTab(newTab);
      return;
    }
    setActiveTab(newTab);
  };

  // Add item locally (no API call, will be saved on explicit save)
  const handleAddItem = (content: ContentPick) => {
    if (!id || isNew) return;

    const currentItems = pendingItems || collection?.items || [];
    const key = `${content.kind}:${content.id}`;
    if (currentItems.some((item) => contentKey(item) === key)) {
      showToast(
        t("admin.errors.itemAlreadyInCollection") || "Ez a tartalom már a listán van",
        "error"
      );
      return;
    }

    const newItem: NonNullable<Collection["items"]>[0] = {
      id: `temp-${Date.now()}`,
      collectionId: id,
      placeId: content.kind === "place" ? content.id : null,
      eventId: content.kind === "event" ? content.id : null,
      kind: content.kind,
      order: currentItems.length,
      isHighlighted: false,
      target: {
        id: content.id,
        kind: content.kind,
        siteId: "",
        townId: null,
        translations: content.translations,
      },
      translations: [],
    };

    setPendingItems([...currentItems, newItem]);
  };

  // Delete item locally (no API call, no confirmation, will be saved on explicit save)
  const handleDeleteItem = (itemId: string) => {
    if (!id || isNew) {
      console.error("handleDeleteItem: missing id or isNew", { id, isNew });
      return;
    }

    // Get current items (use pendingItems if exists, otherwise use collection.items)
    const currentItems = pendingItems || collection?.items || [];

    // Remove the item
    const updatedItems = currentItems.filter((item) => item.id !== itemId);
    setPendingItems(updatedItems);
  };

  // Store pending item order changes locally (no API call)
  const handleReorderItems = (itemIds: string[]) => {
    if (!id || isNew) return;

    // Get current items (use pendingItems if exists, otherwise use collection.items)
    const currentItems = pendingItems || collection?.items || [];

    // Reorder items according to itemIds
    const itemsMap = new Map(currentItems.map((item) => [item.id, item]));
    const reorderedItems = itemIds
      .map((id) => itemsMap.get(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)
      .map((item, index) => ({ ...item, order: index }));

    // Update pending items with new order
    setPendingItems(reorderedItems);
  };

  // Save pending items changes (called from handleSave)
  const saveItems = async () => {
    if (!id || isNew || !pendingItems) return;

    try {
      // Prepare items for backend (only send necessary fields, not full objects)
      const itemsToSave = pendingItems.map((item) => ({
        id: item.id.startsWith("temp-") ? undefined : item.id,
        placeId: item.placeId ?? (item.kind === "place" ? item.target?.id : null),
        eventId: item.eventId ?? (item.kind === "event" ? item.target?.id : null),
        order: item.order,
        isHighlighted: item.isHighlighted,
        translations:
          item.translations?.map((t) => ({
            lang: t.lang,
            titleOverride: t.titleOverride || null,
            descriptionOverride: t.descriptionOverride || null,
            imageOverride: t.imageOverride || null,
          })) || [],
      }));

      // Send the full items array to backend
      await updateCollectionItems(id, itemsToSave);
      notifyEntityChanged("collections");
      // Clear pending changes after successful save
      setPendingItems(null);
    } catch (err: any) {
      showToast(err?.message || t("admin.errors.saveItemsFailed"), "error");
      throw err; // Re-throw to let handleSave handle the error
    }
  };

  const isSuperadmin = currentUser?.role === "superadmin";

  if (missing) {
    return (
      <div className="admin-page-content">
        <AdminPageHeader
          title={t("admin.errors.loadCollectionFailed")}
          showNewButton={false}
          backTo={`/${(i18n.language || "hu").split("-")[0]}/admin/collections`}
        />
        <p>{t("admin.errors.loadCollectionFailed")}</p>
      </div>
    );
  }

  if (!isSuperadmin) {
    return <div style={{ padding: 24 }}>{t("admin.accessDenied")}</div>;
  }

  if (isLoading) {
    return null;
  }

  const currentLang = (i18n.language || "hu").split("-")[0] as Lang;
  const currentTranslation = collection
    ? findTranslation(collection.translations, currentLang)
    : null;

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: "content", label: t("admin.collectionEdit.tabs.content") || "Tartalom" },
    { id: "items", label: t("admin.collectionEdit.tabs.items") || "Elemek" },
  ];

  // Get items for current collection (use pendingItems if exists, otherwise use collection.items)
  const items = pendingItems || collection?.items || [];
  const sortedItems = [...items].sort((a, b) => a.order - b.order);

  return (
    <>
      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
      <div className="admin-page-content">
        <AdminPageHeader
          title={
            currentTranslation?.title || collection?.slug || t("admin.collections.newCollection")
          }
          isCreatingOrEditing={true}
          onSave={handleSave}
          saveDisabled={saveDisabled}
          saveLabel={isNew ? t("common.create") : t("common.update")}
          cancelLabel={t("common.cancel")}
          backTo={`/${(i18n.language || "hu").split("-")[0]}/admin/collections`}
        />

        {/* Form container with white background and shadow */}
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
          {/* Status chips */}
          {collection && (
            <div style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  fontSize: "0.85em",
                  backgroundColor: collection.isActive ? "#d1fae5" : "#fee2e2",
                  color: collection.isActive ? "#065f46" : "#991b1b",
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  fontWeight: 500,
                }}
              >
                {collection.isActive ? t("common.active") : t("common.inactive")}
              </span>
              {collection.domain && (
                <span
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    fontSize: "0.85em",
                    backgroundColor: "#dbeafe",
                    color: "#1e40af",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    fontWeight: 500,
                  }}
                >
                  {collection.domain}
                </span>
              )}
            </div>
          )}

          {/* Tabs */}
          <div
            className="admin-form-panel"
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: 12,
              overflow: "hidden",
              background: "white",
            }}
          >
            <div
              style={{
                display: "flex",
                gap: 0,
                overflowX: "auto",
                borderBottom: "1px solid #e5e7eb",
                background: "#f9fafb",
              }}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleTabChange(tab.id);
                  }}
                  style={{
                    padding: "16px 24px",
                    border: "none",
                    borderBottom:
                      activeTab === tab.id ? "3px solid var(--admin-primary)" : "3px solid transparent",
                    background: activeTab === tab.id ? "white" : "transparent",
                    color: activeTab === tab.id ? "var(--admin-primary)" : "#6b7280",
                    fontWeight: activeTab === tab.id ? 600 : 400,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    fontSize: "clamp(14px, 3.5vw, 16px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (activeTab !== tab.id) {
                      e.currentTarget.style.background = "#f3f4f6";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (activeTab !== tab.id) {
                      e.currentTarget.style.background =
                        activeTab === tab.id ? "white" : "transparent";
                    }
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {tab.label}
                    {tab.id === "items" && isAutoSaving && (
                      <span
                        style={{
                          display: "inline-block",
                          width: 12,
                          height: 12,
                          border: "2px solid currentColor",
                          borderTopColor: "transparent",
                          borderRadius: "50%",
                          animation: "spin 0.6s linear infinite",
                        }}
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>

            {/* Tab content */}
            <div style={{ padding: "clamp(24px, 5vw, 32px)", minHeight: 400 }}>
              {activeTab === "content" && (
                <ContentTab
                  formData={formData}
                  setFormData={setFormData}
                  formErrors={formErrors}
                  tags={tags}
                  setTags={setTags}
                  t={t}
                  i18n={i18n}
                />
              )}
              {activeTab === "items" && (
                <>
                  {!id || id === "new" || isAutoSaving ? (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 48,
                        minHeight: 400,
                        gap: 16,
                      }}
                    >
                      <div
                        style={{
                          color: "#6b7280",
                          fontSize: 14,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          textAlign: "center",
                        }}
                      >
                        {isAutoSaving
                          ? t("admin.collectionEdit.savingCollection") || "Mentés..."
                          : t("admin.collectionEdit.saveCollectionFirst") ||
                            "Kérjük, először mentsd el a collection-t a Tartalom tab-on"}
                      </div>
                    </div>
                  ) : (
                    <ItemsTab
                      collection={collection}
                      collectionId={id}
                      items={sortedItems}
                      onAddItem={handleAddItem}
                      onDeleteItem={handleDeleteItem}
                      onReorderItems={handleReorderItems}
                      loadCollection={loadCollection}
                      draggedItemId={draggedItemId}
                      setDraggedItemId={setDraggedItemId}
                      dragOverItemId={dragOverItemId}
                      setDragOverItemId={setDragOverItemId}
                      currentLang={currentLang}
                      t={t}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// Content Tab Component
function ContentTab({
  formData,
  setFormData,
  formErrors,
  tags,
  setTags,
  t,
  i18n,
}: {
  formData: any;
  setFormData: (data: any) => void;
  formErrors: Record<string, string>;
  tags: Array<{
    id: string;
    siteId?: string | null;
    translations: Array<{ lang: string; name: string }>;
  }>;
  setTags: (
    tags: Array<{
      id: string;
      siteId?: string | null;
      translations: Array<{ lang: string; name: string }>;
    }>
  ) => void;
  t: any;
  i18n: any;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
      {/* Language-specific fields - Title and Description first */}
      <LanguageAwareForm>
        {(selectedLang) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Title + slug share a row */}
            <div className="admin-field-row">
              <div className="admin-field">
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 600,
                    fontSize: "clamp(14px, 3.5vw, 16px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    color:
                      readLang(formErrors, "title", selectedLang)
                        ? "#dc3545"
                        : "var(--admin-muted, #475569)",
                  }}
                >
                  {t("admin.collections.title")} ({selectedLang.toUpperCase()}) *
                </label>
                <input
                  type="text"
                  value={
                    readLang(formData, "title", selectedLang)
                  }
                  onChange={(e) => {
                    setFormData(patchLang(formData, "title", selectedLang, e.target.value));
                  }}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    border:
                      readLang(formErrors, "title", selectedLang)
                        ? "1px solid #dc3545"
                        : "1px solid #d1d5db",
                    borderRadius: 6,
                    fontSize: "clamp(14px, 3.5vw, 16px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    transition: "border-color 0.2s ease",
                    boxSizing: "border-box",
                  }}
                  onFocus={(e) => {
                    if (
                      !(
                        readLang(formErrors, "title", selectedLang)
                      )
                    ) {
                      e.currentTarget.style.borderColor = "var(--admin-primary)";
                    }
                  }}
                  onBlur={(e) => {
                    if (
                      !(
                        readLang(formErrors, "title", selectedLang)
                      )
                    ) {
                      e.currentTarget.style.borderColor = "#d1d5db";
                    }
                  }}
                />

                {(readLang(formErrors, "title", selectedLang)) && (
                  <div
                    style={{
                      color: "#dc3545",
                      fontSize: 14,
                      marginTop: 6,
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    }}
                  >
                    {readLang(formErrors, "title", selectedLang)}
                  </div>
                )}
              </div>

              <SlugInput
                value={formData.slug}
                onChange={(value) => setFormData({ ...formData, slug: value })}
                sourceName={
                  readLang(formData, "title", selectedLang)
                }
                lang={selectedLang}
                label={t("admin.collections.slug")}
                placeholder="auto-generated-from-title"
                required
                error={formErrors.slug}
              />
            </div>

            {/* Description */}
            <div>
              <label
                style={{
                  display: "block",
                  marginBottom: 8,
                  fontWeight: 600,
                  fontSize: "clamp(14px, 3.5vw, 16px)",
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "#374151",
                }}
              >
                {t("admin.collections.description")} ({selectedLang.toUpperCase()})
              </label>
              <TipTapEditorWithUpload
                value={
                  readLang(formData, "description", selectedLang)
                }
                onChange={(html) => {
                  setFormData(patchLang(formData, "description", selectedLang, html));
                }}
                aiDraft={{
                  kind: "collection",
                  field: "description",
                  lang: selectedLang,
                  name: readLang(formData, "title", selectedLang),
                }}
              />
            </div>

            <AdminImageField
              label={`${t("admin.collections.heroImage")} (${selectedLang.toUpperCase()})`}
              value={readLang(formData, "heroImage", selectedLang)}
              onChange={(url) =>
                setFormData(patchLang(formData, "heroImage", selectedLang, url))
              }
              folder="collections/hero"
              placeholder="https://example.com/image.jpg"
            />

            {/* SEO Fields */}
            <div
              style={{
                marginTop: 24,
                padding: 20,
                background: "#f9fafb",
                borderRadius: 12,
                border: "1px solid #e5e7eb",
              }}
            >
              <h4
                style={{
                  marginBottom: 20,
                  fontSize: "clamp(16px, 3.5vw, 18px)",
                  fontWeight: 600,
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "#374151",
                }}
              >
                SEO ({selectedLang.toUpperCase()})
              </h4>

              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: 8,
                      fontWeight: 600,
                      fontSize: "clamp(14px, 3.5vw, 16px)",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      color: "#374151",
                    }}
                  >
                    {t("admin.collections.seoTitle")}
                  </label>
                  <input
                    type="text"
                    value={
                      readLang(formData, "seoTitle", selectedLang)
                    }
                    onChange={(e) => {
                      setFormData(patchLang(formData, "seoTitle", selectedLang, e.target.value));
                    }}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      border: "1px solid #d1d5db",
                      borderRadius: 6,
                      fontSize: "clamp(14px, 3.5vw, 16px)",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      transition: "border-color 0.2s ease",
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "var(--admin-primary)";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "#d1d5db";
                    }}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: 8,
                      fontWeight: 600,
                      fontSize: "clamp(14px, 3.5vw, 16px)",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      color: "#374151",
                    }}
                  >
                    {t("admin.collections.seoDescription")}
                  </label>
                  <textarea
                    value={
                      readLang(formData, "seoDescription", selectedLang)
                    }
                    onChange={(e) => {
                      setFormData(patchLang(formData, "seoDescription", selectedLang, e.target.value));
                    }}
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      border: "1px solid #d1d5db",
                      borderRadius: 6,
                      fontSize: "clamp(14px, 3.5vw, 16px)",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      resize: "vertical",
                      transition: "border-color 0.2s ease",
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "var(--admin-primary)";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "#d1d5db";
                    }}
                  />
                </div>

                <AdminImageField
                  label={t("admin.collections.seoImage")}
                  value={readLang(formData, "seoImage", selectedLang)}
                  onChange={(url) =>
                    setFormData(patchLang(formData, "seoImage", selectedLang, url))
                  }
                  folder="collections/seo"
                  placeholder="https://example.com/seo-image.jpg"
                />

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: 8,
                      fontWeight: 600,
                      fontSize: "clamp(14px, 3.5vw, 16px)",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      color: "#374151",
                    }}
                  >
                    {t("admin.collections.seoKeywords")}
                  </label>
                  <KeywordTags
                    value={parseKeywordList(readLang(formData, "seoKeywords", selectedLang))}
                    onChange={(keywords) =>
                      setFormData(patchLang(formData, "seoKeywords", selectedLang, keywords.join(", ")))
                    }
                    placeholder={t("admin.collections.seoKeywordsPlaceholder")}
                  />
                  <MetaPixelField
                    value={formData.metaPixelId}
                    onChange={(metaPixelId) => setFormData({ ...formData, metaPixelId })}
                    error={formErrors.metaPixelId}
                  />
                    <FbAppIdField
                      value={formData.fbAppId}
                      onChange={(fbAppId) => setFormData({ ...formData, fbAppId })}
                      error={formErrors.fbAppId}
                    />
                    <FbAppSecretField
                      value={formData.fbAppSecret}
                      onChange={(fbAppSecret) => setFormData({ ...formData, fbAppSecret })}
                    />
                </div>
              </div>
            </div>
          </div>
        )}
      </LanguageAwareForm>

      {/* Non-language-specific fields - after Title, Slug, Description */}
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <DomainInput
            value={formData.domain}
            onChange={(value) => setFormData({ ...formData, domain: value })}
            checked={formData.domainEnabled}
            onCheckedChange={(checked) => setFormData({ ...formData, domainEnabled: checked })}
            lang={formData.domainLang}
            onLangChange={(domainLang) => setFormData({ ...formData, domainLang })}
            faviconUrl={formData.faviconUrl}
            onFaviconChange={(faviconUrl) => setFormData({ ...formData, faviconUrl })}
            label={t("admin.collections.domain")}
          />
        </div>

        <div>
          <TagAutocomplete
            tags={tags}
            selectedTagIds={formData.tagIds || []}
            onChange={(tagIds) => setFormData({ ...formData, tagIds })}
            onTagsChange={setTags}
            createScopeSiteId={null}
          />
        </div>

        <div className="admin-form-meta">
          <AdminActiveToggle
            checked={formData.isActive}
            onChange={(isActive) => setFormData({ ...formData, isActive })}
            label={t("admin.collections.active")}
          />
          <CrawlableToggle
            checked={formData.isCrawlable}
            onChange={(isCrawlable) => setFormData({ ...formData, isCrawlable })}
          />
        </div>
      </div>
    </div>
  );
}

// Items Tab Component
function ItemsTab({
  collection,
  collectionId,
  items,
  onAddItem,
  onDeleteItem,
  onReorderItems,
  draggedItemId,
  setDraggedItemId,
  dragOverItemId,
  setDragOverItemId,
  currentLang,
  t,
  loadCollection,
}: {
  collection: Collection | null;
  collectionId: string | undefined;
  items: Collection["items"];
  onAddItem: (content: ContentPick) => void;
  onDeleteItem: (itemId: string) => void;
  onReorderItems: (itemIds: string[]) => void;
  draggedItemId: string | null;
  setDraggedItemId: (id: string | null) => void;
  dragOverItemId: string | null;
  setDragOverItemId: (id: string | null) => void;
  currentLang: Lang;
  t: any;
  loadCollection?: (showLoading?: boolean) => Promise<void>;
}) {
  const isMobile = useIsMobileAdmin();
  const [draggedContentKey, setDraggedContentKey] = useState<string | null>(null);
  const [dragOverCollectionPanel, setDragOverCollectionPanel] = useState<boolean>(false);
  const [dragOverCollectionItemId, setDragOverCollectionItemId] = useState<string | null>(null);
  const [regions, setRegions] = useState<
    Array<{ id: string; translations: Array<{ lang: string; name: string }> }>
  >([]);
  const [regionId, setRegionId] = useState("");
  const [townId, setTownId] = useState("");
  const [towns, setTowns] = useState<
    Array<{ id: string; translations: Array<{ lang: string; name: string }> }>
  >([]);
  const [catalog, setCatalog] = useState<ContentPick[]>([]);
  const [contentQuery, setContentQuery] = useState("");
  // Use local state that syncs with items prop to ensure updates are reflected immediately
  // Initialize with sorted items to ensure consistent order
  const [currentItems, setCurrentItems] = useState(() => {
    const sorted = [...items].sort((a, b) => a.order - b.order);
    return sorted;
  });
  // Track if user has made local reordering changes
  const hasLocalReorderingRef = useRef(false);

  // Use collectionId prop or fallback to collection?.id
  const effectiveCollectionId = collectionId || collection?.id;

  // Create a stable reference for items IDs to use in dependency array
  // Use a more stable comparison: include both IDs and order to detect actual changes
  const itemsIds = useMemo(() => {
    const sorted = [...items].sort((a, b) => a.order - b.order);
    return sorted.map((i) => `${i.id}:${i.order}`).join(",");
  }, [items]);

  // Use ref to track previous itemsIds to avoid infinite loops
  const prevItemsIdsRef = useRef<string>("");

  // Sync local state with items prop whenever it changes from server
  // But don't override if user has made local reordering changes (those will be saved on explicit save)
  useEffect(() => {
    // Sort items to ensure consistent order
    const sorted = [...items].sort((a, b) => a.order - b.order);
    const sortedIds = sorted.map((i) => i.id).join(",");

    // Only sync if the items actually changed from the server AND user hasn't made local changes
    if (sortedIds !== prevItemsIdsRef.current && !hasLocalReorderingRef.current) {
      setCurrentItems(sorted);
      prevItemsIdsRef.current = sortedIds;

      // If server order matches our local order, it means changes were saved - reset the flag
      const currentItemsIds = currentItems.map((i) => i.id).join(",");
      if (sortedIds === currentItemsIds) {
        hasLocalReorderingRef.current = false;
      }
    } else if (sortedIds !== prevItemsIdsRef.current && hasLocalReorderingRef.current) {
      // Server data changed but we have local changes - update prevItemsIdsRef to avoid re-syncing
      prevItemsIdsRef.current = sortedIds;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsIds]);

  useEffect(() => {
    let cancelled = false;
    getSites()
      .then((data) => {
        if (!cancelled) {
          setRegions(
            data
              .filter((site) => site.isActive)
              .map((site) => ({ id: site.id, translations: site.translations }))
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getCollectionPicker(regionId || undefined, townId || undefined)
      .then((data) => {
        if (cancelled) return;
        setTowns(data.towns);
        setCatalog(data.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [regionId, townId]);

  const taken = new Set(currentItems.map((item) => contentKey(item)));
  const visibleContent = catalog
    .filter((row) => !taken.has(`${row.kind}:${row.id}`))
    .filter((row) => {
      const query = contentQuery.trim().toLowerCase();
      if (!query) return true;
      const name =
        row.translations.find((tr) => tr.lang === currentLang)?.name ||
        row.translations[0]?.name ||
        "";
      return name.toLowerCase().includes(query);
    })
    .sort((a, b) => {
      const aName = a.translations.find((tr) => tr.lang === currentLang)?.name || "";
      const bName = b.translations.find((tr) => tr.lang === currentLang)?.name || "";
      return aName.localeCompare(bName, currentLang);
    });

  const regionOptions = [
    { value: "", label: t("admin.collectionEdit.allRegions") || "Minden régió" },
    ...regions.map((region) => ({
      value: region.id,
      label: region.translations.find((tr) => tr.lang === currentLang)?.name || region.id,
    })),
  ];
  const townOptions = [
    { value: "", label: t("admin.collectionEdit.allTowns") || "Minden település" },
    ...towns.map((town) => ({
      value: town.id,
      label: town.translations.find((tr) => tr.lang === currentLang)?.name || town.id,
    })),
  ];

  // Handle drag start for collection items (reordering within collection)
  const handleCollectionItemDragStart = (e: React.DragEvent, itemId: string) => {
    setDraggedItemId(itemId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", itemId);
    e.dataTransfer.setData("application/collection-item", "true");
  };

  // Handle drag start for available sites (adding to collection)
  const handleContentDragStart = (e: React.DragEvent, row: ContentPick) => {
    const key = `${row.kind}:${row.id}`;
    setDraggedContentKey(key);
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", key);
    // Also set custom type for identification
    try {
      e.dataTransfer.setData("application/available-site", "true");
    } catch (err) {
      // Some browsers may not support custom MIME types
      console.warn("Could not set custom MIME type:", err);
    }
  };

  // Handle drag over for collection items (reordering)
  const handleCollectionItemDragOver = (e: React.DragEvent, itemId: string) => {
    if (!draggedContentKey) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (draggedItemId && draggedItemId !== itemId) {
        setDragOverItemId(itemId);
      }
    }
  };

  // Handle drag over for collection panel (adding new site)
  const handleCollectionPanelDragOver = (e: React.DragEvent) => {
    // Check if collection ID is available first
    if (!effectiveCollectionId || effectiveCollectionId === "new") {
      // Don't prevent default if we can't drop - this allows browser to show "not allowed" cursor
      e.dataTransfer.dropEffect = "none";
      setDragOverCollectionPanel(false);
      return;
    }

    // Always prevent default to allow drop (we'll check collection ID in drop handler)
    e.preventDefault();
    e.stopPropagation();

    // Check if dragging a site (from state or dataTransfer types)
    const hasDraggedContent =
      draggedContentKey ||
      e.dataTransfer.types.includes("application/available-site") ||
      e.dataTransfer.types.includes("text/plain");
    if (hasDraggedContent) {
      e.dataTransfer.dropEffect = "copy";
      setDragOverCollectionPanel(true);
    } else if (draggedItemId) {
      e.dataTransfer.dropEffect = "move";
      setDragOverCollectionPanel(true);
    } else {
      // Default: allow copy (for sites)
      e.dataTransfer.dropEffect = "copy";
      setDragOverCollectionPanel(true);
    }
  };

  // Handle drag leave for collection panel
  const handleCollectionPanelDragLeave = (e: React.DragEvent) => {
    // Only clear if we're actually leaving the panel (not just moving to a child)
    const relatedTarget = e.relatedTarget as HTMLElement;
    if (!relatedTarget || !e.currentTarget.contains(relatedTarget)) {
      setDragOverCollectionPanel(false);
    }
  };

  // Handle drop on collection panel (add new site or reorder)
  const handleCollectionPanelDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Capture the dragged IDs immediately before any async operations
    const currentDraggedKey = draggedContentKey;
    const currentDraggedItemId = draggedItemId;

    // Use effectiveCollectionId (collectionId prop or collection?.id)
    const effectiveCollectionId = collectionId || collection?.id;
    // Ensure collection ID is available (not "new" and not undefined)
    if (!effectiveCollectionId || effectiveCollectionId === "new") {
      console.error("Cannot add item: collection ID not available", {
        collectionId,
        effectiveCollectionId,
        collectionIdFromProp: collectionId,
        collectionIdFromCollection: collection?.id,
        hasCollection: !!collection,
      });
      e.dataTransfer.dropEffect = "none";
      // The onAddItem will handle showing the error toast
      return;
    }

    // Ensure collection is loaded before proceeding
    if (!collection && loadCollection && effectiveCollectionId) {
      try {
        await loadCollection(false);
        // Wait for state to update - need to wait longer for React to re-render
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (err) {
        console.error("Failed to load collection:", err);
        e.dataTransfer.dropEffect = "none";
        return;
      }
    }

    // Try multiple ways to get the site ID
    const keyFromTransfer = e.dataTransfer.getData("text/plain");
    const contentKeyToAdd = currentDraggedKey || keyFromTransfer;
    const picked = catalog.find((row) => `${row.kind}:${row.id}` === contentKeyToAdd);
    const isContent =
      !!picked &&
      (currentDraggedKey || e.dataTransfer.types.includes("application/available-site"));
    if (picked && isContent) {
      try {
        onAddItem(picked);
        e.dataTransfer.dropEffect = "copy";
      } catch (err) {
        console.error("Failed to add item:", err);
        e.dataTransfer.dropEffect = "none";
      }
    } else if (currentDraggedItemId) {
      // Reordering within collection - drop at end
      const itemIds = currentItems.map((item) => item.id);
      const draggedIndex = itemIds.indexOf(currentDraggedItemId);
      if (draggedIndex !== -1) {
        const newItemIds = [...itemIds];
        newItemIds.splice(draggedIndex, 1);
        newItemIds.push(currentDraggedItemId);
        try {
          await onReorderItems(newItemIds);
          e.dataTransfer.dropEffect = "move";
        } catch (err) {
          console.error("Failed to reorder items:", err);
          e.dataTransfer.dropEffect = "none";
        }
      }
    } else {
      e.dataTransfer.dropEffect = "none";
    }

    setTimeout(() => {
      setDraggedContentKey(null);
      setDraggedItemId(null);
      setDragOverCollectionPanel(false);
      setDragOverItemId(null);
    }, 10);
  };

  // Handle drop on collection item (reordering only - site drops go to panel)
  const handleCollectionItemDrop = async (e: React.DragEvent, itemId: string) => {
    e.preventDefault();
    e.stopPropagation();

    // Only handle reordering collection items, not site drops
    if (draggedItemId && draggedItemId !== itemId) {
      // Reordering within collection
      const itemIds = currentItems.map((item) => item.id);
      const draggedIndex = itemIds.indexOf(draggedItemId);
      const dropIndex = itemIds.indexOf(itemId);

      if (draggedIndex !== -1 && dropIndex !== -1) {
        const newItemIds = [...itemIds];
        newItemIds.splice(draggedIndex, 1);
        newItemIds.splice(dropIndex, 0, draggedItemId);

        // Update local state immediately for instant UI feedback
        const itemsMap = new Map(currentItems.map((item) => [item.id, item]));
        const reorderedItems = newItemIds
          .map((id) => itemsMap.get(id))
          .filter((item): item is NonNullable<typeof item> => item !== undefined);

        // Mark that user has made local reordering changes BEFORE updating state
        // This prevents the sync effect from overriding our changes
        hasLocalReorderingRef.current = true;

        // Update local state immediately for instant UI feedback
        setCurrentItems(reorderedItems);

        // Notify parent about the change (no API call, just store for later save)
        onReorderItems(newItemIds);
      }
    }

    setDraggedContentKey(null);
    setDraggedItemId(null);
    setDragOverCollectionPanel(false);
    setDragOverItemId(null);
    setDragOverCollectionItemId(null);
  };

  // Handle drag leave for collection items
  const handleCollectionItemDragLeave = () => {
    setDragOverItemId(null);
    setDragOverCollectionItemId(null);
  };

  // Handle drag end
  const handleDragEnd = (e: React.DragEvent) => {
    // Only clear state if drop was not successful (dropEffect is 'none')
    // If drop was successful, the drop handler will clear the state
    if (e.dataTransfer.dropEffect === "none") {
      setDraggedContentKey(null);
      setDraggedItemId(null);
      setDragOverCollectionPanel(false);
      setDragOverItemId(null);
      setDragOverCollectionItemId(null);
    } else {
      setTimeout(() => {
        setDraggedContentKey(null);
        setDraggedItemId(null);
        setDragOverCollectionPanel(false);
        setDragOverItemId(null);
        setDragOverCollectionItemId(null);
      }, 50);
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: ADMIN_RESPONSIVE_2COL,
        gap: isMobile ? 16 : 24,
        minHeight: isMobile ? undefined : 600,
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
      }}
    >
      {/* Left Panel: Available Sites */}
      <div
        style={{
          background: "white",
          borderRadius: 12,
          border: "1px solid #e5e7eb",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          maxWidth: "100%",
        }}
      >
        <div
          style={{
            padding: 16,
            background: "#f9fafb",
            borderBottom: "1px solid #e5e7eb",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <h3
            style={{
              fontSize: "1.1em",
              fontWeight: 600,
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              color: "#111827",
              margin: 0,
            }}
          >
            {t("admin.collectionEdit.availableContent") || "Felvitt tartalom"} (
            {visibleContent.length})
          </h3>
        </div>

        <div style={{ padding: 16, borderBottom: "1px solid #e5e7eb", display: "grid", gap: 12 }}>
          <AdminAutocomplete
            value={regionId}
            options={regionOptions}
            onChange={(value) => {
              setRegionId(value);
              setTownId("");
            }}
            placeholder={t("admin.collectionEdit.allRegions") || "Minden régió"}
          />
          <AdminAutocomplete
            value={townId}
            options={townOptions}
            onChange={setTownId}
            placeholder={t("admin.collectionEdit.allTowns") || "Minden település"}
          />
          <input
            type="text"
            placeholder={t("admin.collectionEdit.searchContent") || "Keresés név szerint"}
            value={contentQuery}
            onChange={(e) => setContentQuery(e.target.value)}
          />
        </div>

        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: 8,
          }}
        >
          {visibleContent.length === 0 ? (
            <div
              style={{
                padding: 48,
                textAlign: "center",
                color: "#6b7280",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {contentQuery
                ? t("admin.collectionEdit.noSitesFound") || "Nincs találat"
                : t("admin.collectionEdit.noContent") || "Nincs megjeleníthető tartalom"}
            </div>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              <thead>
                <tr style={{ background: "#f9fafb" }}>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      width: 40,
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  ></th>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  >
                    {t("common.name")}
                  </th>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  >
                    {t("admin.collectionEdit.contentKind") || "Típus"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleContent.map((row) => {
                  const name =
                    row.translations.find((tr) => tr.lang === currentLang)?.name ||
                    row.translations[0]?.name ||
                    row.id;
                  const isDragging = draggedContentKey === `${row.kind}:${row.id}`;

                  return (
                    <tr
                      key={`${row.kind}:${row.id}`}
                      draggable
                      onDragStart={(e) => handleContentDragStart(e, row)}
                      onDragEnd={handleDragEnd}
                      style={{
                        background: isDragging ? "#f3f4f6" : "white",
                        opacity: isDragging ? 0.5 : 1,
                        cursor: "grab",
                        transition: "background 0.2s ease",
                        borderBottom: "1px solid #e5e7eb",
                      }}
                      onMouseEnter={(e) => {
                        if (!isDragging) {
                          e.currentTarget.style.background = "#f9fafb";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isDragging) {
                          e.currentTarget.style.background = "white";
                        }
                      }}
                    >
                      <td style={{ padding: 12, color: "#9ca3af", fontSize: 18 }}>⋮⋮</td>
                      <td style={{ padding: 12 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            fontSize: "clamp(14px, 3.5vw, 16px)",
                            color: "#111827",
                          }}
                        >
                          {name}
                        </div>
                      </td>
                      <td style={{ padding: 12 }}>
                        <div style={{ fontSize: "clamp(13px, 3vw, 14px)", color: "#6b7280" }}>
                          {row.kind === "event"
                            ? t("admin.collectionEdit.kindEvent") || "Esemény"
                            : t("admin.collectionEdit.kindPlace") || "Hely"}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div
          style={{
            padding: 12,
            background: "#f9fafb",
            borderTop: "1px solid #e5e7eb",
            fontSize: 12,
            color: "#6b7280",
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            textAlign: "center",
          }}
        >
          {t("admin.collectionEdit.dragToAdd") || "Húzd a tartalmat a jobb oldalra a hozzáadáshoz"}
        </div>
      </div>

      {/* Right Panel: Collection Items */}
      <div
        style={{
          background: dragOverCollectionPanel ? "var(--admin-primary-border)" : "white",
          borderRadius: 12,
          border: dragOverCollectionPanel ? "2px dashed var(--admin-primary)" : "1px solid #e5e7eb",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          transition: "all 0.2s ease",
          position: "relative",
        }}
        onDragOver={(e) => {
          // Always handle drag over on the panel itself
          handleCollectionPanelDragOver(e);
        }}
        onDragLeave={(e) => handleCollectionPanelDragLeave(e)}
        onDrop={(e) => {
          // Always handle drop on the panel itself
          handleCollectionPanelDrop(e);
        }}
      >
        <div
          style={{
            padding: 16,
            background: "#f9fafb",
            borderBottom: "1px solid #e5e7eb",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h3
            style={{
              fontSize: "1.1em",
              fontWeight: 600,
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              color: "#111827",
              margin: 0,
            }}
          >
            {t("admin.collectionEdit.items")} ({currentItems.length})
          </h3>
          {currentItems.length > 0 && (
            <div
              style={{
                fontSize: 12,
                color: "#6b7280",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.dragToReorder") || "Húzd az elemeket a rendezéshez"}
            </div>
          )}
        </div>

        {currentItems.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 48,
              textAlign: "center",
              color: "#6b7280",
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
          >
            <div>
              <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.3 }}>📋</div>
              <div>{t("admin.collectionEdit.noItems")}</div>
              <div style={{ fontSize: 12, marginTop: 8, color: "#9ca3af" }}>
                {t("admin.collectionEdit.dragSitesHere") || "Húzd ide a tartalmat a bal oldalról"}
              </div>
            </div>
          </div>
        ) : (
          <div
            style={{ flex: 1, overflowY: "auto" }}
            onDragOver={(e) => {
              // Allow site drops on the table container too
              const hasDraggedContent =
                draggedContentKey ||
                e.dataTransfer.types.includes("application/available-site") ||
                e.dataTransfer.types.includes("text/plain");
              if (hasDraggedContent) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "copy";
                setDragOverCollectionPanel(true);
              } else if (draggedItemId) {
                // Allow collection item reordering
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "move";
                setDragOverCollectionPanel(true);
              }
            }}
            onDrop={(e) => {
              // Handle drop on table container - bubble up to panel
              e.preventDefault();
              e.stopPropagation();
              // Call the panel drop handler directly
              handleCollectionPanelDrop(e);
            }}
          >
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              <thead>
                <tr style={{ background: "#f9fafb" }}>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      width: 40,
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  ></th>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  >
                    {t("common.name")}
                  </th>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "left",
                      borderBottom: "2px solid #e5e7eb",
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  >
                    {t("admin.collectionEdit.contentKind") || "Típus"}
                  </th>
                  <th
                    style={{
                      padding: 12,
                      textAlign: "right",
                      borderBottom: "2px solid #e5e7eb",
                      width: "1%",
                      whiteSpace: "nowrap",
                      fontSize: "clamp(12px, 3vw, 14px)",
                      fontWeight: 600,
                      color: "#374151",
                    }}
                  >
                    {t("admin.table.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {currentItems.map((item) => {
                  const targetTranslation = item.target?.translations.find(
                    (tr) => tr.lang === currentLang
                  );
                  const itemTranslation = item.translations.find((tr) => tr.lang === currentLang);
                  const title =
                    itemTranslation?.titleOverride ||
                    targetTranslation?.name ||
                    item.target?.translations[0]?.name ||
                    item.id;
                  const kindLabel =
                    (item.kind || item.target?.kind) === "event"
                      ? t("admin.collectionEdit.kindEvent") || "Esemény"
                      : t("admin.collectionEdit.kindPlace") || "Hely";
                  const isDragging = draggedItemId === item.id;
                  const isDragOver =
                    dragOverItemId === item.id || dragOverCollectionItemId === item.id;

                  return (
                    <tr
                      key={item.id}
                      draggable
                      onDragStart={(e) => handleCollectionItemDragStart(e, item.id)}
                      onDragOver={(e) => {
                        // If dragging a site, allow it to pass through to the panel (don't handle here)
                        if (
                          draggedContentKey ||
                          e.dataTransfer.types.includes("application/available-site")
                        ) {
                          return;
                        }
                        if (!draggedContentKey) {
                          e.preventDefault();
                          e.stopPropagation();
                          handleCollectionItemDragOver(e, item.id);
                        }
                      }}
                      onDragLeave={handleCollectionItemDragLeave}
                      onDrop={(e) => {
                        // If dragging a site, don't handle here - let it bubble to panel
                        if (
                          draggedContentKey ||
                          e.dataTransfer.types.includes("application/available-site")
                        ) {
                          return;
                        }
                        // Handle drop - use state directly
                        e.preventDefault();
                        e.stopPropagation();
                        if (draggedItemId) {
                          // Reordering collection item
                          handleCollectionItemDrop(e, item.id);
                        }
                      }}
                      onDragEnd={handleDragEnd}
                      style={{
                        background: isDragging ? "#f3f4f6" : isDragOver ? "var(--admin-primary-border)" : "white",
                        opacity: isDragging ? 0.5 : 1,
                        cursor: "move",
                        transition: "background 0.2s ease",
                        borderBottom: "1px solid #e5e7eb",
                      }}
                      onMouseEnter={(e) => {
                        if (!isDragging && !isDragOver) {
                          e.currentTarget.style.background = "#f9fafb";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isDragging && !isDragOver) {
                          e.currentTarget.style.background = "white";
                        }
                      }}
                    >
                      <td style={{ padding: 12, color: "#9ca3af", fontSize: 18 }}>⋮⋮</td>
                      <td style={{ padding: 12 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            fontSize: "clamp(14px, 3.5vw, 16px)",
                            color: "#111827",
                            marginBottom: 4,
                          }}
                        >
                          {title}
                        </div>
                      </td>
                      <td style={{ padding: 12 }}>
                        <div style={{ fontSize: "clamp(13px, 3vw, 14px)", color: "#6b7280" }}>
                          {kindLabel}
                        </div>
                      </td>
                      <td style={{ padding: 12, textAlign: "right" }}>
                        <button
                          onClick={() => onDeleteItem(item.id)}
                          style={{
                            padding: "6px 12px",
                            border: "1px solid #fee2e2",
                            borderRadius: 6,
                            background: "#fee2e2",
                            color: "#991b1b",
                            cursor: "pointer",
                            fontSize: "clamp(12px, 3vw, 14px)",
                            fontWeight: 500,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                            transition: "all 0.2s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "#fecaca";
                            e.currentTarget.style.borderColor = "#fca5a5";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "#fee2e2";
                            e.currentTarget.style.borderColor = "#fee2e2";
                          }}
                        >
                          {t("common.delete")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
