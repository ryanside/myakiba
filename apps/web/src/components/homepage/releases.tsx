import { lazy } from "react";
import { ReleaseCalendarDemo } from "@/components/demos/release-calendar";
import { useDemoTheme } from "@/components/demos/demo-props";
import { HomeSection, INSET, SectionHead } from "@/components/homepage/kit";
import "@/components/homepage/releases.css";

const Station = lazy(() => import("@/components/homepage/backdrop/train"));

export function Releases() {
  const theme = useDemoTheme();
  return (
    <HomeSection
      id="releases"
      labelledBy="releases-title"
      scene={<Station />}
      className="releases-station"
    >
      <SectionHead id="releases-title" title="A calendar of your releases." align="split">
        Click a day on the release calendar to see what comes out on that date.
      </SectionHead>
      <div className={INSET}>
        <div
          data-station-board
          className="rounded-2xl bg-background p-1.5 ring-1 ring-foreground/10 md:rounded-[1.375rem] md:p-2 dark:bg-[#1b1b1b]"
        >
          <div className="home-window releases-window rounded-[0.625rem] md:rounded-[0.875rem]">
            <div data-ss-fill className="releases-crop">
              <ReleaseCalendarDemo theme={theme} />
            </div>
          </div>
        </div>
      </div>
    </HomeSection>
  );
}
