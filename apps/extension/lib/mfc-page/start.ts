import { PickHostUnreachable } from "../errors/pick-host-unreachable";
import { PICKS_UNREADABLE, mfcPageAnswerSchema } from "../messages";
import type { Origins } from "../origins";
import type { MfcPageAnswer, MfcPageRequest, MfcPageState } from "../pick-host";
import { capturePage } from "./capture";
import type { PageFetch } from "./capture";
import { itemOnPage, keepToggleInPlace } from "./item-page";
import type { ItemOnPage } from "./item-page";
import { createPickUi } from "./ui";
import type { PickRefusal, PickView } from "./ui";

export type MfcPickingDeps = {
  readonly window: Window & typeof globalThis;
  readonly runtime: {
    readonly sendMessage: (message: MfcPageRequest) => Promise<MfcPageAnswer | undefined>;
  };
  readonly fetch: PageFetch;
  readonly origins: Origins;
};

export function startMfcPicking(deps: MfcPickingDeps): void {
  const item = itemOnPage(deps.window.document, deps.window.location);
  if (item !== null) pickOnPage(item, deps);
}

function pickOnPage(item: ItemOnPage, deps: MfcPickingDeps): void {
  const { window, runtime } = deps;
  const doc = window.document;

  let view: PickView = { picked: false, busy: false, count: 0, full: false, refusal: null };
  let latestAsk = 0;

  const ui = createPickUi(window, {
    webOrigin: deps.origins.web,
    onToggle: () => {
      void toggle();
    },
    onDismiss: () => update({ refusal: null }),
  });

  function update(change: Partial<PickView>) {
    view = { ...view, ...change };
    ui.render(view);
  }

  async function ask(message: MfcPageRequest): Promise<MfcPageAnswer | null> {
    try {
      const answer = await runtime.sendMessage(message);
      return mfcPageAnswerSchema.safeParse(answer).data ?? null;
    } catch (error) {
      const unreachable = new PickHostUnreachable({ cause: error });
      console.warn(`${unreachable._tag}: ${unreachable.message}`);
      return null;
    }
  }

  async function hello() {
    if (view.busy) return;
    latestAsk += 1;
    const asked = latestAsk;
    const state = await ask({ type: "mfc-hello" });
    if (!state || state === PICKS_UNREADABLE || asked !== latestAsk) return;
    update({ picked: state.picked, count: state.count, full: state.full });
  }

  const answered = (state: MfcPageState, refusal: PickRefusal | null): Partial<PickView> => ({
    picked: state.picked,
    count: state.count,
    full: state.full,
    refusal,
  });

  async function pick(): Promise<Partial<PickView>> {
    const captured = await capturePage(doc, item, deps);
    if (captured.isErr()) {
      console.warn(`${captured.error._tag}: ${captured.error.message}`);
      return { refusal: captured.error.reason };
    }
    const state = await ask({ type: "mfc-pick", capture: captured.value });
    if (!state) return { refusal: "failed" };
    if (state === PICKS_UNREADABLE) return { refusal: state };
    return answered(state, state.refused);
  }

  async function unpick(): Promise<Partial<PickView>> {
    const state = await ask({ type: "mfc-unpick", mfcItemId: item.mfcItemId });
    if (!state) return { refusal: "failed" };
    if (state === PICKS_UNREADABLE) return { refusal: state };
    return answered(state, state.picked ? "storage_failed" : null);
  }

  async function toggle() {
    if (view.busy) return;
    latestAsk += 1;
    update({ busy: true, refusal: null });
    try {
      update({ busy: false, ...(await (view.picked ? unpick() : pick())) });
    } catch (error) {
      console.error("could not change this page's pick", error);
      update({ busy: false, refusal: "failed" });
    }
  }

  keepToggleInPlace(window, ui.toggle);
  ui.render(view);
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "visible") void hello();
  });
  void hello();
}
