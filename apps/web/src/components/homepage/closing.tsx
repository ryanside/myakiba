import { HEADING, StartActions } from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

export function Closing() {
  return (
    <section
      aria-labelledby="closing-title"
      className="home-section isolate overflow-hidden pt-20 pb-72 sm:pb-[26rem] md:pt-28 xl:pt-36 xl:pb-[34rem]"
    >
      <div aria-hidden className="home-sky home-sky-closing" />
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
