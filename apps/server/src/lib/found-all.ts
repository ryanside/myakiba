export function foundAll(ids: readonly string[], touched: number): boolean {
  return ids.length > 0 && touched === new Set(ids).size;
}
