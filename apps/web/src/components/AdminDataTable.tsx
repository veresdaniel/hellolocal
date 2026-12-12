import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminRowActions } from "./AdminRowActions";
import { Pagination } from "./Pagination";
import { ADMIN_DEFAULT_PAGE_SIZE, columnFilterOptions, filterAndSortRows } from "./adminTableModel";
import { ColumnFilterCombobox } from "./ColumnFilterCombobox";
import { useAdminListState } from "./useAdminListState";
import { useIsMobileAdmin } from "../hooks/useIsMobileAdmin";
import "../styles/admin-data-table.css";

export type AdminDataColumn<T> = {
  key: string;
  label: string;
  render: (item: T) => ReactNode;
  /** Plain text for sort and the column filter. Falls back to rendered text. */
  getText?: (item: T) => string;
  sortable?: boolean;
  filterable?: boolean;
  align?: "left" | "center" | "right";
  width?: string;
};

export type AdminDataTablePagination = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
};

export type AdminMobileCardField<T> = {
  key: string;
  icon?: string;
  label?: string;
  render: (item: T) => ReactNode;
  condition?: (item: T) => boolean;
};

export type AdminMobileCardConfig<T> = {
  title: (item: T) => ReactNode;
  subtitle?: (item: T) => ReactNode;
  /** Compact chips / pills under the subtitle (wrap left — not a label|value grid). */
  meta?: (item: T) => ReactNode;
  fields?: AdminMobileCardField<T>[];
};

export type AdminDataTableProps<T> = {
  items: T[];
  getItemId: (item: T) => string;
  columns: AdminDataColumn<T>[];
  actions?: (item: T) => ReactNode;
  onView?: (item: T) => void;
  onAnalytics?: (item: T) => void;
  onPriceList?: (item: T) => void;
  showPriceList?: (item: T) => boolean;
  onStatus?: (item: T) => void;
  statusLabel?: string | ((item: T) => string);
  statusKind?: (item: T) => "activate" | "deactivate";
  showStatus?: (item: T) => boolean;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  showView?: (item: T) => boolean;
  actionsLabel?: string;
  isLoading?: boolean;
  emptyMessage?: ReactNode;
  className?: string;
  /**
   * When set, `items` is the current server page and is not sliced again.
   * Column filters and sort still apply to the loaded rows.
   */
  pagination?: AdminDataTablePagination;
  defaultPageSize?: number;
  /** Keeps filters, sort, page and page size in the URL and session storage. */
  stateKey?: string;
  /** New order of the visible row ids after a drag. The caller persists it. */
  onReorder?: (orderedIds: string[]) => void;
  /** Preferred mobile card layout; when omitted, columns[0] is the title and the rest become labeled rows. */
  mobileCard?: AdminMobileCardConfig<T>;
  /** Optional full-width search shown above mobile cards (AdminResponsiveTable wires this). */
  mobileSearch?: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
  };
};

export function AdminDataTable<T>({
  items,
  getItemId,
  columns,
  actions,
  onView,
  onAnalytics,
  onPriceList,
  showPriceList,
  onStatus,
  statusLabel,
  statusKind,
  showStatus,
  onEdit,
  onDelete,
  showView,
  actionsLabel,
  isLoading = false,
  emptyMessage,
  className,
  pagination,
  defaultPageSize = ADMIN_DEFAULT_PAGE_SIZE,
  stateKey = "list",
  onReorder,
  mobileCard,
  mobileSearch,
}: AdminDataTableProps<T>) {
  const { t } = useTranslation();
  const isMobile = useIsMobileAdmin();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  const [query, setQuery] = useAdminListState(stateKey);
  const { sort, filters } = query;
  const itemKey = items.map(getItemId).join("\n");
  useEffect(() => {
    setLocalOrder(null);
  }, [itemKey]);

  const orderedItems = useMemo(() => {
    if (!localOrder) return items;
    const byId = new Map(items.map((item) => [getItemId(item), item]));
    const next = localOrder.map((id) => byId.get(id)).filter((item): item is T => item != null);
    const seen = new Set(localOrder);
    for (const item of items) {
      if (!seen.has(getItemId(item))) next.push(item);
    }
    return next;
  }, [items, localOrder, getItemId]);

  const prepared = useMemo(
    () => filterAndSortRows(orderedItems, columns, filters, sort),
    [orderedItems, columns, filters, sort]
  );
  const filterOptions = useMemo(() => {
    const next = new Map<string, string[]>();
    for (const column of columns) {
      if (column.filterable === false) continue;
      next.set(column.key, columnFilterOptions(items, columns, filters, column.key));
    }
    return next;
  }, [items, columns, filters]);

  const page = pagination ? pagination.page : query.page;
  const pageSize = pagination ? pagination.pageSize : query.pageSize || defaultPageSize;
  const setPage = (next: number) => {
    const page = Math.max(1, next);
    setQuery((prev) => (prev.page === page ? prev : { ...prev, page }));
    pagination?.onPageChange(page);
  };
  const setPageSize = (next: number) => {
    setQuery((prev) =>
      prev.pageSize === next && prev.page === 1 ? prev : { ...prev, pageSize: next, page: 1 }
    );
    if (pagination) pagination.onPageSizeChange(next);
  };

  const clientTotal = prepared.length;
  const clientTotalPages = Math.max(1, Math.ceil(clientTotal / Math.max(1, pageSize)) || 1);
  const safePage = Math.min(Math.max(1, page), clientTotalPages);

  useEffect(() => {
    if (!pagination && page !== safePage) setPage(safePage);
  }, [pagination, page, safePage]);

  const pageItems = pagination
    ? prepared
    : prepared.slice((safePage - 1) * pageSize, safePage * pageSize);

  const footerPage = pagination?.page ?? safePage;
  const footerSize = pagination?.pageSize ?? pageSize;
  const footerTotal = pagination?.total ?? clientTotal;
  const footerPages = pagination
    ? Math.max(1, Math.ceil(footerTotal / Math.max(1, footerSize)) || 1)
    : clientTotalPages;
  const hasActions = Boolean(
    actions || onView || onAnalytics || onPriceList || onStatus || onEdit || onDelete
  );

  const toggleSort = (key: string) => {
    setQuery((current) => {
      const active = current.sort;
      const sort =
        !active || active.key !== key
          ? { key, dir: "asc" as const }
          : active.dir === "asc"
            ? { key, dir: "desc" as const }
            : null;
      return { ...current, sort, page: pagination ? current.page : 1 };
    });
    if (pagination) setPage(1);
  };

  const setFilter = (key: string, value: string) => {
    setQuery((current) => ({
      ...current,
      filters: { ...current.filters, [key]: value },
      page: pagination ? current.page : 1,
    }));
    if (pagination) setPage(1);
  };

  const renderRowActions = (item: T) => {
    // Price list stays a dedicated desktop column; icon only on mobile cards.
    const priceListAction =
      isMobile && onPriceList && (!showPriceList || showPriceList(item))
        ? () => onPriceList(item)
        : undefined;
    if (onView || onAnalytics || priceListAction || onStatus || onEdit || onDelete) {
      return (
        <AdminRowActions
          onView={
            onView && (!showView || showView(item)) ? () => onView(item) : undefined
          }
          onAnalytics={onAnalytics ? () => onAnalytics(item) : undefined}
          onPriceList={priceListAction}
          onStatus={
            onStatus && (!showStatus || showStatus(item))
              ? () => onStatus(item)
              : undefined
          }
          statusLabel={typeof statusLabel === "function" ? statusLabel(item) : statusLabel}
          statusKind={statusKind?.(item)}
          onEdit={onEdit ? () => onEdit(item) : undefined}
          onDelete={onDelete ? () => onDelete(item) : undefined}
        />
      );
    }
    return actions?.(item) ?? null;
  };

  type CardRow = { key: string; label?: string; node: ReactNode };
  const cardRowsFor = (item: T): CardRow[] => {
    // Explicit fields (including []) wins — empty means meta/actions only, no column dump.
    if (mobileCard?.fields) {
      const titleKey = columns[0]?.key;
      return mobileCard.fields
        .filter((field) => !field.condition || field.condition(item))
        // Title already lives in the card head — skip duplicate field rows.
        .filter((field) => !(mobileCard.title && titleKey && field.key === titleKey))
        .map((field) => ({
          key: field.key,
          label: field.label,
          node: field.render(item),
        }));
    }
    return columns.slice(1).map((column) => ({
      key: column.key,
      label: column.label,
      node: column.render(item),
    }));
  };

  const filterableColumns = columns.filter((column) => column.filterable !== false);
  const activeFilterCount = filterableColumns.reduce(
    (count, column) => count + (filters[column.key] ? 1 : 0),
    0
  );
  const emptyLabel = emptyMessage || t("admin.table.noData");

  const paginationEl = (
    <Pagination
      currentPage={footerPage}
      totalPages={footerPages}
      total={footerTotal}
      limit={footerSize}
      onPageChange={pagination ? pagination.onPageChange : setPage}
      onLimitChange={setPageSize}
    />
  );

  // Phone: never mount <table> — stacked cards only (global admin list contract).
  if (isMobile) {
    return (
      <div className={`admin-data-table is-mobile${className ? ` ${className}` : ""}`}>
        {mobileSearch ? (
          <div className="admin-data-table__search">
            <input
              type="search"
              className="admin-input"
              value={mobileSearch.value}
              placeholder={mobileSearch.placeholder || t("common.search")}
              aria-label={mobileSearch.placeholder || t("common.search")}
              onChange={(event) => mobileSearch.onChange(event.target.value)}
            />
          </div>
        ) : null}

        {filterableColumns.length > 0 ? (
          <div className="admin-data-table__mobile-filters">
            <button
              type="button"
              className="admin-data-table__filters-toggle"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              {t("admin.table.filters", { defaultValue: "Szűrők" })}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              <span aria-hidden="true">{filtersOpen ? "▴" : "▾"}</span>
            </button>
            {filtersOpen ? (
              <div className="admin-data-table__mobile-filters-body">
                {filterableColumns.map((column) => (
                  <label
                    key={`m-filter-${column.key}`}
                    className="admin-data-table__mobile-filter"
                  >
                    <span>{column.label}</span>
                    <ColumnFilterCombobox
                      value={filters[column.key] || ""}
                      options={filterOptions.get(column.key) || []}
                      ariaLabel={t("admin.table.filterColumn", { column: column.label })}
                      placeholder={t("admin.table.filterPlaceholder")}
                      onChange={(value) => setFilter(column.key, value)}
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="admin-data-table__cards">
          {isLoading ? (
            <div className="admin-data-table__empty">{t("common.loading")}…</div>
          ) : pageItems.length === 0 ? (
            <div className="admin-data-table__empty">{emptyLabel}</div>
          ) : (
            pageItems.map((item) => {
              const id = getItemId(item);
              const rows = cardRowsFor(item);
              return (
                <article key={id} className="admin-data-table__card">
                  <div className="admin-data-table__card-head">
                    <div className="admin-data-table__card-title-row">
                      <div className="admin-data-table__card-title">
                        {mobileCard?.title ? mobileCard.title(item) : columns[0]?.render(item)}
                      </div>
                      {mobileCard?.meta ? (
                        <div className="admin-data-table__card-meta">{mobileCard.meta(item)}</div>
                      ) : null}
                    </div>
                    {mobileCard?.subtitle ? (
                      <div className="admin-data-table__card-sub">
                        {mobileCard.subtitle(item)}
                      </div>
                    ) : null}
                  </div>
                  {rows.length > 0 ? (
                    <dl className="admin-data-table__card-fields">
                      {rows.map((row) => (
                        <div key={row.key} className="admin-data-table__card-field">
                          {row.label ? <dt>{row.label}</dt> : null}
                          <dd
                            className={
                              row.label ? undefined : "admin-data-table__card-field--bare"
                            }
                          >
                            {row.node}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {hasActions ? (
                    <div className="admin-data-table__card-actions">{renderRowActions(item)}</div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
        {paginationEl}
      </div>
    );
  }

  return (
    <div className={`admin-data-table${className ? ` ${className}` : ""}`}>
      <div className="admin-data-table__wrap">
        <table className="admin-data-table__table">
          <thead>
            <tr>
              <th className="admin-data-table__drag-col" />
              {columns.map((column) => {
                const sortable = column.sortable !== false;
                const active = sort?.key === column.key;
                return (
                  <th
                    key={column.key}
                    style={{ textAlign: column.align || "left", width: column.width }}
                    aria-sort={
                      active ? (sort?.dir === "asc" ? "ascending" : "descending") : "none"
                    }
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className={`admin-data-table__sort${active ? " is-active" : ""}`}
                        onClick={() => toggleSort(column.key)}
                      >
                        <span>{column.label}</span>
                        <span className="admin-data-table__sort-mark" aria-hidden="true">
                          {active ? (sort?.dir === "asc" ? "↑" : "↓") : "↕"}
                        </span>
                      </button>
                    ) : (
                      <span className="admin-data-table__label">{column.label}</span>
                    )}
                  </th>
                );
              })}
              {hasActions ? (
                <th className="admin-data-table__actions">
                  <span className="admin-data-table__label">
                    {actionsLabel || t("admin.table.actions")}
                  </span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            <tr className="admin-data-table__filters">
              <td className="admin-data-table__drag-col" />
              {columns.map((column) => (
                <td key={`${column.key}-filter`} style={{ textAlign: column.align || "left" }}>
                  {column.filterable === false ? null : (
                    <ColumnFilterCombobox
                      value={filters[column.key] || ""}
                      options={filterOptions.get(column.key) || []}
                      ariaLabel={t("admin.table.filterColumn", { column: column.label })}
                      placeholder={t("admin.table.filterPlaceholder")}
                      onChange={(value) => setFilter(column.key, value)}
                    />
                  )}
                </td>
              ))}
              {hasActions ? <td className="admin-data-table__actions" /> : null}
            </tr>
            {isLoading ? (
              <tr>
                <td
                  colSpan={columns.length + (hasActions ? 1 : 0) + 1}
                  className="admin-data-table__empty"
                >
                  {t("common.loading")}…
                </td>
              </tr>
            ) : pageItems.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (hasActions ? 1 : 0) + 1}
                  className="admin-data-table__empty"
                >
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              pageItems.map((item) => {
                const id = getItemId(item);
                return (
                  <tr
                    key={id}
                    className={dragId === id ? "is-dragging" : undefined}
                    onDragOver={(event) => {
                      event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (!dragId || dragId === id) return;
                      const ids = pageItems.map(getItemId);
                      const from = ids.indexOf(dragId);
                      const to = ids.indexOf(id);
                      if (from < 0 || to < 0) return;
                      ids.splice(from, 1);
                      ids.splice(to, 0, dragId);
                      setQuery((prev) => ({ ...prev, sort: null }));
                      if (onReorder) onReorder(ids);
                      else {
                        const full = localOrder ?? items.map(getItemId);
                        const visible = new Set(pageItems.map(getItemId));
                        const queue = [...ids];
                        setLocalOrder(
                          full.map((rowId) =>
                            visible.has(rowId) ? queue.shift() || rowId : rowId
                          )
                        );
                      }
                      setDragId(null);
                    }}
                  >
                    <td className="admin-data-table__drag-col">
                      <button
                        type="button"
                        className="admin-data-table__drag"
                        draggable
                        aria-label={t("admin.table.dragToReorder")}
                        onDragStart={(event) => {
                          setDragId(id);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", id);
                        }}
                        onDragEnd={() => setDragId(null)}
                      >
                        <span aria-hidden="true" />
                      </button>
                    </td>
                    {columns.map((column) => (
                      <td key={column.key} style={{ textAlign: column.align || "left" }}>
                        {column.render(item)}
                      </td>
                    ))}
                    {hasActions ? (
                      <td className="admin-data-table__actions">{renderRowActions(item)}</td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {paginationEl}
    </div>
  );
}
