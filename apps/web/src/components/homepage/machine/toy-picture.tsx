import { useEffect, useRef } from "react";
import { PAPERS, PLASTICS } from "../backdrop/capsules/palette";
import { PIXEL } from "../backdrop/capsules/scene";
import { makeSurface, stamp } from "./surface";
import { SHELF_TOY, paintSilhouette, paintToy } from "./toy-art";

/** Black, to be thinned by the canvas's own opacity. */
const BLACK = PAPERS.dark.shadow;

/** One toy as it stands on the shelf, or the shape of one still to find. */
export function ToyPicture({
  toy,
  colour,
  arriving,
}: {
  readonly toy: number;
  readonly colour: number | undefined;
  readonly arriving: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = ref.current && makeSurface(ref.current, SHELF_TOY, SHELF_TOY);
    if (!surface) return;
    const plastic = colour === undefined ? undefined : PLASTICS[colour];
    const sprite = plastic ? paintToy(toy, plastic, PAPERS.light) : paintSilhouette(toy, BLACK);
    stamp(surface, sprite, SHELF_TOY / 2, SHELF_TOY / 2);
    surface.show();
  }, [toy, colour]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-missing={colour === undefined ? "" : undefined}
      data-arriving={arriving ? "" : undefined}
      className="machine-toy"
      style={{ width: SHELF_TOY * PIXEL }}
    />
  );
}
