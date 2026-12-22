import type { Look } from "./sprite";

/** Where a capsule is in the window, in canvas pixels. */
type Spot = { readonly x: number; readonly y: number; readonly angle: number };

/** A capsule on its way from the machine into the heap. */
export type Delivery = {
  readonly stage: () => "falling" | "opening" | "open";
  /** Where the capsule is, until it opens. */
  readonly spot: () => Spot | null;
};

/** The closing section's heap, as the machine above it sees it. */
export type Heap = {
  /** Takes over a capsule that falls into the section. */
  readonly receive: (look: Look, from: Spot) => Delivery;
  /** Puts an open capsule on the heap at once. */
  readonly place: (look: Look) => void;
};

let connected: Heap | null = null;

/** The heap on the page now, or null before it has loaded. */
export const currentHeap = () => connected;

export function connectHeap(heap: Heap): () => void {
  connected = heap;
  return () => {
    if (connected === heap) connected = null;
  };
}
