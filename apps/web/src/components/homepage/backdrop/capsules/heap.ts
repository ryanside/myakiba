import type { Ball } from "./physics";

type Spot = { readonly x: number; readonly y: number };

/** The closing section's heap, as the machine under it sees it. Lengths are window pixels. */
export type Heap = {
  /** The capsules lying over this stretch of the floor, lowest first. */
  readonly offers: (from: number, to: number) => readonly Ball[];
  readonly stir: (from: number, to: number) => void;
  /** Lets a capsule fall through the floor and answers where it fell from. */
  readonly release: (ball: Ball) => Spot | null;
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
