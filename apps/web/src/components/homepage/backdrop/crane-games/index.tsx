import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { sized } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { GLASS, HEAD, POST } from "./cabinet";
import { layHall } from "./hall";
import type { Hall, Tiles } from "./hall";
import { paletteFor } from "./palette";
import { Play, drawHall } from "./stage";

/** Seconds into the game that a page without motion shows: the plush is on its way up. */
const STILL = 6.6;

/** The three tiles over the machines, unless they swipe. */
function tilesOver(root: HTMLElement): Tiles | undefined {
  const tiles = [...(root.closest("section")?.querySelectorAll("figure") ?? [])];
  const row = tiles[0]?.parentElement;
  if (!row || row.scrollWidth > row.clientWidth + 1) return undefined;
  const from = root.getBoundingClientRect().left;
  const [a, b, c] = tiles.map((tile) => {
    const { left, width } = tile.getBoundingClientRect();
    return left + width / 2 - from;
  });
  return a === undefined || b === undefined || c === undefined ? undefined : [a, b, c];
}

/** A row of crane games in an Akihabara arcade. The one in the middle plays. */
export default function CraneGames() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const hallRef = useRef<HTMLCanvasElement>(null);
  const playRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<{ readonly hall: Hall; readonly play: Play } | null>(null);

  const measure = useCallback(() => {
    const root = rootRef.current;
    const back = hallRef.current;
    const live = playRef.current;
    if (!root || !back || !live) return;
    const palette = paletteFor(dark);
    const hall = layHall(root.offsetWidth, root.offsetHeight, tilesOver(root));
    const { scale, top, playing } = hall;
    drawHall(sized(back, hall.width, hall.height), palette, hall);
    const play = new Play(live, palette, playing.width);
    if (reduce) for (let at = 0; at < STILL; at += 0.02) play.game.tick(0.02);
    play.draw();
    for (const canvas of [back, live]) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    live.style.left = `${playing.left * scale}px`;
    live.style.top = `${top * scale}px`;
    sceneRef.current = { hall, play };
  }, [dark, reduce]);

  const frame = useCallback((seconds: number) => {
    const play = sceneRef.current?.play;
    play?.game.tick(seconds);
    play?.draw();
  }, []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  useEffect(() => {
    const live = playRef.current;
    const section = live?.closest("section");
    if (!live || !section || reduce) return;
    // The tiles' own box lies over the scene, so the section takes the press for the glass.
    const placeOn = (event: MouseEvent) => {
      const hall = sceneRef.current?.hall;
      if (!hall) return null;
      const { left, top } = live.getBoundingClientRect();
      const x = (event.clientX - left) / hall.scale - POST;
      const y = (event.clientY - top) / hall.scale - HEAD;
      return x > 0 && x < hall.playing.width - 2 * POST && y > 0 && y < GLASS ? x : null;
    };
    const press = (event: MouseEvent) => {
      const x = placeOn(event);
      if (x !== null) sceneRef.current?.play.game.press(x);
    };
    const point = (event: MouseEvent) => {
      section.style.cursor = placeOn(event) === null ? "" : "pointer";
    };
    section.addEventListener("click", press);
    section.addEventListener("pointermove", point);
    return () => {
      section.style.cursor = "";
      section.removeEventListener("click", press);
      section.removeEventListener("pointermove", point);
    };
  }, [reduce]);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={hallRef} className="absolute bottom-0 left-0" />
      <canvas ref={playRef} className="absolute" />
    </div>
  );
}
