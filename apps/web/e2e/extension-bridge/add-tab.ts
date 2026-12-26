import { mfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { createPickIntake } from "@/data/picks";
import { createExtensionBridge } from "@/lib/extension-bridge";

/**
 * An Add tab for the extension's browser checks: the web app's own bridge and pick intake, set up as the app sets
 * them up.
 */
const bridge = createExtensionBridge(window);
/** Off, the extension never hears that a pick was saved, as when a tab closes before its report is on its way. */
let reports = true;
/** Off, the server refuses every pick, so the tab holds it as failed. */
let accepts = true;
/** Set, a pull that has read the picks waits here before it acts on them. */
let takeHeld: PromiseWithResolvers<void> | null = null;
/** Whether a pull waits there now. */
let takeWaits = false;

const intake = createPickIntake({
  bridge: {
    ...bridge,
    takePicks: async () => {
      const taken = await bridge.takePicks();
      takeWaits = takeHeld !== null;
      await takeHeld?.promise;
      takeWaits = false;
      return taken;
    },
    picksSaved: (captureIds) =>
      reports ? bridge.picksSaved(captureIds) : Promise.resolve(Result.ok()),
  },
  locks: navigator.locks,
  visible: () => true,
  account: new AbortController().signal,
});

async function sha256(picture: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await picture.arrayBuffer());
  return new Uint8Array(digest).toHex();
}

const addTab = {
  probe: async () => {
    const { kind } = await bridge.probe();
    return kind;
  },
  set: (next: { readonly reports?: boolean; readonly accepts?: boolean }) => {
    reports = next.reports ?? reports;
    accepts = next.accepts ?? accepts;
    return true;
  },
  /** Makes the next pull wait once it has read the picks, until `releaseTake`. */
  holdTake: () => {
    takeHeld = Promise.withResolvers();
    return true;
  },
  takeWaits: () => takeWaits,
  releaseTake: () => {
    takeHeld?.resolve();
    takeHeld = null;
    return true;
  },
  /** Discards a failed pick as the row's Discard button does. */
  discard: async (id: number) => {
    const item = mfcItemId(id);
    if (item === null) return false;
    const discarded = await intake.discard(item);
    return discarded.isOk();
  },
  /** Pulls the picks as the Add page does when it opens. The server records each save. */
  pull: async () => {
    await intake.pull({
      emailVerified: true,
      onSaved: () => {},
      save: async (pick) => {
        if (!accepts) return Result.err({ kind: "stopped" });
        await fetch(`/save/${pick.mfcItemId}`, { method: "POST", body: pick.picture });
        return Result.ok({ itemId: `item-${pick.mfcItemId}` });
      },
    });
    return intake.rows().map((row) => row.state);
  },
  /** How many picks the extension holds, or null when it does not answer. */
  picks: async () => {
    const taken = await bridge.takePicks();
    return taken.unwrapOr(null)?.length ?? null;
  },
  /** Refreshes one Item and answers the SHA-256 of the picture that came with its page. */
  refresh: async (id: number) => {
    const item = mfcItemId(id);
    if (item === null) return null;
    const { signal } = new AbortController();
    for await (const event of bridge.fetchItems([item], { signal })) {
      if (event.type !== "item" || event.result.isErr()) continue;
      const { picture } = event.result.value;
      return picture && (await sha256(picture));
    }
    return null;
  },
};
export type AddTab = typeof addTab;

Object.assign(globalThis, { addTab });
