import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CHAPTERS } from "@/components/homepage/chapters";
import type { Chapter } from "@/components/homepage/chapters";
import type { Pedestal } from "./pedestal";
import { loadModels, useStage } from "./use-stage";

type Reading = { readonly chapter: Chapter; readonly progress: number };

/** The chapter whose heading has come up to the middle of the window, and how much of it has gone by. */
function reading(): Reading {
  const line = window.innerHeight * 0.42;
  let found: Reading = { chapter: CHAPTERS[0], progress: 0 };
  for (const chapter of CHAPTERS) {
    const box = document.querySelector(`#${chapter.id}`)?.getBoundingClientRect();
    if (!box || box.top > line) break;
    found = { chapter, progress: Math.min(1, (line - box.top) / Math.max(1, box.height * 0.82)) };
  }
  return found;
}

const open = async (canvas: HTMLCanvasElement) => {
  const [{ Pedestal: Table }, cast] = await Promise.all([import("./pedestal"), loadModels()]);
  return Table.open(canvas, cast, reading().chapter.cube);
};

/** Stays beside the page: the current chapter's item, painted as the chapter starts, and the way around. */
export function Turntable({ className }: { readonly className?: string }) {
  const [current, setCurrent] = useState<Chapter>(CHAPTERS[0]);
  const listRef = useRef<HTMLOListElement>(null);

  const before = useCallback((pedestal: Pedestal) => {
    const { chapter, progress } = reading();
    // Whole well before the chapter ends, so it stands in colour for most of it.
    pedestal.show(chapter.cube, Math.min(1, 0.3 + progress * 2.2));
    listRef.current?.style.setProperty("--read", String(progress));
  }, []);
  const { canvasRef } = useStage(open, before);

  useEffect(() => {
    const update = () => setCurrent(reading().chapter);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <div className={cn("flex flex-col justify-center", className)}>
      <canvas ref={canvasRef} aria-hidden className="block aspect-[1/1.2] min-h-0 w-full shrink" />
      <nav aria-label="On this page" className="px-4 pt-4 xl:px-8">
        <ol ref={listRef}>
          {CHAPTERS.map((chapter) => {
            const here = chapter.id === current.id;
            return (
              <li key={chapter.id}>
                <a
                  href={`#${chapter.id}`}
                  aria-current={here ? "location" : undefined}
                  className={cn(
                    "group flex items-center gap-3 py-[0.3125rem] text-[0.9375rem] tracking-[-0.01em] color-motion",
                    here
                      ? "font-medium text-foreground"
                      : "text-foreground/80 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "relative shrink-0 overflow-hidden rounded-full bg-foreground/20 transition-[width,height] duration-200 ease-out",
                      here ? "h-1.5 w-11" : "h-1 w-5",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute inset-0 origin-left rounded-full",
                        here ? "home-read" : "scale-x-0",
                      )}
                      style={{ background: chapter.color }}
                    />
                  </span>
                  {chapter.name}
                </a>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
