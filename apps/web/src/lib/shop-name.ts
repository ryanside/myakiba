/** The Shop as a page shows it. A record with no Shop holds "", which no named Shop can be. */
export const shopName = (shop: string): string => shop || "Unassigned";
