import { useCallback, useRef, useState } from "react";
import { AddSentence } from "@/components/homepage/add-sentence";
import { FramedScreen } from "@/components/homepage/framed-screen";
import { StartActions } from "@/components/homepage/kit";
import { HERO_STRIP, WALL } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import { CubeStrip, CubeWall } from "@/components/homepage/showcase/cube-wall";
import type { Spot } from "@/components/homepage/showcase/cube-wall";
import { useNarrow } from "@/components/homepage/showcase/use-narrow";
import { useVariant } from "@/components/homepage/variants";

/** The wall stands in front of the dashboard. Scrolling swings it aside, so the app is what stays.
    A small screen has no room beside the words, so there the cubes stand above the dashboard. */
export function Hero() {
  const [focus, setFocus] = useState<CubeName | null>(null);
  const hops = useRef<CubeName[]>([]);
  const narrow = useNarrow();
  const windowRef = useRef<HTMLDivElement>(null);
  const look = useVariant("headline");
  const spotRef = useRef<Spot>(null);
  const landing = useCallback((cube: CubeName) => spotRef.current?.(cube) ?? null, []);
  const hop = useCallback((cube: CubeName) => {
    hops.current = [cube];
  }, []);

  return (
    <section aria-labelledby="hero-title" className="home-hero">
      <div className="home-frame home-hero-words">
        <AddSentence
          key={look}
          look={look}
          className="animate-appear"
          onAdd={hop}
          landing={landing}
        />
        <div className="animate-appear mt-5 text-[1.1875rem] leading-[1.4] tracking-[-0.015em] text-pretty [--appear-delay:60ms]">
          <h1 id="hero-title" className="inline font-medium text-foreground">
            A modern collection manager.
          </h1>{" "}
          <p className="inline text-foreground/45">Collection, orders, analytics and expenses.</p>
        </div>
        <StartActions className="animate-appear mt-7 [--appear-delay:120ms]" />
      </div>
      <div
        ref={windowRef}
        className="home-frame home-hero-app animate-appear [--appear-delay:180ms]"
      >
        <div className="home-window">
          <FramedScreen name="dashboard" />
        </div>
      </div>
      <div className="home-hero-wall">
        {narrow ? (
          <CubeStrip
            plan={HERO_STRIP}
            focus={focus}
            onFocus={setFocus}
            hops={hops}
            spotRef={spotRef}
          />
        ) : (
          <div>
            <CubeWall
              plan={WALL}
              focus={focus}
              onFocus={setFocus}
              hops={hops}
              spotRef={spotRef}
              leavesFor={windowRef}
            />
          </div>
        )}
      </div>
    </section>
  );
}
