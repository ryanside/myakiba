import { lazy } from "react";
import { CollectionLayoutsDemo } from "@/components/demos/collection-layouts";
import { ScoreCloseupDemo } from "@/components/demos/score-closeup";
import {
  DemoStage,
  HEADING,
  HomeSection,
  INSET,
  SectionHead,
  Split,
} from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

const Crossing = lazy(() => import("@/components/homepage/backdrop/crossing"));

/**
 * The demo's window alone, cut off under its last whole row. The demo keeps a margin around its
 * window, 24 of its 960 pixels, or 16 of 358 in its phone layout, so the frame pulls that out.
 */
function CollectionWindow() {
  return (
    <div
      data-building
      className="rounded-2xl bg-background p-1.5 ring-1 ring-foreground/10 md:rounded-[1.375rem] md:p-2 dark:bg-neutral-900 dark:ring-white/12"
    >
      <div className="@container overflow-hidden rounded-[0.625rem] bg-background ring-1 ring-foreground/8 md:rounded-[0.875rem] dark:ring-white/10">
        <div className="aspect-[342/281] overflow-hidden @min-[534px]:aspect-[912/393]">
          <DemoStage
            Demo={CollectionLayoutsDemo}
            className="-mt-[calc(100%*16/342)] -ml-[calc(100%*16/342)] w-[calc(100%*358/342)] @min-[534px]:-mt-[calc(100%*24/912)] @min-[534px]:-ml-[calc(100%*24/912)] @min-[534px]:w-[calc(100%*960/912)]"
          />
        </div>
      </div>
    </div>
  );
}

export function Collection() {
  return (
    <>
      <HomeSection id="collection" labelledBy="collection-title" scene={<Crossing />}>
        <SectionHead
          id="collection-title"
          title="Everything you own, priced and scored."
          align="split"
        >
          Switch from a compact table to a full table, grid or gallery view at any time.
        </SectionHead>
        <div className={cn(INSET, "px-2 pb-[26rem] md:pb-[30rem] lg:pb-[35rem]")}>
          <CollectionWindow />
        </div>
      </HomeSection>
      <HomeSection labelledBy="score-title">
        <Split sign="cyan" Demo={ScoreCloseupDemo} className="lg:h-[33rem]">
          <h2 id="score-title" className={cn(HEADING, "max-w-sm")}>
            Edit details in place.
          </h2>
          <p className="max-w-sm text-base text-pretty text-muted-foreground md:text-lg">
            Prices, scores, counts, releases, shops and dates.
          </p>
        </Split>
      </HomeSection>
    </>
  );
}
