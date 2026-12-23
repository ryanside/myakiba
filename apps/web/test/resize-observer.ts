/**
 * happy-dom's ResizeObserver never reports. This one reports to every observer when a test calls
 * `resize`, until `restore`. With `namesElements` the report holds the observed elements.
 */
export function stubResizeObserver({ namesElements = false } = {}) {
  const realResizeObserver = globalThis.ResizeObserver;
  const observing = new Set<() => void>();
  globalThis.ResizeObserver = class extends realResizeObserver {
    private readonly targets = new Set<Element>();
    private readonly report: () => void;
    constructor(onResize: ResizeObserverCallback) {
      super(onResize);
      this.report = () =>
        onResize(
          (namesElements ? [...this.targets] : []).map((target) => ({
            target,
            contentRect: target.getBoundingClientRect(),
            borderBoxSize: [],
            contentBoxSize: [],
            devicePixelContentBoxSize: [],
          })),
          this,
        );
    }
    override observe(target: Element) {
      this.targets.add(target);
      observing.add(this.report);
    }
    override unobserve(target: Element) {
      this.targets.delete(target);
    }
    override disconnect() {
      this.targets.clear();
      observing.delete(this.report);
    }
  };
  return {
    resize: () => {
      for (const report of observing) report();
    },
    restore: () => {
      globalThis.ResizeObserver = realResizeObserver;
    },
  };
}
