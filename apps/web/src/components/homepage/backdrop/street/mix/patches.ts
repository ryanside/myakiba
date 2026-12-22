/** Connected pixels that share a key, each as a list. A key of -1 belongs to no patch. */
export function patchesOf(keys: Int32Array, columns: number): readonly (readonly number[])[] {
  const seen = new Uint8Array(keys.length);
  const patches: number[][] = [];
  for (const [at, key] of keys.entries()) {
    if (key === -1 || seen[at] === 1) continue;
    const patch = [at];
    seen[at] = 1;
    for (const from of patch) {
      const x = from % columns;
      const around = [
        from - columns,
        from + columns,
        x > 0 ? from - 1 : -1,
        x < columns - 1 ? from + 1 : -1,
      ];
      for (const next of around) {
        if (keys[next] !== key || seen[next] === 1) continue;
        seen[next] = 1;
        patch.push(next);
      }
    }
    patches.push(patch);
  }
  return patches;
}
