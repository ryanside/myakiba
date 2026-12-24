import { useEffect, useState } from "react";
import {
  Elsewhere,
  GetStarted,
  LogoLink,
  MainLinks,
  SignIn,
} from "@/components/homepage/nav-parts";
import { ThemeToggle } from "@/components/theme-toggle";
import "./header.css";

/** At the top the navigation is part of the page. Past it, the navigation is a solid bar that stays. */
export function HomeHeader() {
  const bar = useScrolled();

  return (
    <header data-bar={bar ? "" : undefined} className="home-nav">
      <div className="home-nav-bar">
        <div className="home-nav-start">
          <LogoLink />
          <div className="home-nav-links">
            <MainLinks />
          </div>
        </div>
        <div className="home-nav-end">
          <div className="home-nav-icons">
            <Elsewhere />
          </div>
          <div className="max-[22rem]:hidden">
            <ThemeToggle size="icon" />
          </div>
          <SignIn />
          <GetStarted />
        </div>
      </div>
    </header>
  );
}

const TOP_ENDS = 8;

function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > TOP_ENDS);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return scrolled;
}
