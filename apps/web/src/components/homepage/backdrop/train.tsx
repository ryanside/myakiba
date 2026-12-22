import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useVariant } from "../variants";
import type { Notice } from "./train/board";
import { DOOR, TRAIN_HEIGHT } from "./train/car";
import { TRAIN_LENGTH, Train } from "./train/consist";
import { Crowd } from "./train/crowd";
import { hangLamps } from "./train/lamps";
import type { StationLamps } from "./train/lamps";
import { paletteFor } from "./train/palette";
import type { Palette } from "./train/palette";
import { sized } from "./train/pixels";
import type { Pen } from "./train/pixels";
import { drawNotice, drawPlatform, drawTrack, layPlatform } from "./train/platform";
import type { Platform, Room } from "./train/platform";
import { slideTo, useDark, useFrames, useMeasured } from "./train/stage";
import { Wardrobe } from "./train/wardrobe";
import { ARRIVE, CYCLE, OPENING, STILL, doorsAt, offsetAt } from "./train/timetable";

type Scene = {
  readonly palette: Palette;
  readonly platform: Platform;
  readonly scale: number;
  /** Where the train's left end comes to rest. */
  readonly stop: number;
  readonly train: Train;
  readonly crowd: Crowd;
  readonly front: Pen;
  readonly people: Pen;
  open: number;
  notice: Notice | undefined;
  /** The mix's lamp board, on a page with room for one. */
  readonly lamps: StationLamps | undefined;
};

/** Where the stopped train's nose stands, as a share of the page's width. */
const NOSE = 0.9;
/** How far above the platform's edge a head reaches. */
const HEADROOM = 32;

function measureRoom(root: HTMLElement): Room & { readonly scale: number } {
  const host = root.getBoundingClientRect();
  const section = root.closest("section");
  const frame = section?.querySelector(".home-frame")?.getBoundingClientRect() ?? host;
  const window = section?.querySelector("[data-station-board]") ?? root;
  const view = window.getBoundingClientRect();
  const scale = Number.parseInt(getComputedStyle(window).getPropertyValue("--station-px"), 10) || 2;
  const across = (x: number) => Math.round((x - host.left) / scale);
  return {
    scale,
    width: Math.ceil(host.width / scale),
    height: Math.ceil(host.height / scale),
    frame: [across(frame.left), across(frame.right)],
    window: {
      left: across(view.left),
      right: across(view.right),
      bottom: Math.round((view.bottom - host.top) / scale),
    },
  };
}

export default function Station() {
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLCanvasElement>(null);
  const trainRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const lampsRef = useRef<HTMLCanvasElement>(null);
  const peopleRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const timeRef = useRef(OPENING);
  const roundRef = useRef(0);

  const show = useCallback((time: number) => {
    const scene = sceneRef.current;
    const element = trainRef.current;
    if (!scene || !element) return;
    const { palette, platform, scale, stop, train, crowd } = scene;
    const offset = offsetAt(time);
    const run = offset < 0 ? stop + TRAIN_LENGTH : platform.width - stop;
    slideTo(element, (stop + offset * run) * scale);
    crowd.draw(scene.people, time, roundRef.current);
    const notice = time > ARRIVE && offset === 0 ? "doors" : "coming";
    if (scene.lamps) scene.lamps.show(time, notice);
    else if (notice !== scene.notice) drawNotice(scene.front, palette, platform, notice);
    scene.notice = notice;
    const open = doorsAt(time);
    if (open === scene.open) return;
    scene.open = open;
    for (const door of train.doors) {
      const x = stop + door;
      if (x > -DOOR && x < platform.width) train.slideDoor(door, open);
    }
  }, []);

  const measure = useCallback(() => {
    const [root, track, train, front, people] = [
      rootRef.current,
      trackRef.current,
      trainRef.current,
      frontRef.current,
      peopleRef.current,
    ];
    if (!root || !track || !train || !front || !people) return;
    const palette = paletteFor(dark);
    const { scale, ...room } = measureRoom(root);
    const platform = layPlatform(room);
    const { width, height, edge, rail } = platform;
    const stop = Math.round(width * NOSE) - TRAIN_LENGTH;
    const drawn = sceneRef.current?.train ?? new Train(41, palette);
    const doors = drawn.doors
      .map((door) => stop + door + DOOR / 2)
      .toSorted((left, right) => right - left);
    const strip = edge - HEADROOM;
    const pen = sized(front, width, height);
    drawPlatform(pen, palette, platform);
    const lamps = lampsRef.current;
    const scene: Scene = {
      palette,
      platform,
      scale,
      stop,
      train: drawn,
      crowd: new Crowd(platform, new Wardrobe(palette), doors),
      front: pen,
      people: sized(people, width, height - strip),
      open: 0,
      notice: undefined,
      lamps: lamps ? hangLamps(lamps, pen, palette, platform, scale) : undefined,
    };
    scene.people.translate(0, -strip);
    sceneRef.current = scene;
    drawTrack(sized(track, width, height), palette, platform);
    drawn.paint(sized(train, TRAIN_LENGTH, TRAIN_HEIGHT), palette);
    for (const canvas of [track, train, front, people]) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    train.style.top = `${(rail - TRAIN_HEIGHT) * scale}px`;
    people.style.top = `${strip * scale}px`;
    show(reduce ? STILL : timeRef.current);
  }, [dark, reduce, show]);

  const frame = useCallback(
    (seconds: number) => {
      timeRef.current += seconds;
      if (timeRef.current >= CYCLE) {
        timeRef.current -= CYCLE;
        roundRef.current += 1;
      }
      show(timeRef.current);
    },
    [show],
  );

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={trackRef} className="absolute top-0 left-0" />
      <canvas ref={trainRef} className="absolute left-0 will-change-transform" />
      <canvas ref={frontRef} className="absolute top-0 left-0" />
      {mix ? <canvas ref={lampsRef} className="absolute" /> : null}
      <canvas ref={peopleRef} className="absolute left-0" />
    </div>
  );
}
