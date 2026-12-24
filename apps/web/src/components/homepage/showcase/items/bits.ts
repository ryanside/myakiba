export type Bits = {
  readonly bit: (slot: number, wanted: boolean) => boolean;
  readonly digits: (count: number, wanted: number) => number;
};

/** Both stay in the small whole numbers a browser is quick with. */
export const WIDEST = 2 ** 30 - 1;
export const NARROWEST = 2 ** 22;

const SLOTS = 2 ** 14;
const RATES = Float64Array.from({ length: 28 }, (_, seen) => 1 / (seen + 1.6));

export function oddsOf() {
  const likely = new Uint16Array(SLOTS).fill(2 ** 15);
  const seen = new Uint8Array(SLOTS);
  return {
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

export const POWERS = Float64Array.from({ length: 32 }, (_, i) => 2 ** i);

export class Reader implements Bits {
  private readonly odds = oddsOf();
  private readonly bytes: Uint8Array;
  private next = 0;
  private range = WIDEST;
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
