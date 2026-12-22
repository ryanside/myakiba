import { PlatformFooter } from "./footer/platform";
import { RaysFooter } from "./footer/rays";
import { ShuttersFooter } from "./footer/shutters";
import { useVariant } from "./variants";

const FOOTERS = { a: ShuttersFooter, b: RaysFooter, c: PlatformFooter } as const;

export function HomeFooter() {
  const Footer = FOOTERS[useVariant("footer")];
  return <Footer />;
}
