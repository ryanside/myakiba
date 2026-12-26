import { mfcItemId } from "@myakiba/mfc/page";
import type { MfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import type { InferOk } from "better-result";
import { ExtensionStopped } from "@/lib/errors/extension-stopped";
import { InvalidMfcItemId } from "@/lib/errors/invalid-mfc-item-id";
import { extensionBridge } from "@/lib/extension-bridge";
import { requireExtension } from "@/lib/extension-gate";
import type { ExtensionFetchEvent, ItemFetchFailure } from "@/lib/extension-bridge";
import { setExtensionPrompt } from "@/lib/extension-prompt";
import type { ExtensionPrompt } from "@/lib/extension-prompt";
import { accountToSendFor, sendFor } from "@/lib/signed-in-account";
import { requestRefresh } from "@/queries/item";
import type { ApiFailure } from "./api";
import { inUploadSlot } from "./upload-slots";

const QUEUED_PROMPT_DELAY_MS = 1000;

type StatusEvent = Extract<ExtensionFetchEvent, { readonly type: "status" }>;

type ItemPage = { readonly page: File; readonly picture?: File };

function itemPage(html: string, picture: Blob | null): ItemPage {
  const page = new File([html], "page.html", { type: "text/html" });
  if (picture === null) return { page };
  return { page, picture: new File([picture], "picture", { type: picture.type }) };
}

function promptFor(event: StatusEvent): ExtensionPrompt | null {
  switch (event.state) {
    case "queued":
      return { kind: "queued" };
    case "needs_user":
      return { kind: "needs_user", untilMs: event.untilMs };
    case "backing_off":
      return { kind: "backing_off", untilMs: event.untilMs };
    default:
      return null;
  }
}

async function fetchPageShowingPrompts(
  id: MfcItemId,
  signal: AbortSignal,
  onResponse: () => void,
): Promise<Result<ItemPage, ItemFetchFailure>> {
  const refreshId = `refresh:${id}`;
  let queuedPromptTimer: ReturnType<typeof setTimeout> | undefined;
  const show = (prompt: ExtensionPrompt | null) => {
    clearTimeout(queuedPromptTimer);
    if (prompt?.kind === "queued") {
      setExtensionPrompt(refreshId, null);
      queuedPromptTimer = setTimeout(
        () => setExtensionPrompt(refreshId, prompt),
        QUEUED_PROMPT_DELAY_MS,
      );
    } else {
      setExtensionPrompt(refreshId, prompt);
    }
  };
  let fetched: Result<ItemPage, ItemFetchFailure> = Result.err(new ExtensionStopped());
  try {
    for await (const event of extensionBridge.fetchItems([id], { signal })) {
      onResponse();
      if (event.type === "status") {
        show(promptFor(event));
        continue;
      }
      show(null);
      fetched = event.result.map(({ html, picture }) => itemPage(html, picture));
    }
  } finally {
    show(null);
  }
  return fetched;
}

type RefreshFailure = InvalidMfcItemId | ItemFetchFailure;

type Refreshed = InferOk<Awaited<ReturnType<typeof requestRefresh>>>;

type RefreshClock = {
  readonly after: (ms: number, fire: () => void) => () => void;
};

const refreshClock: RefreshClock = {
  after: (ms, fire) => {
    const timer = setTimeout(fire, ms);
    return () => clearTimeout(timer);
  },
};

async function fetchForRefresh(
  externalId: number,
  clock: RefreshClock,
): Promise<Result<ItemPage, RefreshFailure>> {
  const id = mfcItemId(externalId);
  if (id === null) return Result.err(new InvalidMfcItemId());
  const controller = new AbortController();
  let timedOut = false;
  const cancelDeadline = clock.after(5000, () => {
    timedOut = true;
    controller.abort();
  });
  try {
    // An answering extension may queue work or wait for the user's MFC security check.
    // Only silence before its first response means no content script answered this request.
    const fetched = await fetchPageShowingPrompts(id, controller.signal, cancelDeadline);
    if (timedOut) await requireExtension();
    return fetched;
  } finally {
    cancelDeadline();
  }
}

export async function refreshItemWithExtension(
  externalId: number,
  { clock = refreshClock }: { readonly clock?: RefreshClock } = {},
): Promise<Result<Refreshed, RefreshFailure | ApiFailure>> {
  const account = accountToSendFor();
  const fetched = await fetchForRefresh(externalId, clock);
  if (fetched.isErr()) return Result.err(fetched.error);
  return sendFor(account, () => inUploadSlot(() => requestRefresh(externalId, fetched.value)));
}
