import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Elsewhere,
  GetStarted,
  LogoLink,
  MainLinks,
  SignIn,
  useScrolled,
} from "@/components/homepage/nav-parts";
import { CHAPTERS } from "@/components/homepage/chapters";
import { reading } from "@/components/homepage/showcase/turntable";
import type { VariantKey } from "@/components/homepage/variants";
import { ThemeToggle } from "@/components/theme-toggle";
import "./islands.css";

const LEAVES_AT = 24;

/** Laid out as an island in the middle of the page. At the top its two groups are moved out to where
    they rest, so only transforms change when they come together. */
export function IslandHeader({
  look,
}: {
  readonly look: Exclude<VariantKey<"nav">, "now" | "chapter">;
}) {
  const scrolled = useScrolled(LEAVES_AT);
  const folded = useReadingOn(look === "fold");
  const { ref, ready } = useWide();

  return (
    <header
      ref={ref}
      data-look={look}
      data-ready={ready ? "" : undefined}
      data-island={scrolled || look === "fold" ? "" : undefined}
      data-folded={folded ? "" : undefined}
      className="home-nav"
    >
      <div className="home-nav-bar">
        <div className="home-nav-start">
          <LogoLink />
          <div className="max-lg:hidden">
            <div className="home-nav-fold">
              <div className="pl-7">
                <MainLinks />
              </div>
            </div>
          </div>
        </div>
        <div className="home-nav-end">
          <div className="home-nav-fold">
            <div className="flex items-center gap-1">
              <div className="max-xl:hidden">
                <Elsewhere />
              </div>
              <div className="max-[22rem]:hidden">
                <ThemeToggle />
              </div>
              <SignIn />
            </div>
          </div>
          <GetStarted />
        </div>
      </div>
    </header>
  );
}

/** The top row scrolls away with the hero. Later a small island says which chapter is being read. */
export function ChapterHeader() {
  const { ref, ready } = useWide();
  const [chapter, setChapter] = useState<(typeof CHAPTERS)[number]["id"] | null>(null);
  const dotRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const update = () => {
      const first = document.querySelector(`#${CHAPTERS[0].id}`)?.getBoundingClientRect().top;
      const { chapter: here, progress } = reading();
      const started = first !== undefined && first < window.innerHeight * 0.5;
      setChapter(started ? (CHAPTERS.find(({ id }) => id === here.id)?.id ?? null) : null);
      dotRef.current?.style.setProperty("--read", String(progress));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <>
      <header
        ref={ref}
        data-look="chapter"
        data-ready={ready ? "" : undefined}
        className="home-nav"
      >
        <div className="home-nav-bar">
          <div className="home-nav-start">
            <LogoLink />
            <div className="pl-7 max-lg:hidden">
              <MainLinks />
            </div>
          </div>
          <div className="home-nav-end">
            <div className="max-xl:hidden">
              <Elsewhere />
            </div>
            <div className="max-[22rem]:hidden">
              <ThemeToggle />
            </div>
            <SignIn />
            <GetStarted />
          </div>
        </div>
      </header>
      <div
        className="home-chip"
        data-shown={chapter === null ? undefined : ""}
        inert={chapter === null}
      >
        <LogoLink />
        <span ref={dotRef} className="home-chip-here">
          {CHAPTERS.map(({ id, name, color }) => (
            <a
              key={id}
              href={`#${id}`}
              data-here={id === chapter ? "" : undefined}
              inert={id !== chapter}
            >
              <span className="home-chip-cube">
                <span style={{ background: color }} />
              </span>
              {name}
            </a>
          ))}
        </span>
        <GetStarted />
      </div>
    </>
  );
}

/** Keeps the bar's width in `--wide`. Nothing moves until it has been measured once. */
function useWide() {
  const ref = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const bar = ref.current?.querySelector<HTMLElement>(".home-nav-bar");
    if (!bar) return;
    const measure = () => {
      ref.current?.style.setProperty("--wide", `${bar.offsetWidth}px`);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(bar);
    const frame = requestAnimationFrame(() => setReady(true));
    return () => {
      sizes.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return { ref, ready };
}

/** Scrolling down reads on. Scrolling up, or standing at the top, does not. */
function useReadingOn(watch: boolean): boolean {
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!watch) return;
    let last = window.scrollY;
    const update = () => {
      const top = window.scrollY;
      if (Math.abs(top - last) < 6) return;
      setOn(top > last && top > LEAVES_AT);
      last = top;
    };
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [watch]);

  return on;
}
