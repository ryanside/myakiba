import type { InferOk } from "better-result";
import { createElement } from "react";
import { ToastLink } from "@/components/toast-link";
import { formatCount } from "@/lib/list-text";
import { PICTURE_QUOTA_FULL } from "@/lib/pick-failure";
import {
  getItem,
  getItemRelatedCollection,
  getItemRelatedOrders,
  getItemReleases,
} from "@/queries/item";
import { refreshResultFamilies } from "../catalog";
import { defineCommand, rootedRead, withReason } from "../client";
import type { FailureToast } from "../client";
import { refreshItemWithExtension } from "../item-refresh";

const cache = { staleTime: 1000 * 60 * 5, retry: false } as const;

export const items = {
  detail: rootedRead("item", {
    key: (externalId: number) => ["item", externalId] as const,
    load: getItem,
    ...cache,
  }),
  relatedOrders: rootedRead("item", {
    key: (externalId: number) => ["item", externalId, "itemRelatedOrders"] as const,
    load: getItemRelatedOrders,
    ...cache,
  }),
  relatedCollection: rootedRead("item", {
    key: (externalId: number) => ["item", externalId, "itemRelatedCollection"] as const,
    load: getItemRelatedCollection,
    ...cache,
  }),
  releases: rootedRead("releases", {
    key: (itemId: string) => ["itemReleases", itemId] as const,
    load: getItemReleases,
    ...cache,
  }),
};

function clearedReleasesText(cleared: number): string {
  return `${formatCount(cleared, "release date", "release dates")} cleared. Edit to choose one.`;
}

type Refreshed = InferOk<Awaited<ReturnType<typeof refreshItemWithExtension>>>;

export function refreshWarning({
  picture,
  selections,
}: Pick<Refreshed, "picture" | "selections">): FailureToast | undefined {
  const overQuota = picture === "over_quota";
  if (!overQuota && selections.cleared === 0) return;
  return {
    title: overQuota ? "New picture not saved" : "Item details refreshed",
    description: [
      ...(overQuota ? [PICTURE_QUOTA_FULL] : []),
      ...(selections.cleared > 0 ? [clearedReleasesText(selections.cleared)] : []),
    ].join(".\n"),
  };
}

export function refreshWarningWithView(
  externalId: number,
  refreshed: Parameters<typeof refreshWarning>[0],
): FailureToast | undefined {
  const warning = refreshWarning(refreshed);
  if (warning === undefined || refreshed.selections.cleared === 0) return warning;
  const destination = { to: "/item/$externalId", params: { externalId } } as const;
  return { ...warning, data: { link: createElement(ToastLink, { destination, label: "View" }) } };
}

export const refreshItemCommand = defineCommand({
  invalidates: refreshResultFamilies,
  persist: (externalId: number) => refreshItemWithExtension(externalId),
  successTitle: (_externalId, refreshed) => {
    if (refreshed.picture === "over_quota" || refreshed.selections.cleared > 0) return;
    return refreshed.saved === "refreshed" ? "Item details refreshed" : "Item details up to date";
  },
  warningToast: (_externalId, refreshed) => refreshWarning(refreshed),
  failureToast: withReason(() => "Couldn't refresh item"),
});
