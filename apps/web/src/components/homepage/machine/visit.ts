import { useSyncExternalStore } from "react";
import { Result } from "better-result";
import * as z from "zod";
import { readLocalStorage } from "@/hooks/use-local-storage";
import { PLASTICS } from "../backdrop/capsules/palette";
import { TOYS } from "../backdrop/capsules/toys";
import { startVisit } from "./rules";
import type { Visit } from "./rules";

const SHELF_KEY = "home:capsule-shelf";

const place = (count: number) =>
  z
    .int()
    .min(0)
    .max(count - 1);

const storedShelf = z
  .array(z.strictObject({ toy: place(TOYS.length), colour: place(PLASTICS.length) }))
  .refine((shelf) => new Set(shelf.map(({ toy }) => toy)).size === shelf.length);

/** The shelf is remembered. The coins last until the page is loaded again. */
let visit: Visit = startVisit(readLocalStorage(SHELF_KEY, [], storedShelf));
const listeners = new Set<() => void>();

export const currentVisit = () => visit;
export const capsulesWon = () => visit.won;

export function updateVisit(change: (visit: Visit) => Visit): void {
  const next = change(visit);
  if (next === visit) return;
  if (next.shelf !== visit.shelf) {
    // Without storage the shelf still lasts as long as the page.
    Result.try(() => window.localStorage.setItem(SHELF_KEY, JSON.stringify(next.shelf)));
  }
  visit = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useVisit = () => useSyncExternalStore(subscribe, currentVisit);
