import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { CAPSULE_COPY } from "@/components/homepage/capsule-copy";
import { PIXEL } from "../backdrop/capsules/scene";
import type { Box } from "../backdrop/capsules/scene";
import { TOYS } from "../backdrop/capsules/toys";
import "./machine.css";
import { SignGround } from "../sign-ground";
import { useVariant } from "../variants";
import { planMachine } from "./plan";
import type { Plan } from "./plan";
import { canTurn } from "./rules";
import type { Visit } from "./rules";
import type { Show } from "./show";
import { useVisit } from "./visit";

const Cabinet = lazy(() => import("./cabinet"));

const SENTENCE_END = /(?<=\.) /;

const over = ({ left, top, right, bottom }: Box): CSSProperties => ({
  left: left * PIXEL,
  top: top * PIXEL,
  width: (right - left) * PIXEL,
  height: (bottom - top) * PIXEL,
});

function resultOf({ phase }: Visit): string {
  if (phase.kind !== "shown" && phase.kind !== "empty") return "";
  const toy = CAPSULE_COPY.toys[phase.prize.toy] ?? "";
  return phase.again ? CAPSULE_COPY.foundAgain(toy) : CAPSULE_COPY.found(toy);
}

/** A capsule machine on a lit ground. It stands on the line under it. Its capsules fall into the next section. */
export function Machine() {
  const effect = useVariant("effect");
  const stage = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<Plan | null>(null);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const fit = () => {
      const width = Math.floor(element.clientWidth / PIXEL);
      const height = Math.floor(element.clientHeight / PIXEL);
      if (width === 0) return;
      setPlan((now) =>
        now?.width === width && now.height === height ? now : planMachine(width, height),
      );
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(element);
    return () => resized.disconnect();
  }, []);

  return (
    <div className="relative flex items-end px-5 pt-12 md:pt-16">
      <div className="absolute inset-0 isolate overflow-hidden">
        <SignGround key={effect} color="cyan" />
      </div>
      <div ref={stage} className="machine">
        {plan && <Fittings plan={plan} />}
      </div>
    </div>
  );
}

function Fittings({ plan }: { readonly plan: Plan }) {
  const hatch = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<Show | null>(null);
  const visit = useVisit();
  const effect = useVariant("effect");
  const rests = !canTurn(visit);
  const result = resultOf(visit);
  const count =
    visit.phase.kind === "empty" ? CAPSULE_COPY.usedUp : CAPSULE_COPY.coinsLeft(visit.coins);
  const { dial, label } = plan;
  const crank = {
    left: label.left,
    right: label.right,
    top: dial.y - dial.radius,
    bottom: label.bottom,
  };

  const lean = (on: boolean) => () => show?.lean(on);
  const press = (on: boolean) => () => show?.press(on);

  return (
    <>
      <Suspense fallback={null}>
        <Cabinet key={effect} plan={plan} hatch={hatch} onShow={setShow} />
      </Suspense>
      <div className="machine-caption" style={over(plan.caption)}>
        <p aria-live="polite">{result}</p>
        {result === "" ? <p>{CAPSULE_COPY.shelf}</p> : null}
        <p className="tabular-nums">{CAPSULE_COPY.shelfCount(visit.shelf.length, TOYS.length)}</p>
      </div>
      <p className="machine-count" style={over(plan.count)}>
        {count.split(SENTENCE_END).map((sentence) => (
          <span key={sentence}>{sentence} </span>
        ))}
      </p>
      <button
        type="button"
        aria-disabled={rests}
        className="machine-crank"
        style={over(crank)}
        onClick={() => show?.turn()}
        onKeyDown={(event) => {
          // A held key turns the crank once.
          if (event.repeat && event.key === "Enter") event.preventDefault();
        }}
        onPointerEnter={lean(true)}
        onPointerLeave={() => {
          show?.lean(false);
          show?.press(false);
        }}
        onPointerDown={press(true)}
        onPointerUp={press(false)}
      >
        <span>{CAPSULE_COPY.crank}</span>
      </button>
      <div ref={hatch} data-hatch className="machine-hatch" style={{ left: plan.hatch * PIXEL }}>
        <span />
        <span />
      </div>
    </>
  );
}
