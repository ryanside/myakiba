import { useCallback, useEffect, useState } from "react";
import {
  Elsewhere,
  GetStarted,
  LogoLink,
  MainLinks,
  SignIn,
} from "@/components/homepage/nav-parts";
import { useVariant } from "@/components/homepage/variants";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import "./header.css";

/** At the top the navigation is part of the page. Reading on it is out of the way, and scrolling back
    up brings it down as a solid bar. */
export function HomeHeader() {
  const look = useVariant("nav");
  const { at, bar, show } = usePlace();

  return (
    <header
      data-look={look}
      data-at={at}
      data-bar={bar ? "" : undefined}
      onFocus={show}
      className="home-nav"
    >
      {/* The bar is as dark as the shelf's name tags in both themes, and so is what stands on it. */}
      <div className={cn("home-nav-bar", bar && "dark")}>
        <div className="home-nav-start">
          <LogoLink />
          <div className="max-lg:hidden">
            <MainLinks />
          </div>
        </div>
        <div className="home-nav-end">
          <div className="max-xl:hidden">
            <Elsewhere />
          </div>
          <div className="max-[22rem]:hidden">
            <ThemeToggle />
          </div>
          <SignIn />
          <GetStarted />
        </div>
      </div>
    </header>
  );
}

type Place = {
  readonly at: "top" | "away" | "shown";
  /** Drawn as the bar. A bar that leaves stays one until it is out of sight. */
  readonly bar: boolean;
};

const TOP: Place = { at: "top", bar: false };
const TOP_ENDS = 8;
const TURN = 6;

function usePlace(): Place & { readonly show: () => void } {
  const [place, setPlace] = useState(TOP);

  useEffect(() => {
    let last = 0;
    const update = () => {
      const top = window.scrollY;
      if (top <= TOP_ENDS) {
        last = top;
        setPlace(TOP);
        return;
      }
      if (Math.abs(top - last) < TURN) return;
      const down = top > last;
      last = top;
      setPlace((was) => {
        const at = down ? "away" : "shown";
        return was.at === at ? was : { at, bar: down ? was.bar : true };
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  /** The keyboard can reach the navigation while it is away. */
  const show = useCallback(
    () => setPlace((was) => (was.at === "away" ? { at: "shown", bar: true } : was)),
    [],
  );

  return { ...place, show };
}
