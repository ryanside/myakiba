import { lazy } from "react";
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

export function Analytics() {
  return (
    <HomeSection id="analytics" labelledBy="analytics-title" scene={<Capsules place="section" />}>
      <SectionHead
        id="analytics-title"
        title="See which artists and characters you own most."
        align="split"
      >
        Artists, characters, origins and companies, ranked by count and by spend.
      </SectionHead>
      <div className={cn(INSET, "grid gap-x-6 gap-y-10 pb-16 md:pb-24 lg:grid-cols-12 lg:pb-28")}>
        <figure className="min-w-0 max-md:hidden lg:col-span-7">
          <Tile sign="cyan" className="h-[30rem]">
            <div className="home-window absolute top-9 left-9 rounded-tl-xl">
              <FramedScreen name="analytics" className="-mt-[26.25rem] -ml-[14.5rem] w-[90rem]" />
            </div>
          </Tile>
          <figcaption className="mt-5">
            <Caption title="Ranked by count and by spend" />
          </figcaption>
        </figure>
        <figure className="min-w-0 lg:col-span-5">
          <Tile sign="red" className="md:h-[30rem]">
            <DemoStage Demo={AnalyticsExpandDemo} className="ml-auto max-w-[34rem]" />
          </Tile>
          <figcaption className="mt-5">
            <Caption title="Open any artist, character, origin or company">
              See everything you own from them.
            </Caption>
          </figcaption>
        </figure>
      </div>
    </HomeSection>
  );
}
