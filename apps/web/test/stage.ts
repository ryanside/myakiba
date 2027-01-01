/** happy-dom has no font loading. A demo's stage waits for fonts before it measures. */
export function stubLoadedFonts() {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { status: "loaded", ready: Promise.resolve() },
  });
}

/**
 * happy-dom's IntersectionObserver never reports. This one says at once whether what it watches is
 * on screen, and reports again when a test calls `setOnScreen`, until `restore`.
 */
export function stubOnScreen(onScreenAtFirst = true) {
  const real = globalThis.IntersectionObserver;
  const reports = new Set<(isIntersecting: boolean) => void>();
  let isOnScreen = onScreenAtFirst;
  globalThis.IntersectionObserver = class extends real {
    readonly #onChange: IntersectionObserverCallback;
    readonly #reports: ((isIntersecting: boolean) => void)[] = [];
    constructor(onChange: IntersectionObserverCallback) {
      super(onChange);
      this.#onChange = onChange;
    }
    override observe(target: Element) {
      const report = (isIntersecting: boolean) =>
        this.#onChange([{ isIntersecting, target } as IntersectionObserverEntry], this);
      this.#reports.push(report);
      reports.add(report);
      report(isOnScreen);
    }
    override disconnect() {
      for (const report of this.#reports) reports.delete(report);
    }
  };
  return {
    setOnScreen: (isIntersecting: boolean) => {
      isOnScreen = isIntersecting;
      for (const report of reports) report(isIntersecting);
    },
    restore: () => {
      globalThis.IntersectionObserver = real;
    },
  };
}
