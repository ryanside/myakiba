import { MyAkibaLogo } from "@/components/myakiba-logo";

/** The foil's colours in the order they repeat, the first one closing the loop. */
const FOIL = ["#ff3f8e", "#ff9a3d", "#ffe04a", "#4fe08a", "#22c4ff", "#8a5bff", "#ff3f8e"];

/** One repeat of the foil and of its glare, in the logo's own units. The logo is 154 wide. */
const FOIL_SPAN = 120;
const GLARE_SPAN = 96;

/** The same name four times, bottom to top: the cut paper, the foil, its glare and the ink. */
const LAYERS = ["paper", "foil", "glare", "ink"] as const;

/** The app's name as a die-cut sticker in holographic foil. */
export function NameSticker() {
  return (
    <span className="home-sticker">
      <svg aria-hidden width="0" height="0" className="absolute">
        <linearGradient
          id="home-foil"
          gradientUnits="userSpaceOnUse"
          spreadMethod="repeat"
          x1="0"
          y1="0"
          x2={FOIL_SPAN * 0.9}
          y2={FOIL_SPAN * 0.3}
        >
          {FOIL.map((color, i) => (
            <stop key={`${color}-${i}`} offset={i / (FOIL.length - 1)} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient
          id="home-glare"
          gradientUnits="userSpaceOnUse"
          spreadMethod="repeat"
          x1="0"
          y1="0"
          x2={GLARE_SPAN * 0.9}
          y2={GLARE_SPAN * 0.3}
        >
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.44" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.44" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.54" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.54" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </svg>
      {LAYERS.map((layer) => (
        <span key={layer} className={`home-sticker-${layer}`}>
          <MyAkibaLogo size="full" className="my-0 h-auto w-40" />
        </span>
      ))}
    </span>
  );
}
