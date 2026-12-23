import { Link } from "@tanstack/react-router";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";

const LINK = "py-1 text-sm text-foreground/50 color-motion hover:text-foreground";

export function HomeFooter() {
  return (
    <footer className="home-frame flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-7">
      <FooterNav />
      <MadeBy />
    </footer>
  );
}

function MadeBy() {
  return (
    <p className="text-sm text-foreground/50">
      Made by{" "}
      <a
        href="https://github.com/ryanside"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-foreground hover:underline"
      >
        @ryanside
      </a>
    </p>
  );
}

function FooterNav() {
  return (
    <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1">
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
  );
}
