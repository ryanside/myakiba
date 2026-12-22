import { describe, expect, it } from "bun:test";
import { PLASTICS } from "../backdrop/capsules/palette";
import type { Look } from "../backdrop/capsules/sprite";
import { TOYS } from "../backdrop/capsules/toys";
import { COINS, advance, canTurn, finish, startVisit, turn } from "./rules";
import type { Visit } from "./rules";

const capsule = (toy: number): Look => ({ radius: 18, plastic: PLASTICS[2], toy, lean: 0.3 });
const everyToy = TOYS.map((_, toy) => capsule(toy));
const fullShelf = TOYS.map((_, toy) => ({ toy, colour: 0 }));
const play = (visit: Visit, offers: readonly Look[]) => finish(turn(visit, offers));

describe("the capsule machine's limits", () => {
  it("counts a capsule as won once it has opened, and never before", () => {
    let visit = turn(startVisit([]), [capsule(3)]);
    for (let part = 0; part < 2; part++) {
      visit = advance(visit);
      expect(visit.won).toEqual([]);
    }
    expect(advance(visit).won).toEqual([capsule(3)]);
  });

  it("stops when the coins run out", () => {
    let visit = startVisit([]);
    for (let spent = 0; spent < COINS; spent++) visit = play(visit, everyToy);

    expect(visit.coins).toBe(0);
    expect(visit.phase.kind).toBe("empty");
    expect(canTurn(visit)).toBe(false);
    expect(play(visit, everyToy)).toBe(visit);
  });

  it("starts no turn until the last capsule has opened", () => {
    let visit = turn(startVisit([]), everyToy);
    for (const kind of ["turning", "falling", "opening"] as const) {
      expect(visit.phase.kind).toBe(kind);
      expect(turn(visit, everyToy)).toBe(visit);
      visit = advance(visit);
    }
    expect(visit.phase.kind).toBe("shown");
    expect(visit.coins).toBe(COINS - 1);
    expect(turn(visit, everyToy).phase.kind).toBe("turning");
  });

  it("gives no toy twice while the shelf misses one, whatever the heap offers", () => {
    let visit = startVisit([]);
    for (let spent = 0; spent < COINS; spent++) visit = play(visit, [capsule(3)]);
    expect(new Set(visit.shelf.map(({ toy }) => toy)).size).toBe(COINS);

    visit = startVisit(visit.shelf);
    for (let spent = 0; spent < TOYS.length - COINS; spent++) visit = play(visit, [capsule(3)]);
    expect(new Set(visit.shelf.map(({ toy }) => toy)).size).toBe(TOYS.length);
  });

  it("repeats a toy once the set is full, and shelves it once", () => {
    const visit = play(startVisit(fullShelf), [capsule(3)]);

    expect(visit.phase).toMatchObject({ kind: "shown", again: true });
    expect(visit.shelf).toEqual(fullShelf);
    expect(visit.won).toEqual([capsule(3)]);
  });
});
