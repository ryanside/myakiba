/** Writes and reads yes-or-no answers in as few bits as their odds allow. The range narrows with every
    answer, to the part that the answer takes, so a likely one costs next to nothing. */
export type Bits = {
  /** A yes or no whose odds the slot has learned. Reads it, or writes the wanted one and gives it back. */
  readonly bit: (slot: number, wanted: boolean) => boolean;
  /** Eight digits or less of a number that could be anything. */
  readonly digits: (count: number, wanted: number) => number;
};

/** The range grows by a byte when it falls under the second number. Both stay in the small whole numbers
    a browser is quick with. */
export const WIDEST = 2 ** 30 - 1;
export const NARROWEST = 2 ** 22;

const SLOTS = 2 ** 14;
/** How far the odds follow what came: far at first and then a little at a time. */
const RATES = Float64Array.from({ length: 28 }, (_, seen) => 1 / (seen + 1.6));

/** How likely a yes is in each slot, learned as the answers come. */
export function oddsOf() {
  const likely = new Uint16Array(SLOTS).fill(2 ** 15);
  const seen = new Uint8Array(SLOTS);
  return {
    /** The part of a range that a yes takes. */
    share: (slot: number, range: number): number =>
      Math.floor((range * (likely[slot] ?? 0)) / 2 ** 16),
    learn: (slot: number, bit: boolean): void => {
      const times = seen[slot] ?? 0;
      const odds = likely[slot] ?? 0;
      likely[slot] = odds + ((bit ? 65_400 : 136) - odds) * (RATES[times] ?? 0);
      if (times < 27) seen[slot] = times + 1;
    },
  };
}

/** 1, 2, 4 and so on. */
export const POWERS = Float64Array.from({ length: 32 }, (_, i) => 2 ** i);

/** Reads the answers back from a file. */
export class Reader implements Bits {
  private readonly odds = oddsOf();
  private readonly bytes: Uint8Array;
  private next = 0;
  private range = WIDEST;
  /** How far into the range the file points. */
  private point = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    for (let i = 0; i < 4; i++) this.byte();
  }

  bit(slot: number): boolean {
    const yes = this.odds.share(slot, this.range);
    const bit = this.point < yes;
    if (bit) this.range = yes;
    else {
      this.range -= yes;
      this.point -= yes;
    }
    this.odds.learn(slot, bit);
    this.widen();
    return bit;
  }

  digits(count: number): number {
    this.range = Math.floor(this.range / (POWERS[count] ?? 1));
    const found = Math.floor(this.point / this.range);
    this.point -= found * this.range;
    this.widen();
    return found;
  }

  private widen(): void {
    for (; this.range < NARROWEST; this.range *= 256) this.byte();
  }

  private byte(): void {
    this.point = this.point * 256 + (this.bytes[this.next] ?? 0);
    this.next += 1;
  }
}
