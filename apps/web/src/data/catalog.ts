import type { QueryKey } from "@tanstack/react-query";

type FamilySpec =
  | {
      readonly kind: "persisted";
      readonly roots: readonly string[];
      readonly collectionWrites: boolean;
    }
  | { readonly kind: "live" | "account" | "static"; readonly roots: readonly string[] };

const catalog = {
  analytics: { kind: "persisted", roots: ["analytics"], collectionWrites: true },
  calendar: { kind: "persisted", roots: ["calendar", "releaseCalendar"], collectionWrites: true },
  collection: { kind: "persisted", roots: ["collection"], collectionWrites: true },
  commandSearch: { kind: "persisted", roots: ["app-command"], collectionWrites: true },
  dashboard: { kind: "persisted", roots: ["dashboard"], collectionWrites: true },
  entries: { kind: "persisted", roots: ["entries", "entry-names"], collectionWrites: false },
  entryUses: { kind: "persisted", roots: ["entry-uses"], collectionWrites: true },
  expenses: { kind: "persisted", roots: ["expenses"], collectionWrites: true },
  item: { kind: "persisted", roots: ["item"], collectionWrites: true },
  itemDatabase: { kind: "persisted", roots: ["item-database-items"], collectionWrites: true },
  lists: { kind: "persisted", roots: ["lists"], collectionWrites: true },
  orders: {
    kind: "persisted",
    roots: ["order", "orders", "orderItems", "orderItemReleases", "orderIdsAndTitles"],
    collectionWrites: true,
  },
  releases: { kind: "persisted", roots: ["itemReleases"], collectionWrites: false },
  trash: { kind: "persisted", roots: ["trash"], collectionWrites: true },
  vocabulary: { kind: "persisted", roots: ["vocabulary"], collectionWrites: true },
  wishlist: { kind: "persisted", roots: ["wishlist", "wishlistReleases"], collectionWrites: false },
  accountType: { kind: "account", roots: ["account-type"] },
  devices: { kind: "account", roots: ["devices"] },
  linkedAccounts: { kind: "account", roots: ["linked-accounts"] },
  usernameAvailability: { kind: "live", roots: ["username-availability"] },
  orderMergeDraft: { kind: "live", roots: ["orderMergeDraft"] },
  orderNewDraft: { kind: "live", roots: ["orderNewDraft"] },
  version: { kind: "static", roots: ["version"] },
} as const satisfies Record<string, FamilySpec>;

export type Family = keyof typeof catalog;
export type RootOf<F extends Family> = (typeof catalog)[F]["roots"][number];
type PersistedFamily = {
  [F in Family]: (typeof catalog)[F]["kind"] extends "persisted" ? F : never;
}[Family];

export type WritableFamily = {
  [F in Family]: (typeof catalog)[F]["kind"] extends "persisted" | "account" | "live" ? F : never;
}[Family];

const isPersisted = (family: Family): family is PersistedFamily =>
  catalog[family].kind === "persisted";

export type Families = readonly [PersistedFamily, ...PersistedFamily[]];

function nonEmpty(families: readonly PersistedFamily[]): Families {
  const [first, ...rest] = families;
  if (first === undefined) throw new Error("No cataloged family matches");
  return [first, ...rest];
}

export const refreshResultFamilies = nonEmpty(
  (Object.keys(catalog) as Family[]).filter(isPersisted),
);

export const collectionWriteFamilies = nonEmpty(
  refreshResultFamilies.filter((family) => catalog[family].collectionWrites),
);

export function inFamilies(queryKey: QueryKey, families: readonly Family[]): boolean {
  return families.some((family) =>
    (catalog[family].roots as readonly unknown[]).includes(queryKey[0]),
  );
}
