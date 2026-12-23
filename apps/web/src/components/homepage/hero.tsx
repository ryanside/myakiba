import { useCallback, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { AddSentence } from "@/components/homepage/add-sentence";
import { StartActions } from "@/components/homepage/kit";
import { HERO_SHELF, HERO_STRIP, WALL } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import { CubeStrip, CubeWall } from "@/components/homepage/showcase/cube-wall";
import { useNarrow } from "@/components/homepage/showcase/use-narrow";
import { ShowcaseScreen } from "@/components/showcase/showcase-screen";
import { useIsMobile } from "@/hooks/use-mobile";

/** The cubes in the arrangement the screen has room for. */
function HeroShelf({ leavesFor, ...rest }: Omit<ComponentProps<typeof CubeWall>, "plan">) {
  const phone = useIsMobile();
  const narrow = useNarrow();
  if (phone) {
    return (
      <div className="home-shelf mx-auto aspect-[1.36] max-w-lg">
        <CubeWall key="shelf" plan={HERO_SHELF} {...rest} />
      </div>
    );
  }
  if (narrow) return <CubeStrip plan={HERO_STRIP} {...rest} />;
  return (
    <div>
      <CubeWall key="wall" plan={WALL} leavesFor={leavesFor} {...rest} />
    </div>
  );
}

/** The wall stands in front of the dashboard. Scrolling swings it aside, so the app is what stays.
    A small screen has no room beside the words, so there the cubes stand above the dashboard. */
export function Hero() {
  const [focus, setFocus] = useState<CubeName | null>(null);
  const now = useMemo(() => new Date(), []);
  const hops = useRef<CubeName[]>([]);
  const windowRef = useRef<HTMLDivElement>(null);
  const hop = useCallback((cube: CubeName) => {
    hops.current = [cube];
  }, []);

  return (
    <section aria-labelledby="hero-title" className="home-hero">
      <div className="home-frame home-hero-words">
        <AddSentence className="animate-appear" onAdd={hop} />
        <div className="animate-appear mt-5 text-[1.1875rem] leading-[1.4] tracking-[-0.015em] text-pretty [--appear-delay:60ms]">
          <h1 id="hero-title" className="inline font-medium text-foreground">
            A modern collection manager.
          </h1>{" "}
          <p className="inline text-foreground/65">Collection, orders, analytics and expenses.</p>
        </div>
        <StartActions className="animate-appear mt-7 [--appear-delay:120ms]" />
      </div>
      <div
        ref={windowRef}
        className="home-frame home-hero-app animate-appear [--appear-delay:180ms]"
      >
        <div className="home-window">
          <ShowcaseScreen name="dashboard" now={now} className="w-full" />
        </div>
      </div>
      <div className="home-hero-wall">
        <HeroShelf focus={focus} onFocus={setFocus} hops={hops} leavesFor={windowRef} />
      </div>
    </section>
  );
}
