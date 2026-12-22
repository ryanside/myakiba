import { lazy } from "react";
import { Backdrop } from "@/components/homepage/backdrop/backdrop";
import { HEADING, StartActions } from "@/components/homepage/kit";
import { capsulesWon } from "@/components/homepage/machine/visit";
import { cn } from "@/lib/utils";

const Capsules = lazy(() => import("@/components/homepage/backdrop/capsules"));

export function Closing() {
  return (
    <section
      aria-labelledby="closing-title"
      className="home-section isolate overflow-hidden pt-20 pb-[clamp(22rem,30vw,34rem)] md:pt-28"
    >
      <Backdrop>
        <Capsules place="closing" won={capsulesWon} />
      </Backdrop>
      <div className="flex flex-col items-center px-6 text-center">
        <h2
          id="closing-title"
          className={cn(HEADING, "max-w-2xl lg:text-[3.5rem] lg:leading-[1.04]")}
        >
          Track your next preorder in myakiba.
        </h2>
        <StartActions className="mt-7 justify-center" />
      </div>
    </section>
  );
}
