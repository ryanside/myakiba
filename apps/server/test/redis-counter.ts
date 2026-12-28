export const countingEval =
  (store: Map<string, string>) => async (_script: string, _keys: number, key: string) => {
    const count = Number(store.get(key) ?? 0) + 1;
    store.set(key, String(count));
    return count;
  };
