import { lazy, startTransition, Suspense, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { useDemoTheme } from "@/components/demos/demo-props";
import { firstDrawn } from "@/components/homepage/showcase/use-stage";
import type { DemoProps } from "@/components/demos/demo-props";

type Loaded = { readonly default: ComponentType<DemoProps> };

type HomeDemo = {
  readonly Demo: ComponentType<DemoProps>;
  /** How tall its stage is beside a width of 960, and in the compact layout beside 358. */
  readonly tall: number;
  readonly compactTall: number;
};

const demo = (load: () => Promise<Loaded>, tall = 440, compactTall = 400): HomeDemo => ({
  Demo: lazy(load),
  tall,
  compactTall,
});

/** Every demo of the page, each in a file of its own that loads as the page comes near it. */
const DEMOS = {
  pick: demo(
    async () => {
      const { PickToAddDemo } = await import("@/components/demos/pick-to-add");
      return { default: PickToAddDemo };
    },
    440,
    440,
  ),
  layouts: demo(async () => {
    const { CollectionLayoutsDemo } = await import("@/components/demos/collection-layouts");
    return { default: CollectionLayoutsDemo };
  }),
  score: demo(async () => {
    const { ScoreCloseupDemo } = await import("@/components/demos/score-closeup");
    return { default: ScoreCloseupDemo };
  }),
  cascade: demo(async () => {
    const { OrderCascadeDemo } = await import("@/components/demos/order-cascade");
    return { default: OrderCascadeDemo };
  }),
  lifecycle: demo(
    async () => {
      const { OrderLifecycleDemo } = await import("@/components/demos/order-lifecycle");
      return { default: OrderLifecycleDemo };
    },
    500,
    440,
  ),
  fees: demo(async () => {
    const { CustomsFeesDemo } = await import("@/components/demos/customs-fees");
    return { default: CustomsFeesDemo };
  }),
  releases: demo(async () => {
    const { ReleaseCalendarDemo } = await import("@/components/demos/release-calendar");
    return { default: ReleaseCalendarDemo };
  }),
  expenses: demo(
    async () => {
      const { ExpensesPresetsDemo } = await import("@/components/demos/expenses-presets");
      return { default: ExpensesPresetsDemo };
    },
    480,
    420,
  ),
  analytics: demo(async () => {
    const { AnalyticsExpandDemo } = await import("@/components/demos/analytics-expand");
    return { default: AnalyticsExpandDemo };
  }),
  wishlist: demo(async () => {
    const { WishlistRankDemo } = await import("@/components/demos/wishlist-rank");
    return { default: WishlistRankDemo };
  }),
  lists: demo(async () => {
    const { ListAnythingDemo } = await import("@/components/demos/list-anything");
    return { default: ListAnythingDemo };
  }),
  search: demo(async () => {
    const { CommandMenuDemo } = await import("@/components/demos/command-menu");
    return { default: CommandMenuDemo };
  }),
} as const satisfies Record<string, HomeDemo>;

export type DemoName = keyof typeof DEMOS;

/** Far enough ahead that a reader who scrolls does not meet an empty tile. */
const AHEAD = "1400px";

/** The places whose content is not there yet, from the top of the page down. */
const waiting = new Set<() => void>();

const pause = (ms: number) =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

/** The browser's next free moment. Safari does not tell, so there it is a short pause. */
const freeMoment = () =>
  "requestIdleCallback" in window
    ? new Promise((resolve) => {
        window.requestIdleCallback(resolve, { timeout: 500 });
      })
    : pause(50);

/** Longer than this the rest of the page does not wait for the first screen's shelf. */
const SETTLE_MS = 6000;

/** Fills the page one place at a time once the first screen is there, so a scroll finds all of it. */
export function useFillAhead() {
  useEffect(() => {
    let live = true;
    const fill = async () => {
      await Promise.race([firstDrawn, pause(SETTLE_MS)]);
      for (const show of waiting) {
        await freeMoment();
        if (!live) return;
        show();
      }
    };
    void fill();
    return () => {
      live = false;
    };
  }, []);
}

/** Turns true once the page is about to reach the element, or its turn comes, and stays so. */
export function useNear() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const stop = () => {
      observer.disconnect();
      waiting.delete(show);
    };
    const show = () => {
      stop();
      startTransition(() => setNear(true));
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting === true) show();
      },
      { rootMargin: AHEAD },
    );
    observer.observe(element);
    waiting.add(show);
    return stop;
  }, []);
  return { ref, near };
}

/** Keeps the demo's place until it is there, so nothing under it moves. */
function Room({ tall, compactTall }: Pick<HomeDemo, "tall" | "compactTall">) {
  return (
    <div className="home-room">
      <div className="hidden @min-[560px]:block" style={{ aspectRatio: `960 / ${tall}` }} />
      <div className="@min-[560px]:hidden" style={{ aspectRatio: `358 / ${compactTall}` }} />
    </div>
  );
}

/** A demo that grows with its tile. A box under 560px wide shows the demo's compact layout. */
export function DemoStage({
  demo: name,
  className,
}: {
  readonly demo: DemoName;
  readonly className?: string;
}) {
  const theme = useDemoTheme();
  const { ref, near } = useNear();
  const { Demo, tall, compactTall } = DEMOS[name];
  const room = <Room tall={tall} compactTall={compactTall} />;
  return (
    <div ref={ref} data-ss-fill className={className}>
      {near ? (
        <Suspense fallback={room}>
          <Demo theme={theme} />
        </Suspense>
      ) : (
        room
      )}
    </div>
  );
}
