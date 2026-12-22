import { lazy } from "react";
import type { ReactNode } from "react";
import { AnalyticsExpandDemo } from "@/components/demos/analytics-expand";
import { ExpensesPresetsDemo } from "@/components/demos/expenses-presets";
import { FramedScreen } from "@/components/homepage/framed-screen";
import {
  Caption,
  DemoStage,
  HomeSection,
  INSET,
  SectionHead,
  Tile,
} from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

const Capsules = lazy(() => import("@/components/homepage/backdrop/capsules"));

export function Expenses() {
  return (
    <HomeSection id="expenses" labelledBy="expenses-title">
      <SectionHead
        id="expenses-title"
        title="What you’ve spent, and what’s still unpaid."
        align="center"
      >
        Break down spend by month, shop, category and shipping method. Unpaid orders keep their own
        total.
      </SectionHead>
      <Tile sign="yellow" className="md:px-6 lg:px-10">
        <DemoStage Demo={ExpensesPresetsDemo} />
      </Tile>
    </HomeSection>
  );
}

/** An app window with nothing around it but its own rim, so a scene can stand on it. */
function ShelfWindow({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-shelf
      className="rounded-2xl bg-background p-1.5 shadow-sm ring-1 ring-foreground/12 dark:bg-neutral-900 dark:ring-white/14"
    >
      <div className={cn("home-window relative rounded-[0.625rem]", className)}>{children}</div>
    </div>
  );
}

/** The artists table and the page's title: 600 by 402 of the screen's 1440 by 900. */
const RANKED_CROP = "w-[240%] -ml-[39.67%]";
/** The demo's window without the stage around it, which is 16 of the window's 342 pixels. */
const ARTIST_CROP = "w-[104.68%] -mt-[4.68%] -ml-[4.68%]";

export function Analytics() {
  return (
    <HomeSection id="analytics" labelledBy="analytics-title" scene={<Capsules place="section" />}>
      <SectionHead
        id="analytics-title"
        title="See which artists and characters you own most."
        align="split"
        className="pb-28 md:pb-32 lg:gap-x-6 lg:pb-36 lg:[&>p]:col-start-8 lg:max-xl:[&>h2]:text-4xl"
      >
        Artists, characters, origins and companies, ranked by count and by spend.
      </SectionHead>
      <div
        className={cn(
          INSET,
          "grid gap-x-6 gap-y-24 pb-40 md:pb-52 lg:grid-cols-12 lg:gap-y-5 lg:pb-60",
        )}
      >
        <figure className="min-w-0 max-md:hidden lg:col-span-7 lg:row-span-2 lg:grid lg:grid-rows-subgrid">
          <ShelfWindow className="max-lg:aspect-[600/402] lg:h-full">
            <div className="absolute inset-0">
              <FramedScreen name="analytics" className={RANKED_CROP} />
            </div>
          </ShelfWindow>
          <figcaption className="max-lg:mt-5">
            <Caption title="Ranked by count and by spend" />
          </figcaption>
        </figure>
        <figure className="min-w-0 md:max-lg:grid md:max-lg:grid-cols-[3fr_2fr] md:max-lg:gap-x-6 lg:col-span-5 lg:row-span-2 lg:grid lg:grid-rows-subgrid">
          <ShelfWindow className="aspect-[342/330]">
            <DemoStage Demo={AnalyticsExpandDemo} className={ARTIST_CROP} />
          </ShelfWindow>
          <figcaption className="max-md:mt-5">
            <Caption title="Open any artist, character, origin or company">
              See everything you own from them.
            </Caption>
          </figcaption>
        </figure>
      </div>
    </HomeSection>
  );
}
