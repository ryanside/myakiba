import { useEffect, useRef, useState } from "react";
import { BoothFigure } from "@/components/homepage/kit";
import type { BoothItem } from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

function watch(row: HTMLElement, onChange: (inView: ReadonlySet<Element>) => void): () => void {
  const inView = new Set<Element>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) inView.add(target);
        else inView.delete(target);
      }
      onChange(inView);
    },
    { root: row, threshold: 0.9 },
  );
  for (const figure of row.children) observer.observe(figure);
  return () => observer.disconnect();
}

/** Two or three cubes across. Where they do not fit they sit in one row that swipes: the next cube
    shows at the edge, only the cubes in full view have their words, and the dots below say how many there are. */
export function BoothRow({
  items,
}: {
  readonly items: readonly [BoothItem, BoothItem] | readonly [BoothItem, BoothItem, BoothItem];
}) {
  const pair = items.length === 2;
  const rowRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<readonly boolean[]>([true]);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    return watch(row, (inView) =>
      setShown(Array.from(row.children, (figure) => inView.has(figure))),
    );
  }, []);

  const goTo = (index: number) =>
    rowRef.current?.children
      .item(index)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });

  return (
    <>
      <div
        ref={rowRef}
        className={cn(
          "home-swipe flex snap-x snap-mandatory gap-3 overflow-x-auto",
          pair ? "md:grid md:grid-cols-2 md:gap-5" : "xl:grid xl:grid-cols-3 xl:gap-5",
        )}
      >
        {items.map((item, index) => (
          <BoothFigure
            key={item.title}
            item={item}
            className={cn(
              "w-[18.5rem] shrink-0 snap-start",
              pair ? "md:w-auto md:min-w-0" : "xl:w-auto xl:min-w-0",
            )}
            boothClassName={cn("aspect-[358/360]", pair && "md:aspect-[480/450]")}
            captionClassName={cn(
              shown[index] !== true && (pair ? "max-md:opacity-0" : "max-xl:opacity-0"),
            )}
          />
        ))}
      </div>
      <div className={cn("mt-3 -ml-2 flex", pair ? "md:hidden" : "xl:hidden")}>
        {items.map(({ title }, index) => (
          <button
            key={title}
            type="button"
            aria-label={`Show “${title}”`}
            onClick={() => goTo(index)}
            className="grid h-8 min-w-6 place-items-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span
              className={cn(
                "h-2 rounded-full transition-[width,background-color] duration-200 ease-out",
                shown[index] === true ? "w-6 bg-foreground" : "w-2 bg-foreground/25",
              )}
            />
          </button>
        ))}
      </div>
    </>
  );
}
