type Granted = (lock: Lock | null) => Promise<void>;

/**
 * Named locks shared by every tab, like `navigator.locks`: a request waits its turn unless it asks
 * `ifAvailable`, and a closed tab holds nothing and is granted nothing.
 */
export function fakeLocks() {
  const holders = new Map<string, object>();
  const waiting: { readonly name: string; readonly owner: object; readonly grant: () => void }[] =
    [];
  const free = (name: string) => {
    holders.delete(name);
    const next = waiting.findIndex((queued) => queued.name === name);
    if (next !== -1) waiting.splice(next, 1)[0]?.grant();
  };
  return {
    /** One tab's `navigator.locks`. */
    tab: () => {
      const owner = {};
      let closed = false;
      const request = async (
        name: string,
        ...args: [Granted] | [{ readonly ifAvailable: true }, Granted]
      ): Promise<void> => {
        const granted = args.length === 1 ? args[0] : args[1];
        if (closed) return new Promise(() => {});
        const busy = holders.has(name) || waiting.some((queued) => queued.name === name);
        if (args.length === 2 && busy) return granted(null);
        if (busy) {
          // The lock passes to the next request as the holder frees it, so no other request takes it between.
          await new Promise<void>((resolve) => {
            const grant = () => {
              holders.set(name, owner);
              resolve();
            };
            waiting.push({ name, owner, grant });
          });
        } else {
          holders.set(name, owner);
        }
        try {
          await granted({ name, mode: "exclusive" });
        } finally {
          if (holders.get(name) === owner) free(name);
        }
      };
      const close = () => {
        closed = true;
        const mine = waiting.filter((queued) => queued.owner === owner);
        for (const queued of mine) waiting.splice(waiting.indexOf(queued), 1);
        const held = [...holders].filter(([, holder]) => holder === owner);
        for (const [name] of held) free(name);
      };
      return { request, close };
    },
  };
}
