import type { Delivery } from "../backdrop/capsules/heap";
import type { Paper } from "../backdrop/capsules/palette";
import { GRAVITY, STEP } from "../backdrop/capsules/physics";
import type { Look } from "../backdrop/capsules/sprite";
import { stampCapsule } from "../backdrop/capsules/surface";
import type { Sprite } from "../backdrop/capsules/surface";
import type { Plan } from "./plan";

type Fall = {
  readonly look: Look;
  y: number;
  vy: number;
  angle: number;
  spin: number;
  rest: number;
};

/** A prize between the window and the heap. */
type Trip =
  | { readonly kind: "none" }
  | { readonly kind: "tray" | "hatch"; readonly fall: Fall }
  | { readonly kind: "below"; readonly look: Look; readonly delivery: Delivery; open: number };

const BOUNCE = 0.36;
const REST = { tray: 0.26, hatch: 0.2 } as const;
/** The hop that takes a capsule over the chute's lip. */
const HOP = -165;
/** How long the hatch stays open behind a capsule. */
const OPEN_FOR = 0.5;

/** Follows a prize from the chute, over its lip, onto the hatch and through it. */
export function makeChute(plan: Plan, hatch: HTMLElement) {
  let trip: Trip = { kind: "none" };
  const floorOf = { tray: plan.chute.bottom - 5, hatch: plan.height } as const;

  const drop = (fall: Fall, floor: number) => {
    fall.vy += GRAVITY * STEP;
    fall.y += fall.vy * STEP;
    fall.angle += fall.spin * STEP;
    if (fall.y + fall.look.radius < floor) return;
    fall.y = floor - fall.look.radius;
    fall.vy = fall.vy > 70 ? -fall.vy * BOUNCE : 0;
    fall.spin *= 0.6;
    if (fall.vy === 0) {
      fall.spin = -Math.sin(fall.angle) * 5;
      fall.rest += STEP;
    }
  };

  const clear = () => {
    trip = { kind: "none" };
    delete hatch.dataset.open;
  };

  return {
    busy: () => trip.kind !== "none",
    delivery: () => (trip.kind === "below" ? trip.delivery : null),
    /** Lets a prize into the top of the chute. */
    enter(look: Look) {
      const y = plan.chute.top - look.radius;
      trip = { kind: "tray", fall: { look, y, vy: 120, angle: 0.5, spin: -4, rest: 0 } };
    },
    clear,
    step(deliver: (look: Look, y: number, angle: number) => Delivery) {
      if (trip.kind === "none") return;
      if (trip.kind === "below") {
        trip.open -= STEP;
        if (trip.open <= 0) delete hatch.dataset.open;
        return;
      }
      const { kind, fall } = trip;
      drop(fall, floorOf[kind]);
      if (fall.rest < REST[kind]) return;
      if (kind === "tray") {
        trip = { kind: "hatch", fall: { ...fall, vy: HOP, spin: -3, rest: 0 } };
        return;
      }
      hatch.dataset.open = "";
      const delivery = deliver(fall.look, fall.y, fall.angle);
      trip = { kind: "below", look: fall.look, delivery, open: OPEN_FOR };
    },
    paintInside(to: Sprite, paper: Paper) {
      if (trip.kind === "tray") paintFall(to, trip.fall, paper);
    },
    paintInFront(to: Sprite, paper: Paper, top: number) {
      if (trip.kind === "hatch") paintFall(to, trip.fall, paper);
      if (trip.kind !== "below") return;
      const spot = trip.delivery.spot();
      if (!spot) return;
      const y = spot.y - top;
      if (y - trip.look.radius < plan.height) {
        stampCapsule(to, trip.look, { x: plan.hatch, y, angle: spot.angle }, paper);
      }
    },
  };

  function paintFall(to: Sprite, { look, y, angle }: Fall, paper: Paper): void {
    stampCapsule(to, look, { x: plan.hatch, y, angle }, paper);
  }
}
