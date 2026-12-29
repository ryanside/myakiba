import { Link } from "@tanstack/react-router";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { Button } from "@/components/ui/button";
import { DiscordLogo, GitHubLogo } from "@/components/ui/brand-icons";

const NAV_LINK =
  "fill-gap block text-sm font-medium tracking-[-0.01em] text-foreground/65 color-motion [--half-gap-x:--spacing(3)] hover:text-foreground";

export function LogoLink() {
  return (
    <Link
      to="/"
      aria-label="myakiba"
      onClick={scrollToTop}
      className="flex h-8 shrink-0 items-center"
    >
      <MyAkibaLogo size="full" className="my-0 h-[1.125rem] w-[5.75rem]" />
    </Link>
  );
}

export function MainLinks() {
  return (
    <nav aria-label="Main">
      <ul className="flex gap-6 whitespace-nowrap">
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
  );
}

const ELSEWHERE = [
  { href: GITHUB_URL, label: "View myakiba on GitHub", title: "GitHub", Logo: GitHubLogo },
  { href: DISCORD_URL, label: "Join myakiba on Discord", title: "Discord", Logo: DiscordLogo },
] as const;

export function Elsewhere() {
  return (
    <div className="flex">
      {ELSEWHERE.map(({ href, label, title, Logo }) => (
        <Button
          key={title}
          variant="ghost"
          size="icon"
          render={
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={title}
            />
          }
          nativeButton={false}
        >
          <Logo className="size-4 [&_path]:fill-current" />
        </Button>
      ))}
    </div>
  );
}

export function SignIn() {
  return (
    <Button variant="secondary" render={<Link to="/login" />} nativeButton={false}>
      Sign in
    </Button>
  );
}

export function GetStarted() {
  return (
    <Button render={<Link to="/signup" />} nativeButton={false}>
      Get started
    </Button>
  );
}

export function scrollToTop() {
  window.scrollTo({ top: 0 });
}
