import type { StoredPick } from "./picks";

/** What a take handed to one page, kept while its port is open. */
type Take = { readonly origin: string; readonly captureIds: ReadonlySet<string> };

/**
 * Keeps each pick with the address of the site that took it, while a page there has its port open. Web Locks keep the
 * Add tabs of one address apart, and the site's two addresses share none, so both would upload the same pick.
 */
export function createPickHolders() {
  const takes = new Map<string, Take>();
  const heldElsewhere = (origin: string, captureId: string) =>
    [...takes.values()].some((take) => take.origin !== origin && take.captureIds.has(captureId));
  return {
    /** The picks no page of another address holds, which the port's page now does. */
    take: (portKey: string, origin: string, picks: readonly StoredPick[]): StoredPick[] => {
      const free = picks.filter(({ captureId }) => !heldElsewhere(origin, captureId));
      takes.set(portKey, { origin, captureIds: new Set(free.map(({ captureId }) => captureId)) });
      return free;
    },
    /**
     * Gives the port's page captures it is about to discard, unless a page of another address holds one, as it can
     * once a restarted background forgot who took what. A take still being read then leaves them out.
     */
    claim: (portKey: string, origin: string, captureIds: readonly string[]): boolean => {
      if (captureIds.some((captureId) => heldElsewhere(origin, captureId))) return false;
      const held = takes.get(portKey)?.captureIds ?? [];
      takes.set(portKey, { origin, captureIds: new Set([...held, ...captureIds]) });
      return true;
    },
    leave: (portKey: string): void => {
      takes.delete(portKey);
    },
  };
}
export type PickHolders = ReturnType<typeof createPickHolders>;
