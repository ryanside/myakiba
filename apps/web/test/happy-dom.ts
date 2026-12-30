import { afterEach, jest, setDefaultTimeout } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();
const { takeBrokenRules } = await import("./render-rules");

declare global {
  interface Window {
    readonly happyDOM: {
      readonly setInnerWidth: (width: number) => void;
      readonly setURL: (url: string) => void;
      readonly settings: {
        enableJavaScriptEvaluation: boolean;
        suppressInsecureJavaScriptEnvironmentWarning: boolean;
      };
    };
  }
}
// Testing Library advances fake timers only when it finds a global jest.
Object.assign(globalThis, { jest });

setDefaultTimeout(30_000);
const { configure } = await import("@testing-library/dom");
const REAL_WAIT = { asyncUtilTimeout: 4000 };
const FAKE_WAIT = { asyncUtilTimeout: 1000 };
configure(REAL_WAIT);
const { useFakeTimers, useRealTimers } = jest;
Object.assign(jest, {
  useFakeTimers(...options: Parameters<typeof useFakeTimers>) {
    configure(FAKE_WAIT);
    return useFakeTimers.apply(jest, options);
  },
  useRealTimers() {
    configure(REAL_WAIT);
    return useRealTimers.apply(jest);
  },
});

afterEach(() => {
  localStorage.clear();
});

afterEach(() => {
  const broken = takeBrokenRules();
  if (broken.length > 0) throw new Error(`This test rendered:\n\n${broken.join("\n\n")}`);
});

// Bun prints a node in a failed expect by walking its properties, which reach the whole window and
// React's fiber tree, so one failed poll in `waitFor` took 40 s. Print a node as its markup instead.
Object.defineProperty(Node.prototype, Symbol.for("nodejs.util.inspect.custom"), {
  value(this: Node) {
    return this instanceof Element ? this.outerHTML : `${this.nodeName} ${this.textContent ?? ""}`;
  },
});

// Browsers mark a cancelled animation's `finished` promise as handled. happy-dom leaves it to
// reject unhandled, which fails any test that unmounts a running Motion animation.
const { cancel } = Animation.prototype;
Object.assign(Animation.prototype, {
  cancel(this: Animation) {
    void Promise.allSettled([this.finished]);
    cancel.call(this);
  },
});
