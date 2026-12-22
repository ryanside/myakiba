import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/header";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";

const LINK = "text-sm text-white/70 color-motion hover:text-white";

export function HomeFooter() {
  return (
    <footer className="bg-(--home-roof) text-white">
      <div className="home-frame flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-1.5 pt-6 pb-10 sm:px-0">
        <div className="flex items-center gap-4">
          <Link
            to="/"
            aria-label="myakiba home"
            onClick={scrollToTop}
            className="flex h-9 items-center"
          >
            <MyAkibaLogo
              size="full"
              className="my-0 h-[1.125rem] w-[5.75rem] fill-white stroke-white"
            />
          </Link>
          <p className="text-sm text-white/70">
            Made by{" "}
            <a
              href="https://github.com/ryanside"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-white hover:underline"
            >
              @ryanside
            </a>
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/changelog" className={LINK}>
            Changelog
          </Link>
          <Link to="/privacy" className={LINK}>
            Privacy
          </Link>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
            GitHub
          </a>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
            Discord
          </a>
        </nav>
      </div>
    </footer>
  );
}
