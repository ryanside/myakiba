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
  if (narrow && !phone) {
    return <CubeStrip plan={CLOSING_STRIP} focus={focus} onFocus={setFocus} />;
  }
  // The page's markup is the same for every width, so its styles keep the room each one needs. They change in
  // pixels, as the hooks do, for a reader whose browser has larger letters.
  return (
    <div className="mx-auto aspect-[3/4.75] max-w-md min-[768px]:aspect-auto min-[768px]:h-80 min-[768px]:max-w-none min-[1024px]:h-[clamp(20rem,33vw,42rem)]">
      <CubeWall
        key={phone ? "cabinet" : "shelf"}
        plan={phone ? CABINET : SHELF}
        focus={focus}
        onFocus={setFocus}
      />
    </div>
  );
}

export function Closing() {
  return (
    <section aria-labelledby="closing-title" className="overflow-hidden pt-20 lg:pt-24">
      <div className="home-frame flex flex-col items-start gap-7">
        <h2
          id="closing-title"
          className={cn(
            LEAD,
            "max-w-xl md:text-[2.75rem] lg:max-w-none lg:text-[clamp(3.25rem,5vw,6rem)] lg:leading-[1.06]",
          )}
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
