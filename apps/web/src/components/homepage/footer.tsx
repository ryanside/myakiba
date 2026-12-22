import { Link } from "@tanstack/react-router";
import { scrollToTop } from "@/components/homepage/header";
import { DISCORD_URL, GITHUB_URL } from "@/components/homepage/links";
import { Machine, Shelf } from "@/components/homepage/machine/machine";
import "@/components/homepage/machine/machine.css";
import { MyAkibaLogo } from "@/components/myakiba-logo";

/** The front of the capsule machine that the closing section's heap lies in. */
export function HomeFooter() {
  return (
    <footer className="machine">
      <div className="machine-rim" />
      <div className="home-frame machine-front">
        <Machine />
        <Shelf />
        <Link to="/" aria-label="myakiba home" onClick={scrollToTop} className="machine-sign">
          <MyAkibaLogo size="full" />
        </Link>
        <p className="machine-maker text-sm text-muted-foreground">
          <span>
            Made by{" "}
            <a
              href="https://github.com/ryanside"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground hover:underline"
            >
              @ryanside
            </a>
          </span>
        </p>
        <nav aria-label="Footer" className="machine-links">
          <Link to="/changelog">Changelog</Link>
          <Link to="/privacy">Privacy</Link>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            Discord
          </a>
        </nav>
      </div>
    </footer>
  );
}
