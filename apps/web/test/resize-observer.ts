/**
 * happy-dom's ResizeObserver never reports. This one reports to every observer when a test calls
 * `resize`, until `restore`.
 */
export function stubResizeObserver() {
  const realResizeObserver = globalThis.ResizeObserver;
  const observing = new Set<() => void>();
  globalThis.ResizeObserver = class extends realResizeObserver {
    private readonly report: () => void;
    constructor(onResize: ResizeObserverCallback) {
      super(onResize);
      this.report = () => onResize([], this);
    }
    override observe() {
      observing.add(this.report);
    }
    override disconnect() {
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
