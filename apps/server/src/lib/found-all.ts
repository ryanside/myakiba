export function foundAll(ids: readonly string[], touched: number): boolean {
  return touched > 0 && touched === new Set(ids).size;
}
