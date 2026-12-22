import { useSyncExternalStore } from "react";
import { PlatformFooter } from "./footer/platform";
import { RaysFooter } from "./footer/rays";
import { ShuttersFooter } from "./footer/shutters";

const FOOTERS = { a: ShuttersFooter, b: RaysFooter, c: PlatformFooter } as const;

const isChoice = (value: string | null): value is keyof typeof FOOTERS =>
  value !== null && value in FOOTERS;

const never = () => () => {};
const choice = () => new URLSearchParams(window.location.search).get("footer");

export function HomeFooter() {
  const asked = useSyncExternalStore(never, choice, () => null);
  const Footer = FOOTERS[isChoice(asked) ? asked : "a"];
  return <Footer />;
}
