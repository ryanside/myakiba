import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/header";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";

const LINK = "py-1 color-motion hover:text-foreground";

export function HomeFooter() {
  return (
    <footer className="home-frame flex flex-col items-center gap-6 pt-14 pb-10 text-sm text-foreground/50 lg:pt-16">
      <Link
        to="/"
        aria-label="myakiba home"
        onClick={scrollToTop}
        className="home-sticker rounded-lg focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-ring"
      >
        <MyAkibaLogo size="full" className="my-0 h-auto w-36" />
      </Link>
      <div className="flex flex-col items-center gap-x-2.5 gap-y-1 sm:flex-row">
        <MadeBy />
        <Dot className="max-sm:hidden" />
        <FooterNav />
      </div>
    </footer>
  );
}

function Dot({ className }: { readonly className?: string }) {
  return (
    <span aria-hidden className={className}>
      ·
    </span>
  );
}

function MadeBy() {
  return (
    <p>
      Made by{" "}
      <a
        href="https://github.com/ryanside"
        target="_blank"
        rel="noopener noreferrer"
        className={LINK}
      >
        @ryanside
      </a>
    </p>
  );
}

function FooterNav() {
  return (
    <nav aria-label="Footer" className="flex items-center gap-2.5">
      <Link to="/changelog" className={LINK}>
        Changelog
      </Link>
      <Dot />
      <Link to="/privacy" className={LINK}>
        Privacy
      </Link>
      <Dot />
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
        GitHub
      </a>
      <Dot />
      <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
        Discord
      </a>
    </nav>
  );
}
