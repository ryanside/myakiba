import { describe, expect, it } from "bun:test";
import { makeClosingScene } from "./closing-scene";
import { PLASTICS } from "./palette";
import type { Layout, Scene } from "./scene";
import type { Look } from "./sprite";

const DESKTOP: Layout = {
  width: 720,
  height: 364,
  shelves: [],
  captions: [],
  words: [
    { left: 242, top: 58, right: 478, bottom: 116 },
    { left: 293, top: 129, right: 426, bottom: 149 },
  ],
  hatch: 137,
};
const PHONE: Layout = {
  ...DESKTOP,
  width: 195,
  height: 282,
  words: [{ left: 31, top: 41, right: 164, bottom: 106 }],
  hatch: 68,
};

const prize = (toy: number): Look => ({ radius: 15, plastic: PLASTICS[1], toy, lean: 0.3 });
const LONGEST_FALL = 120 * 8;

function drop(scene: Scene, look: Look, hatch: number) {
  const delivery = scene.heap?.receive(look, { x: hatch, y: -look.radius, angle: 0 });
  const path: number[] = [];
  for (let at = 0; at < LONGEST_FALL && delivery?.stage() !== "open"; at++) {
    scene.step();
    const spot = delivery?.spot();
    if (spot && spot.y > 58 && spot.y < 116) path.push(spot.x);
  }
  return { stage: delivery?.stage(), path };
}

describe("the heap that the machine fills", () => {
  for (const [name, layout] of Object.entries({ DESKTOP, PHONE })) {
    it(`opens each of a visit's five capsules and keeps only their toys (${name})`, () => {
      const scene = makeClosingScene(layout, []);
      const heaped = scene.balls.length;
      for (let toy = 0; toy < 5; toy++) {
        expect(drop(scene, prize(toy), layout.hatch ?? 0).stage).toBe("open");
      }
      for (let at = 0; at < LONGEST_FALL && scene.busy(); at++) scene.step();
      expect(scene.busy()).toBe(false);
      expect(scene.balls.length).toBe(heaped);
      expect(scene.prizes?.reach().length).toBe(5);
    });
  }

  it("lets a capsule fall beside the words when there is room", () => {
    const scene = makeClosingScene(DESKTOP, []);
    for (let toy = 0; toy < 5; toy++) {
      const { path } = drop(scene, prize(toy), 137);
      expect(path.length).toBeGreaterThan(0);
      expect(Math.max(...path) + 15).toBeLessThan(242);
    }
  });

  it("has the toys of earlier turns on it when it is built again", () => {
    const scene = makeClosingScene(PHONE, [prize(0), prize(1)]);

    expect(scene.prizes?.reach().length).toBe(2);
    expect(scene.busy()).toBe(false);
  });
});
