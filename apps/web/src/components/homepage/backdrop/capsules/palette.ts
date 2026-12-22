/** A colour as the canvas stores it: 0xAABBGGRR. */
export type Ink = number;

export function ink(hex: string): Ink {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  );
  return red + 256 * (green + 256 * (blue + 256 * 255));
}

/** One moulded plastic: its tones from the shaded side to the lit side, and the toy seen in it. */
export type Plastic = {
  readonly tones: readonly [deep: Ink, shade: Ink, base: Ink, light: Ink];
  readonly toy: Ink;
};

const plastic = (
  toy: string,
  ...[deep, shade, base, light]: readonly [string, string, string, string]
): Plastic => ({ tones: [ink(deep), ink(shade), ink(base), ink(light)], toy: ink(toy) });

export const PLASTICS = [
  plastic("3d040c", "7d0616", "b80d20", "e8202c", "ff6a5c"),
  plastic("4a2a00", "a86200", "e39a00", "ffcf0a", "ffec72"),
  plastic("032f45", "00658f", "0089c7", "27b0ee", "8ddcff"),
  plastic("4d0f2a", "a8245c", "dd4c86", "ff80b0", "ffbdd6"),
  plastic("03281a", "04582f", "0a7f42", "1caa58", "72d98a"),
  plastic("471800", "9c3300", "d85700", "ff7d14", "ffb45e"),
  plastic("2f2f31", "77777a", "b4b4b6", "f1f1ee", "ffffff"),
] as const satisfies readonly Plastic[];

/** What a capsule takes from the page it stands on. */
export type Paper = {
  readonly outline: Ink;
  readonly glassOutline: Ink;
  /** The clear half, from its edge to its middle. */
  readonly glass: readonly [edge: Ink, rim: Ink, body: Ink];
  readonly glint: Ink;
  readonly shadow: Ink;
  /** Which tone of its plastic a capsule casts on the ground beside its shadow. */
  readonly glow: 0 | 3;
};

export const PAPERS = {
  light: {
    outline: ink("141414"),
    glassOutline: ink("141414"),
    glass: [ink("a9a9a9"), ink("cfcfcf"), ink("ececec")],
    glint: ink("ffffff"),
    shadow: ink("141414"),
    glow: 3,
  },
  dark: {
    outline: ink("050505"),
    glassOutline: ink("d6d6d6"),
    glass: [ink("8e8e8e"), ink("5e5e5e"), ink("3a3a3a")],
    glint: ink("ffffff"),
    shadow: ink("000000"),
    glow: 0,
  },
} as const satisfies Record<"light" | "dark", Paper>;

export type Theme = keyof typeof PAPERS;

export const themeNow = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";
