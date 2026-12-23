import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { DiscordLogo, GitHubLogo } from "@/components/ui/brand-icons";
import { cn } from "@/lib/utils";

const NAV_LINK = "block text-sm text-foreground/75 color-motion hover:text-foreground";

export function HomeHeader() {
  const scrolled = useScrolled();

  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className={cn(
        "sticky top-0 z-40",
        "border-b border-transparent transition-[background-color,border-color,backdrop-filter] duration-200 ease-out motion-reduce:transition-none",
        "data-scrolled:border-foreground/8 data-scrolled:bg-background/80 data-scrolled:backdrop-blur-xl data-scrolled:backdrop-saturate-150",
      )}
    >
      <div className="home-frame">
        <div className="flex items-center justify-between gap-6 py-1.5">
          <div className="flex items-center gap-12">
            <Link
              to="/"
              aria-label="myakiba"
              onClick={scrollToTop}
              className="flex h-8 items-center"
            >
              <MyAkibaLogo size="full" className="my-0 h-[1.125rem] w-[5.75rem]" />
            </Link>
            <nav aria-label="Main" className="max-lg:hidden">
              <ul className="flex gap-8">
                <li>
                  <a href="#how-it-works" className={NAV_LINK}>
                    How it works
                  </a>
                </li>
                <li>
                  <Link to="/changelog" className={NAV_LINK}>
                    Changelog
                  </Link>
                </li>
              </ul>
            </nav>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-background p-1 pl-1.5 in-data-scrolled:bg-transparent">
            <Button
              variant="ghost"
              size="icon-sm"
              className="max-sm:hidden"
              render={
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="View myakiba on GitHub"
                  title="GitHub"
                />
              }
              nativeButton={false}
            >
              <GitHubLogo className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="max-sm:hidden"
              render={
                <a
                  href={DISCORD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Join myakiba on Discord"
                  title="Discord"
                />
              }
              nativeButton={false}
            >
              <DiscordLogo className="size-4 [&_path]:fill-current" />
            </Button>
            <ThemeToggle />
            <div className="ml-1 flex gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="bg-background dark:bg-neutral-900 dark:hover:bg-neutral-800"
                render={<Link to="/login" />}
                nativeButton={false}
              >
                Sign in
              </Button>
              <Button
                size="sm"
                className="max-sm:hidden"
                render={<Link to="/signup" />}
                nativeButton={false}
              >
                Get started
              </Button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export function scrollToTop() {
  window.scrollTo({ top: 0 });
}

function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return scrolled;
}
