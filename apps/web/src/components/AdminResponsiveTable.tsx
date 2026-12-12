// src/components/AdminResponsiveTable.tsx
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdminDataTable } from "./AdminDataTable";
import { TableSkeleton } from "./TableSkeleton";
import { useIsMobileAdmin } from "../hooks/useIsMobileAdmin";

export interface TableColumn<T> {
  key: string;
  label: string;
  render: (item: T) => ReactNode;
  width?: string;
  align?: "left" | "center" | "right";
  /** Plain text used for column sort and the filter under the title. */
  filterText?: (item: T) => string;
  sortable?: boolean;
  filterable?: boolean;
}

export interface CardField<T> {
  key: string;
  icon?: string;
  /** Optional label shown on mobile stacked cards. */
  label?: string;
  render: (item: T) => ReactNode;
  condition?: (item: T) => boolean;
}

export interface AdminResponsiveTableProps<T> {
  data: T[];
  getItemId: (item: T) => string;

  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchPlaceholder?: string;
  filterFn: (item: T, query: string) => boolean;

  columns: TableColumn<T>[];

  cardTitle: (item: T) => ReactNode;
  cardSubtitle?: (item: T) => ReactNode;
  /** Status chips: beside the title on desktop cards, full-width under the title on mobile. */
  cardMeta?: (item: T) => ReactNode;
  cardFields?: CardField<T>[];

  onEdit: (item: T) => void;
  onDelete: (item: T) => void;
  onView?: (item: T) => void;
  onAnalytics?: (item: T) => void;
  onPriceList?: (item: T) => void;
  shouldShowPriceList?: (item: T) => boolean;
  onStatus?: (item: T) => void;
  statusLabel?: string | ((item: T) => string);
  statusKind?: (item: T) => "activate" | "deactivate";
  shouldShowStatus?: (item: T) => boolean;
  shouldShowView?: (item: T) => boolean;

  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    onLimitChange: (limit: number) => void;
  };

  isLoading?: boolean;
  error?: string | null;
  emptyMessage?: ReactNode;
  onReorder?: (orderedIds: string[]) => void;
}

/**
 * Shared admin list: desktop table, mobile stacked cards (cardTitle / cardFields).
 * Mobile never mounts a &lt;table&gt; — AdminDataTable enforces cards under 768px.
 */
export function AdminResponsiveTable<T>({
  data,
  getItemId,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  filterFn,
  columns,
  cardTitle,
  cardSubtitle,
  cardMeta,
  cardFields = [],
  onEdit,
  onDelete,
  onView,
  onAnalytics,
  onPriceList,
  shouldShowPriceList,
  onStatus,
  statusLabel,
  statusKind,
  shouldShowStatus,
  shouldShowView,
  pagination,
  isLoading = false,
  error = null,
  emptyMessage,
  onReorder,
}: AdminResponsiveTableProps<T>) {
  const { t } = useTranslation();
  const isMobile = useIsMobileAdmin();

  if (!cardTitle || typeof cardTitle !== "function") {
    console.error("AdminResponsiveTable: cardTitle prop is required and must be a function");
  }

  const items = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return data;
    return data.filter((item) => filterFn(item, q));
  }, [data, searchQuery, filterFn]);

  if (isLoading) {
    return (
      <div style={{ minHeight: 400 }}>
        <TableSkeleton rows={5} columns={columns.length} isMobile={isMobile} />
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div
          style={{
            padding: "clamp(12px, 3vw, 16px)",
            marginBottom: 24,
            background: "linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)",
            color: "#991b1b",
            borderRadius: 12,
            border: "1px solid #fca5a5",
            fontSize: "clamp(13px, 3vw, 14px)",
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}

      <AdminDataTable
        items={items}
        getItemId={getItemId}
        emptyMessage={
          emptyMessage ||
          (searchQuery ? t("admin.table.noSearchResults") : t("admin.table.noData"))
        }
        columns={columns.map((col) => ({
          key: col.key,
          label: col.label,
          render: col.render,
          align: col.align,
          width: col.width,
          getText: col.filterText,
          sortable: col.sortable,
          filterable: col.filterable,
        }))}
        mobileCard={{
          title: cardTitle,
          subtitle: cardSubtitle,
          meta: cardMeta,
          fields: cardFields,
        }}
        mobileSearch={
          isMobile
            ? {
                value: searchQuery,
                onChange: onSearchChange,
                placeholder: searchPlaceholder,
              }
            : undefined
        }
        pagination={
          pagination
            ? {
                page: pagination.page,
                pageSize: pagination.limit,
                total: pagination.total,
                onPageChange: pagination.onPageChange,
                onPageSizeChange: pagination.onLimitChange,
              }
            : undefined
        }
        onEdit={onEdit}
        onDelete={onDelete}
        onView={onView}
        onAnalytics={onAnalytics}
        onPriceList={onPriceList}
        showPriceList={shouldShowPriceList}
        onStatus={onStatus}
        statusLabel={statusLabel}
        statusKind={statusKind}
        showStatus={shouldShowStatus}
        showView={shouldShowView}
        onReorder={onReorder}
      />
    </div>
  );
}
