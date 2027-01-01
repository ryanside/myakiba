import type { InferOk } from "better-result";
import { createElement } from "react";
import { ToastLink } from "@/components/toast-link";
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
  return cleared === 1
    ? "Release date cleared on 1 item in your collection. Edit it to select a release."
    : `Release date cleared on ${cleared} items in your collection. Edit them to select a release.`;
}

type Refreshed = InferOk<Awaited<ReturnType<typeof refreshItemWithExtension>>>;

export function refreshWarning(
  _externalId: number,
  { picture, selections }: Pick<Refreshed, "picture" | "selections">,
): FailureToast | undefined {
  const overQuota = picture === "over_quota";
  if (!overQuota && selections.cleared === 0) return;
  return {
    title: overQuota ? "New picture not saved" : "Item details refreshed",
    description: [
      ...(overQuota ? [PICTURE_QUOTA_FULL] : []),
      ...(selections.cleared > 0 ? [clearedReleasesText(selections.cleared)] : []),
    ].join("\n"),
  };
}

export function refreshWarningWithView(
  externalId: number,
  refreshed: Parameters<typeof refreshWarning>[1],
): FailureToast | undefined {
  const warning = refreshWarning(externalId, refreshed);
  if (warning === undefined || refreshed.selections.cleared === 0) return warning;
  const destination = { to: "/item/$externalId", params: { externalId } } as const;
  return { ...warning, data: { link: createElement(ToastLink, { destination, label: "View" }) } };
}

export const refreshItemCommand = defineCommand({
  invalidates: refreshResultFamilies,
  persist: (externalId: number) => refreshItemWithExtension(externalId),
  successTitle: (_externalId, refreshed) => {
    if (refreshed.picture === "over_quota" || refreshed.selections.cleared > 0) return;
    return refreshed.saved === "refreshed"
      ? "Item details refreshed"
      : "Item details are up to date";
  },
  warningToast: refreshWarning,
  failureToast: withReason(() => "Failed to request item refresh"),
});
