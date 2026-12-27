import { Result, panic } from "better-result";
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

type Remembered<T> = {
  readonly ready: () => Promise<void>;
  readonly get: () => T;
  readonly set: (value: T) => Promise<Result<void, SessionStorageUnavailable>>;
};

export function remembered<T>(value: SessionValue<T>, fallback: T): Remembered<T> {
  let current: { readonly value: T } | null = null;
  let loading: Promise<void> | null = null;

  async function load(): Promise<void> {
    const read = await value.load();
    current ??= {
      value: read.match({
        ok: (stored) => stored ?? fallback,
        err: (failure) => {
          console.warn(`${failure._tag}: ${failure.message}`);
          return fallback;
        },
      }),
    };
  }

  return {
    ready: () => (loading ??= load()),
    get() {
      return (
        current ??
        panic("A session value was read before it was ready, so its stored value is unknown.")
      ).value;
    },
    set(next) {
      current = { value: next };
      return value.save(next);
    },
  };
}
