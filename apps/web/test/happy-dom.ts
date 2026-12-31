import { afterEach, jest, setDefaultTimeout } from "bun:test";

// happy-dom keeps the timers it finds when it loads and ends every animation with them. Fake timers
// replace only the global ones, so hand it timers that follow whichever clock the test uses.
const realTimers = { setTimeout, clearTimeout, setInterval, clearInterval };
const timers = () => (jest.isFakeTimers() ? globalThis : realTimers);
Object.assign(globalThis, {
  setTimeout: (...args: Parameters<typeof setTimeout>) => timers().setTimeout(...args),
  clearTimeout: (...args: Parameters<typeof clearTimeout>) => timers().clearTimeout(...args),
  setInterval: (...args: Parameters<typeof setInterval>) => timers().setInterval(...args),
  clearInterval: (...args: Parameters<typeof clearInterval>) => timers().clearInterval(...args),
});
const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
Object.assign(globalThis, realTimers);
GlobalRegistrator.register();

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

// No server runs behind a test. A request no test answers fails at once, as it does without a
// connection, and never dials the address in test.env.
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL): Promise<Response> => {
    const url = input instanceof Request ? input.url : input;
    throw new TypeError(`Failed to fetch ${url}: no test answers it`);
  },
  { preconnect: () => {} },
);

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
