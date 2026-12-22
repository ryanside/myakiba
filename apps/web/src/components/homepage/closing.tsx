import { Backdrop, useBackdrop } from "@/components/homepage/backdrop/backdrop";
import { HEADING, StartActions } from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

export function Closing() {
  const { closingRoom } = useBackdrop();
  return (
    <section
      style={{ paddingBottom: closingRoom }}
      aria-labelledby="closing-title"
      className="home-section isolate overflow-hidden pt-20 md:pt-28"
    >
      <Backdrop place="closing" />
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
