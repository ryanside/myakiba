import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { DOOR, TRAIN_HEIGHT } from "./car";
import { TRAIN_LENGTH, Train } from "./consist";
import { Crowd } from "./crowd";
import { paletteFor } from "./palette";
import { Wardrobe } from "./people";
import { sized } from "./pixels";
import type { Pen } from "./pixels";
import { SCENE_HEIGHT, drawPlatform, drawTrack, layPlatform } from "./platform";
import type { Platform } from "./platform";
import { slideTo, useDark, useFrames, useMeasured } from "./stage";
import { CYCLE, OPENING, STILL, doorsAt, offsetAt } from "./timetable";

type Scene = {
  readonly platform: Platform;
  readonly scale: number;
  /** Where the train's left end comes to rest. */
  readonly stop: number;
  readonly train: Train;
  readonly crowd: Crowd;
  readonly pen: Pen;
};

const FRONT = 0.86;
/** The clear page to keep under the buttons. The closing's room is 30% of the page's width. */
const CLEAR = 44;

export function Arrival() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLCanvasElement>(null);
  const trainRef = useRef<HTMLCanvasElement>(null);
  const platformRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const timeRef = useRef(OPENING);
  const crowdRef = useRef<HTMLCanvasElement>(null);
  const openRef = useRef(0);
  const roundRef = useRef(0);

  const show = useCallback((time: number) => {
    const scene = sceneRef.current;
    const element = trainRef.current;
    if (!scene || !element) return;
    const { platform, scale, stop, train, crowd, pen } = scene;
    const offset = offsetAt(time);
    const run = offset < 0 ? stop + TRAIN_LENGTH : platform.width - stop;
    slideTo(element, (stop + offset * run) * scale);
    crowd.draw(pen, time, roundRef.current);
    const open = doorsAt(time);
    if (open === openRef.current) return;
    openRef.current = open;
    for (const door of train.doors) {
      const x = stop + door;
      if (x > -DOOR && x < platform.width) train.slideDoor(door, open);
    }
  }, []);

  const measure = useCallback(() => {
    const [root, track, train, front, crowd] = [
      rootRef.current,
      trackRef.current,
      trainRef.current,
      platformRef.current,
      crowdRef.current,
    ];
    if (!root || !track || !train || !front || !crowd) return;
    const palette = paletteFor(dark);
    const { width, height } = root.getBoundingClientRect();
    const scale = Math.min(4, Math.max(2, Math.floor((width * 0.3 - CLEAR) / SCENE_HEIGHT)));
    const platform = layPlatform(Math.ceil(width / scale), Math.ceil(height / scale));
    const stop = Math.round(platform.width * FRONT) - TRAIN_LENGTH;
    const drawn = sceneRef.current?.train ?? new Train(41, "right", palette);
    const doors = drawn.doors
      .map((door) => stop + door + DOOR / 2)
      .toSorted((left, right) => right - left);
    const scene: Scene = {
      platform,
      scale,
      stop,
      train: drawn,
      crowd: new Crowd(platform, new Wardrobe(palette), doors),
      pen: sized(crowd, platform.width, platform.height),
    };
    sceneRef.current = scene;
    drawTrack(sized(track, platform.width, platform.height), palette, platform);
    scene.train.paint(sized(train, TRAIN_LENGTH, TRAIN_HEIGHT), palette);
    drawPlatform(sized(front, platform.width, platform.height), palette, platform);
    for (const canvas of [track, train, front, crowd]) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    train.style.top = `${(platform.rail - TRAIN_HEIGHT) * scale}px`;
    openRef.current = 0;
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
      <canvas ref={platformRef} className="absolute top-0 left-0" />
      <canvas ref={crowdRef} className="absolute top-0 left-0" />
    </div>
  );
}
