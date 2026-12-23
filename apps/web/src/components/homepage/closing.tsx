import { useState } from "react";
import { LEAD, StartActions } from "@/components/homepage/kit";
import { CABINET, CLOSING_STRIP, SHELF } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import { CubeStrip, CubeWall } from "@/components/homepage/showcase/cube-wall";
import { useNarrow } from "@/components/homepage/showcase/use-narrow";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/** The whole shelf once more, in the arrangement the screen has room for. */
function ClosingShelf() {
  const [focus, setFocus] = useState<CubeName | null>(null);
  const phone = useIsMobile();
  const narrow = useNarrow();
  if (phone) {
    return (
      <div className="mx-auto aspect-[3/4.75] max-w-md">
        <CubeWall key="cabinet" plan={CABINET} focus={focus} onFocus={setFocus} />
      </div>
    );
  }
  if (narrow) return <CubeStrip plan={CLOSING_STRIP} focus={focus} onFocus={setFocus} />;
  return (
    <div className="h-[clamp(20rem,33vw,42rem)]">
      <CubeWall key="shelf" plan={SHELF} focus={focus} onFocus={setFocus} />
    </div>
  );
}

export function Closing() {
  return (
    <section aria-labelledby="closing-title" className="overflow-hidden pt-24 lg:pt-36">
      <div className="home-frame flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <h2
          id="closing-title"
          className={cn(LEAD, "max-w-xl md:text-[2.5rem] lg:text-[clamp(2.375rem,3.35vw,3.75rem)]")}
        >
          Track your next preorder in myakiba.
        </h2>
        <StartActions />
      </div>
      <div className="mt-10">
        <ClosingShelf />
      </div>
    </section>
  );
}
