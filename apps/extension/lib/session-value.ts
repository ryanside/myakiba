import { Result } from "better-result";
import * as z from "zod";
import { SessionStorageUnavailable } from "./errors/session-storage-unavailable";

export type SessionValue<T> = {
  readonly load: () => Promise<Result<T | undefined, SessionStorageUnavailable>>;
  readonly save: (value: T) => Promise<Result<void, SessionStorageUnavailable>>;
};

export type SessionArea<T> = {
  readonly get: (key: string) => Promise<object>;
  readonly set: (items: Record<string, T>) => Promise<void>;
};

export function sessionValue<T>(
  area: SessionArea<T>,
  key: string,
  schema: z.ZodType<T>,
): SessionValue<T> {
  const stored = z.object({ [key]: schema });
  return {
    async load() {
      const items = await Result.tryPromise({
        try: () => area.get(key),
        catch: (cause) => new SessionStorageUnavailable({ key, op: "get", cause }),
      });
      return items.map((read) => stored.safeParse(read).data?.[key]);
    },
    save(value) {
      return Result.tryPromise({
        try: () => area.set({ [key]: value }),
        catch: (cause) => new SessionStorageUnavailable({ key, op: "set", cause }),
      });
    },
  };
}

export type Remembered<T> = {
  readonly get: () => T;
  readonly set: (value: T) => Promise<Result<void, SessionStorageUnavailable>>;
};

export function remembered<T>(value: SessionValue<T>, fallback: T) {
  let loading: Promise<Remembered<T>> | null = null;

  async function load(): Promise<Remembered<T>> {
    const read = await value.load();
    let current = read.match({
      ok: (stored) => stored ?? fallback,
      err: (failure) => {
        console.warn(`${failure._tag}: ${failure.message}`);
        return fallback;
      },
    });
    return {
      get: () => current,
      set(next) {
        current = next;
        return value.save(next);
      },
    };
  }

  return { ready: () => (loading ??= load()) };
}
