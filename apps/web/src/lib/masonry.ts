/** Part of the page, in pixels from the top of the gallery. */
export type Span = { readonly top: number; readonly bottom: number };

export type PlacedTile = {
  readonly id: string;
  readonly index: number;
  readonly column: number;
  readonly top: number;
};

/** Tiles this near the window keep their columns too, as a scroll can bring them back at once. */
const NEAR = 200;

type Place = { column: number; top: number };

/**
 * Where each tile of a masonry gallery goes. Each next tile goes under the shortest column.
 *
 * Tiles are placed outward from the window, since a tile's height is known only once it is on the
 * page. So a tile above the window grows upward and one below it grows downward, and the tiles on
 * screen keep their column and stay still. Tiles further away have no place yet: an estimate of
 * their heights stands in for them.
 */
export class Masonry {
  readonly #columns: number;
  readonly #gap: number;
  readonly #estimate: number;
  readonly #heights: Map<string, number>;
  #ids: readonly string[] = [];
  /** The placed tiles are the ones from index `#first` to `#last`. */
  #first = 0;
  #last = -1;
  #places = new Map<string, Place>();
  /** Where each column's highest tile starts. */
  #tops: number[] = [];
  /** Where each column's next tile would start. */
  #bottoms: number[] = [];
  #window: Span = { top: 0, bottom: 0 };
  /** Whether the window moved since the last look. */
  #isScrolling = false;
  #shift = 0;
  /** The tile the others are placed outward from until they are measured, and where it ends. */
  #start: { readonly index: number; readonly end: number } | undefined;

  constructor({
    columns,
    gap,
    estimate,
    heights,
  }: {
    readonly columns: number;
    readonly gap: number;
    /** The height a tile is taken to have until it is measured. */
    readonly estimate: number;
    /** Measured heights by id. */
    readonly heights: Map<string, number>;
  }) {
    this.#columns = columns;
    this.#gap = gap;
    this.#estimate = estimate;
    this.#heights = heights;
    this.#startAt(0, 0);
  }

  get isPlaced(): boolean {
    return this.#last >= this.#first;
  }

  /** The gallery's height. */
  get height(): number {
    if (this.#ids.length === 0) return 0;
    const isEndPlaced = this.#last === this.#ids.length - 1;
    if (isEndPlaced) return Math.max(...this.#bottoms) - this.#gap;
    return this.#bottomOf(this.#ids.length - 1) - this.#gap;
  }

  /** The list's ids now. After an edit, the tiles that stay keep their columns. */
  setIds(ids: readonly string[]): void {
    if (ids === this.#ids) return;
    const before = this.#ids;
    const places = this.#places;
    const placed = before.slice(this.#first, this.#last + 1);
    const wasAtStart = this.#first === 0;
    const indexOf = new Map(ids.map((id, index) => [id, index]));
    const isNextInList = (id: string, after: string | undefined): boolean => {
      const index = indexOf.get(id);
      return index !== undefined && after !== undefined && ids[index + 1] === after;
    };
    this.#ids = ids;
    // Another filter or sort puts other tiles next to each other. It is a new gallery.
    const kept = placed.filter((id, at) => isNextInList(id, placed[at + 1])).length;
    if (kept * 2 < placed.length - 1 || placed.length === 0) {
      this.#startAt(0, 0);
      return;
    }

    const shown = placed.findIndex(
      (id, at) => this.#isSeen(id, places) && isNextInList(id, placed[at + 1]),
    );
    const anchor = placed[shown];
    const anchorIndex = anchor === undefined ? undefined : indexOf.get(anchor);
    if (wasAtStart || anchorIndex === undefined) {
      this.#startAt(0, 0);
    } else {
      this.#startAt(anchorIndex, 0);
      const below = placed.slice(shown);
      const tops = this.#tops.map(
        (_, column) =>
          places.get(below.find((id) => places.get(id)?.column === column) ?? "")?.top ??
          this.#window.bottom,
      );
      this.#tops = tops;
      this.#bottoms = [...tops];
    }
    const end = Math.min(ids.length - 1, this.#first + placed.length - 1);
    while (this.#last < end && Math.min(...this.#bottoms) < this.#window.bottom) {
      this.#placeBelow(places.get(ids[this.#last + 1] ?? "")?.column);
    }
    for (let above = ids[this.#first - 1]; above !== undefined; above = ids[this.#first - 1]) {
      if (!this.#isSeen(above, places)) break;
      this.#placeAbove(places.get(above)?.column);
    }
  }

  /** Forgets every tile's place, and puts one tile's end, its gap included, at `end`. */
  startAt(index: number, end: number): void {
    // The list's first tile can only be at the gallery's top.
    const top = index === 0 ? 0 : end - this.#gap - this.#heightOf(this.#ids[index] ?? "");
    this.#startAt(index, top);
    this.#placeBelow();
    this.#start = { index, end };
  }

  /** Where a tile ends, its gap included. */
  endOf(index: number): number {
    const id = this.#ids[index] ?? "";
    const place = this.#places.get(id);
    return place ? place.top + this.#heightOf(id) + this.#gap : this.#topOf(index) + this.#step;
  }

  /** The first column's tile at or below `top`. `startAt` puts a tile in that column too. */
  tileAt(top: number): number | undefined {
    for (let index = this.#first; index <= this.#last; index += 1) {
      const isFirstColumn = this.#places.get(this.#ids[index] ?? "")?.column === 0;
      if (isFirstColumn && this.endOf(index) - this.#gap > top) return index;
    }
    return undefined;
  }

  /** Where the browser's window is over the gallery. */
  lookAt({ top, bottom }: Span): void {
    // The page has yet to scroll by the shift.
    this.#isScrolling = Math.abs(top + this.#shift - this.#window.top) > 1;
    this.#window = { top: top + this.#shift, bottom: bottom + this.#shift };
  }

  /** Places every tile that touches the window or lies within `margin` of it. */
  place(margin: number): void {
    if (this.#ids.length === 0) return;
    const { top } = this.#window;
    const from = top - margin;
    const isPastTiles = this.#last < this.#ids.length - 1 && from > Math.max(...this.#bottoms);
    const isBeforeTiles =
      this.#first > 0 && (this.#window.bottom + margin < Math.min(...this.#tops) || top <= 0);
    if (this.#last < this.#first || isPastTiles || isBeforeTiles) this.#jumpTo(from);
    while (this.#first > 0 && Math.max(...this.#tops) > from) this.#placeAbove();
    this.#meetTop();
    const end = this.#window.bottom + margin;
    while (this.#last < this.#ids.length - 1 && Math.min(...this.#bottoms) < end) {
      this.#placeBelow();
    }
  }

  /** Takes the heights of tiles that are on the page. */
  measure(measured: ReadonlyMap<string, number>): void {
    const changed = new Map<string, { readonly height: number; readonly isFirst: boolean }>();
    for (const [id, height] of measured) {
      const before = this.#heights.get(id);
      if (before !== undefined && Math.abs(before - height) < 0.05) continue;
      changed.set(id, { height: this.#heightOf(id), isFirst: before === undefined });
      this.#heights.set(id, height);
    }
    const placed = this.#ids.slice(this.#first, this.#last + 1);
    const changedAt = placed.flatMap((id, at) => (changed.has(id) ? [this.#first + at] : []));
    const [firstChanged] = changedAt;
    const lastChanged = changedAt.at(-1);
    if (firstChanged === undefined || lastChanged === undefined) return;

    const heightWas = (id: string) => changed.get(id)?.height ?? this.#heightOf(id);
    // A tile measured for the first time has yet to be painted, so it may still get another column.
    const settled = placed.flatMap((id, at) =>
      this.#heights.has(id) &&
      changed.get(id)?.isFirst !== true &&
      this.#isSeen(id, this.#places, heightWas(id))
        ? [this.#first + at]
        : [],
    );
    const from = settled[0];
    const to = settled.at(-1);
    if (from === undefined || to === undefined) {
      this.#placeAgain();
      return;
    }
    this.#keep(
      firstChanged < from ? from : this.#first,
      lastChanged > to ? to : this.#last,
      heightWas,
    );
  }

  /** The placed tiles within `margin` of the window, in list order, and `held` wherever it is. */
  tilesWithin(margin: number, held: string | null = null): PlacedTile[] {
    const span = { top: this.#window.top - margin, bottom: this.#window.bottom + margin };
    const tiles: PlacedTile[] = [];
    for (let index = this.#first; index <= this.#last; index += 1) {
      const id = this.#ids[index] ?? "";
      const place = this.#places.get(id);
      if (!place) continue;
      const isNear = place.top < span.bottom && place.top + this.#heightOf(id) > span.top;
      if (isNear || id === held) tiles.push({ id, index, ...place });
    }
    const heldIndex = held === null || this.#places.has(held) ? -1 : this.#ids.indexOf(held);
    if (held !== null && heldIndex !== -1) {
      tiles.push({ id: held, index: heldIndex, column: 0, top: this.#topOf(heldIndex) });
      tiles.sort((a, b) => a.index - b.index);
    }
    return tiles;
  }

  /** How far the tiles moved down the page as a whole. The page must scroll as far. */
  takeShift(): number {
    const shift = this.#shift;
    this.#shift = 0;
    return shift;
  }

  get #step(): number {
    return this.#estimate + this.#gap;
  }

  #heightOf(id: string): number {
    return this.#heights.get(id) ?? this.#estimate;
  }

  #isSeen(id: string, places: ReadonlyMap<string, Place>, height = this.#heightOf(id)): boolean {
    const top = places.get(id)?.top;
    if (top === undefined) return false;
    return top < this.#window.bottom + NEAR && top + height > this.#window.top - NEAR;
  }

  /** Where an unplaced tile is taken to start. */
  #topOf(index: number): number {
    if (index < this.#first) return (Math.min(...this.#tops) * index) / this.#first;
    return this.#bottomOf(index) - this.#step;
  }

  /** Where a tile below the placed ones is taken to end, its gap included. */
  #bottomOf(index: number): number {
    const mean = this.#bottoms.reduce((sum, bottom) => sum + bottom, 0) / this.#columns;
    return mean + Math.ceil((index - this.#last) / this.#columns) * this.#step;
  }

  #startAt(index: number, top: number): void {
    this.#start = undefined;
    this.#first = index;
    this.#last = index - 1;
    this.#places = new Map();
    this.#tops = Array.from({ length: this.#columns }, () => top);
    this.#bottoms = [...this.#tops];
  }

  #jumpTo(top: number): void {
    const lastIndex = this.#ids.length - 1;
    if (top <= 0) this.#startAt(0, 0);
    else if (this.#first > 0 && top < Math.min(...this.#tops)) {
      const index = Math.floor((this.#first * top) / Math.min(...this.#tops));
      this.#startAt(index, index === 0 ? 0 : top);
    } else {
      const lines = Math.floor((top - Math.min(...this.#bottoms)) / this.#step);
      this.#startAt(Math.min(lastIndex, this.#last + 1 + lines * this.#columns), top);
    }
  }

  /** Places the tiles again from where they started, now that their heights are known. */
  #placeAgain(): void {
    if (this.#start) {
      this.startAt(this.#start.index, this.#start.end);
      return;
    }
    const top = this.#first === 0 ? 0 : Math.min(...this.#tops);
    this.#startAt(this.#first, top);
  }

  #placeBelow(column = this.#bottoms.indexOf(Math.min(...this.#bottoms))): void {
    this.#last += 1;
    const id = this.#ids[this.#last] ?? "";
    const top = this.#bottoms[column] ?? 0;
    this.#places.set(id, { column, top });
    this.#bottoms[column] = top + this.#heightOf(id) + this.#gap;
  }

  #placeAbove(column = this.#tops.lastIndexOf(Math.max(...this.#tops))): void {
    this.#first -= 1;
    const id = this.#ids[this.#first] ?? "";
    const top = (this.#tops[column] ?? 0) - this.#gap - this.#heightOf(id);
    this.#places.set(id, { column, top });
    this.#tops[column] = top;
  }

  /** Keeps the tiles from one index to another in their columns, and forgets the other places. */
  #keep(from: number, to: number, heightWas: (id: string) => number): void {
    const byColumn: string[][] = this.#tops.map(() => []);
    const edges = [...this.#bottoms];
    for (let index = this.#last; index >= this.#first; index -= 1) {
      const id = this.#ids[index] ?? "";
      const place = this.#places.get(id);
      if (!place) continue;
      if (index >= from) edges[place.column] = place.top;
      if (index >= from && index <= to) byColumn[place.column]?.unshift(id);
      else this.#places.delete(id);
    }
    this.#first = from;
    this.#last = to;
    for (const [column, ids] of byColumn.entries()) {
      const edge = edges[column] ?? 0;
      // What starts above the window grows upward, out of sight, and the rest grows downward.
      const isAbove = (id: string) => (this.#places.get(id)?.top ?? 0) < this.#window.top;
      const still = Math.max(0, ids.findLastIndex(isAbove));
      const anchor = this.#places.get(ids[still] ?? "");
      if (!anchor) {
        this.#tops[column] = edge;
        this.#bottoms[column] = edge;
        continue;
      }
      const anchorId = ids[still] ?? "";
      if (anchor.top < this.#window.top) {
        anchor.top += heightWas(anchorId) - this.#heightOf(anchorId);
      }
      let { top } = anchor;
      for (const id of ids.slice(0, still).toReversed()) {
        top -= this.#gap + this.#heightOf(id);
        this.#places.set(id, { column, top });
      }
      this.#tops[column] = top;
      let bottom = anchor.top;
      for (const id of ids.slice(still)) {
        this.#places.set(id, { column, top: bottom });
        bottom += this.#heightOf(id) + this.#gap;
      }
      this.#bottoms[column] = bottom;
    }
  }

  /** Moves the tiles so that the first ones start at the gallery's top, and none starts above it. */
  #meetTop(): void {
    const highest = Math.min(...this.#tops);
    const lowest = Math.max(...this.#tops);
    if (this.#first === 0) {
      const middle = Math.round((highest + lowest) / 2);
      if (this.#window.top > Math.max(0, lowest)) {
        // The estimates put every column off by about as much. The window moves along with the
        // tiles while the gallery's top is out of sight, so nobody sees it. A page at rest stays
        // so, unless the gallery is still on its way to the tile it had.
        if (middle !== 0 && (this.#start || this.#isScrolling)) this.#moveAll(-middle);
        return;
      }
      if (highest === 0 && lowest === 0) return;
      // Placed upward, the columns end at different heights. That stays out of sight until the
      // gallery's top comes into the window. What the window shows above the gallery stays still,
      // so only the tiles move then.
      const isAboveShown = this.#window.top <= 0;
      this.#move(
        this.#tops.map((top) => -top),
        isAboveShown ? 0 : -middle,
      );
      return;
    }
    // The estimates left too little room above for the tiles still to come.
    const room = (this.#first / this.#columns) * this.#step;
    if (highest >= room / 2) return;
    this.#moveAll(Math.round(room - highest));
  }

  /** Moves every tile, and the window with them. */
  #moveAll(shift: number): void {
    this.#move(
      this.#tops.map(() => shift),
      shift,
    );
  }

  /** Moves each column, and the window with them. */
  #move(by: readonly number[], shift: number): void {
    this.#shift += shift;
    this.#window = { top: this.#window.top + shift, bottom: this.#window.bottom + shift };
    for (const place of this.#places.values()) place.top += by[place.column] ?? 0;
    if (this.#start) {
      this.#start = { ...this.#start, end: this.#start.end + (by[0] ?? 0) };
    }
    this.#tops = this.#tops.map((top, column) => top + (by[column] ?? 0));
    this.#bottoms = this.#bottoms.map((bottom, column) => bottom + (by[column] ?? 0));
  }
}
