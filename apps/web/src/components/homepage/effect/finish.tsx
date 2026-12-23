import { useEffect, useRef } from "react";
import { useVariant } from "@/components/homepage/variants";
import { cellFor, isGlass, themeNow } from "./cells";

/**
 * Lies over an opaque picture in the same box and makes lamps or screen stripes of its square dots.
 * The pattern never changes while the picture moves, so it costs nothing to keep.
 */
export function Finish() {
  const effect = useVariant("effect");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sheet = ref.current;
    const home = sheet?.parentElement;
    const picture = home?.querySelector("canvas");
    if (!sheet || !home || !picture || !isGlass(effect)) return;
    const lay = () => {
      const from = home.getBoundingClientRect();
      const box = picture.getBoundingClientRect();
      const dot = box.width / picture.width;
      sheet.hidden = !(dot > 0 && Number.isFinite(dot));
      if (sheet.hidden) return;
      const size = Math.max(2, Math.round(dot * window.devicePixelRatio));
      const { tile, blend } = cellFor(effect, size, themeNow());
      sheet.style.backgroundImage = `url(${tile.toDataURL()})`;
      sheet.style.backgroundSize = `${dot}px ${dot}px`;
      sheet.style.backgroundPosition = `${(box.left - from.left) % dot}px ${(box.top - from.top) % dot}px`;
      sheet.style.mixBlendMode = blend === "source-over" ? "normal" : blend;
    };
    const sizes = new ResizeObserver(lay);
    sizes.observe(home);
    sizes.observe(picture);
    const changes = new MutationObserver(lay);
    changes.observe(document.documentElement, { attributeFilter: ["class"] });
    /* A picture can get its dots after its box. */
    changes.observe(picture, { attributeFilter: ["width"] });
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, [effect]);

  if (!isGlass(effect)) return null;
  return (
    <>
      <div
        ref={ref}
        aria-hidden
        data-finish
        className="absolute inset-0 [image-rendering:pixelated]"
      />
      {/* The stripes would darken even the black page, so it is laid back under them. */}
      {effect === "screen" ? (
        <div
          aria-hidden
          className="absolute inset-0 hidden bg-background mix-blend-lighten dark:block"
        />
      ) : null}
    </>
  );
}
