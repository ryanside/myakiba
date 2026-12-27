import { useCallback, useMemo, useSyncExternalStore } from "react";
import { functionalUpdate } from "@tanstack/react-router";
import { decodeJson } from "@myakiba/utils/parse-json";
import type { JsonValue } from "@myakiba/utils/parse-json";
import { Result } from "better-result";

const storageChanges = new EventTarget();
const unpersistedValues = new Map<string, string>();

function readStoredValue(key: string): string | null {
  const unpersistedValue = unpersistedValues.get(key);
  if (unpersistedValue !== undefined) return unpersistedValue;

  return Result.try(() => globalThis.localStorage.getItem(key)).unwrapOr(null);
}

export type StoredSchema<T> = {
  readonly safeParse: (
    value: JsonValue,
  ) => { readonly success: true; readonly data: T } | { readonly success: false };
};

function parseStoredValue<T>(item: string | null, initialValue: T, schema?: StoredSchema<T>): T {
  if (item === null) return initialValue;

  const decoded = decodeJson(item);
  if (decoded.isErr()) return initialValue;
  if (!schema) return decoded.value as T;
  const parsed = schema.safeParse(decoded.value);
  return parsed.success ? parsed.data : initialValue;
}

function notify(key: string) {
  storageChanges.dispatchEvent(new Event(key));
}

function writeStoredValue(key: string, serialized: string) {
  const persisted = Result.try(() => globalThis.localStorage.setItem(key, serialized));
  if (persisted.isOk()) unpersistedValues.delete(key);
  else unpersistedValues.set(key, serialized);
  notify(key);
}

function useLocalStorage<T>(
  key: string,
  initialValue: T,
  schema?: StoredSchema<T>,
): readonly [T, (value: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const onStorageChange = (event: StorageEvent) => {
        if (event.key !== null && event.key !== key) return;
        unpersistedValues.delete(key);
        onStoreChange();
      };

      storageChanges.addEventListener(key, onStoreChange);
      globalThis.addEventListener("storage", onStorageChange);
      return () => {
        storageChanges.removeEventListener(key, onStoreChange);
        globalThis.removeEventListener("storage", onStorageChange);
      };
    },
    [key],
  );
  const getSnapshot = useCallback(() => readStoredValue(key), [key]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const storedValue = useMemo(
    () => parseStoredValue(snapshot, initialValue, schema),
    [snapshot, initialValue, schema],
  );
  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      const previous = parseStoredValue(readStoredValue(key), initialValue, schema);
      writeStoredValue(key, JSON.stringify(functionalUpdate(value, previous)));
    },
    [key, initialValue, schema],
  );

  return [storedValue, setValue] as const;
}

function removeLocalStorage(keys: readonly string[]): () => void {
  const previous = keys.flatMap((key) => {
    const value = readStoredValue(key);
    return value === null ? [] : [[key, value] as const];
  });
  for (const key of keys) {
    unpersistedValues.delete(key);
    Result.try(() => globalThis.localStorage.removeItem(key));
    notify(key);
  }
  return () => {
    for (const [key, value] of previous) writeStoredValue(key, value);
  };
}

function useHasLocalStorage(keys: readonly string[]): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const onStorageChange = (event: StorageEvent) => {
        if (event.key === null || keys.includes(event.key)) onStoreChange();
      };
      for (const key of keys) storageChanges.addEventListener(key, onStoreChange);
      globalThis.addEventListener("storage", onStorageChange);
      return () => {
        for (const key of keys) storageChanges.removeEventListener(key, onStoreChange);
        globalThis.removeEventListener("storage", onStorageChange);
      };
    },
    [keys],
  );
  return useSyncExternalStore(
    subscribe,
    () => keys.some((key) => readStoredValue(key) !== null),
    () => false,
  );
}

function readLocalStorage<T>(key: string, initialValue: T, schema?: StoredSchema<T>): T {
  return parseStoredValue(readStoredValue(key), initialValue, schema);
}

export { readLocalStorage, removeLocalStorage, useHasLocalStorage, useLocalStorage };
