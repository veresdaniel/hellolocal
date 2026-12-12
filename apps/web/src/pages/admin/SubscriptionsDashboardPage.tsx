// apps/web/src/pages/admin/SubscriptionsDashboardPage.tsx
import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { usePageTitle } from "../../hooks/usePageTitle";
import {
  getSubscriptions,
  getExpiringSubscriptions,
  getSubscriptionSummary,
  getSubscriptionTrends,
  updateSubscription,
  extendSubscription,
  getSubscriptionHistory,
  getEventLogs,
  getAllFeatureSubscriptions,
  updateFeatureSubscription,
  cancelFeatureSubscription,
  suspendFeatureSubscription,
  resumeFeatureSubscription,
  type SubscriptionListItem,
  type SubscriptionSummary,
  type TrendPoint,
  type UpdateSubscriptionDto,
  type SubscriptionHistoryItem,
  type EventLog,
  type EventLogFilterDto,
  type EventLogResponse,
  type FeatureSubscription,
  type UpdateFeatureSubscriptionDto,
} from "../../api/admin.api";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { useToast } from "../../contexts/ToastContext";
import { ADMIN_RESPONSIVE_2COL } from "../wizard/useIsMobileAdmin";
import { formatPersonName } from "../../utils/personName";
import { formatDate, formatDateTime } from "../../utils/formatDateTime";
import { formatCentsForLang, formatCountForLang } from "../../utils/formatMoney";

type Scope = "site" | "place" | "all";
type StatusFilter = "all" | "ACTIVE" | "EXPIRING" | "EXPIRED" | "SUSPENDED";

export function SubscriptionsDashboardPage() {
  const {t, i18n} = useTranslation();
  const navigate = useNavigate();
  const { lang } = useParams<{ lang?: string }>();
  const { showToast } = useToast();
  usePageTitle("admin.subscriptionsDashboard");

  const [scope, setScope] = useState<Scope>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [expiresWithinDays, setExpiresWithinDays] = useState<number | undefined>(undefined);

  const [summary, setSummary] = useState<SubscriptionSummary | null>(null);
  const [expiring, setExpiring] = useState<SubscriptionListItem[]>([]);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [featureSubscriptions, setFeatureSubscriptions] = useState<FeatureSubscription[]>([]);
  const [featureSubscriptionsTotal, setFeatureSubscriptionsTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState<string | null>(null);
  const [editData, setEditData] = useState<UpdateSubscriptionDto>({});
  const [isEditingFeature, setIsEditingFeature] = useState<string | null>(null);
  const [editFeatureData, setEditFeatureData] = useState<UpdateFeatureSubscriptionDto>({});
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const hasShownErrorRef = useRef(false);
  const isLoadingRef = useRef(false);
  const [historyModalOpen, setHistoryModalOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<SubscriptionHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [currentHistoryItem, setCurrentHistoryItem] = useState<SubscriptionListItem | null>(null);
  const historyPageSize = 20;

  const pageSize = 10;

  // Event log state
  const [eventLogs, setEventLogs] = useState<EventLog[]>([]);
  const [eventLogPage, setEventLogPage] = useState(0);
  const [eventLogTotal, setEventLogTotal] = useState(0);
  const [isLoadingEventLogs, setIsLoadingEventLogs] = useState(false);
  const eventLogPageSize = 50;

  // Handle window resize for responsive layout
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
      setPage(0); // Reset page when search changes
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load data when filters change
  useEffect(() => {
    loadData();
  }, [scope, statusFilter, debouncedSearchQuery, planFilter, expiresWithinDays, page]);

  // Load event logs
  useEffect(() => {
    loadEventLogs();
  }, [eventLogPage]);

  const loadData = async () => {
    // Prevent multiple simultaneous loads
    if (isLoadingRef.current) {
      return;
    }
    isLoadingRef.current = true;
    setIsLoading(true);
    try {
      const results = await Promise.allSettled([
        getSubscriptionSummary({ scope, rangeDays: 7 }),
        getExpiringSubscriptions({ scope, withinDays: 7 }),
        getSubscriptionTrends({ scope, weeks: 12 }),
        getSubscriptions({
          scope,
          status: statusFilter !== "all" ? (statusFilter as any) : undefined,
          plan:
            planFilter !== "all"
              ? (planFilter as "FREE" | "BASIC" | "PRO" | "BUSINESS")
              : undefined,
          q: debouncedSearchQuery || undefined,
          expiresWithinDays,
          take: pageSize,
          skip: page * pageSize,
        }),
        getAllFeatureSubscriptions({
          scope: scope === "all" ? "all" : scope,
          status:
            statusFilter !== "all"
              ? statusFilter === "ACTIVE"
                ? "active"
                : statusFilter === "EXPIRED"
                  ? "canceled"
                  : ("all" as any)
              : "all",
          featureKey: "all",
          q: debouncedSearchQuery || undefined,
          take: pageSize,
          skip: page * pageSize,
        }),
      ]);

      const [
        summaryResult,
        expiringResult,
        trendsResult,
        subscriptionsResult,
        featureSubscriptionsResult,
      ] = results;
      const errors: string[] = [];

      // Process summary
      if (summaryResult.status === "fulfilled") {
        setSummary(summaryResult.value);
      } else {
        errors.push(t("admin.errors.loadSubscriptionSummaryFailed"));
        console.error("Failed to load summary:", summaryResult.reason);
      }

      // Process expiring
      if (expiringResult.status === "fulfilled") {
        setExpiring(expiringResult.value);
      } else {
        errors.push(t("admin.errors.loadExpiringSubscriptionsFailed"));
        console.error("Failed to load expiring subscriptions:", expiringResult.reason);
      }

      // Process trends
      if (trendsResult.status === "fulfilled") {
        setTrends(trendsResult.value.points);
      } else {
        errors.push(t("admin.errors.loadSubscriptionTrendsFailed"));
        console.error("Failed to load trends:", trendsResult.reason);
      }

      // Process subscriptions
      if (subscriptionsResult.status === "fulfilled") {
        setSubscriptions(subscriptionsResult.value.items);
        setTotal(subscriptionsResult.value.total);
      } else {
        errors.push(
          t("admin.errors.loadSubscriptionsFailed")
        );
        console.error("Failed to load subscriptions:", subscriptionsResult.reason);
      }

      // Process feature subscriptions
      if (featureSubscriptionsResult.status === "fulfilled") {
        setFeatureSubscriptions(featureSubscriptionsResult.value.items);
        setFeatureSubscriptionsTotal(featureSubscriptionsResult.value.total);
      } else {
        errors.push(
          t("admin.errors.loadFeatureSubscriptionsFailed")
        );
        console.error("Failed to load feature subscriptions:", featureSubscriptionsResult.reason);
      }

      // Show error toast only if there are errors
      // Only show once per page load to avoid duplicate toasts
      if (errors.length > 0 && !hasShownErrorRef.current) {
        const errorMessage =
          errors.length === 1
            ? errors[0]
            : `${errors.length} ${t("admin.errors.loadFailed")}: ${errors.join(", ")}`;
        showToast(errorMessage, "error");
        hasShownErrorRef.current = true;
      }

      // Reset error flag if all data loaded successfully
      if (errors.length === 0) {
        hasShownErrorRef.current = false;
      }
    } catch (err) {
      console.error("Unexpected error loading subscriptions data:", err);
      if (!hasShownErrorRef.current) {
        showToast(t("admin.errors.loadFailed"), "error");
        hasShownErrorRef.current = true;
      }
    } finally {
      setIsLoading(false);
      isLoadingRef.current = false;
    }
  };

  const handleEdit = (item: SubscriptionListItem) => {
    setIsEditing(item.id);
    setEditData({
      plan: item.plan,
      status: item.status,
      validUntil: item.validUntil || null,
      manualOverride: item.manualOverride,
    });
  };

  const toastUpdateError = (err: unknown) => {
    const detail = err instanceof Error && err.message.trim() ? err.message.trim() : null;
    showToast(detail || t("admin.errors.updateFailed"), "error");
  };

  const handleSave = async (item: SubscriptionListItem) => {
    try {
      const payload: UpdateSubscriptionDto = {
        ...editData,
        // Date input yields yyyy-mm-dd; never send Invalid Date to the API.
        validUntil:
          editData.validUntil === undefined
            ? undefined
            : editData.validUntil && !Number.isNaN(new Date(editData.validUntil).getTime())
              ? editData.validUntil
              : null,
      };
      await updateSubscription(item.scope, item.id, payload);
      showToast(t("admin.subscriptions.updated"), "success");
      setIsEditing(null);
      loadData();
    } catch (err) {
      toastUpdateError(err);
    }
  };

  const handleExtend = async (item: SubscriptionListItem) => {
    try {
      await extendSubscription(item.scope, item.id);
      showToast(t("admin.subscriptions.extended"), "success");
      loadData();
    } catch (err) {
      toastUpdateError(err);
    }
  };

  const handleSuspend = async (item: SubscriptionListItem) => {
    try {
      await updateSubscription(item.scope, item.id, { status: "SUSPENDED" });
      showToast(t("admin.subscriptions.suspended"), "success");
      loadData();
    } catch (err) {
      toastUpdateError(err);
    }
  };

  const loadEventLogs = async () => {
    setIsLoadingEventLogs(true);
    try {
      // Load all event logs related to subscriptions
      const filters: EventLogFilterDto = {
        entityType: "subscription",
        page: eventLogPage + 1, // API uses 1-based pagination
        limit: eventLogPageSize,
      };
      const response = await getEventLogs(filters);
      setEventLogs(response.logs || []);
      setEventLogTotal(response.pagination?.total || 0);
    } catch (err) {
      console.error("Failed to load event logs:", err);
      setEventLogs([]);
      setEventLogTotal(0);
    } finally {
      setIsLoadingEventLogs(false);
    }
  };

  const handleViewHistory = async (item: SubscriptionListItem, page: number = 0) => {
    setCurrentHistoryItem(item);
    setHistoryModalOpen(item.id);
    setHistoryPage(page);
    setIsLoadingHistory(true);
    try {
      const historyData = await getSubscriptionHistory(
        item.scope,
        item.id,
        page * historyPageSize,
        historyPageSize
      );
      setHistory(historyData.items);
      setHistoryTotal(historyData.total);
    } catch (err) {
      showToast(t("admin.errors.loadFailed"), "error");
      setHistory([]);
      setHistoryTotal(0);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const formatCurrency = (cents?: number, currencyCode?: string | null) => {
    if (!cents) return "N/A";
    return formatCentsForLang(cents, i18n.language, currencyCode || "HUF") || "N/A";
  };

  const formatAdminDate = (dateString: string | null | undefined) => {
    if (!dateString) return t("admin.noDate");
    const formatted = formatDate(dateString, i18n.language);
    return formatted || t("admin.invalidDate");
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "ACTIVE":
        return "#22c55e";
      case "SUSPENDED":
        return "#f59e0b";
      case "EXPIRED":
        return "#dc2626";
      default:
        return "#6b7280";
    }
  };

  const getPlanColor = (plan: string) => {
    switch (plan) {
      case "PRO":
        return "var(--admin-primary)";
      case "BASIC":
        return "#3b82f6";
      case "BUSINESS":
        return "#8b5cf6";
      default:
        return "#3b82f6";
    }
  };

  // Trend chart component using recharts
  const TrendChart = ({ data, isMobileChart }: { data: TrendPoint[]; isMobileChart: boolean }) => {
    if (data.length === 0) {
      return (
        <div
          style={{
            height: isMobileChart ? 200 : 300,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 48,
            textAlign: "center",
            color: "#999",
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          {t("admin.noData")}
        </div>
      );
    }

    // Format data for recharts - format weekStart to readable date
    const chartData = data.map((point) => ({
      week: formatDate(point.weekStart, i18n.language, {
        month: "short",
        day: "numeric",
      }),
      active: point.active,
      new: point.new,
      churn: point.churn,
    }));

    return (
      <div style={{ width: "100%", height: isMobileChart ? 250 : 350 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis dataKey="week" stroke="#666" style={{ fontSize: 12 }} tick={{ fill: "#666" }} />
            <YAxis stroke="#666" style={{ fontSize: 12 }} tick={{ fill: "#666" }} />
            <Tooltip
              contentStyle={{
                backgroundColor: "white",
                border: "1px solid #e5e7eb",
                borderRadius: 8,
                padding: "8px 12px",
              }}
              labelStyle={{ color: "#333", fontWeight: 600, marginBottom: 4 }}
            />
            <Legend wrapperStyle={{ paddingTop: 20 }} iconType="line" iconSize={16} />
            <Line
              type="monotone"
              dataKey="active"
              stroke="#22c55e"
              strokeWidth={3}
              dot={{ fill: "#22c55e", r: 5 }}
              activeDot={{ r: 7 }}
              name={t("admin.subscriptions.activeCount")}
            />
            <Line
              type="monotone"
              dataKey="new"
              stroke="#3b82f6"
              strokeWidth={3}
              dot={{ fill: "#3b82f6", r: 5 }}
              activeDot={{ r: 7 }}
              name={t("admin.subscriptions.new7d")}
            />
            <Line
              type="monotone"
              dataKey="churn"
              stroke="#dc2626"
              strokeWidth={3}
              dot={{ fill: "#dc2626", r: 5 }}
              activeDot={{ r: 7 }}
              name={t("admin.subscriptions.churn7d")}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  };

  // Only show full page loading on initial load - removed fullscreen loader
  if (isLoading && !summary && subscriptions.length === 0) {
    return null;
  }

  return (
    <div style={{ padding: "clamp(24px, 5vw, 32px)" }}>
      <AdminPageHeader
        title={t("admin.subscriptionsDashboard")}
        subtitle={t("admin.subscriptionsDashboardSubtitle")}
      />

      {/* Scope and Status Filters */}
      <div
        style={{
          display: "flex",
          gap: isMobile ? 8 : 12,
          marginBottom: 24,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          {(["all", "site", "place"] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setScope(s);
                setPage(0);
              }}
              style={{
                padding: isMobile ? "6px 12px" : "8px 16px",
                background: scope === s ? "var(--admin-primary)" : "white",
                color: scope === s ? "white" : "#333",
                border: "1px solid #e5e7eb",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: isMobile ? 12 : 14,
                fontWeight: scope === s ? 600 : 400,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {s === "all"
                ? t("admin.all")
                : s === "site"
                  ? t("admin.sites")
                  : t("admin.places")}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {(["all", "ACTIVE", "EXPIRING", "EXPIRED", "SUSPENDED"] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatusFilter(s);
                setPage(0);
              }}
              style={{
                padding: isMobile ? "6px 12px" : "8px 16px",
                background: statusFilter === s ? "var(--admin-primary)" : "white",
                color: statusFilter === s ? "white" : "#333",
                border: "1px solid #e5e7eb",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: isMobile ? 12 : 14,
                fontWeight: statusFilter === s ? 600 : 400,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {s === "all"
                ? t("admin.all")
                : s === "ACTIVE"
                  ? t("admin.statusActive")
                  : s === "EXPIRING"
                    ? t("admin.expiring")
                    : s === "EXPIRED"
                      ? t("admin.statusExpired")
                      : t("admin.statusSuspended")}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      {summary && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile
              ? "repeat(2, 1fr)"
              : "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
            gap: isMobile ? 12 : 16,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.activeCount")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: "#333",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {summary.activeCount}
            </div>
          </div>
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.mrr")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: "#333",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {formatCurrency(summary.mrrCents)}
            </div>
          </div>
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.new7d")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: "#22c55e",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {summary.newCount}
            </div>
          </div>
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.churn7d")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: "#dc2626",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {summary.churnCount}
            </div>
          </div>
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.netChange")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: summary.netChange >= 0 ? "#22c55e" : "#dc2626",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {summary.netChange >= 0 ? "+" : ""}
              {summary.netChange}
            </div>
          </div>
          <div
            style={{
              padding: 16,
              background: "white",
              borderRadius: 8,
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#666",
                marginBottom: 4,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("admin.subscriptions.expiring7d")}
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 600,
                color: "#f59e0b",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {summary.expiringCount}
            </div>
          </div>
        </div>
      )}

      {/* Two Panel Layout: Expiring List + Trend Chart */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: ADMIN_RESPONSIVE_2COL,
          gap: isMobile ? 16 : 24,
          marginBottom: 24,
        }}
      >
        {/* Expiring List */}
        <div
          style={{
            padding: isMobile ? 16 : 20,
            background: "white",
            borderRadius: 12,
            border: "1px solid #e5e7eb",
          }}
        >
          <h3
            style={{
              margin: "0 0 16px 0",
              fontSize: isMobile ? 16 : 18,
              fontWeight: 600,
              fontFamily:
                "var(--admin-font-display)",
            }}
          >
            {t("admin.subscriptions.expiring7d")}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {expiring.length === 0 ? (
              <div
                style={{
                  padding: 48,
                  textAlign: "center",
                  color: "#999",
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                }}
              >
                {t("admin.noData")}
              </div>
            ) : (
              expiring.slice(0, 10).map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: 12,
                    background: "#f9fafb",
                    borderRadius: 6,
                    border: "1px solid #e5e7eb",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          marginBottom: 4,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.entityName}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "#666",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.scope === "site"
                          ? t("admin.site")
                          : t("admin.place")}{" "}
                        • {item.plan} • {formatAdminDate(item.validUntil)}
                      </div>
                      {item.scope === "site" && (
                        <div
                          style={{
                            fontSize: 12,
                            color: "#666",
                            marginTop: 4,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {formatCountForLang(item.visitorMeter ?? 0, i18n.language)} / 30d
                          {item.manualOverride
                            ? ` · ${t("admin.visitorLadder.overrideOn")}`
                            : ` · ${t("admin.visitorLadder.overrideOff")}`}
                          {item.ladderSuspended
                            ? ` · ${t("admin.visitorLadder.held")}`
                            : ""}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 12,
                          color: "#666",
                          marginTop: 4,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.owner.email}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <a
                        href={`mailto:${item.owner.email}?subject=${encodeURIComponent(t("admin.subscriptions.expiringEmailSubject"))}&body=${encodeURIComponent(t("admin.subscriptions.expiringEmailBody", { name: item.owner.name, date: formatAdminDate(item.validUntil) }))}`}
                        style={{
                          padding: "4px 8px",
                          background: "#3b82f6",
                          color: "white",
                          borderRadius: 4,
                          fontSize: 12,
                          textDecoration: "none",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {t("admin.email")}
                      </a>
                      <button
                        onClick={() => navigate(`/${lang}${item.adminUrl}`)}
                        style={{
                          padding: "4px 8px",
                          background: "var(--admin-primary)",
                          color: "white",
                          border: "none",
                          borderRadius: 4,
                          fontSize: 12,
                          cursor: "pointer",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {t("admin.open")}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Trend Chart */}
        <div
          style={{
            padding: isMobile ? 16 : 20,
            background: "white",
            borderRadius: 12,
            border: "1px solid #e5e7eb",
            minHeight: isMobile ? 300 : 400,
          }}
        >
          <h3
            style={{
              margin: "0 0 16px 0",
              fontSize: isMobile ? 16 : 18,
              fontWeight: 600,
              fontFamily:
                "var(--admin-font-display)",
            }}
          >
            {t("admin.subscriptions.trends")}
          </h3>
          <TrendChart data={trends} isMobileChart={isMobile} />
        </div>
      </div>

      {/* Search and Filters */}
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          gap: isMobile ? 8 : 12,
          marginBottom: 16,
          alignItems: isMobile ? "stretch" : "center",
        }}
      >
        <input
          type="text"
          placeholder={t("admin.search.subscriptions")}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            // Page will be reset by debounce effect
          }}
          style={{
            padding: isMobile ? "10px 12px" : "8px 12px",
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            fontSize: isMobile ? 16 : 14,
            flex: isMobile ? "none" : 1,
            width: isMobile ? "100%" : "auto",
            minWidth: isMobile ? "auto" : 200,
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        />
        <select
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value);
            setPage(0); // Reset page when filter changes
          }}
          style={{
            padding: isMobile ? "10px 12px" : "8px 12px",
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            fontSize: isMobile ? 16 : 14,
            width: isMobile ? "100%" : "auto",
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          <option value="all">{t("admin.allPlans")}</option>
          <option value="BASIC">{t("admin.planBasic")}</option>
          <option value="PRO">{t("admin.planPro")}</option>
          <option value="BUSINESS">{t("admin.planBusiness")}</option>
        </select>
        <select
          value={expiresWithinDays || ""}
          onChange={(e) => {
            setExpiresWithinDays(e.target.value ? parseInt(e.target.value, 10) : undefined);
            setPage(0); // Reset page when filter changes
          }}
          style={{
            padding: isMobile ? "10px 12px" : "8px 12px",
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            fontSize: isMobile ? 16 : 14,
            width: isMobile ? "100%" : "auto",
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          <option value="">{t("admin.allExpiry")}</option>
          <option value="7">{t("admin.expires7d")}</option>
          <option value="14">{t("admin.expires14d")}</option>
          <option value="30">{t("admin.expires30d")}</option>
        </select>
      </div>

      {/* Subscriptions Table */}
      <div
        style={{
          background: "white",
          borderRadius: 12,
          border: "1px solid #e5e7eb",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {isMobile ? (
          <div className="admin-data-table is-mobile">
            <div className="admin-data-table__cards">
              {subscriptions.length === 0 && featureSubscriptions.length === 0 ? (
                <div className="admin-data-table__empty">{t("admin.noData")}</div>
              ) : null}
              {subscriptions.map((item) => (
                <article key={item.id} className="admin-data-table__card">
                  <div className="admin-data-table__card-head">
                    <div className="admin-data-table__card-title">{item.entityName}</div>
                    <div className="admin-data-table__card-sub">
                      {item.scope === "site" ? t("admin.site") : t("admin.place")} · {item.plan} ·{" "}
                      {item.status}
                    </div>
                  </div>
                  <dl className="admin-data-table__card-fields">
                    <div className="admin-data-table__card-field">
                      <dt>{t("admin.validUntil")}</dt>
                      <dd>{formatAdminDate(item.validUntil)}</dd>
                    </div>
                    <div className="admin-data-table__card-field">
                      <dt>{t("admin.owner")}</dt>
                      <dd>
                        {item.owner.name}
                        <div style={{ fontSize: 12, color: "#666" }}>{item.owner.email}</div>
                      </dd>
                    </div>
                  </dl>
                  <div className="admin-data-table__card-actions">
                    <button type="button" className="admin-btn admin-btn--primary" onClick={() => handleEdit(item)}>
                      {t("admin.edit")}
                    </button>
                    <button type="button" className="admin-btn admin-btn--ghost" onClick={() => handleExtend(item)}>
                      {t("admin.extend30d")}
                    </button>
                    <button
                      type="button"
                      className="admin-btn admin-btn--ghost"
                      onClick={() => navigate(`/${lang}${item.adminUrl}`)}
                    >
                      {t("admin.open")}
                    </button>
                  </div>
                </article>
              ))}
              {featureSubscriptions.map((item) => {
                const entityName = item.placeId
                  ? item.place?.translations?.[0]?.name || item.placeId
                  : item.site?.translations?.[0]?.name || item.siteId;
                return (
                  <article key={`feature-${item.id}`} className="admin-data-table__card">
                    <div className="admin-data-table__card-head">
                      <div className="admin-data-table__card-title">{entityName}</div>
                      <div className="admin-data-table__card-sub">
                        {item.featureKey} · {item.status}
                      </div>
                    </div>
                    <dl className="admin-data-table__card-fields">
                      <div className="admin-data-table__card-field">
                        <dt>{t("admin.validUntil")}</dt>
                        <dd>
                          {item.currentPeriodEnd ? formatAdminDate(item.currentPeriodEnd) : "-"}
                        </dd>
                      </div>
                    </dl>
                    <div className="admin-data-table__card-actions">
                      <button
                        type="button"
                        className="admin-btn admin-btn--primary"
                        onClick={() => {
                          setIsEditingFeature(item.id);
                          setEditFeatureData({
                            scope: item.scope,
                            status: item.status,
                            currentPeriodEnd: item.currentPeriodEnd || undefined,
                            placeId: item.placeId || null,
                          });
                        }}
                      >
                        {t("admin.edit")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>

            <thead>
              <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.entity")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.plan")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.status")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.validUntil")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.owner")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.visitorLadder.meterShort")}
                </th>
                <th
                  style={{
                    padding: isMobile ? 8 : 12,
                    textAlign: "left",
                    fontSize: isMobile ? 11 : 12,
                    fontWeight: 600,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.actions")}
                </th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.length === 0 && featureSubscriptions.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding: 48,
                      textAlign: "center",
                      color: "#999",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    }}
                  >
                    {t("admin.noData")}
                  </td>
                </tr>
              ) : (
                subscriptions.map((item) => (
                  <tr key={item.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div>
                        <div
                          style={{
                            fontWeight: 500,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.entityName}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "#666",
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.scope === "site"
                            ? t("admin.site")
                            : t("admin.place")}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          background: getPlanColor(item.plan),
                          color: "white",
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.plan}
                      </span>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          background: getStatusColor(item.status),
                          color: "white",
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: 12,
                        fontSize: 14,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      }}
                    >
                      {formatAdminDate(item.validUntil)}
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div>
                        <div
                          style={{
                            fontSize: 14,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.owner.name}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "#666",
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.owner.email}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12, fontSize: 12, color: "#444" }}>
                      {item.scope === "site" ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span>
                            {formatCountForLang(item.visitorMeter ?? 0, i18n.language)} / 30d
                            {item.visitorMeterSource === "pageViews" ? " (pv)" : ""}
                          </span>
                          <span>
                            {item.manualOverride
                              ? t("admin.visitorLadder.overrideOn")
                              : t("admin.visitorLadder.overrideOff")}
                            {item.ladderSuspended
                              ? ` · ${t("admin.visitorLadder.held")}`
                              : ""}
                          </span>
                          {isEditing === item.id && (
                            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <input
                                type="checkbox"
                                checked={editData.manualOverride ?? item.manualOverride ?? true}
                                onChange={(e) =>
                                  setEditData({ ...editData, manualOverride: e.target.checked })
                                }
                              />
                              {t("admin.visitorLadder.override")}
                            </label>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {isEditing === item.id ? (
                          <>
                            <select
                              value={editData.plan || item.plan}
                              onChange={(e) =>
                                setEditData({
                                  ...editData,
                                  plan: e.target.value as "FREE" | "BASIC" | "PRO" | "BUSINESS",
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <option value="BASIC">BASIC</option>
                              <option value="PRO">PRO</option>
                              <option value="BUSINESS">BUSINESS</option>
                            </select>
                            <select
                              value={editData.status || item.status}
                              onChange={(e) =>
                                setEditData({
                                  ...editData,
                                  status: e.target.value as "ACTIVE" | "SUSPENDED" | "EXPIRED",
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <option value="ACTIVE">ACTIVE</option>
                              <option value="SUSPENDED">SUSPENDED</option>
                              <option value="EXPIRED">EXPIRED</option>
                            </select>
                            <input
                              type="date"
                              value={(() => {
                                if (!editData.validUntil) return "";
                                const d = new Date(editData.validUntil);
                                return Number.isNaN(d.getTime())
                                  ? ""
                                  : d.toISOString().split("T")[0];
                              })()}
                              onChange={(e) =>
                                setEditData({
                                  ...editData,
                                  validUntil: e.target.value ? e.target.value : null,
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            />
                            <button
                              onClick={() => handleSave(item)}
                              style={{
                                padding: "4px 8px",
                                background: "#22c55e",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.save")}
                            </button>
                            <button
                              onClick={() => setIsEditing(null)}
                              style={{
                                padding: "4px 8px",
                                background: "#6b7280",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.cancel")}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => handleEdit(item)}
                              style={{
                                padding: "4px 8px",
                                background: "var(--admin-primary)",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.edit")}
                            </button>
                            <button
                              onClick={() => handleExtend(item)}
                              style={{
                                padding: "4px 8px",
                                background: "#3b82f6",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.extend30d")}
                            </button>
                            {item.status === "ACTIVE" && (
                              <button
                                onClick={() => handleSuspend(item)}
                                style={{
                                  padding: "4px 8px",
                                  background: "#f59e0b",
                                  color: "white",
                                  border: "none",
                                  borderRadius: 4,
                                  fontSize: 12,
                                  cursor: "pointer",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                {t("admin.suspend")}
                              </button>
                            )}
                            <button
                              onClick={() => handleViewHistory(item)}
                              style={{
                                padding: "4px 8px",
                                background: "#8b5cf6",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.history")}
                            </button>
                            <button
                              onClick={() => navigate(`/${lang}${item.adminUrl}`)}
                              style={{
                                padding: "4px 8px",
                                background: "#6b7280",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.open")}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
              {/* Feature Subscriptions */}
              {featureSubscriptions.map((item) => {
                const entityName = item.placeId
                  ? item.place?.translations?.[0]?.name || item.placeId
                  : item.site?.translations?.[0]?.name || item.siteId;
                const isExpired = item.currentPeriodEnd
                  ? new Date(item.currentPeriodEnd) < new Date()
                  : false;
                const status = isExpired ? "canceled" : item.status;

                return (
                  <tr
                    key={`feature-${item.id}`}
                    style={{ borderBottom: "1px solid #e5e7eb", background: "#f9fafb" }}
                  >
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div>
                        <div
                          style={{
                            fontWeight: 500,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {entityName}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "#666",
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.scope === "place"
                            ? t("admin.floorplan.subscription.thisPlace")
                            : t("admin.floorplan.subscription.allPlaces")}{" "}
                          • {item.featureKey}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          background: "var(--admin-primary)",
                          color: "white",
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.planKey === "FP_1"
                          ? t("admin.floorplan.subscription.plan1")
                          : item.planKey}{" "}
                        (
                        {item.billingPeriod === "MONTHLY"
                          ? t("admin.monthly")
                          : t("admin.yearly")}
                        )
                      </span>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          background:
                            status === "active"
                              ? "#22c55e"
                              : status === "past_due"
                                ? "#f59e0b"
                                : status === "suspended"
                                  ? "#f59e0b"
                                  : "#dc2626",
                          color: "white",
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {status === "active"
                          ? t("admin.statusActive")
                          : status === "past_due"
                            ? t("admin.statusPastDue")
                            : status === "suspended"
                              ? t("admin.statusSuspended")
                              : status === "canceled"
                                ? t("admin.statusCanceled")
                                : status}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: 12,
                        fontSize: 14,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      }}
                    >
                      {item.currentPeriodEnd ? formatAdminDate(item.currentPeriodEnd) : "-"}
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div
                        style={{
                          fontSize: 12,
                          color: "#666",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {item.scope === "place"
                          ? t("admin.floorplan.subscription.thisPlace")
                          : t("admin.floorplan.subscription.allPlaces")}
                      </div>
                    </td>
                    <td style={{ padding: isMobile ? 8 : 12 }}>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {isEditingFeature === item.id ? (
                          <>
                            <select
                              value={editFeatureData.scope || item.scope}
                              onChange={(e) =>
                                setEditFeatureData({
                                  ...editFeatureData,
                                  scope: e.target.value as "place" | "site",
                                  placeId:
                                    e.target.value === "place" ? item.placeId || undefined : null,
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <option value="place">
                                {t("admin.floorplan.subscription.thisPlace")}
                              </option>
                              <option value="site">
                                {t("admin.floorplan.subscription.allPlaces")}
                              </option>
                            </select>
                            <select
                              value={editFeatureData.status || item.status}
                              onChange={(e) =>
                                setEditFeatureData({
                                  ...editFeatureData,
                                  status: e.target.value as
                                    | "active"
                                    | "past_due"
                                    | "canceled"
                                    | "suspended",
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <option value="active">active</option>
                              <option value="past_due">past_due</option>
                              <option value="suspended">suspended</option>
                              <option value="canceled">canceled</option>
                            </select>
                            <input
                              type="date"
                              value={
                                editFeatureData.currentPeriodEnd
                                  ? new Date(editFeatureData.currentPeriodEnd)
                                      .toISOString()
                                      .split("T")[0]
                                  : ""
                              }
                              onChange={(e) =>
                                setEditFeatureData({
                                  ...editFeatureData,
                                  currentPeriodEnd: e.target.value ? e.target.value : undefined,
                                })
                              }
                              style={{
                                padding: "4px 8px",
                                fontSize: 12,
                                border: "1px solid #e5e7eb",
                                borderRadius: 4,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            />
                            <button
                              onClick={async () => {
                                try {
                                  await updateFeatureSubscription(item.id, editFeatureData);
                                  showToast(t("admin.subscriptions.updated"), "success");
                                  setIsEditingFeature(null);
                                  loadData();
                                } catch (err) {
                                  showToast(t("admin.errors.updateFailed"), "error");
                                }
                              }}
                              style={{
                                padding: "4px 8px",
                                background: "#22c55e",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.save")}
                            </button>
                            <button
                              onClick={() => setIsEditingFeature(null)}
                              style={{
                                padding: "4px 8px",
                                background: "#6b7280",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.cancel")}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => {
                                setIsEditingFeature(item.id);
                                setEditFeatureData({
                                  scope: item.scope,
                                  status: item.status,
                                  currentPeriodEnd: item.currentPeriodEnd || undefined,
                                  placeId: item.placeId || null,
                                });
                              }}
                              style={{
                                padding: "4px 8px",
                                background: "var(--admin-primary)",
                                color: "white",
                                border: "none",
                                borderRadius: 4,
                                fontSize: 12,
                                cursor: "pointer",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              {t("admin.edit")}
                            </button>
                            {item.status === "active" && (
                              <>
                                <button
                                  onClick={async () => {
                                    if (
                                      confirm(
                                        t("admin.subscription.suspendConfirm")
                                      )
                                    ) {
                                      try {
                                        await suspendFeatureSubscription(item.id);
                                        showToast(
                                          t("admin.subscription.suspended"),
                                          "success"
                                        );
                                        loadData();
                                      } catch (err) {
                                        showToast(t("admin.errors.updateFailed"), "error");
                                      }
                                    }
                                  }}
                                  style={{
                                    padding: "4px 8px",
                                    background: "#f59e0b",
                                    color: "white",
                                    border: "none",
                                    borderRadius: 4,
                                    fontSize: 12,
                                    cursor: "pointer",
                                    fontFamily:
                                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                  }}
                                >
                                  {t("admin.suspend")}
                                </button>
                                <button
                                  onClick={async () => {
                                    if (
                                      confirm(
                                        t("admin.subscription.cancelConfirm")
                                      )
                                    ) {
                                      try {
                                        await cancelFeatureSubscription(item.id);
                                        showToast(
                                          t("admin.subscription.cancelled"),
                                          "success"
                                        );
                                        loadData();
                                      } catch (err) {
                                        showToast(t("admin.errors.updateFailed"), "error");
                                      }
                                    }
                                  }}
                                  style={{
                                    padding: "4px 8px",
                                    background: "#ef4444",
                                    color: "white",
                                    border: "none",
                                    borderRadius: 4,
                                    fontSize: 12,
                                    cursor: "pointer",
                                    fontFamily:
                                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                  }}
                                >
                                  {t("admin.subscription.cancelButton")}
                                </button>
                              </>
                            )}
                            {(item.status === "canceled" || item.status === "suspended") && (
                              <button
                                onClick={async () => {
                                  try {
                                    await resumeFeatureSubscription(item.id);
                                    showToast(
                                      t("admin.subscription.resumed"),
                                      "success"
                                    );
                                    loadData();
                                  } catch (err) {
                                    showToast(t("admin.errors.updateFailed"), "error");
                                  }
                                }}
                                style={{
                                  padding: "4px 8px",
                                  background: "#10b981",
                                  color: "white",
                                  border: "none",
                                  borderRadius: 4,
                                  fontSize: 12,
                                  cursor: "pointer",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                {t("admin.subscription.resume")}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
        {total + featureSubscriptionsTotal > pageSize && (
          <div
            style={{
              padding: isMobile ? 12 : 16,
              display: "flex",
              flexDirection: isMobile ? "column" : "row",
              justifyContent: "space-between",
              alignItems: isMobile ? "stretch" : "center",
              gap: isMobile ? 12 : 0,
            }}
          >
            <div
              style={{
                fontSize: isMobile ? 12 : 14,
                color: "#666",
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                textAlign: isMobile ? "center" : "left",
              }}
            >
              {t("admin.showing")} {page * pageSize + 1}-
              {Math.min((page + 1) * pageSize, total + featureSubscriptionsTotal)}{" "}
              {t("admin.of")} {total + featureSubscriptionsTotal}
            </div>
            <div
              style={{ display: "flex", gap: 8, justifyContent: isMobile ? "center" : "flex-end" }}
            >
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page === 0}
                style={{
                  padding: isMobile ? "10px 16px" : "8px 16px",
                  background: page === 0 ? "#f3f4f6" : "var(--admin-primary)",
                  color: page === 0 ? "#9ca3af" : "white",
                  border: "none",
                  borderRadius: 6,
                  cursor: page === 0 ? "not-allowed" : "pointer",
                  fontSize: isMobile ? 14 : 14,
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                }}
              >
                {t("admin.previous")}
              </button>
              <button
                onClick={() => setPage(page + 1)}
                disabled={(page + 1) * pageSize >= total}
                style={{
                  padding: isMobile ? "10px 16px" : "8px 16px",
                  background: (page + 1) * pageSize >= total ? "#f3f4f6" : "var(--admin-primary)",
                  color: (page + 1) * pageSize >= total ? "#9ca3af" : "white",
                  border: "none",
                  borderRadius: 6,
                  cursor: (page + 1) * pageSize >= total ? "not-allowed" : "pointer",
                  fontSize: isMobile ? 14 : 14,
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                }}
              >
                {t("admin.next")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* History Modal */}
      {historyModalOpen && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: isMobile ? 16 : 24,
          }}
          onClick={() => {
            setHistoryModalOpen(null);
            setHistoryPage(0);
            setCurrentHistoryItem(null);
          }}
        >
          <div
            style={{
              background: "white",
              borderRadius: 12,
              padding: isMobile ? 16 : 24,
              maxWidth: isMobile ? "100%" : 800,
              maxHeight: "90vh",
              overflow: "auto",
              width: "100%",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 20,
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: isMobile ? 18 : 24,
                  fontWeight: 600,
                  fontFamily:
                    "var(--admin-font-display)",
                }}
              >
                {t("admin.subscriptionHistory")}
              </h2>
              <button
                onClick={() => {
                  setHistoryModalOpen(null);
                  setHistoryPage(0);
                  setCurrentHistoryItem(null);
                }}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: 24,
                  cursor: "pointer",
                  color: "#666",
                  padding: 0,
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ×
              </button>
            </div>

            {isLoadingHistory ? null : history.length === 0 ? (
              <div
                style={{
                  padding: 48,
                  textAlign: "center",
                  color: "#999",
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                }}
              >
                {t("admin.noHistory")}
              </div>
            ) : (
              <>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {history.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        padding: 16,
                        background: "#f9fafb",
                        borderRadius: 8,
                        border: "1px solid #e5e7eb",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          marginBottom: 8,
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 600,
                              marginBottom: 4,
                              fontFamily:
                                '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                            }}
                          >
                            {item.changeType === "PLAN_CHANGE" &&
                              (t("admin.planChange"))}
                            {item.changeType === "STATUS_CHANGE" &&
                              (t("admin.statusChange"))}
                            {item.changeType === "PAYMENT" && (t("admin.payment"))}
                            {item.changeType === "EXTENSION" &&
                              (t("admin.extension"))}
                            {item.changeType === "CREATED" && (t("admin.created"))}
                            {item.changeType === "UPDATE" && (t("admin.update"))}
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: "#666",
                              fontFamily:
                                '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                            }}
                          >
                            {formatDateTime(item.createdAt, i18n.language)}
                          </div>
                        </div>
                      </div>

                      {item.changeType === "PLAN_CHANGE" && (
                        <div
                          style={{
                            marginTop: 8,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          <div style={{ fontSize: 14, marginBottom: 4 }}>
                            <span style={{ color: "#666" }}>{t("admin.from")}: </span>
                            <span style={{ fontWeight: 600 }}>{item.oldPlan || "N/A"}</span>
                            <span style={{ margin: "0 8px", color: "#999" }}>→</span>
                            <span style={{ color: "#666" }}>{t("admin.to")}: </span>
                            <span style={{ fontWeight: 600 }}>{item.newPlan || "N/A"}</span>
                          </div>
                        </div>
                      )}

                      {item.changeType === "STATUS_CHANGE" && (
                        <div
                          style={{
                            marginTop: 8,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          <div style={{ fontSize: 14, marginBottom: 4 }}>
                            <span style={{ color: "#666" }}>{t("admin.from")}: </span>
                            <span style={{ fontWeight: 600 }}>{item.oldStatus || "N/A"}</span>
                            <span style={{ margin: "0 8px", color: "#999" }}>→</span>
                            <span style={{ color: "#666" }}>{t("admin.to")}: </span>
                            <span style={{ fontWeight: 600 }}>{item.newStatus || "N/A"}</span>
                          </div>
                        </div>
                      )}

                      {item.paymentDueDate && (
                        <div
                          style={{
                            marginTop: 8,
                            fontSize: 14,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          <span style={{ color: "#666" }}>
                            {t("admin.paymentDue")}:{" "}
                          </span>
                          <span style={{ fontWeight: 600, color: "#f59e0b" }}>
                            {formatDate(item.paymentDueDate, i18n.language)}
                          </span>
                        </div>
                      )}

                      {item.amountCents && (
                        <div
                          style={{
                            marginTop: 4,
                            fontSize: 14,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          <span style={{ color: "#666" }}>{t("admin.amount")}: </span>
                          <span style={{ fontWeight: 600 }}>
                            {formatCurrency(item.amountCents, item.currency)}
                          </span>
                        </div>
                      )}

                      {item.note && (
                        <div
                          style={{
                            marginTop: 8,
                            padding: 8,
                            background: "white",
                            borderRadius: 4,
                            fontSize: 13,
                            color: "#666",
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {item.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Pagination for history */}
                {historyTotal > historyPageSize && (
                  <div
                    style={{
                      marginTop: 20,
                      paddingTop: 20,
                      borderTop: "1px solid #e5e7eb",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 14,
                        color: "#666",
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      }}
                    >
                      {t("admin.showing")} {historyPage * historyPageSize + 1}-
                      {Math.min((historyPage + 1) * historyPageSize, historyTotal)}{" "}
                      {t("admin.of")} {historyTotal}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => {
                          if (currentHistoryItem && historyPage > 0) {
                            handleViewHistory(currentHistoryItem, historyPage - 1);
                          }
                        }}
                        disabled={historyPage === 0}
                        style={{
                          padding: "8px 16px",
                          background: historyPage === 0 ? "#e5e7eb" : "var(--admin-primary)",
                          color: historyPage === 0 ? "#999" : "white",
                          border: "none",
                          borderRadius: 6,
                          fontSize: 14,
                          cursor: historyPage === 0 ? "not-allowed" : "pointer",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {t("admin.previous")}
                      </button>
                      <button
                        onClick={() => {
                          if (
                            currentHistoryItem &&
                            (historyPage + 1) * historyPageSize < historyTotal
                          ) {
                            handleViewHistory(currentHistoryItem, historyPage + 1);
                          }
                        }}
                        disabled={(historyPage + 1) * historyPageSize >= historyTotal}
                        style={{
                          padding: "8px 16px",
                          background:
                            (historyPage + 1) * historyPageSize >= historyTotal
                              ? "#e5e7eb"
                              : "var(--admin-primary)",
                          color:
                            (historyPage + 1) * historyPageSize >= historyTotal ? "#999" : "white",
                          border: "none",
                          borderRadius: 6,
                          fontSize: 14,
                          cursor:
                            (historyPage + 1) * historyPageSize >= historyTotal
                              ? "not-allowed"
                              : "pointer",
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        {t("admin.next")}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Event Log Section */}
      <div
        style={{
          marginTop: 48,
          padding: isMobile ? 16 : 24,
          background: "white",
          borderRadius: 12,
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
        }}
      >
        <h2
          style={{
            margin: 0,
            marginBottom: 24,
            fontSize: isMobile ? 20 : 24,
            fontWeight: 600,
            fontFamily:
              "var(--admin-font-display)",
            color: "#333",
          }}
        >
          {t("admin.eventLog.title")}
        </h2>

        {isLoadingEventLogs ? null : eventLogs.length === 0 ? (
          <div
            style={{
              padding: 48,
              textAlign: "center",
              color: "#999",
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
          >
            {t("admin.eventLog.noLogs")}
          </div>
        ) : (
          <>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "2px solid #e5e7eb", background: "#f9fafb" }}>
                    <th
                      style={{
                        padding: 12,
                        textAlign: "left",
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        color: "#374151",
                      }}
                    >
                      {t("admin.eventLog.date")}
                    </th>
                    <th
                      style={{
                        padding: 12,
                        textAlign: "left",
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        color: "#374151",
                      }}
                    >
                      {t("admin.eventLog.user")}
                    </th>
                    <th
                      style={{
                        padding: 12,
                        textAlign: "left",
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        color: "#374151",
                      }}
                    >
                      {t("admin.eventLog.action")}
                    </th>
                    <th
                      style={{
                        padding: 12,
                        textAlign: "left",
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        color: "#374151",
                      }}
                    >
                      {t("admin.eventLog.description")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {eventLogs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                      <td
                        style={{
                          padding: 12,
                          fontSize: 14,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          color: "#666",
                        }}
                      >
                        {formatDateTime(log.createdAt, i18n.language)}
                      </td>
                      <td
                        style={{
                          padding: 12,
                          fontSize: 14,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 500, color: "#333" }}>
                            {formatPersonName(log.user, i18n.language)}
                          </div>
                          <div style={{ fontSize: 12, color: "#666" }}>{log.user.email}</div>
                        </div>
                      </td>
                      <td style={{ padding: 12 }}>
                        <span
                          style={{
                            padding: "4px 8px",
                            background:
                              log.action === "create"
                                ? "#10b981"
                                : log.action === "update"
                                  ? "#3b82f6"
                                  : log.action === "delete"
                                    ? "#ef4444"
                                    : "#6b7280",
                            color: "white",
                            borderRadius: 4,
                            fontSize: 12,
                            fontWeight: 600,
                            fontFamily:
                              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          }}
                        >
                          {t(`admin.eventLog.actions.${log.action.toLowerCase()}`, {
                            defaultValue: log.action,
                          })}
                        </span>
                      </td>
                      <td
                        style={{
                          padding: 12,
                          fontSize: 14,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          color: "#666",
                        }}
                      >
                        {log.description || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination for event logs */}
            {eventLogTotal > eventLogPageSize && (
              <div
                style={{
                  marginTop: 20,
                  paddingTop: 20,
                  borderTop: "1px solid #e5e7eb",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    color: "#666",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  }}
                >
                  {t("admin.showing")} {eventLogPage * eventLogPageSize + 1}-
                  {Math.min((eventLogPage + 1) * eventLogPageSize, eventLogTotal)}{" "}
                  {t("admin.of")} {eventLogTotal}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setEventLogPage(Math.max(0, eventLogPage - 1))}
                    disabled={eventLogPage === 0}
                    style={{
                      padding: "8px 16px",
                      background: eventLogPage === 0 ? "#e5e7eb" : "var(--admin-primary)",
                      color: eventLogPage === 0 ? "#999" : "white",
                      border: "none",
                      borderRadius: 6,
                      fontSize: 14,
                      cursor: eventLogPage === 0 ? "not-allowed" : "pointer",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    }}
                  >
                    {t("admin.previous")}
                  </button>
                  <button
                    onClick={() => setEventLogPage(eventLogPage + 1)}
                    disabled={(eventLogPage + 1) * eventLogPageSize >= eventLogTotal}
                    style={{
                      padding: "8px 16px",
                      background:
                        (eventLogPage + 1) * eventLogPageSize >= eventLogTotal
                          ? "#e5e7eb"
                          : "var(--admin-primary)",
                      color:
                        (eventLogPage + 1) * eventLogPageSize >= eventLogTotal ? "#999" : "white",
                      border: "none",
                      borderRadius: 6,
                      fontSize: 14,
                      cursor:
                        (eventLogPage + 1) * eventLogPageSize >= eventLogTotal
                          ? "not-allowed"
                          : "pointer",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    }}
                  >
                    {t("admin.next")}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
