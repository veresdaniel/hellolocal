/** Move the dragged ids into their new order, leaving every other row in place. */
export function reorderRows<T extends { id: string }>(rows: T[], ids: string[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const queue = ids.filter((id) => byId.has(id));
  const moving = new Set(queue);
  let cursor = 0;
  return rows.map((row) => {
    if (!moving.has(row.id)) return row;
    const next = byId.get(queue[cursor]);
    cursor += 1;
    return next || row;
  });
}
