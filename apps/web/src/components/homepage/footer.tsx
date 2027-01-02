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
        <ModelsBy />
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

const SKETCHFAB = "https://sketchfab.com/3d-models";
const MODELS = {
  plush: `${SKETCHFAB}/hatsune-miku-plushie-22e25b5fbd444102a175c088e14eb541`,
  mecha: `${SKETCHFAB}/the-origingundamthe-origin-ver-b1fbcc97214a431bbc024f7bc929c41a`,
  cd: `${SKETCHFAB}/cd-jewel-case-f6c8386e76e54918b551ebdd276479dd`,
  vinyl: `${SKETCHFAB}/cc0-10-inch-vinyl-record-sgt-holmes-b0d0d7511e91453a8b3bd7f142abfa6e`,
  license: "https://creativecommons.org/licenses/by/4.0/",
  figure: "https://opengameart.org/content/wlilys-characters",
} as const;

/** CC BY 4.0 asks for the maker, the model, the license and that it was changed. */
function ModelsBy() {
  const link = (name: string, href: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {name}
    </a>
  );
  return (
    <p className="text-center text-balance">
      3D models adapted from {link("revsworks", MODELS.plush)}, {link("nama_140", MODELS.mecha)},{" "}
      {link("bloobloo", MODELS.cd)} and {link("plaggy", MODELS.vinyl)} (
      {link("CC BY 4.0", MODELS.license)}), and {link("wlily", MODELS.figure)}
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
