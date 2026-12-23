import { useCallback, useRef, useState } from "react";
import { AddSentence } from "@/components/homepage/add-sentence";
import { FramedScreen } from "@/components/homepage/framed-screen";
import { StartActions } from "@/components/homepage/kit";
import { WALL } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import { CubeWall } from "@/components/homepage/showcase/cube-wall";
import { cn } from "@/lib/utils";

const CONTENTS = [
  { cube: "How it works", href: "#how-it-works", line: "Pick an item on its MFC page." },
  { cube: "Collection", href: "#collection", line: "Everything you own, priced and scored." },
  { cube: "Orders", href: "#orders", line: "Group items into orders with their fees." },
  { cube: "Releases", href: "#releases", line: "A calendar of your releases." },
  { cube: "Expenses", href: "#expenses", line: "What you’ve spent, and what’s still unpaid." },
  { cube: "Analytics", href: "#analytics", line: "See which artists and characters you own most." },
] as const;

export function Hero() {
  const [focus, setFocus] = useState<CubeName | null>(null);
  const hops = useRef<CubeName[]>([]);
  const hop = useCallback((cube: CubeName) => {
    hops.current = [cube];
  }, []);

  return (
    <section aria-labelledby="hero-title" className="home-hero">
      <div className="home-hero-words">
        <div>
          <AddSentence className="animate-appear" onAdd={hop} />
          <div className="animate-appear mt-5 text-[1.1875rem] leading-[1.4] tracking-[-0.015em] text-pretty [--appear-delay:60ms]">
            <h1 id="hero-title" className="inline font-medium text-foreground">
              A modern collection manager.
            </h1>{" "}
            <p className="inline text-foreground/45">Collection, orders, analytics and expenses.</p>
          </div>
          <StartActions className="animate-appear mt-7 [--appear-delay:120ms]" />
        </div>

        <ul className="animate-appear text-[0.9375rem] tracking-[-0.01em] [--appear-delay:180ms] max-lg:hidden">
          {CONTENTS.map(({ cube, href, line }) => (
            <li key={cube}>
              <a
                href={href}
                className={cn(
                  "grid grid-cols-[7.5rem_minmax(0,1fr)] py-[0.4375rem] outline-none color-motion focus-visible:underline",
                  focus !== null && focus !== cube && "opacity-35",
                )}
                onMouseEnter={() => setFocus(cube)}
                onMouseLeave={() => setFocus(null)}
                onFocus={() => setFocus(cube)}
                onBlur={() => setFocus(null)}
              >
                <span className="text-foreground/45">{cube}</span>
                <span>{line}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className="home-hero-wall">
        <CubeWall plan={WALL} focus={focus} onFocus={setFocus} hops={hops} />
      </div>
    </section>
  );
}

/** The app's own first page, as wide as the page gets. */
export function DashboardWindow() {
  return (
    <div className="home-frame relative z-10 pt-10 lg:pt-16">
      <div className="home-window home-hero-window">
        <FramedScreen name="dashboard" className="home-hero-screen" />
      </div>
    </div>
  );
}
