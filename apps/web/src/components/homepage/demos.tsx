import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { useDemoTheme } from "@/components/demos/demo-props";
import type { DemoProps } from "@/components/demos/demo-props";

type Loaded = { readonly default: ComponentType<DemoProps> };

type HomeDemo = {
  readonly load: () => Promise<Loaded>;
  readonly Demo: ComponentType<DemoProps>;
  /** How tall its stage is beside a width of 960, and in the compact layout beside 358. */
  readonly tall: number;
  readonly compactTall: number;
};

const demo = (load: () => Promise<Loaded>, tall = 440, compactTall = 400): HomeDemo => ({
  load,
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

/** How long the first screen has the connection to itself. */
const SETTLE_MS = 2500;

/** Fetches the demos' files one by one once the first screen is there, so a quick scroll finds them. */
export function useDemosAhead() {
  useEffect(() => {
    let live = true;
    const settled = window.setTimeout(async () => {
      try {
        for (const { load } of Object.values(DEMOS)) if (live) await load();
      } catch {
        // The tile asks for its file again when the page comes near it.
      }
    }, SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(settled);
    };
  }, []);
}

/** Turns true once the page is about to reach the element, and stays so. */
export function useNear() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting !== true) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: AHEAD },
    );
    observer.observe(element);
    return () => observer.disconnect();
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
