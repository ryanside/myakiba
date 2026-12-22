import { useEffect, useRef } from "react";
import { CAPSULE_COPY } from "@/components/homepage/capsule-copy";
import { useMotionPreference } from "@/hooks/use-appearance";
import { TOYS } from "../backdrop/capsules/toys";
import { canTurn } from "./rules";
import type { Visit } from "./rules";
import { runShow } from "./show";
import type { Show } from "./show";
import { ToyPicture } from "./toy-picture";
import { useVisit } from "./visit";

function resultOf({ phase }: Visit): string {
  if (phase.kind !== "shown" && phase.kind !== "empty") return "";
  const toy = CAPSULE_COPY.toys[phase.prize.toy] ?? "";
  return phase.again ? CAPSULE_COPY.foundAgain(toy) : CAPSULE_COPY.found(toy);
}

/** The coin queue, the crank and the tray. The footer's grid places them. */
export function Machine() {
  const button = useRef<HTMLButtonElement>(null);
  const crank = useRef<HTMLCanvasElement>(null);
  const coins = useRef<HTMLCanvasElement>(null);
  const bay = useRef<HTMLCanvasElement>(null);
  const show = useRef<Show>(null);
  const visit = useVisit();
  const { reduce } = useMotionPreference();
  const rests = !canTurn(visit);
  const result = resultOf(visit);

  useEffect(() => {
    if (!button.current || !crank.current || !coins.current || !bay.current) return;
    const running = runShow(
      { button: button.current, crank: crank.current, coins: coins.current, bay: bay.current },
      reduce,
    );
    show.current = running;
    return () => {
      show.current = null;
      running.stop();
    };
  }, [reduce]);

  const lean = (on: boolean) => () => show.current?.lean(on);

  return (
    <>
      <div className="machine-coins">
        <p className="text-sm font-medium tabular-nums">
          {visit.phase.kind === "empty" ? CAPSULE_COPY.usedUp : CAPSULE_COPY.coinsLeft(visit.coins)}
        </p>
        <div
          className="machine-coin-row"
          data-empty={visit.phase.kind === "empty" ? "" : undefined}
        >
          <canvas ref={coins} aria-hidden />
        </div>
      </div>
      <button
        ref={button}
        type="button"
        aria-disabled={rests}
        className="machine-crank"
        onClick={() => show.current?.turn()}
        onKeyDown={(event) => {
          // A held key turns the crank once.
          if (event.repeat && event.key === "Enter") event.preventDefault();
        }}
        onPointerEnter={lean(true)}
        onPointerLeave={lean(false)}
      >
        <canvas ref={crank} aria-hidden className="machine-dial" />
        <span className="machine-crank-label">{CAPSULE_COPY.crank}</span>
      </button>
      <div className="machine-bay">
        <canvas ref={bay} aria-hidden className="absolute inset-0 size-full" />
        <p aria-live="polite" className="machine-result">
          {result}
        </p>
      </div>
    </>
  );
}

export function Shelf() {
  const { shelf, phase } = useVisit();
  const { reduce } = useMotionPreference();
  const landed = phase.kind === "shown" || phase.kind === "empty" ? phase.prize.toy : null;
  return (
    <section aria-labelledby="machine-shelf" className="machine-shelf">
      <div className="machine-shelf-head">
        <h2 id="machine-shelf" className="text-sm font-medium">
          {CAPSULE_COPY.shelf}
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {CAPSULE_COPY.shelfCount(shelf.length, TOYS.length)}
        </p>
      </div>
      <ul className="machine-shelf-row">
        {CAPSULE_COPY.toys.map((name, toy) => {
          const found = shelf.find((other) => other.toy === toy);
          return (
            <li key={name} data-found={found ? "" : undefined}>
              <ToyPicture toy={toy} colour={found?.colour} arriving={toy === landed && !reduce} />
              <span aria-hidden={!found}>{name}</span>
              {found ? null : <span className="sr-only">{CAPSULE_COPY.missing(name)}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
