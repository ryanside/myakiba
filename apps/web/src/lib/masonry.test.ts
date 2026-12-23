import { describe, expect, test } from "bun:test";
import { Masonry } from "./masonry";

const GAP = 8;
const MARGIN = 800;
const WINDOW = 800;
/** From 100 to 499 px, in no order. */
const heightOf = (id: string): number => 100 + (((Number(id) * 1597 + 511) % 3989) % 400);
const list = (count: number): string[] => Array.from({ length: count }, (_, index) => `${index}`);

/** A page with a gallery in it: it scrolls, and each tile's picture comes two looks after the tile. */
class Page {
  readonly gallery: Masonry;
  /** How many looks a picture takes to come. */
  readonly #wait: number;
  scrollY = 0;
  readonly #seen = new Map<string, number>();
  readonly #heights = new Map<string, number>();

  constructor(ids: readonly string[], wait = 2) {
    this.#wait = wait;
    this.gallery = new Masonry({ columns: 3, gap: GAP, estimate: 200, heights: new Map() });
    this.gallery.setIds(ids);
    this.look();
  }

  /** Lets the pictures of the mounted tiles come. */
  settle(): void {
    for (let times = 0; times < 40; times += 1) this.look();
  }

  look(): void {
    this.gallery.lookAt({ top: this.scrollY, bottom: this.scrollY + WINDOW });
    this.gallery.place(MARGIN);
    for (const { id } of this.gallery.tilesWithin(MARGIN)) {
      const looks = (this.#seen.get(id) ?? 0) + 1;
      this.#seen.set(id, looks);
      this.#heights.set(id, looks > this.#wait ? heightOf(id) : 200);
    }
    this.gallery.measure(this.#heights);
    this.gallery.place(MARGIN);
    this.scrollY += this.gallery.takeShift();
  }

  scrollTo(y: number): void {
    this.scrollY = Math.max(0, y);
    this.look();
  }

  /** The tiles on screen, each with its place in the window. */
  shown() {
    return this.gallery.tilesWithin(0).map((tile) => ({
      ...tile,
      y: tile.top - this.scrollY,
      height: this.#heights.get(tile.id) ?? 0,
    }));
  }

  /** The space above each tile that has another above it in its column. */
  gaps(): Set<number> {
    const bottoms = new Map<number, number>();
    const gaps = new Set<number>();
    for (const { column, top, height } of this.shown()) {
      const above = bottoms.get(column);
      if (above !== undefined) gaps.add(top - above);
      bottoms.set(column, top + height);
    }
    return gaps;
  }

  /** Scrolls in steps, and says how the tiles that stay on screen moved apart. */
  scrollBy(step: number, steps: number) {
    const gaps = new Set<number>();
    const changedColumn = new Set<string>();
    let slid = 0;
    for (let done = 0; done < steps; done += 1) {
      const before = new Map(this.shown().map((tile) => [tile.id, tile]));
      this.scrollTo(this.scrollY + step);
      const now = this.shown();
      // A picture that comes while its tile is on screen moves the tiles below it.
      const isGrowing = new Set(
        now
          .filter(({ id, height }) => (before.get(id)?.height ?? height) !== height)
          .map(({ column }) => column),
      );
      const moves = now.flatMap((tile) => {
        const was = before.get(tile.id);
        if (was && was.column !== tile.column) changedColumn.add(tile.id);
        return was && !isGrowing.has(tile.column) ? [tile.y - was.y] : [];
      });
      if (moves.length > 0) slid = Math.max(slid, Math.max(...moves) - Math.min(...moves));
      for (const gap of this.gaps()) gaps.add(gap);
    }
    return { gaps: [...gaps], slid, changedColumn: [...changedColumn] };
  }
}

const STEADY = { gaps: [GAP], slid: 0, changedColumn: [] };

describe("a masonry gallery", () => {
  test("keeps one gap and holds its columns still as it scrolls down and back up", () => {
    const page = new Page(list(2000));
    page.settle();
    expect(page.scrollBy(80, 400)).toEqual(STEADY);
    expect(page.scrollBy(-80, 200)).toEqual(STEADY);
  });

  test("puts each next tile under the shortest column", () => {
    const page = new Page(list(2000));
    page.settle();
    page.scrollBy(80, 100);
    const bottoms = new Map<number, number>();
    for (const { column, top, height } of page.gallery
      .tilesWithin(MARGIN)
      .map((tile) => ({ ...tile, height: heightOf(tile.id) }))) {
      if (bottoms.size === 3) expect(top).toBe(Math.min(...bottoms.values()) + GAP);
      bottoms.set(column, top + height);
    }
  });

  test("holds its columns still as it scrolls up from a place no scroll has shown", () => {
    const page = new Page(list(2000));
    page.scrollTo(60_000);
    page.settle();
    expect(page.scrollBy(-80, 400)).toEqual(STEADY);
  });

  // At 80 px a look, 12 looks bring a tile from the margin into the window, and 22 past it.
  test.each([8, 10, 12, 14, 16, 18, 20, 22])(
    "holds its columns still when pictures take %i looks to come",
    (wait) => {
      const page = new Page(list(2000), wait);
      page.settle();
      page.scrollTo(60_000);
      expect(page.scrollBy(-80, 200)).toEqual(STEADY);

      const top = new Page(list(2000), wait);
      top.settle();
      expect(top.scrollBy(80, 40)).toEqual(STEADY);
    },
  );

  test("starts every column at the gallery's top once the top is back in view", () => {
    const page = new Page(list(2000));
    page.scrollTo(60_000);
    page.settle();
    page.scrollBy(-400, 400);
    page.settle();
    expect(page.scrollY).toBe(0);
    const tops = page.gallery.tilesWithin(MARGIN).slice(0, 3);
    expect(tops.map(({ index, top }) => [index, top])).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
  });

  test("keeps every tile's column and its place when it is opened again with Back", () => {
    const page = new Page(list(2000));
    page.settle();
    page.scrollBy(80, 100);
    const before = page.shown();
    page.settle();
    expect(page.shown()).toEqual(before);
  });

  const jump = (page: Page) => page.scrollTo(6000);
  test.each<[string, (page: Page) => void]>([
    ["a scroll from the top", (page) => page.scrollBy(80, 100)],
    ["a jump, before its pictures come", jump],
    [
      "a jump",
      (page) => {
        jump(page);
        page.settle();
      },
    ],
  ])(
    "an edit after %s that moves a tile leaves no hole and keeps the other tiles in their columns",
    (_, arrive) => {
      const ids = list(2000);
      const open = () => {
        const page = new Page(ids);
        page.settle();
        arrive(page);
        return page;
      };
      const before = open().shown();
      const columnOf = new Map(before.map(({ id, column }) => [id, column]));
      for (const moved of before) {
        for (const place of [0, ids.length]) {
          const page = open();
          const others = ids.filter((id) => id !== moved.id);
          page.gallery.setIds(others.toSpliced(place, 0, moved.id));
          page.settle();
          expect([...page.gaps()]).toEqual([GAP]);
          const near = new Map(
            page.gallery.tilesWithin(MARGIN).map(({ id, column }) => [id, column]),
          );
          for (const { id } of before) {
            if (id !== moved.id) expect(near.get(id)).toBe(columnOf.get(id));
          }
        }
      }
    },
  );

  /** A page reloaded where another one stands: no heights are known, only the first tile. */
  const openAgain = (before: Page): Page => {
    const top = before.scrollY;
    const index = before.gallery.tileAt(top) ?? -1;
    const page = new Page(list(2000));
    page.scrollY = top;
    page.gallery.startAt(index, before.gallery.endOf(index));
    page.settle();
    return page;
  };

  test.each([700, 5000, 60_000])(
    "opened again from the first tile at %i px, with no heights known, puts it back in its place",
    (y) => {
      const before = new Page(list(2000));
      before.scrollTo(y);
      before.settle();
      const index = before.gallery.tileAt(before.scrollY) ?? -1;
      const untilNext = before.gallery.endOf(index) - before.scrollY;

      const page = openAgain(before);
      expect(page.gallery.tileAt(page.scrollY)).toBe(index);
      expect(page.gallery.endOf(index) - page.scrollY).toBe(untilNext);
      expect([...page.gaps()]).toEqual([GAP]);
    },
  );

  test.each([700, 1000, 1500])(
    "opened again at %i px, has its columns meet halfway as its top comes back into view",
    (y) => {
      const before = new Page(list(2000));
      before.scrollBy(80, y / 80);
      before.settle();
      const page = openAgain(before);
      let off = 0;
      while (page.scrollY > 0) {
        const was = new Map(page.shown().map((tile) => [tile.id, tile.y]));
        const step = Math.min(60, page.scrollY);
        page.scrollTo(page.scrollY - step);
        // How far each tile moved on screen beside the scroll.
        const moves = page.shown().flatMap(({ id, y: now }) => {
          const then = was.get(id);
          return then === undefined ? [] : [now - then - step];
        });
        off = Math.max(off, Math.abs(Math.max(...moves) + Math.min(...moves)) / 2);
      }
      expect(off).toBeLessThanOrEqual(0.5);
      expect(page.gallery.tilesWithin(0)[0]?.top).toBe(0);
    },
  );

  test.each([200, 400, 600])(
    "opened at %i px with no tile to go back to, does not scroll the page as its pictures come",
    (y) => {
      const page = new Page(list(2000));
      page.scrollY = y;
      page.settle();
      expect(page.scrollY).toBe(y);
    },
  );

  test("another sort or filter starts a new gallery", () => {
    const ids = list(2000);
    const page = new Page(ids);
    page.settle();
    page.scrollBy(80, 100);
    page.gallery.setIds(ids.toReversed());
    page.scrollTo(0);
    page.settle();
    expect(page.gallery.tilesWithin(0).slice(0, 3)).toMatchObject([
      { id: "1999", column: 0, top: 0 },
      { id: "1998", column: 1, top: 0 },
      { id: "1997", column: 2, top: 0 },
    ]);
  });

  test("the last tile ends the gallery, and a jump to its end shows it", () => {
    const page = new Page(list(500));
    page.settle();
    for (let times = 0; times < 5; times += 1) {
      page.scrollTo(page.gallery.height - WINDOW);
      page.settle();
    }
    const last = page.shown().find(({ index }) => index === 499);
    expect(last).toBeDefined();
    expect(Math.max(...page.shown().map(({ top, height }) => top + height))).toBe(
      page.gallery.height,
    );
  });

  test("a tile being edited stays in the page wherever it scrolls, in the list's order", () => {
    const page = new Page(list(2000));
    page.settle();
    page.scrollTo(60_000);
    const tiles = page.gallery.tilesWithin(MARGIN, "5");
    expect(tiles[0]).toMatchObject({ id: "5", index: 5 });
    expect(tiles[0]?.top).toBeLessThan(50_000);
  });
});
