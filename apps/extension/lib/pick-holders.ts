import type { StoredPick } from "./picks";

/** What a take handed to one page, kept while its port is open. */
type Take = { readonly origin: string; readonly captureIds: ReadonlySet<string> };

/**
 * Keeps each pick with the address of the site that took it, while a page there has its port open. Web Locks keep the
 * Add tabs of one address apart, and the site's two addresses share none, so both would upload the same pick.
 */
export function createPickHolders() {
  const takes = new Map<string, Take>();
  return {
    /** The picks no page of another address holds, which the port's page now does. */
    take: (portKey: string, origin: string, picks: readonly StoredPick[]): StoredPick[] => {
      const elsewhere = [...takes.values()].filter((take) => take.origin !== origin);
      const free = picks.filter(
        ({ captureId }) => !elsewhere.some(({ captureIds }) => captureIds.has(captureId)),
      );
      takes.set(portKey, { origin, captureIds: new Set(free.map(({ captureId }) => captureId)) });
      return free;
    },
    leave: (portKey: string): void => {
      takes.delete(portKey);
    },
  };
}
export type PickHolders = ReturnType<typeof createPickHolders>;
