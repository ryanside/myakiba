import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/header";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { cn } from "@/lib/utils";

const LINK = "py-1 text-sm text-muted-foreground color-motion hover:text-foreground";

type LogoProps = { readonly className?: string; readonly logoClassName?: string };

export function HomeLogo({ className, logoClassName }: LogoProps) {
  return (
    <Link to="/" aria-label="myakiba home" onClick={scrollToTop} className={className}>
      <MyAkibaLogo size="full" className={cn("my-0", logoClassName)} />
    </Link>
  );
}

/** The way home as the footer's picture: the wordmark across the whole frame. */
export function BigLogo({ className, logoClassName }: LogoProps) {
  return (
    <HomeLogo
      className={cn(
        "block rounded-lg outline-offset-8 focus-visible:outline-3 focus-visible:outline-foreground",
        className,
      )}
      logoClassName={cn("block h-auto w-full", logoClassName)}
    />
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
