import { useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import "./add-sentence.css";

export type Destination = "order" | "collection" | "wishlist" | "list";

type Pick = {
  readonly pictures: readonly string[];
  readonly label: string;
  readonly place: string;
  readonly destination: Destination;
};

const PICKS = [
  {
    pictures: ["/example-item2.webp", "/example-item4.webp", "/example-item5.webp"],
    label: "3 figures",
    place: "one order",
    destination: "order",
  },
  {
    pictures: ["/example-item1.webp"],
    label: "an artbook",
    place: "your collection",
    destination: "collection",
  },
  {
    pictures: ["/example-item3.webp"],
    label: "a plushie",
    place: "your wishlist",
    destination: "wishlist",
  },
  {
    pictures: ["/example-item6.webp", "/example-item7.webp"],
    label: "2 scales",
    place: "a List",
    destination: "list",
  },
] as const satisfies readonly [Pick, ...Pick[]];

/** One picture's flight, measured from the sentence: where it leaves and how far it goes. */
type Flight = {
  readonly src: string;
  readonly left: number;
  readonly top: number;
  readonly size: number;
  readonly dx: number;
  readonly dy: number;
};

/** The pictures wait beside their name, fly, then stay with the place they were added to. */
type Beat =
  | { readonly phase: "waiting" | "added"; readonly turn: number }
  | { readonly phase: "flying"; readonly turn: number; readonly flights: readonly Flight[] };

const HOLD_MS = { waiting: 1500, flying: 760, added: 2600 } as const;

const STAGGER_MS = 50;

const START: Beat = { phase: "waiting", turn: 0 };

/** The one still for reduced motion: the order holds its figures, in the sentence and in the app. */
const STILL: Beat = { phase: "added", turn: 0 };

function advance(beat: Beat, measure: () => readonly Flight[]): Beat {
  switch (beat.phase) {
    case "waiting":
      return { phase: "flying", turn: beat.turn, flights: measure() };
    case "flying":
      return { phase: "added", turn: beat.turn };
    case "added":
      return { phase: "waiting", turn: beat.turn + 1 };
  }
}

function pickAt(turn: number): Pick {
  return PICKS[turn % PICKS.length] ?? PICKS[0];
}

/** From each waiting picture to its spot in the hidden copy of the finished sentence. */
function measureFlights(root: HTMLElement): readonly Flight[] {
  const host = root.getBoundingClientRect();
  const spots = root.querySelectorAll("[data-copy][data-current] [data-pictures] img");
  return [...root.querySelectorAll<HTMLImageElement>("[data-waiting] img")].map((image, i) => {
    const from = image.getBoundingClientRect();
    const to = spots[i]?.getBoundingClientRect() ?? from;
    return {
      src: image.getAttribute("src") ?? "",
      left: from.left - host.left,
      top: from.top - host.top,
      size: from.width,
      dx: to.left - from.left,
      dy: to.top - from.top,
    };
  });
}

export type SentenceState = {
  readonly beat: Beat;
  readonly rootRef: RefObject<HTMLParagraphElement | null>;
  /** The place the sentence names. */
  readonly destination: Destination;
  /** The pictures have reached that place. */
  readonly added: boolean;
};

/** Runs the sentence while it is on screen. The product below it reads the same state. */
export function useAddSentence(): SentenceState {
  const { reduce } = useMotionPreference();
  const [beat, setBeat] = useState<Beat>(START);
  const beatRef = useRef<Beat>(START);
  const rootRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (reduce || !root) return;
    let timer: number | undefined;
    let onScreen = false;
    const stop = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const inFlight = () => beatRef.current.phase === "flying" && timer !== undefined;
    const schedule = () => {
      if (inFlight()) return;
      stop();
      if (!onScreen || document.hidden) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        const next = advance(beatRef.current, () => measureFlights(root));
        beatRef.current = next;
        setBeat(next);
        schedule();
      }, HOLD_MS[beatRef.current.phase]);
    };
    const observer = new IntersectionObserver(([entry]) => {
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
  }, [reduce]);

  const shown = reduce ? STILL : beat;
  return {
    beat: shown,
    rootRef,
    destination: pickAt(shown.turn).destination,
    added: shown.phase === "added",
  };
}

export function AddSentence({
  state: { beat, rootRef },
  className,
}: {
  readonly state: SentenceState;
  readonly className?: string;
}) {
  const index = beat.turn % PICKS.length;
  const pick = pickAt(beat.turn);

  return (
    <p
      ref={rootRef}
      aria-hidden
      data-phase={beat.phase}
      className={cn("mk-sentence relative", className)}
    >
      <span>Add</span>
      <span className="mk-sentence-pill mk-sentence-what">
        <Pictures
          key={`waiting-${beat.turn}`}
          pick={pick}
          state={beat.phase === "waiting" ? "waiting" : "gone"}
          enters={beat.turn > 0}
        />
        <span key={beat.turn} data-label="" className={cn(beat.turn > 0 && "mk-sentence-rise")}>
          {pick.label}
        </span>
      </span>
      <span>to</span>
      <span
        data-destination=""
        data-added={beat.phase === "added" ? "" : undefined}
        className="mk-sentence-pill mk-sentence-place"
      >
        <span className="mk-sentence-ring" />
        <Pictures key={`added-${beat.turn}`} pick={pick} state={PLACE_PICTURES[beat.phase]} />
        <span
          key={`place-${beat.turn}`}
          data-place=""
          className={cn(beat.turn > 0 && "mk-sentence-rise")}
        >
          {pick.place}
        </span>
      </span>

      {beat.phase === "flying"
        ? beat.flights.map((flight, i) => (
            <span
              key={flight.src}
              data-flyer=""
              className="mk-sentence-flyer"
              style={
                {
                  left: flight.left,
                  top: flight.top,
                  width: flight.size,
                  height: flight.size,
                  zIndex: 10 - i,
                  "--dx": `${flight.dx}px`,
                  "--dy": `${flight.dy}px`,
                  "--delay": `${(beat.flights.length - 1 - i) * STAGGER_MS}ms`,
                } as CSSProperties
              }
            >
              <img src={flight.src} alt="" draggable={false} className="mk-sentence-picture" />
            </span>
          ))
        : null}

      <span className="pointer-events-none invisible absolute inset-0">
        {PICKS.map((copy, i) => (
          <span
            key={copy.label}
            data-copy=""
            data-current={i === index ? "" : undefined}
            className="mk-sentence absolute inset-0"
          >
            <span>Add</span>
            <span className="mk-sentence-pill mk-sentence-what">
              <span>{copy.label}</span>
            </span>
            <span>to</span>
            <span className="mk-sentence-pill mk-sentence-place">
              <Pictures pick={copy} state="copy" />
              <span>{copy.place}</span>
            </span>
          </span>
        ))}
      </span>
    </p>
  );
}

type PicturesState = "waiting" | "gone" | "expected" | "added" | "copy";

/** The place opens its slot while the pictures are in the air. */
const PLACE_PICTURES = {
  waiting: "gone",
  flying: "expected",
  added: "added",
} as const satisfies Record<Beat["phase"], PicturesState>;

/** A slot for a pick's pictures. It is as wide as they are, or shut. */
function Pictures({
  pick,
  state,
  enters = false,
}: {
  readonly pick: Pick;
  readonly state: PicturesState;
  readonly enters?: boolean;
}) {
  return (
    <span
      data-pictures=""
      data-waiting={state === "waiting" ? "" : undefined}
      data-open={state === "gone" ? undefined : ""}
      className="mk-sentence-pictures"
      style={{ "--count": pick.pictures.length } as CSSProperties}
    >
      {state === "gone" || state === "expected"
        ? null
        : pick.pictures.map((src, i) => (
            <img
              key={src}
              src={src}
              alt=""
              width={64}
              height={64}
              draggable={false}
              className={cn("mk-sentence-picture", enters && "mk-sentence-pop")}
              style={{ zIndex: 10 - i, animationDelay: `${i * STAGGER_MS}ms` }}
            />
          ))}
    </span>
  );
}
