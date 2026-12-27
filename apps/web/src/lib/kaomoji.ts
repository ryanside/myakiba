const KAOMOJI_POOL = ["(˶˃ ᵕ ˂˶)", "(⸝⸝> ᴗ•⸝⸝)", "(˵ •̀ ᴗ - ˵ ) ✧"] as const;

export function randomKaomoji(): string {
  return KAOMOJI_POOL[Math.floor(Math.random() * KAOMOJI_POOL.length)] ?? KAOMOJI_POOL[0];
}
