import { useState } from "react";
import { LEAD, StartActions } from "@/components/homepage/kit";
import { SHELF } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import { CubeWall } from "@/components/homepage/showcase/cube-wall";
import { cn } from "@/lib/utils";

export function Closing() {
  const [focus, setFocus] = useState<CubeName | null>(null);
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
      <div className="mt-8 h-[clamp(20rem,33vw,42rem)] lg:mt-10">
        <CubeWall plan={SHELF} focus={focus} onFocus={setFocus} />
      </div>
    </section>
  );
}
