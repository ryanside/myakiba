import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/nav-parts";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { NameSticker } from "@/components/homepage/sticker";

const LINK = "py-1 color-motion hover:text-foreground";

export function HomeFooter() {
  return (
    <footer className="home-frame flex flex-col items-center gap-6 pt-14 pb-10 text-sm text-foreground/65 lg:pt-16">
      <Link
        to="/"
        aria-label="myakiba home"
        onClick={scrollToTop}
        className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-ring"
      >
        <NameSticker />
      </Link>
      <div className="flex flex-col items-center gap-1">
        <div className="flex flex-col items-center gap-x-2.5 gap-y-1 sm:flex-row">
          <MadeBy />
          <Dot className="max-sm:hidden" />
          <FooterNav />
        </div>
        <InspiredBy />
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

function InspiredBy() {
  return (
    <p>
      Homepage inspired by{" "}
      <a href="https://www.teki.gg/" target="_blank" rel="noopener noreferrer" className={LINK}>
        @teki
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
