/** happy-dom has no font loading. A demo's stage waits for fonts before it measures. */
export function stubLoadedFonts() {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { status: "loaded", ready: Promise.resolve() },
  });
}

/**
 * happy-dom's IntersectionObserver never reports. This one says at once that what it watches is on
 * screen, and reports again when a test calls `setOnScreen`, until `restore`.
 */
export function stubOnScreen() {
  const real = globalThis.IntersectionObserver;
  const reports = new Set<(isIntersecting: boolean) => void>();
  globalThis.IntersectionObserver = class extends real {
    readonly #onChange: IntersectionObserverCallback;
    constructor(onChange: IntersectionObserverCallback) {
      super(onChange);
      this.#onChange = onChange;
    }
    override observe(target: Element) {
      const report = (isIntersecting: boolean) =>
        this.#onChange([{ isIntersecting, target } as IntersectionObserverEntry], this);
      reports.add(report);
      report(true);
    }
  };
  return {
    setOnScreen: (isIntersecting: boolean) => {
      for (const report of reports) report(isIntersecting);
    },
    restore: () => {
      globalThis.IntersectionObserver = real;
    },
  };
}
