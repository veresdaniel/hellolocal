import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import {
  requestContentDraft,
  type ContentDraftField,
  type ContentDraftKind,
} from "../api/admin.api";
import { enqueueContentDraft, waitForDraftApply } from "./contentDraftQueue";
import { AuthContext } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { useConfirm } from "../hooks/useConfirm";
import {
  useContentDraftStatus,
  clearContentDraftStatusCache,
} from "../hooks/useContentDraftStatus";
import { hasVisibleHtml } from "../utils/hasVisibleHtml";
import { isSuperadmin } from "../utils/roleHelpers";
import "../styles/ai-assistant-panel.css";

type DockLayout = {
  open: boolean;
  /** When true, collapsed rail / open panel hugs the right edge. */
  dockRight: boolean;
  left: number;
  top: number;
};

const LAYOUT_KEY = "hl-ai-assistant:dock-layout";
const PANEL_WIDTH = 360;
const RAIL_WIDTH = 44;
const EDGE_SNAP_PX = 48;
const MARGIN = 8;

function readLayout(): DockLayout | null {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DockLayout>;
    if (
      typeof parsed.open !== "boolean" ||
      typeof parsed.dockRight !== "boolean" ||
      typeof parsed.left !== "number" ||
      typeof parsed.top !== "number"
    ) {
      return null;
    }
    return {
      open: parsed.open,
      dockRight: parsed.dockRight,
      left: parsed.left,
      top: parsed.top,
    };
  } catch {
    return null;
  }
}

function saveLayout(layout: DockLayout) {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    /* ignore quota / private mode */
  }
}

function defaultLayout(openFallback: boolean): DockLayout {
  const width = Math.min(PANEL_WIDTH, typeof window !== "undefined" ? window.innerWidth - 24 : PANEL_WIDTH);
  const height = 56;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  return {
    open: openFallback,
    dockRight: true,
    left: Math.max(MARGIN, vw - width - MARGIN),
    top: Math.max(MARGIN, vh - Math.min(560, vh * 0.7) - MARGIN),
  };
}

function clampLayout(layout: DockLayout, width: number, height: number): DockLayout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxLeft = Math.max(MARGIN, vw - width - MARGIN);
  const maxTop = Math.max(MARGIN, vh - Math.min(height, vh - MARGIN * 2) - MARGIN);
  const left = layout.dockRight ? maxLeft : Math.min(Math.max(MARGIN, layout.left), maxLeft);
  const top = Math.min(Math.max(MARGIN, layout.top), maxTop);
  return { ...layout, left, top };
}

export type AiAssistantActionId = ContentDraftField | "seoKeywords" | "seoScore";

export type AiAssistantAction = {
  id: AiAssistantActionId;
  /** Draft API field; omit for local-only actions (seoScore). */
  field?: ContentDraftField;
  icon: string;
  labelKey: string;
};

/** Per-form dock actions. Name/title are typed by hand — never in the dock. */
const DEFAULT_ACTIONS: Record<string, AiAssistantAction[]> = {
  site: [
    {
      id: "shortDescription",
      field: "shortDescription",
      icon: "📝",
      labelKey: "admin.contentDraft.actions.excerpt",
    },
    {
      id: "description",
      field: "description",
      icon: "✍️",
      labelKey: "admin.contentDraft.actions.description",
    },
    { id: "intro", field: "intro", icon: "🗺️", labelKey: "admin.contentDraft.actions.intro" },
    { id: "seoScore", icon: "📊", labelKey: "admin.contentDraft.actions.seoScore" },
  ],
  place: [
    {
      id: "seoTitle",
      field: "seoTitle",
      icon: "🔎",
      labelKey: "admin.contentDraft.actions.seoTitle",
    },
    {
      id: "seoDescription",
      field: "seoDescription",
      icon: "✍️",
      labelKey: "admin.contentDraft.actions.seoDescription",
    },
    {
      id: "shortDescription",
      field: "shortDescription",
      icon: "📝",
      labelKey: "admin.contentDraft.actions.excerpt",
    },
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
    {
      id: "seoKeywords",
      field: "seoDescription",
      icon: "🏷️",
      labelKey: "admin.contentDraft.actions.keywords",
    },
    { id: "seoScore", icon: "📊", labelKey: "admin.contentDraft.actions.seoScore" },
  ],
  event: [
    {
      id: "shortDescription",
      field: "shortDescription",
      icon: "📝",
      labelKey: "admin.contentDraft.actions.excerpt",
    },
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
    { id: "seoScore", icon: "📊", labelKey: "admin.contentDraft.actions.seoScore" },
  ],
  town: [
    {
      id: "shortDescription",
      field: "shortDescription",
      icon: "📝",
      labelKey: "admin.contentDraft.actions.excerpt",
    },
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
  ],
  collection: [
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
  ],
  /** Catalog category: description only — no SEO score / name suggest. */
  category: [
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
  ],
  tag: [
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
  ],
  default: [
    {
      id: "shortDescription",
      field: "shortDescription",
      icon: "📝",
      labelKey: "admin.contentDraft.actions.excerpt",
    },
    {
      id: "description",
      field: "description",
      icon: "📄",
      labelKey: "admin.contentDraft.actions.description",
    },
  ],
};

type Props = {
  kind: ContentDraftKind;
  lang: string;
  siteId?: string;
  placeId?: string;
  name?: string;
  categoryId?: string;
  townId?: string;
  values: Partial<Record<ContentDraftField | "seoKeywords", string>>;
  onApply: (field: ContentDraftField | "seoKeywords", text: string) => void;
  actions?: AiAssistantAction[];
  /**
   * Legacy per-form open key. Position + open state now live in a shared dock
   * layout key; this still seeds the first open preference if no layout exists.
   */
  storageKey?: string;
  style?: CSSProperties;
};

function draftErrorMessage(err: unknown, t: (key: string) => string): string {
  const raw = err instanceof Error ? err.message : "";
  if (raw.includes("content_draft_disabled")) return t("admin.contentDraft.disabled");
  if (raw.includes("content_draft_needs_name")) return t("admin.contentDraft.needsName");
  if (raw.includes("content_draft_auth") || raw.includes("401")) {
    return t("admin.contentDraft.authFailed");
  }
  if (
    raw.includes("content_draft_rate_limited") ||
    raw.includes("429") ||
    raw.includes("ThrottlerException") ||
    raw.includes("Too Many Requests")
  ) {
    return t("admin.contentDraft.rateLimited");
  }
  if (raw.includes("content_draft_forbidden") || raw.includes("403")) {
    return t("admin.contentDraft.notAllowed");
  }
  if (raw.includes("content_draft_failed") || raw.includes("content_draft_invalid")) {
    return t("admin.contentDraft.failed");
  }
  return raw || t("admin.contentDraft.failed");
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function buildSeoScore(
  values: Props["values"],
  t: (key: string, opts?: Record<string, unknown>) => string
): { score: number; tips: string[] } {
  const title = stripHtml(values.seoTitle || values.name || values.title || "");
  const meta = stripHtml(values.seoDescription || "");
  const excerpt = stripHtml(values.shortDescription || "");
  const body = stripHtml(values.description || "");
  const keywords = stripHtml(values.seoKeywords || "");

  const tips: string[] = [];
  let score = 0;

  if (title.length >= 20 && title.length <= 60) {
    score += 25;
  } else if (title) {
    score += 10;
    tips.push(t("admin.contentDraft.seoTips.titleLength", { count: title.length }));
  } else {
    tips.push(t("admin.contentDraft.seoTips.titleMissing"));
  }

  if (meta.length >= 70 && meta.length <= 160) {
    score += 25;
  } else if (meta) {
    score += 10;
    tips.push(t("admin.contentDraft.seoTips.metaLength", { count: meta.length }));
  } else {
    tips.push(t("admin.contentDraft.seoTips.metaMissing"));
  }

  if (excerpt.length >= 40) score += 20;
  else tips.push(t("admin.contentDraft.seoTips.excerptShort"));

  if (body.length >= 120) score += 20;
  else tips.push(t("admin.contentDraft.seoTips.bodyShort"));

  if (keywords.split(/[,;]/).filter(Boolean).length >= 3) score += 10;
  else if (values.seoKeywords !== undefined) tips.push(t("admin.contentDraft.seoTips.keywordsFew"));
  else score += 10; // kinds without keywords don't lose points

  return { score: Math.min(100, score), tips };
}

/**
 * Floating AI Assistant for admin editors.
 * UX: expanded = draggable panel; collapsed = vertical rail on the right edge
 * (horizontal dock, not only vertical expand/collapse). Layout is persisted.
 */
export function AiAssistantPanel({
  kind,
  lang,
  siteId,
  placeId,
  name,
  categoryId,
  townId,
  values,
  onApply,
  actions: actionsProp,
  storageKey = `hl-ai-assistant:${kind}`,
  style,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { lang: langParam } = useParams<{ lang?: string }>();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const auth = useContext(AuthContext);
  const userIsSuperadmin = auth?.user?.role ? isSuperadmin(auth.user.role as never) : false;
  // Per-user opt-in; default false. Superadmins are migrated/created with true but can turn off.
  const userAiEnabled = Boolean(auth?.user?.aiAssistantEnabled);
  const { ready, enabled, allowed, visible } = useContentDraftStatus(siteId, placeId);

  const [layout, setLayout] = useState<DockLayout>(() => {
    const saved = readLayout();
    if (saved) return saved;
    let openFallback = false;
    try {
      openFallback = localStorage.getItem(storageKey) === "1";
    } catch {
      openFallback = false;
    }
    return defaultLayout(openFallback);
  });
  const [dragging, setDragging] = useState(false);
  const [guidelines, setGuidelines] = useState("");
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const pendingRef = useRef(new Set<string>());
  const valuesRef = useRef(values);
  const onApplyRef = useRef(onApply);
  const nameRef = useRef(name);
  const guidelinesRef = useRef(guidelines);
  valuesRef.current = values;
  onApplyRef.current = onApply;
  nameRef.current = name;
  guidelinesRef.current = guidelines;
  const [seoReport, setSeoReport] = useState<{ score: number; tips: string[] } | null>(null);

  const dockRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    saveLayout(layout);
    try {
      localStorage.setItem(storageKey, layout.open ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [layout, storageKey]);

  useLayoutEffect(() => {
    const place = () => {
      const el = dockRef.current;
      if (!el) return;
      const width = layoutRef.current.open
        ? el.offsetWidth || PANEL_WIDTH
        : el.offsetWidth || RAIL_WIDTH;
      const height = el.offsetHeight || 120;
      setLayout((prev) => clampLayout(prev, width, height));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [layout.open]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      setDragging(true);
      const el = dockRef.current;
      const current = layoutRef.current;
      const width = el?.offsetWidth || (current.open ? PANEL_WIDTH : RAIL_WIDTH);
      const height = el?.offsetHeight || 120;
      // Collapsed rail: vertical slide only, stay glued to the right edge.
      if (!current.open) {
        setLayout(
          clampLayout(
            { ...current, dockRight: true, top: drag.top + dy },
            width,
            height
          )
        );
        return;
      }
      const next = clampLayout(
        {
          ...current,
          dockRight: false,
          left: drag.left + dx,
          top: drag.top + dy,
        },
        width,
        height
      );
      setLayout(next);
    };
    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== event.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      if (!drag.moved) return;
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      const el = dockRef.current;
      const current = layoutRef.current;
      const width = el?.offsetWidth || (current.open ? PANEL_WIDTH : RAIL_WIDTH);
      const height = el?.offsetHeight || 120;
      if (!current.open) {
        setLayout(
          clampLayout(
            { ...current, dockRight: true, top: drag.top + (event.clientY - drag.y) },
            width,
            height
          )
        );
        return;
      }
      const vw = window.innerWidth;
      const tentativeLeft = drag.left + (event.clientX - drag.x);
      const nearRight = tentativeLeft + width >= vw - EDGE_SNAP_PX;
      const next = clampLayout(
        {
          ...current,
          dockRight: nearRight,
          left: tentativeLeft,
          top: drag.top + (event.clientY - drag.y),
        },
        width,
        height
      );
      setLayout(next);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  const actions = useMemo(() => {
    if (actionsProp?.length) return actionsProp;
    return DEFAULT_ACTIONS[kind] || DEFAULT_ACTIONS.default;
  }, [actionsProp, kind]);

  // Hide dock entirely unless the user opted in (and is allowed to draft).
  if (!userAiEnabled || !ready || !visible) return null;

  const open = layout.open;

  const gated = !enabled;
  const langPrefix = langParam ? `/${langParam}` : "";

  const goToSettings = () => {
    clearContentDraftStatusCache();
    navigate(`${langPrefix}/admin/platform-settings#content-draft`);
  };

  const runAction = async (action: AiAssistantAction) => {
    if (action.id === "seoScore") {
      setSeoReport(buildSeoScore(values, t));
      return;
    }

    if (gated) {
      showToast(t("admin.contentDraft.disabled"), "info");
      if (userIsSuperadmin) goToSettings();
      return;
    }

    const field = action.field;
    if (!field) return;

    const naming = field === "name" || field === "title";
    if (!naming && !name?.trim() && !guidelines.trim()) {
      showToast(t("admin.contentDraft.needsName"), "error");
      return;
    }
    if (naming && !name?.trim() && !guidelines.trim()) {
      showToast(t("admin.contentDraft.needsContext"), "error");
      return;
    }

    if (pendingRef.current.has(action.id)) return;

    const queued = enqueueContentDraft(
      `assistant:${kind}:${action.id}:${placeId ?? ""}:${lang}`,
      async () => {
        const mark = (on: boolean) => {
          const next = new Set(pendingRef.current);
          if (on) next.add(action.id);
          else next.delete(action.id);
          pendingRef.current = next;
          setPendingIds([...next]);
        };
        mark(true);
        try {
          const currentValues = valuesRef.current;
          const currentName = nameRef.current;
          const currentGuidelines = guidelinesRef.current;
          const applyKey: ContentDraftField | "seoKeywords" =
            action.id === "seoKeywords" ? "seoKeywords" : field;
          const existing =
            action.id === "seoKeywords"
              ? currentValues.seoKeywords || ""
              : currentValues[field] || "";

          if (
            hasVisibleHtml(existing) ||
            (existing && !/<[a-z]/i.test(existing) && existing.trim())
          ) {
            const ok = await confirm({
              title: t("admin.contentDraft.confirmReplaceTitle"),
              message: t("admin.contentDraft.confirmReplaceField"),
              confirmLabel: t("admin.contentDraft.replace"),
              cancelLabel: t("common.cancel"),
              confirmVariant: "primary",
            });
            if (!ok) return;
          }

          const keywordHint =
            action.id === "seoKeywords"
              ? "Return 5 to 8 short SEO keywords as a single comma-separated list only. No sentences."
              : undefined;

          const result = await requestContentDraft({
            kind,
            field: action.id === "seoKeywords" ? "seoDescription" : field,
            siteId,
            placeId,
            lang,
            name: currentName,
            contextHints:
              [currentGuidelines.trim(), keywordHint].filter(Boolean).join("\n") || undefined,
            categoryId,
            townId,
            existingValue: existing,
          });
          let text = (result.text || "").trim();
          if (!text) {
            showToast(t("admin.contentDraft.failed"), "error");
            return;
          }
          if (action.id === "seoKeywords") {
            text = stripHtml(text)
              .replace(/^["']|["']$/g, "")
              .split(/[,;\n]/)
              .map((part) => part.trim())
              .filter(Boolean)
              .slice(0, 12)
              .join(", ");
          }
          onApplyRef.current(applyKey, text);
          await waitForDraftApply();
          showToast(t("admin.contentDraft.applied"), "success");
        } catch (err) {
          showToast(draftErrorMessage(err, t), "error");
        } finally {
          mark(false);
        }
      }
    );
    if (queued) {
      const next = new Set(pendingRef.current);
      next.add(action.id);
      pendingRef.current = next;
      setPendingIds([...next]);
    }
  };


  const onDockPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-ai-dock-action]")) return;
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: layout.left,
      top: layout.top,
      moved: false,
    };
  };

  const toggleOpen = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    setLayout((prev) => {
      const nextOpen = !prev.open;
      return clampLayout(
        {
          ...prev,
          open: nextOpen,
          dockRight: nextOpen ? prev.dockRight : true,
        },
        nextOpen ? PANEL_WIDTH : RAIL_WIDTH,
        nextOpen ? 320 : 140
      );
    });
  };

  const dockStyle: CSSProperties = layout.dockRight
    ? {
        top: layout.top,
        right: 0,
        left: "auto",
        bottom: "auto",
        ...style,
      }
    : {
        top: layout.top,
        left: layout.left,
        right: "auto",
        bottom: "auto",
        ...style,
      };

  const seoCardStyle: CSSProperties | undefined = seoReport
    ? {
        top: layout.top,
        right: layout.dockRight
          ? (open ? PANEL_WIDTH : RAIL_WIDTH) + 12
          : Math.max(12, window.innerWidth - layout.left + 12),
        left: "auto",
        bottom: "auto",
      }
    : undefined;

  const dock = (
    <section
      ref={dockRef}
      className={[
        "ai-assistant-dock",
        open ? "ai-assistant-dock--open" : "ai-assistant-dock--rail",
        gated ? "ai-assistant-dock--gated" : "",
        dragging ? "is-dragging" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={t("admin.contentDraft.assistantTitle")}
      style={dockStyle}
    >
      {open ? (
        <>
          <div
            className="ai-assistant-dock__header"
            onPointerDown={onDockPointerDown}
            role="presentation"
          >
            <span aria-hidden="true">🤖</span>
            <span className="ai-assistant-dock__title">{t("admin.contentDraft.assistantTitle")}</span>
            {gated ? (
              <span className="ai-assistant-dock__badge">{t("admin.contentDraft.statusOff")}</span>
            ) : null}
            <div className="ai-assistant-dock__header-actions">
              <button
                type="button"
                className="ai-assistant-dock__icon-btn"
                data-ai-dock-action=""
                aria-expanded={true}
                aria-label={t("common.close")}
                title={t("common.close")}
                onClick={toggleOpen}
              >
                ›
              </button>
            </div>
          </div>

          <div className="ai-assistant-dock__body">
            {gated ? (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#fff7ed",
                  border: "1px solid #fed7aa",
                  color: "#9a3412",
                  fontSize: 13,
                  lineHeight: 1.45,
                }}
              >
                <div style={{ marginBottom: userIsSuperadmin ? 8 : 0 }}>
                  {t("admin.contentDraft.disabled")}
                </div>
                {userIsSuperadmin ? (
                  <button
                    type="button"
                    className="admin-btn admin-btn--primary"
                    onClick={goToSettings}
                    style={{ padding: "8px 12px", fontSize: 13 }}
                  >
                    {t("admin.contentDraft.openSettings")}
                  </button>
                ) : null}
              </div>
            ) : (
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  color: "var(--admin-muted, #475569)",
                  lineHeight: 1.45,
                }}
              >
                {t("admin.contentDraft.hint")}
              </p>
            )}

            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--admin-ink, #0f172a)" }}>
                {t("admin.contentDraft.guidelinesLabel")}
              </span>
              <textarea
                value={guidelines}
                onChange={(e) => setGuidelines(e.target.value)}
                placeholder={t("admin.contentDraft.guidelinesPlaceholder")}
                rows={2}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--admin-border, #cbd5e1)",
                  fontSize: 13,
                  fontFamily: "inherit",
                  resize: "vertical",
                  color: "var(--admin-ink, #0f172a)",
                  background: "#fff",
                }}
              />
            </label>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {actions.map((action) => {
                const busy = pendingIds.includes(action.id);
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => void runAction(action)}
                    disabled={busy}
                    aria-busy={busy}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: "1px solid var(--admin-border-subtle)",
                      background: gated && action.id !== "seoScore" ? "#f8fafc" : "#f1f5f9",
                      color:
                        gated && action.id !== "seoScore"
                          ? "#94a3b8"
                          : "var(--admin-ink, #0f172a)",
                      cursor: busy ? "wait" : "pointer",
                      fontSize: 13,
                      fontWeight: 600,
                      fontFamily: "inherit",
                      textAlign: "left",
                    }}
                  >
                    <span aria-hidden="true">{action.icon}</span>
                    <span style={{ flex: 1 }}>
                      {busy ? t("admin.contentDraft.generating") : t(action.labelKey)}
                    </span>
                  </button>
                );
              })}
            </div>

            {allowed && !gated ? (
              <p style={{ margin: 0, fontSize: 11, color: "var(--admin-muted, #475569)" }}>
                {t("admin.contentDraft.assistantFooter")}
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <button
          type="button"
          className="ai-assistant-dock__rail"
          aria-expanded={false}
          aria-label={t("admin.contentDraft.assistantTitle")}
          onPointerDown={onDockPointerDown}
          onClick={toggleOpen}
        >
          <span aria-hidden="true">🤖</span>
          <span className="ai-assistant-dock__rail-label">
            {t("admin.contentDraft.assistantTitle")}
          </span>
          {gated ? (
            <span className="ai-assistant-dock__rail-hint">{t("admin.contentDraft.statusOff")}</span>
          ) : (
            <span className="ai-assistant-dock__rail-hint" aria-hidden="true">
              ‹
            </span>
          )}
        </button>
      )}
    </section>
  );

  const scoreCard = seoReport ? (
    <aside className="ai-seo-card" role="status" aria-live="polite" style={seoCardStyle}>
      <div className="ai-seo-card__head">
        <strong>{t("admin.contentDraft.seoTips.score", { score: seoReport.score })}</strong>
        <button type="button" onClick={() => setSeoReport(null)} aria-label={t("common.close")}>
          ×
        </button>
      </div>
      {seoReport.tips.length > 0 ? (
        <ul>
          {seoReport.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : (
        <p>{t("admin.contentDraft.seoTips.noTips")}</p>
      )}
    </aside>
  ) : null;

  if (typeof document === "undefined") return dock;
  return createPortal(
    <>
      {scoreCard}
      {dock}
    </>,
    document.body
  );
}
