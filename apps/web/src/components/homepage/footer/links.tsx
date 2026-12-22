import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/header";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { cn } from "@/lib/utils";

const LINK = "py-1 text-sm text-muted-foreground color-motion hover:text-foreground";

/** The way home as the footer's picture: the wordmark across the whole frame. */
export function BigLogo({ className }: { readonly className?: string }) {
  return (
    <Link
      to="/"
      aria-label="myakiba home"
      onClick={scrollToTop}
      className={cn(
        "block rounded-lg outline-offset-8 focus-visible:outline-3 focus-visible:outline-foreground",
        className,
      )}
    >
      <MyAkibaLogo size="full" className="my-0 block h-auto w-full" />
    </Link>
  );
}

export function MadeBy() {
  return (
    <p className="text-sm text-muted-foreground">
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

export function FooterNav() {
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
