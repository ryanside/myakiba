import { lazy } from "react";
import { AddSentence } from "@/components/homepage/add-sentence";
import { Backdrop } from "@/components/homepage/backdrop/backdrop";
import { FramedScreen } from "@/components/homepage/framed-screen";
import { StartActions } from "@/components/homepage/kit";

/** Temporary: `?hero=a` to `?hero=d` shows a candidate until one is chosen. */
const CANDIDATES = {
  a: lazy(() => import("@/components/homepage/backdrop/skyline-a")),
  b: lazy(() => import("@/components/homepage/backdrop/skyline-b")),
  c: lazy(() => import("@/components/homepage/backdrop/skyline-c")),
  d: lazy(() => import("@/components/homepage/backdrop/skyline-d")),
  street: lazy(() => import("@/components/homepage/backdrop/street")),
};

const isCandidate = (name: string): name is keyof typeof CANDIDATES =>
  Object.hasOwn(CANDIDATES, name);
const asked = new URLSearchParams(window.location.search).get("hero") ?? "";
const chosen = isCandidate(asked) ? asked : "street";
const Scene = CANDIDATES[chosen];

export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      data-hero={chosen}
      className="relative isolate -mt-13 overflow-hidden pt-28 pb-16 sm:pt-32 md:pb-24"
    >
      <Backdrop>
        <Scene />
      </Backdrop>
      <div
        data-hero-words
        className="home-frame flex flex-col px-1.5 sm:items-center sm:px-0 sm:text-center"
      >
        <AddSentence className="animate-appear" />
        <div className="animate-appear mt-4 text-lg text-pretty text-foreground/75 [--appear-delay:60ms] sm:mt-5">
          <h1 id="hero-title" className="inline font-medium text-foreground">
            A modern collection manager.
          </h1>{" "}
          <p className="inline">Collection, orders, analytics and expenses.</p>
        </div>
        <StartActions className="animate-appear mt-6 [--appear-delay:120ms] sm:mt-7 sm:justify-center" />
      </div>

      <div
        data-hero-app
        className="home-frame animate-appear mt-14 [--appear-delay:180ms] sm:mt-18"
      >
        <div className="rounded-2xl bg-background/70 p-1.5 ring-1 ring-foreground/8 backdrop-blur-sm md:rounded-[1.375rem] md:p-2 dark:bg-white/8 dark:ring-white/10">
          <div
            data-hero-window
            className="home-window home-hero-window rounded-[0.625rem] md:rounded-[0.875rem]"
          >
            <FramedScreen name="dashboard" className="home-hero-screen" />
          </div>
        </div>
      </div>
    </section>
  );
}
