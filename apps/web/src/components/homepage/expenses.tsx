import { lazy } from "react";
import { ExpensesPresetsDemo } from "@/components/demos/expenses-presets";
import {
  Caption,
  DemoStage,
  HomeSection,
  INSET,
  SectionHead,
  Tile,
} from "@/components/homepage/kit";
import { PageWindow } from "@/components/homepage/page-window";
import { cn } from "@/lib/utils";

const Crossing = lazy(() => import("@/components/homepage/backdrop/crossing"));

export function Expenses() {
  return (
    <>
      <HomeSection id="expenses" labelledBy="expenses-title" scene={<Crossing />}>
        <SectionHead
          id="expenses-title"
          title="What you’ve spent, and what’s still unpaid."
          align="split"
        >
          Break down spend by month, shop, category and shipping method. Unpaid orders keep their
          own total.
        </SectionHead>
        <div className={cn(INSET, "px-2 pb-[26rem] md:pb-[30rem] lg:pb-[35rem]")}>
          <PageWindow name="expenses" />
        </div>
      </HomeSection>
      <HomeSection labelledBy="expenses-title">
        <figure>
          <Tile sign="yellow" className="md:px-6 lg:px-10">
            <DemoStage Demo={ExpensesPresetsDemo} />
          </Tile>
          <figcaption className={cn(INSET, "py-7 md:py-9")}>
            <Caption title="See where your money has gone">
              By month, shop, category and shipping method.
            </Caption>
          </figcaption>
        </figure>
      </HomeSection>
    </>
  );
}
