import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { colorOf } from "@/components/homepage/chapters";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import bookUrl from "@/components/homepage/stickers/book.webp";
import boxUrl from "@/components/homepage/stickers/box.webp";
import figureUrl from "@/components/homepage/stickers/figure.webp";
import plushUrl from "@/components/homepage/stickers/plush.webp";
import robotUrl from "@/components/homepage/stickers/robot.webp";
import sideUrl from "@/components/homepage/stickers/figure-side.webp";
import type { VariantKey } from "@/components/homepage/variants";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import "./add-sentence.css";

const SENTENCE =
  "flex flex-col items-start gap-y-[0.18em] text-[2.125rem] leading-[1.2] font-medium tracking-[-0.035em] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-[0.28em] sm:text-[2.75rem] lg:text-[clamp(2.375rem,3.35vw,3.75rem)]";

const LINE = "flex flex-wrap items-center gap-x-[0.28em] gap-y-[0.18em] sm:flex-nowrap";

const FIGURE_PILL =
  "inline-flex h-[1.3em] items-center rounded-full py-[0.125em] pr-[0.5em] pl-[0.125em] bg-muted ring-1 ring-foreground/5 dark:bg-white/12";

const PLACE_PILL =
  "inline-flex h-[1.3em] items-center rounded-full bg-primary px-[0.5em] text-primary-foreground";

/** What the destination is: a pill, a cube of the shelf, or only its words. */
const PLACE = {
  now: PLACE_PILL,
  tile: "mk-add-tile",
  words: "inline-flex",
  shelf: "inline-flex",
} as const satisfies Record<Look, string>;

type Look = VariantKey<"headline">;

/** An item of the shelf, cut out as a sticker 240 pixels tall. */
type Sticker = { readonly src: string; readonly width: number };

const BOOK: Sticker = { src: bookUrl, width: 183 };
const BOX: Sticker = { src: boxUrl, width: 182 };
const FIGURE: Sticker = { src: figureUrl, width: 172 };
const SIDE: Sticker = { src: sideUrl, width: 138 };
const PLUSH: Sticker = { src: plushUrl, width: 152 };
const ROBOT: Sticker = { src: robotUrl, width: 158 };

type Pick = {
  readonly figures: readonly string[];
  readonly stickers: readonly Sticker[];
  readonly label: string;
  readonly destination: string;
  readonly cube: CubeName;
};

const PICKS: readonly Pick[] = [
  {
    figures: ["/example-item1.webp"],
    stickers: [BOOK],
    label: "an artbook",
    destination: "your collection",
    cube: "Collection",
  },
  {
    figures: ["/example-item2.webp", "/example-item4.webp", "/example-item5.webp"],
    stickers: [FIGURE, ROBOT, BOX],
    label: "3 figures",
    destination: "one order",
    cube: "Orders",
  },
  {
    figures: ["/example-item3.webp"],
    stickers: [PLUSH],
    label: "a plushie",
    destination: "your wishlist",
    cube: "Wishlist",
  },
  {
    figures: ["/example-item6.webp", "/example-item7.webp"],
    stickers: [SIDE, BOX],
    label: "2 scales",
    destination: "a List",
    cube: "Lists",
  },
];

type Flyer = {
  readonly src: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly dx: number;
  readonly dy: number;
  readonly peak: number;
  readonly delay: number;
};

type Beat =
  | { readonly phase: "shown"; readonly turn: number }
  | {
      readonly phase: "thrown" | "caught";
      readonly turn: number;
      readonly flyers: readonly Flyer[];
    };

const HOLD_MS = { shown: 1100, thrown: 590, caught: 1500 } as const;

const FIRST_MS = 1300;

const THROW_STAGGER = [0, 55, 95] as const;

const POP_STAGGER = [0, 45, 80] as const;

const START: Beat = { phase: "shown", turn: 0 };

function advance(beat: Beat, measure: () => readonly Flyer[]): Beat {
  switch (beat.phase) {
    case "shown":
      return { phase: "thrown", turn: beat.turn, flyers: measure() };
    case "thrown":
      return { phase: "caught", turn: beat.turn, flyers: beat.flyers };
    case "caught":
      return { phase: "shown", turn: beat.turn + 1 };
  }
}

function holdOf(beat: Beat): number {
  return beat.phase === "shown" && beat.turn === 0 ? FIRST_MS : HOLD_MS[beat.phase];
}

type Landing = (cube: CubeName) => { readonly x: number; readonly y: number } | null;

function measureFlyers(root: HTMLElement, spot: ReturnType<Landing> = null): readonly Flyer[] {
  const pill = root.querySelector("[data-destination]");
  if (!pill) return [];
  const host = root.getBoundingClientRect();
  const target = pill.getBoundingClientRect();
  const fontSize = Number.parseFloat(getComputedStyle(root).fontSize);
  const x = Math.min(spot?.x ?? target.left + target.height * 0.62, window.innerWidth - fontSize);
  const y = spot?.y ?? target.top + target.height / 2;
  const images = root.querySelectorAll<HTMLImageElement>("[data-figure][data-current] img");
  return [...images].map((image, i) => {
    const rect = image.getBoundingClientRect();
    const dy = y - (rect.top + rect.height / 2);
    return {
      src: image.getAttribute("src") ?? "",
      left: rect.left - host.left,
      top: rect.top - host.top,
      width: rect.width,
      height: rect.height,
      dx: x - (rect.left + rect.width / 2),
      dy,
      peak: Math.min(0, dy) - 1.3 * fontSize,
      delay: THROW_STAGGER[i] ?? 0,
    };
  });
}

type Widths = { readonly figure: number; readonly place: number };

type Measured = {
  readonly widths: readonly Widths[];
  readonly height: number;
};

type Motion = {
  readonly current: boolean;
  readonly entering: boolean;
  readonly dimmed: boolean;
};

export function AddSentence({
  className,
  onAdd,
  look = "now",
  landing,
}: {
  readonly className?: string;
  /** Hears where each pick has landed. */
  readonly onAdd?: (cube: CubeName) => void;
  readonly look?: Look;
  /** Where a pick lands when it leaves the sentence for the shelf. */
  readonly landing?: Landing;
}) {
  const { reduce } = useMotionPreference();
  const [beat, setBeat] = useState<Beat>(START);
  const beatRef = useRef<Beat>(START);
  const rootRef = useRef<HTMLParagraphElement>(null);
  const copiesRef = useRef<HTMLSpanElement>(null);
  const [measured, setMeasured] = useState<Measured | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (reduce || !root) return;
    let timer: number | undefined;
    let onScreen = false;
    const stop = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const flying = () => beatRef.current.phase === "thrown" && timer !== undefined;
    const schedule = () => {
      if (flying()) return;
      stop();
      if (!onScreen || document.hidden) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        const next = advance(beatRef.current, () => {
          const thrown = PICKS[beatRef.current.turn % PICKS.length];
          return measureFlyers(root, look === "shelf" && thrown ? landing?.(thrown.cube) : null);
        });
        beatRef.current = next;
        setBeat(next);
        if (next.phase === "caught") {
          const landed = PICKS[next.turn % PICKS.length];
          if (landed) onAdd?.(landed.cube);
        }
        schedule();
      }, holdOf(beatRef.current));
    };
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      onScreen = entry?.isIntersecting ?? false;
      schedule();
    });
    observer.observe(root);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [reduce, onAdd, look, landing]);

  useLayoutEffect(() => {
    const measure = () => {
      const root = copiesRef.current;
      if (!root) return;
      const copies = [...root.querySelectorAll<HTMLElement>("[data-copy]")];
      const width = (copy: HTMLElement, part: string) =>
        copy.querySelector(part)?.getBoundingClientRect().width ?? 0;
      setMeasured({
        widths: copies.map((copy) => ({
          figure: width(copy, "[data-figure]"),
          place: width(copy, "[data-place]"),
        })),
        height: Math.max(
          0,
          ...copies.map((copy) => Math.ceil(copy.getBoundingClientRect().height)),
        ),
      });
    };
    measure();
    const afterFonts = async () => {
      await document.fonts.ready;
      measure();
    };
    void afterFonts();
    const observer = new ResizeObserver(measure);
    // The text can grow while the sentence stays as wide, so the words themselves are watched.
    for (const part of copiesRef.current?.querySelectorAll("[data-figure], [data-place]") ?? []) {
      observer.observe(part);
    }
    return () => observer.disconnect();
  }, []);

  const shown = reduce ? START : beat;
  const index = shown.turn % PICKS.length;
  const glides = shown.turn > 0;
  const swapping = glides && shown.phase === "shown";
  const caught = shown.phase === "caught";
  const previous = (index + PICKS.length - 1) % PICKS.length;
  const current = measured?.widths[index];
  const before = measured?.widths[previous];
  const style: CSSProperties | undefined = measured ? { minHeight: measured.height } : undefined;

  const glide = (part: keyof Widths): CSSProperties | undefined => {
    const to = current?.[part];
    if (to === undefined) return undefined;
    const from = before?.[part] ?? to;
    return { width: to, transitionDelay: glides && to < from ? "60ms" : "0ms" };
  };
  const box = cn(
    "relative grid overflow-x-clip",
    glides && "transition-[width] duration-[240ms]",
    "ease-out motion-reduce:transition-none",
  );
  const motion = (i: number): Motion => {
    const leaving = swapping && i === previous;
    return {
      current: i === index,
      entering: swapping && i === index,
      dimmed: (i === index && shown.phase !== "shown") || leaving,
    };
  };
  const cell = (i: number) =>
    cn(
      "col-start-1 row-start-1 w-max justify-self-start",
      i !== index && (swapping && i === previous ? "mk-add-sentence-leave" : "opacity-0"),
    );

  return (
    <p
      ref={rootRef}
      aria-hidden
      data-phase={shown.phase}
      className={cn(SENTENCE, "relative w-full", className)}
      style={style}
    >
      <Words
        look={look}
        figure={
          <span className={box} style={glide("figure")}>
            {PICKS.map((pick, i) => (
              <PickFigure
                key={pick.label}
                look={look}
                pick={pick}
                className={cell(i)}
                motion={motion(i)}
              />
            ))}
          </span>
        }
        place={
          <span
            data-destination=""
            data-caught={caught ? "" : undefined}
            className={cn(
              PLACE[look],
              look === "now" && "mk-add-sentence-place relative transition-colors ease-out",
              look === "now" &&
                (caught
                  ? "bg-emerald-600 duration-[160ms] dark:bg-emerald-400"
                  : "duration-[220ms]"),
            )}
          >
            {look === "now" ? (
              <>
                <span className="mk-add-sentence-ring pointer-events-none absolute inset-0 rounded-[inherit]" />
                <Check open={caught} />
              </>
            ) : null}
            {look === "tile"
              ? PICKS.map((pick, i) => (
                  <span
                    key={pick.cube}
                    data-painted={caught && i === index ? "" : undefined}
                    className="mk-add-tile-paint"
                    style={{ background: colorOf(pick.cube) }}
                  />
                ))
              : null}
            <span className={box} style={glide("place")}>
              {PICKS.map((pick, i) => (
                <PickPlace
                  key={pick.destination}
                  look={look}
                  painted={caught && i === index}
                  pick={pick}
                  className={cell(i)}
                  entering={swapping && i === index}
                />
              ))}
            </span>
          </span>
        }
      />

      {shown.phase !== "shown" &&
        shown.flyers.map((flyer, i) => (
          <ThrownFigure key={`${shown.turn}-${i}`} look={look} flyer={flyer} />
        ))}

      <span ref={copiesRef} className="pointer-events-none invisible absolute inset-x-0 top-0">
        {PICKS.map((pick) => (
          <span key={pick.label} data-copy className={cn(SENTENCE, "absolute inset-x-0 top-0")}>
            <Words
              look={look}
              figure={<PickFigure look={look} pick={pick} className="w-max" />}
              place={
                <span className={PLACE[look]}>
                  {look === "now" ? <Check open /> : null}
                  <PickPlace look={look} pick={pick} className="w-max" />
                </span>
              }
            />
          </span>
        ))}
      </span>
    </p>
  );
}

function Check({ open }: { readonly open: boolean }) {
  return (
    <span
      data-open={open ? "" : undefined}
      className="mk-add-sentence-check relative inline-flex items-center overflow-hidden"
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          pathLength="1"
          d="M5 12.6l4.6 4.6L19.2 7.6"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Words({
  look,
  figure,
  place,
}: {
  readonly look: Look;
  readonly figure: ReactNode;
  readonly place: ReactNode;
}) {
  return (
    <>
      <span className={LINE}>
        <span>Add</span>
        <span className={look === "now" ? FIGURE_PILL : "inline-flex"}>{figure}</span>
      </span>
      <span className={LINE}>
        <span>to</span>
        {place}
      </span>
    </>
  );
}

function PickPlace({
  look,
  pick,
  className,
  entering = false,
  painted = false,
}: {
  readonly look: Look;
  readonly pick: Pick;
  readonly className: string;
  readonly entering?: boolean;
  readonly painted?: boolean;
}) {
  const words = look === "words" || look === "shelf";
  return (
    <span
      data-place
      data-painted={painted ? "" : undefined}
      className={cn(
        className,
        "relative whitespace-nowrap",
        entering && "mk-add-sentence-rise",
        look === "tile" && "mk-add-tile-name",
        words && "mk-add-words",
      )}
      style={
        {
          animationDelay: entering ? "90ms" : undefined,
          "--color": colorOf(pick.cube),
          "--ink": pick.cube === "Wishlist" ? "#fff" : "#16181d",
        } as CSSProperties
      }
    >
      {pick.destination}
      {words ? (
        <span data-painted={painted ? "" : undefined} className="mk-add-words-paint">
          {pick.destination}
        </span>
      ) : null}
    </span>
  );
}

const AVATAR =
  "shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10 select-none dark:outline-white/10";

const STILL: Motion = { current: false, entering: false, dimmed: false };

function PickFigure({
  look,
  pick,
  className,
  motion = STILL,
}: {
  readonly look: Look;
  readonly pick: Pick;
  readonly className: string;
  readonly motion?: Motion;
}) {
  const stagger = (i: number): CSSProperties => ({
    animationDelay: `${POP_STAGGER[i] ?? 0}ms`,
    transitionDelay: `${THROW_STAGGER[i] ?? 0}ms`,
  });
  return (
    <span
      data-figure=""
      data-current={motion.current ? "" : undefined}
      className={cn("flex items-center gap-[0.25em] whitespace-nowrap", className)}
    >
      <span className="flex">
        {look === "now"
          ? pick.figures.map((src, i) => (
              <img
                key={src}
                src={src}
                alt=""
                width={64}
                height={64}
                decoding="async"
                draggable={false}
                className={cn(
                  AVATAR,
                  "size-[1.05em] transition-opacity duration-[120ms] ease-out",
                  i > 0 && "-ml-[0.42em] ring-[0.06em] ring-background",
                  motion.entering && "mk-add-sentence-pop",
                  motion.dimmed && "opacity-20",
                )}
                style={stagger(i)}
              />
            ))
          : pick.stickers.map(({ src, width }, i) => (
              <img
                key={src}
                src={src}
                alt=""
                width={width}
                height={240}
                decoding="async"
                draggable={false}
                data-gone={motion.dimmed ? "" : undefined}
                className={cn("mk-add-sticker", motion.entering && "mk-add-sentence-pop")}
                style={stagger(i)}
              />
            ))}
      </span>
      <span
        className={cn(motion.entering && "mk-add-sentence-rise")}
        style={{ animationDelay: "40ms" }}
      >
        {pick.label}
      </span>
    </span>
  );
}

function ThrownFigure({ look, flyer }: { readonly look: Look; readonly flyer: Flyer }) {
  const style = {
    left: flyer.left,
    top: flyer.top,
    width: flyer.width,
    height: flyer.height,
    "--dx": `${flyer.dx}px`,
    "--dy": `${flyer.dy}px`,
    "--peak": `${flyer.peak}px`,
    "--delay": `${flyer.delay}ms`,
  } as CSSProperties;
  return (
    <span data-flyer="" data-look={look} className="mk-add-sentence-flyer" style={style}>
      <span className="mk-add-sentence-fly">
        <img
          src={flyer.src}
          alt=""
          draggable={false}
          className={
            look === "now" ? cn(AVATAR, "size-full ring-[0.06em] ring-background") : "size-full"
          }
        />
      </span>
    </span>
  );
}
