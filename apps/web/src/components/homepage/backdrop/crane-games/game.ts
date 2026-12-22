/** Where the claw may go in its case, in pixels from the case's top left corner. */
export type Pit = {
  /** The claw's place over the chute. */
  readonly home: number;
  readonly right: number;
  /** How far the claw's tips hang under the rail at rest, and at the bottom of a drop. */
  readonly high: number;
  readonly low: number;
  /** Where a plush's middle comes to lie, and where it is out of sight down the chute. */
  readonly bed: number;
  readonly gone: number;
  /** The nearest to the chute a plush can lie. */
  readonly edge: number;
};

type Phase = "wait" | "slide" | "drop" | "close" | "lift" | "carry" | "open" | "pay";

/** How the round ends, set when the claw closes. */
type Fate = "miss" | "slips early" | "slips late" | "wins";

export type Prize = {
  x: number;
  y: number;
  /** Radians, clockwise. */
  turn: number;
  state: "lies" | "held" | "falls" | "down the chute" | "in the door";
};

const SLIDE = 34;
const DROP = 46;
const LIFT = 34;
const FALL = 330;
/** How far beside a plush the claw can close and still take it. */
const GRASP = 11;

const toward = (from: number, to: number, step: number) =>
  Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step;

/** A claw that nearly always lets go, and pays out every few rounds. */
export class Game {
  readonly pit: Pit;
  private readonly random: () => number;
  private phase: Phase = "wait";
  /** Seconds in this phase. */
  private since = 0;
  private fate: Fate = "miss";
  private aim: number;
  private wanted: number | undefined;
  private losses = 0;
  private slipAt = 0;
  /** How far off its middle the claw holds the plush. */
  private grip = 0;
  private fallSpeed = 0;
  private rollSpeed = 0;
  private rest = 0.18;
  private delivered = false;
  x: number;
  /** Where the claw's tips are. */
  y: number;
  /** 0 is closed, 1 is wide open. */
  open = 0;
  readonly prize: Prize;

  constructor(pit: Pit, random: () => number) {
    this.pit = pit;
    this.random = random;
    this.x = pit.home;
    this.y = pit.high;
    this.aim = pit.home;
    this.prize = {
      x: pit.edge + (pit.right - pit.edge) * 0.62,
      y: pit.bed,
      turn: 0.18,
      state: "lies",
    };
  }

  /** A prize lies behind the door's flap. */
  get won(): boolean {
    return this.delivered;
  }

  /** The visitor presses the glass: the claw comes to `x` and drops there. */
  press(x: number): void {
    const wanted = Math.min(this.pit.right, Math.max(this.pit.edge, x));
    if (this.phase === "slide") this.aim = wanted;
    else this.wanted = wanted;
  }

  tick(seconds: number): void {
    this.since += seconds;
    this.play(seconds);
    this.fall(seconds);
  }

  private enter(phase: Phase): void {
    this.phase = phase;
    this.since = 0;
  }

  private play(seconds: number): void {
    const { pit, prize } = this;
    switch (this.phase) {
      case "wait":
        this.open = toward(this.open, 0, seconds * 2);
        if (prize.state !== "lies" || (this.since < 2.6 && this.wanted === undefined)) return;
        this.aim = this.wanted ?? prize.x + (this.random() - 0.5) * 6;
        this.wanted = undefined;
        this.delivered = false;
        return this.enter("slide");
      case "slide":
        this.x = toward(this.x, this.aim, SLIDE * seconds);
        if (this.x === this.aim && this.since > 0.3) this.enter("drop");
        return;
      case "drop":
        this.open = toward(this.open, 1, seconds * 3);
        if (this.since > 0.35) this.y = toward(this.y, pit.low, DROP * seconds);
        if (this.y === pit.low) this.enter("close");
        return;
      case "close":
        this.open = toward(this.open, 0.32, seconds * 1.6);
        if (this.since > 0.6) this.grasp();
        return;
      case "lift":
        this.y = toward(this.y, pit.high, LIFT * seconds);
        this.carryPrize(seconds);
        if (this.fate === "slips early" && this.y < pit.low - this.slipAt) this.slip();
        if (this.y === pit.high && this.since > 0.4) this.enter("carry");
        return;
      case "carry":
        this.x = toward(this.x, pit.home, SLIDE * seconds);
        this.carryPrize(seconds);
        if (this.fate === "slips late" && this.x < pit.home + this.slipAt) this.slip();
        if (this.x === pit.home) this.enter("open");
        return;
      case "open":
        this.open = toward(this.open, 1, seconds * 3);
        if (this.open > 0.7 && prize.state === "held") this.letGo("down the chute");
        if (this.since > 0.9) this.enter("pay");
        return;
      case "pay":
        this.open = toward(this.open, 0, seconds * 2);
        if (prize.state === "in the door" && this.since > 2.2) this.restock();
        if (prize.state === "lies" || this.since > 6) this.enter("wait");
    }
  }

  private grasp(): void {
    const { pit, prize } = this;
    if (Math.abs(prize.x - this.x) > GRASP || prize.state !== "lies") this.fate = "miss";
    else if (this.random() < this.losses * 0.5) this.fate = "wins";
    else this.fate = this.random() < 0.45 ? "slips early" : "slips late";
    if (this.fate !== "miss") prize.state = "held";
    this.grip = prize.x - this.x;
    const far = this.x - pit.home;
    this.slipAt =
      this.fate === "slips early" ? 16 + this.random() * 22 : far * (0.5 + this.random() * 0.4);
    this.enter("lift");
  }

  private carryPrize(seconds: number): void {
    const { prize } = this;
    if (prize.state !== "held") return;
    this.grip = toward(this.grip, 0, seconds * 8);
    prize.x = this.x + this.grip;
    prize.y = this.y - this.pit.low + this.pit.bed;
    prize.turn = toward(prize.turn, Math.sin(this.since * 5) * 0.1, seconds * 1.2);
  }

  private slip(): void {
    this.fate = "miss";
    this.losses += 1;
    this.open = 0.5;
    this.letGo("falls");
  }

  private letGo(state: "falls" | "down the chute"): void {
    this.fallSpeed = 0;
    this.rollSpeed = state === "falls" ? -4 - this.random() * 8 : 0;
    this.rest = (this.random() - 0.5) * 1.2;
    this.prize.state = state;
  }

  private restock(): void {
    const { edge, right } = this.pit;
    const { prize } = this;
    prize.x = edge + (right - edge) * (0.55 + this.random() * 0.4);
    prize.y = -34;
    prize.turn = -0.5;
    prize.state = "falls";
    this.fallSpeed = 0;
    this.rollSpeed = 0;
    this.rest = 0.2;
    this.losses = 0;
  }

  private fall(seconds: number): void {
    const { pit, prize } = this;
    if (prize.state !== "falls" && prize.state !== "down the chute") return;
    this.fallSpeed += FALL * seconds;
    prize.y += this.fallSpeed * seconds;
    if (prize.state === "down the chute") {
      if (prize.y < pit.gone) return;
      this.delivered = true;
      prize.state = "in the door";
      return;
    }
    prize.x = Math.max(pit.edge, prize.x + this.rollSpeed * seconds);
    prize.turn = toward(prize.turn, this.rest, seconds * 2.4);
    if (prize.y < pit.bed) return;
    prize.y = pit.bed;
    this.fallSpeed *= -0.34;
    if (Math.abs(this.fallSpeed) < 26) prize.state = "lies";
  }
}
