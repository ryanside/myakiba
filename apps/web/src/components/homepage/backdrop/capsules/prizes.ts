import type { Delivery } from "./heap";
import type { Ink, Paper } from "./palette";
import { GRAVITY, STEP } from "./physics";
import type { Ball } from "./physics";
import type { Box } from "./scene";
import { dot, makeSprite, stamp, stampCapsule } from "./surface";
import type { Sprite } from "./surface";
import { paintToy } from "./toy-art";

/** How long a capsule rocks where it landed before it opens, and how long that takes. */
const ROCK_FOR = 0.42;
const OPEN_FOR = 0.5;
const SPARKS = 44;
const SPARK_PULL = 560;

type Prize = {
  readonly ball: Ball;
  /** Seconds since it landed, or null on its way down. One that never fell landed forever ago. */
  landed: number | null;
  /** The angle it had when it began to open. */
  from: number;
  toy: { readonly paper: Paper; readonly picture: Sprite } | null;
};

/** The clear half, which flies off and is gone. */
type Lid = { readonly ball: Ball; x: number; y: number; vx: number; vy: number; angle: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; readonly colour: Ink };

const openness = ({ landed }: Prize) =>
  landed === null ? 0 : Math.min(1, Math.max(0, (landed - ROCK_FOR) / OPEN_FOR));

/** Rises past its size and comes back to it. */
const spring = (t: number) => 1 - (1 - t) ** 2 * Math.cos(t * 7);

/** The machine's capsules on the heap: how each one opens, and the toy that stays in its cup. */
export function makePrizes(floor: () => number) {
  const prizes: Prize[] = [];
  let lids: Lid[] = [];
  let sparks: Spark[] = [];

  const burst = (ball: Ball) => {
    const { tones } = ball.look.plastic;
    const flung = Array.from({ length: SPARKS }, (_, at) => {
      const turn = -Math.PI * (-0.08 + (1.16 * at) / SPARKS);
      const speed = 110 + ((at * 37) % 100) * 1.7;
      return {
        x: ball.x + Math.cos(turn) * ball.radius * 0.7,
        y: ball.y + Math.sin(turn) * ball.radius * 0.7,
        vx: Math.cos(turn) * speed,
        vy: Math.sin(turn) * speed,
        life: 0.4 + ((at * 53) % 100) / 260,
        colour: tones[at % 3 === 0 ? 3 : 2],
      };
    });
    sparks = [...sparks, ...flung];
  };

  const open = (prize: Prize) => {
    const { ball } = prize;
    prize.from = Math.atan2(Math.sin(ball.angle), Math.cos(ball.angle));
    lids.push({ ball, x: ball.x, y: ball.y, vx: 74, vy: -330, angle: prize.from });
    burst(ball);
  };

  const toyOf = (prize: Prize, paper: Paper) => {
    if (prize.toy?.paper !== paper) {
      const { toy, plastic, radius } = prize.ball.look;
      prize.toy = { paper, picture: paintToy(toy, plastic, paper, Math.round(radius * 2.2)) };
    }
    return prize.toy.picture;
  };

  const paintPrize = (to: Sprite, prize: Prize, paper: Paper) => {
    const { ball } = prize;
    const { look, radius } = ball;
    const part = openness(prize);
    const angle = prize.from * (1 - part) ** 2;
    const toy = toyOf(prize, paper);
    const size = Math.max(0.2, spring(part));
    stampCapsule(to, look, { x: ball.x, y: ball.y, angle }, paper, "cup");
    stamp(to, toy, ball.x, ball.y + radius * 0.5 - (toy.height * size) / 2, size);
    // The cup's near side hides the toy's feet.
    const near = makeSprite(radius * 2 + 4, radius + 1);
    stampCapsule(near, look, { x: near.width / 2, y: -1, angle }, paper, "cup");
    stamp(to, near, ball.x, ball.y + 1 + near.height / 2);
  };

  const isOpen = (prize: Prize) => prize.landed !== null && prize.landed > ROCK_FOR;

  return {
    /** Follows a capsule until it opens and answers how far it has come. */
    follow(ball: Ball, spot: Delivery["spot"]): Delivery {
      const prize: Prize = { ball, landed: null, from: 0, toy: null };
      prizes.push(prize);
      return {
        spot: () => (isOpen(prize) ? null : spot()),
        stage: () => {
          if (!isOpen(prize)) return "falling";
          return openness(prize) < 1 ? "opening" : "open";
        },
      };
    },
    /** Adds a capsule that is open already. */
    add(ball: Ball) {
      prizes.push({ ball, landed: Infinity, from: 0, toy: null });
    },
    land(ball: Ball) {
      const prize = prizes.find((other) => other.ball === ball);
      if (prize) prize.landed = 0;
    },
    isOpened: (ball: Ball) => prizes.some((prize) => prize.ball === ball && isOpen(prize)),
    busy: () => lids.length + sparks.length > 0 || prizes.some((prize) => openness(prize) < 1),
    step() {
      for (const prize of prizes) {
        if (prize.landed === null || openness(prize) === 1) continue;
        const wasOpen = isOpen(prize);
        prize.landed += STEP;
        if (!wasOpen && isOpen(prize)) open(prize);
      }
      for (const lid of lids) {
        lid.vy += GRAVITY * STEP;
        lid.x += lid.vx * STEP;
        lid.y += lid.vy * STEP;
        lid.angle += 9 * STEP;
      }
      lids = lids.filter((lid) => lid.y - lid.ball.radius < floor());
      for (const spark of sparks) {
        spark.vy += SPARK_PULL * STEP;
        spark.x += spark.vx * STEP;
        spark.y += spark.vy * STEP;
        spark.life -= STEP;
      }
      sparks = sparks.filter((spark) => spark.life > 0);
    },
    paint(to: Sprite, paper: Paper) {
      for (const prize of prizes) if (isOpen(prize)) paintPrize(to, prize, paper);
      for (const lid of lids) stampCapsule(to, lid.ball.look, lid, paper, "dome");
      for (const { x, y, life, colour } of sparks) {
        const size = Math.min(3, 1 + Math.floor(life / 0.16));
        for (let at = 0; at < size * size; at++) {
          const dx = at % size;
          dot(to, Math.round(x) + dx, Math.round(y) + (at - dx) / size, colour);
        }
      }
    },
    /** Every place that a prize or a part of one covers. */
    reach(): readonly Box[] {
      const around = (x: number, y: number, room: number): Box => ({
        left: Math.floor(x) - room,
        top: Math.floor(y) - room,
        right: Math.ceil(x) + room,
        bottom: Math.ceil(y) + room,
      });
      return [
        ...prizes.map(({ ball }) => around(ball.x, ball.y, ball.radius * 3)),
        ...lids.map(({ ball, x, y }) => around(x, y, ball.radius + 4)),
        ...sparks.map(({ x, y }) => around(x, y, 4)),
      ];
    },
  };
}

export type Prizes = ReturnType<typeof makePrizes>;
