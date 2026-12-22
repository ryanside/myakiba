import { describe, expect, test } from "bun:test";
import { seeded } from "../train/pixels";
import { Game } from "./game";

const PIT = { home: 18, right: 80, high: 50, low: 90, bed: 82, gone: 122, edge: 47 };
const STEP = 1 / 60;

/** Plays until `done`, or fails after five minutes of play. */
function playUntil(game: Game, done: () => boolean) {
  for (let at = 0; at < 300; at += STEP) {
    if (done()) return at;
    game.tick(STEP);
  }
  throw new Error("The game never got there");
}

describe("the crane game", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    test(`stream ${seed} drops the plush at least once and then pays it out`, () => {
      const game = new Game(PIT, seeded(seed));
      let slips = 0;
      let before = game.prize.state;
      playUntil(game, () => {
        if (before === "held" && game.prize.state === "falls") slips += 1;
        before = game.prize.state;
        return game.won;
      });
      expect(slips).toBeGreaterThan(0);
      expect(slips).toBeLessThan(3);
    });
  }

  test("keeps the claw and a lying plush inside the case, round after round", () => {
    const game = new Game(PIT, seeded(9));
    for (let at = 0; at < 300; at += STEP) {
      game.tick(STEP);
      expect(game.x).toBeWithin(PIT.home, PIT.right + 1);
      expect(game.y).toBeWithin(PIT.high, PIT.low + 1);
      if (game.prize.state === "lies") expect(game.prize.x).toBeWithin(PIT.edge, PIT.right + 1);
    }
  });

  test("takes the plush up from where it lies, without a jump", () => {
    const game = new Game(PIT, seeded(3));
    let from = game.prize.y;
    playUntil(game, () => {
      if (game.prize.state === "held") return true;
      from = game.prize.y;
      return false;
    });
    game.tick(STEP);
    expect(Math.abs(game.prize.y - from)).toBeLessThan(2);
  });

  test("puts a new plush in the case after a win", () => {
    const game = new Game(PIT, seeded(3));
    playUntil(game, () => game.won);
    playUntil(game, () => !game.won);
    expect(game.prize.state).toBe("lies");
  });

  test("drops the claw where the visitor presses, and comes up empty beside the plush", () => {
    const game = new Game(PIT, seeded(3));
    const lying = game.prize.x;
    game.press(PIT.right);
    playUntil(game, () => game.y === PIT.low);
    expect(game.x).toBe(PIT.right);
    playUntil(game, () => game.x === PIT.home);
    expect(game.prize).toMatchObject({ x: lying, state: "lies" });
  });
});
