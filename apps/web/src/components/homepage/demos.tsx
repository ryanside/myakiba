import type { ComponentType } from "react";
import { useDemoTheme } from "@/components/demos/demo-props";
import { useLater } from "@/components/homepage/later";
import type { DemoProps } from "@/components/demos/demo-props";
import { cn } from "@/lib/utils";

type HomeDemo = {
  readonly load: () => Promise<ComponentType<DemoProps>>;
  /** How tall its stage is beside a width of 960, and in the compact layout beside 358. */
  readonly tall: number;
  readonly compactTall: number;
  /** Its folding rows look up their height as they are drawn, so it cannot be drawn out of the layout. */
  readonly folds: boolean;
};

const demo = (
  load: HomeDemo["load"],
  { tall = 440, compactTall = 400, folds = false }: Partial<Omit<HomeDemo, "load">> = {},
): HomeDemo => ({ load, tall, compactTall, folds });

/** Every demo of the page, each in a file of its own that loads as the page comes near it. */
const DEMOS = {
  pick: demo(
    async () => {
      const { PickToAddDemo } = await import("@/components/demos/pick-to-add");
      return PickToAddDemo;
    },
    { compactTall: 440 },
  ),
  layouts: demo(async () => {
    const { CollectionLayoutsDemo } = await import("@/components/demos/collection-layouts");
    return CollectionLayoutsDemo;
  }),
  score: demo(async () => {
    const { ScoreCloseupDemo } = await import("@/components/demos/score-closeup");
    return ScoreCloseupDemo;
  }),
  cascade: demo(async () => {
    const { OrderCascadeDemo } = await import("@/components/demos/order-cascade");
    return OrderCascadeDemo;
  }),
  lifecycle: demo(
    async () => {
      const { OrderLifecycleDemo } = await import("@/components/demos/order-lifecycle");
      return OrderLifecycleDemo;
    },
    { tall: 500, compactTall: 440 },
  ),
  fees: demo(async () => {
    const { CustomsFeesDemo } = await import("@/components/demos/customs-fees");
    return CustomsFeesDemo;
  }),
  releases: demo(
    async () => {
      const { ReleaseCalendarDemo } = await import("@/components/demos/release-calendar");
      return ReleaseCalendarDemo;
    },
    { folds: true },
  ),
  expenses: demo(
    async () => {
      const { ExpensesPresetsDemo } = await import("@/components/demos/expenses-presets");
      return ExpensesPresetsDemo;
    },
    { tall: 480, compactTall: 420 },
  ),
  analytics: demo(async () => {
    const { AnalyticsExpandDemo } = await import("@/components/demos/analytics-expand");
    return AnalyticsExpandDemo;
  }),
  wishlist: demo(async () => {
    const { WishlistRankDemo } = await import("@/components/demos/wishlist-rank");
    return WishlistRankDemo;
  }),
  lists: demo(async () => {
    const { ListAnythingDemo } = await import("@/components/demos/list-anything");
    return ListAnythingDemo;
  }),
  search: demo(
    async () => {
      const { CommandMenuDemo } = await import("@/components/demos/command-menu");
      return CommandMenuDemo;
    },
    { folds: true },
  ),
} as const satisfies Record<string, HomeDemo>;

export type DemoName = keyof typeof DEMOS;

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
  const { load, tall, compactTall, folds } = DEMOS[name];
  const { placeRef, contentRef, content: Demo, standing } = useLater(load, !folds);
  return (
    <div ref={placeRef} data-ss-fill className={cn("relative", className)}>
      {Demo && (
        <div
          ref={contentRef}
          hidden={standing === "aside"}
          className={standing === "over" ? "absolute inset-x-0 top-0" : undefined}
        >
          <Demo theme={theme} />
        </div>
      )}
      {Demo && standing === "in place" ? null : <Room tall={tall} compactTall={compactTall} />}
    </div>
  );
}
