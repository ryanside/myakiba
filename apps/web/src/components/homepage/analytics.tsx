import { lazy } from "react";
import { AnalyticsExpandDemo } from "@/components/demos/analytics-expand";
import { HEADING, HomeSection, INSET, SectionHead, Split } from "@/components/homepage/kit";
import { PageWindow } from "@/components/homepage/page-window";
import { cn } from "@/lib/utils";

const Arcade = lazy(() => import("@/components/homepage/backdrop/arcade"));

export function Analytics() {
  return (
    <>
      <HomeSection id="analytics" labelledBy="analytics-title" tone="dark" scene={<Arcade />}>
        <SectionHead
          id="analytics-title"
          title="See which artists and characters you own most."
          align="center"
        >
          Artists, characters, origins and companies, ranked by count and by spend.
        </SectionHead>
        <div className={cn(INSET, "px-2 pb-[22.625rem] lg:pb-[34rem]")}>
          <PageWindow name="analytics" />
        </div>
      </HomeSection>
      <HomeSection labelledBy="artist-title">
        <Split sign="lime" Demo={AnalyticsExpandDemo}>
          <h2 id="artist-title" className={cn(HEADING, "max-w-md")}>
            Open any artist, character, origin or company.
          </h2>
          <p className="max-w-sm text-base text-pretty text-muted-foreground md:text-lg">
            See everything you own from them.
          </p>
        </Split>
      </HomeSection>
    </>
  );
}
