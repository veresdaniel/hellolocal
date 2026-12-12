import { AdminAutocomplete } from "../../components/AdminAutocomplete";
import { useState, useEffect, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useAdminSite } from "../../contexts/useAdminSite";
import { useToast } from "../../contexts/ToastContext";
import { usePageTitle } from "../../hooks/usePageTitle";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { AdminImageField } from "../../components/AdminImageField";
import {
  getPlace,
  getPlacePriceList,
  getPlatformCurrencies,
  updatePlacePriceList,
  type PriceListBlock,
  type PlatformCurrency,
} from "../../api/admin.api";
import { TipTapEditorWithUpload } from "../../components/TipTapEditorWithUpload";
import { formatMoney } from "../../utils/formatMoney";
import { usePlatformSettings } from "../../app/site/usePlatformSettings";
import type { Lang } from "../../types/enums";
import { useSiteContext } from "../../app/site/useSiteContext";
import { intlLocaleForLang } from "../../utils/intlLocale";
import { useContentLanguages } from "../../hooks/useContentLanguages";
import { languageLabel } from "../../utils/langFields";

type PriceListItem = {
  label: string;
  price: number | null;
  note?: string;
  imageUrl?: string | null;
};

export function PlacePriceListPage() {
  const { t, i18n } = useTranslation();
  const { placeId } = useParams<{ placeId: string }>();
  const navigate = useNavigate();
  const { selectedSiteId } = useAdminSite();
  const { showToast } = useToast();
  const { lang } = useSiteContext();
  usePageTitle("admin.priceList");

  const contentLanguages = useContentLanguages();
  const [editLang, setEditLang] = useState<Lang>((lang || "hu").split("-")[0] as Lang);

  useEffect(() => {
    if (!contentLanguages.length) return;
    if (!contentLanguages.includes(editLang)) {
      setEditLang(contentLanguages[0] as Lang);
    }
  }, [contentLanguages, editLang]);
  const [blocks, setBlocks] = useState<PriceListBlock[]>([]);
  const [currency, setCurrency] = useState<string>("HUF");
  const [note, setNote] = useState<string>("");
  const [isActive, setIsActive] = useState(true);
  const [isEnabled, setIsEnabled] = useState(true);
  const [requireAuth, setRequireAuth] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const pendingLangSwitch = useRef<Lang | null>(null);

  const { data: platformSettings } = usePlatformSettings({
    lang: lang || "hu",
    siteKey: "",
  });

  const { data: platformCurrencies = [] } = useQuery({
    queryKey: ["platformCurrencies"],
    queryFn: getPlatformCurrencies,
  });

  const { data: place, isLoading: isLoadingPlace } = useQuery({
    queryKey: ["place", placeId, selectedSiteId],
    queryFn: () => {
      if (!placeId) throw new Error("Missing placeId");
      return getPlace(placeId, selectedSiteId);
    },
    enabled: !!placeId,
  });

  const {
    data: priceList,
    isLoading: isLoadingPriceList,
    refetch,
    error: priceListError,
  } = useQuery({
    queryKey: ["priceList", placeId, selectedSiteId, editLang],
    queryFn: () => {
      if (!placeId || !selectedSiteId) throw new Error("Missing placeId or siteId");
      return getPlacePriceList(placeId, selectedSiteId, editLang);
    },
    enabled: !!placeId && !!selectedSiteId && !!editLang,
    retry: false,
  });

  useEffect(() => {
    if (priceList) {
      setBlocks(priceList.blocks || []);
      setCurrency(priceList.currency || "HUF");
      setNote(priceList.note || "");
      setIsActive(priceList.isActive ?? true);
      setIsEnabled(priceList.isEnabled ?? true);
      setRequireAuth(priceList.requireAuth ?? false);
      setHasUnsavedChanges(false);
    } else if (!isLoadingPriceList && !priceListError) {
      setBlocks([]);
      setCurrency("HUF");
      setNote("");
      setIsActive(true);
      setIsEnabled(true);
      setRequireAuth(false);
      setHasUnsavedChanges(false);
    }
  }, [priceList, isLoadingPriceList, priceListError, editLang]);

  const handleSave = async () => {
    if (!placeId || !selectedSiteId) return;

    setIsSaving(true);
    try {
      await updatePlacePriceList(
        placeId,
        {
          lang: editLang,
          blocks,
          currency,
          note: note || null,
          isActive,
          isEnabled,
          requireAuth,
        },
        selectedSiteId
      );
      setHasUnsavedChanges(false);
      showToast(t("admin.messages.priceListUpdated"), "success");
      await refetch();
      if (pendingLangSwitch.current) {
        const next = pendingLangSwitch.current;
        pendingLangSwitch.current = null;
        setEditLang(next);
      }
    } catch (err: any) {
      let errorMessage =
        err?.response?.data?.message || err?.message || t("admin.errors.updatePriceListFailed");
      if (
        errorMessage === "You do not have access to this place" ||
        errorMessage.includes("do not have access to this place")
      ) {
        errorMessage = t("admin.errors.noAccessToPlace");
      }
      showToast(errorMessage, "error");
    } finally {
      setIsSaving(false);
    }
  };

  const requestLangChange = (next: Lang) => {
    if (next === editLang) return;
    if (hasUnsavedChanges) {
      const saveFirst = window.confirm(t("admin.priceListUnsavedSwitch", {
        defaultValue: "Mentetlen változások vannak. Mented mielőtt nyelvet váltasz?",
      }));
      if (saveFirst) {
        pendingLangSwitch.current = next;
        void handleSave();
        return;
      }
      const discard = window.confirm(t("admin.priceListDiscardSwitch", {
        defaultValue: "Elveted a változásokat és váltasz nyelvet?",
      }));
      if (!discard) return;
    }
    setEditLang(next);
  };

  const handleAddBlock = () => {
    setBlocks([...blocks, { title: "", items: [] }]);
    setHasUnsavedChanges(true);
  };

  const handleRemoveBlock = (index: number) => {
    if (confirm(t("admin.confirmations.deleteBlock"))) {
      setBlocks(blocks.filter((_, i) => i !== index));
      setHasUnsavedChanges(true);
    }
  };

  const handleUpdateBlock = (index: number, block: PriceListBlock) => {
    const newBlocks = [...blocks];
    newBlocks[index] = block;
    setBlocks(newBlocks);
    setHasUnsavedChanges(true);
  };

  const handleAddItem = (blockIndex: number) => {
    const newBlocks = [...blocks];
    newBlocks[blockIndex].items.push({ label: "", price: null, imageUrl: "" });
    setBlocks(newBlocks);
    setHasUnsavedChanges(true);
  };

  const handleRemoveItem = (blockIndex: number, itemIndex: number) => {
    const newBlocks = [...blocks];
    newBlocks[blockIndex].items = newBlocks[blockIndex].items.filter((_, i) => i !== itemIndex);
    setBlocks(newBlocks);
    setHasUnsavedChanges(true);
  };

  const handleUpdateItem = (blockIndex: number, itemIndex: number, item: PriceListItem) => {
    const newBlocks = [...blocks];
    newBlocks[blockIndex].items[itemIndex] = item;
    setBlocks(newBlocks);
    setHasUnsavedChanges(true);
  };

  const getPlaceName = () => {
    if (!place) return "";
    const currentLang = (editLang || lang || "hu").split("-")[0] as Lang;
    const translation =
      place.translations?.find((row) => row.lang === currentLang) ||
      place.translations?.find((row) => row.lang === "hu");
    return translation?.name || "-";
  };

  const platformLocale =
    (platformSettings as any)?.platform?.locale || intlLocaleForLang(i18n.language);
  const platformCurrency = (platformSettings as any)?.platform?.currency || "HUF";

  const currencyOptions = useMemo((): PlatformCurrency[] => {
    const list = [...platformCurrencies];
    const current = (currency || "").trim();
    if (current && !list.some((c) => c.code === current)) {
      list.unshift({
        code: current,
        name: current,
        plural: current,
        symbol: null,
      });
    }
    return list;
  }, [platformCurrencies, currency]);

  if (isLoadingPlace || (isLoadingPriceList && !hasUnsavedChanges)) {
    return null;
  }

  if (!place) {
    return (
      <div className="admin-page-content">
        <div style={{ textAlign: "center", padding: 48 }}>
          <h2 style={{ color: "#dc3545", marginBottom: 16 }}>{t("error.notFound")}</h2>
          <p>{t("admin.errors.placeNotFound")}</p>
        </div>
      </div>
    );
  }

  if (priceListError) {
    console.warn("[PlacePriceListPage] Error loading price list:", priceListError);
  }

  if (!selectedSiteId) {
    return (
      <div className="admin-page-content">
        <div style={{ textAlign: "center", padding: 48 }}>
          <h2 style={{ color: "#dc3545", marginBottom: 16 }}>{t("error.errorOccurred")}</h2>
          <p>{t("admin.errors.siteNotSelected")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page-content">
      <AdminPageHeader
        title=""
        showNewButton={false}
        isCreatingOrEditing={true}
        onSave={handleSave}
        saveDisabled={!hasUnsavedChanges || isSaving}
        onCancel={() => navigate(`/${lang}/admin/places`)}
        saveLabel={t("common.update")}
        cancelLabel={t("admin.backToPlace")}
        backTo={`/${lang}/admin/places`}
      />

      <div className="admin-form-shell price-list-admin">
        <div className="price-list-admin__header">
          <h3 className="price-list-admin__title">
            {t("admin.priceList")} — {getPlaceName()}
          </h3>
          <span
            className={`price-list-admin__status ${
              hasUnsavedChanges
                ? "price-list-admin__status--dirty"
                : "price-list-admin__status--saved"
            }`}
          >
            {hasUnsavedChanges ? t("admin.unsavedChanges") : priceList ? t("admin.saved") : null}
          </span>
        </div>

        <div className="admin-lang-row price-list-admin__lang">
          <label className="admin-label-inline">{t("admin.language")}:</label>
          <select
            value={editLang}
            onChange={(e) => requestLangChange(e.target.value as Lang)}
            aria-label={t("admin.language")}
          >
            {contentLanguages.map((code) => (
              <option key={code} value={code}>
                {t(`admin.languageNames.${code}`, {
                  defaultValue: languageLabel(code, i18n.language),
                })}
              </option>
            ))}
          </select>
        </div>

        <>
              <div className="price-list-admin__settings">
                <div className="price-list-admin__currency">
                  <label className="admin-field__label">{t("admin.currency")}</label>
                  <AdminAutocomplete
                    value={currency || platformCurrency}
                    options={
                      currencyOptions.length === 0
                        ? [
                            {
                              value: currency || platformCurrency,
                              label: currency || platformCurrency,
                            },
                          ]
                        : currencyOptions.map((c) => ({
                            value: c.code,
                            label: `${c.code}${c.symbol ? ` (${c.symbol})` : ""} — ${c.name}`,
                          }))
                    }
                    onChange={(code) => {
                      setCurrency(code);
                      setHasUnsavedChanges(true);
                    }}
                  />
                </div>

                <div className="price-list-admin__toggles">
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => {
                        setIsActive(e.target.checked);
                        setHasUnsavedChanges(true);
                      }}
                    />
                    <span>{t("admin.active")}</span>
                  </label>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={(e) => {
                        setIsEnabled(e.target.checked);
                        setHasUnsavedChanges(true);
                      }}
                    />
                    <span>{t("admin.enabled")}</span>
                  </label>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={requireAuth}
                      onChange={(e) => {
                        setRequireAuth(e.target.checked);
                        setHasUnsavedChanges(true);
                      }}
                    />
                    <span>{t("admin.requireAuth")}</span>
                  </label>
                </div>
              </div>

              {blocks.length === 0 ? (
                <div className="price-list-admin__empty">
                  <p>{t("admin.noPriceList")}</p>
                  <button type="button" className="admin-btn admin-btn--primary" onClick={handleAddBlock}>
                    + {t("admin.newBlock")}
                  </button>
                </div>
              ) : (
                <div className="price-list-admin__blocks">
                  {blocks.map((block, blockIndex) => (
                    <div key={blockIndex} className="price-list-admin__block">
                      <div className="price-list-admin__block-head">
                        <input
                          type="text"
                          value={block.title}
                          onChange={(e) => {
                            handleUpdateBlock(blockIndex, { ...block, title: e.target.value });
                          }}
                          placeholder={t("admin.blockTitle")}
                          className="price-list-admin__block-title"
                        />
                        <button
                          type="button"
                          className="admin-btn admin-btn--danger"
                          onClick={() => handleRemoveBlock(blockIndex)}
                        >
                          {t("common.delete")}
                        </button>
                      </div>

                      <div className="price-list-admin__items">
                        {block.items.map((item, itemIndex) => (
                          <div key={itemIndex} className="price-list-admin__item">
                            <div className="price-list-admin__item-main">
                              <input
                                type="text"
                                value={item.label}
                                onChange={(e) => {
                                  handleUpdateItem(blockIndex, itemIndex, {
                                    ...item,
                                    label: e.target.value,
                                  });
                                }}
                                placeholder={t("admin.itemLabel")}
                                className="price-list-admin__item-label"
                              />
                              <div className="price-list-admin__item-price">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max="9999999"
                                  value={item.price ?? ""}
                                  onChange={(e) => {
                                    const value =
                                      e.target.value === "" ? null : parseFloat(e.target.value);
                                    handleUpdateItem(blockIndex, itemIndex, {
                                      ...item,
                                      price: value,
                                    });
                                  }}
                                  placeholder={t("admin.price")}
                                />
                                {item.price !== null && item.price !== undefined ? (
                                  <span className="price-list-admin__currency-symbol">
                                    {(() => {
                                      const formatted = formatMoney(item.price, {
                                        locale: platformLocale,
                                        currency: currency || platformCurrency,
                                      });
                                      return (
                                        formatted.replace(/[\d.,\s]/g, "").trim() ||
                                        currency ||
                                        platformCurrency
                                      );
                                    })()}
                                  </span>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                className="admin-btn admin-btn--danger price-list-admin__item-remove"
                                onClick={() => handleRemoveItem(blockIndex, itemIndex)}
                                aria-label={t("common.delete")}
                              >
                                ×
                              </button>
                            </div>
                            <AdminImageField
                              label={t("admin.priceListItemImage", {
                                defaultValue: "Kép (opcionális)",
                              })}
                              value={item.imageUrl || ""}
                              onChange={(url) => {
                                handleUpdateItem(blockIndex, itemIndex, {
                                  ...item,
                                  imageUrl: url || null,
                                });
                              }}
                              folder="price-list"
                              description={t("admin.priceListItemImageHint", {
                                defaultValue: "CDN feltöltés — nem jelenik meg a publikus árlapon.",
                              })}
                            />
                          </div>
                        ))}
                        <button
                          type="button"
                          className="admin-btn admin-btn--secondary"
                          onClick={() => handleAddItem(blockIndex)}
                        >
                          + {t("admin.newItem")}
                        </button>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="admin-btn admin-btn--primary"
                    onClick={handleAddBlock}
                  >
                    + {t("admin.newBlock")}
                  </button>
                </div>
              )}

              <div className="price-list-admin__note">
                <label className="admin-field__label">{t("admin.note")}</label>
                <div className="price-list-admin__note-editor">
                  <TipTapEditorWithUpload
                    value={note}
                    onChange={(html) => {
                      setNote(html);
                      setHasUnsavedChanges(true);
                    }}
                    placeholder={t("admin.notePlaceholder")}
                    aiDraft={{
                      kind: "place",
                      field: "description",
                      lang: editLang || "hu",
                      siteId: selectedSiteId || undefined,
                      placeId: placeId || undefined,
                      name: getPlaceName() || placeId,
                      contextHints: "Price list note for visitors",
                    }}
                  />
                </div>
              </div>
        </>
      </div>

      {isSaving ? (
        <div className="price-list-admin__saving">{t("admin.saving")}...</div>
      ) : null}
    </div>
  );
}
