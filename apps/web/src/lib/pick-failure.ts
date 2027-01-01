import { mfcItemUrl } from "@myakiba/contracts/add/constants";
import { ApiRejected } from "@/lib/errors/api-rejected";

export type PickFailure =
  | { readonly kind: "rejected"; readonly message: string }
  | { readonly kind: "unverified" }
  | { readonly kind: "busy" }
  | { readonly kind: "full" }
  | { readonly kind: "unsaved" }
  | { readonly kind: "stopped" };

type PickAction =
  | { readonly kind: "retry" }
  | { readonly kind: "open"; readonly label: string; readonly href: string };

export function pickFailureOf(cause: unknown): PickFailure {
  if (!ApiRejected.is(cause)) return { kind: "unsaved" };
  if (cause.status === 400) return { kind: "rejected", message: cause.message };
  if (cause.status === 403) return { kind: "unverified" };
  if (cause.status === 409) return { kind: "full" };
  if (cause.status === 429) return { kind: "busy" };
  return { kind: "unsaved" };
}

export const PICTURE_QUOTA_FULL = "2 GB picture limit reached";

export const EXTENSION_STOPPED_TEXT = "Extension stopped. Reload to see your picks.";

const RETRY: PickAction = { kind: "retry" };

type PickFailureCopy = { readonly text: string; readonly actions: readonly PickAction[] };

export function pickFailureCopy(failure: PickFailure, mfcItemId: number): PickFailureCopy {
  switch (failure.kind) {
    case "rejected":
      return {
        text: failure.message,
        actions: [RETRY, { kind: "open", label: "Open on MFC", href: mfcItemUrl(mfcItemId) }],
      };
    case "unverified":
      return { text: "Verify your email to add these.", actions: [] };
    case "busy":
      return {
        text: "Too many added this hour. Try again soon.",
        actions: [RETRY],
      };
    case "unsaved":
      return { text: "Couldn't save this item", actions: [RETRY] };
    case "full":
      return { text: "Item Database is full", actions: [] };
    case "stopped":
      return { text: EXTENSION_STOPPED_TEXT, actions: [] };
  }
}
