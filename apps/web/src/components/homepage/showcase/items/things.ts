import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, TorusGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  FONT,
  Outline,
  drawn,
  cutout,
  plate,
  roundedRect,
  starOutline,
  strand,
  turned,
} from "../geometry";
import type { Spot } from "../geometry";
import type { Painter } from "../toon";
import type { Cast } from "./cast";
import { makeFigureBox } from "./figure-box";

function put(parent: Group, mesh: Mesh, at: Spot = [0, 0, 0], turn: Spot = [0, 0, 0]): Mesh {
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  parent.add(mesh);
  return mesh;
}

const slab = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 5, r);

/** A decal: a picture with no thickness, laid just over a part. */
function sheet(
  paint: Painter,
  w: number,
  h: number,
  hex: string,
  draw: (pen: CanvasRenderingContext2D, w: number, h: number) => void,
  like?: Mesh,
): Mesh {
  const px = 640;
  const tall = Math.round((px * h) / w);
  const outline = new Outline();
  roundedRect(outline, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.08);
  const geometry = cutout(outline);
  const at = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / w + 0.5, at.getY(i) / h + 0.5);
  const mesh = paint.mesh(geometry, hex, {
    map: drawn(px, tall, (pen) => draw(pen, px, tall)),
    like,
  });
  mesh.userData.noShadow = true;
  return mesh;
}

function carton(paint: Painter, w: number, h: number, d: number, box: string, tape: string): Group {
  const group = new Group();
  put(group, paint.mesh(slab(w, h, d, 0.022), box), [0, h / 2, 0]);
  put(group, paint.mesh(new BoxGeometry(w * 1.006, 0.006, d * 0.2), tape), [0, h + 0.002, 0]);
  for (const side of [-1, 1]) {
    put(group, paint.mesh(new BoxGeometry(0.006, h * 0.3, d * 0.2), tape), [
      (side * w) / 2 + side * 0.001,
      h * 0.852,
      0,
    ]);
  }
  return group;
}

function boxOf(group: Group): Mesh | undefined {
  return group.children.find((child) => child instanceof Mesh);
}

function barcode(pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  let at = x;
  const bars = [5, 3, 9, 3, 6, 12, 4, 4, 8, 3, 11, 5, 3, 7, 4, 10, 3, 5, 8, 4, 6, 3, 9, 5];
  const unit = w / bars.reduce((sum, bar) => sum + bar, 0);
  bars.forEach((bar, i) => {
    if (i % 2 === 0) pen.fillRect(at, y, bar * unit, h);
    at += bar * unit;
  });
}

export function makeParcels(paint: Painter, cast: Cast): Group {
  const group = new Group();
  const big = carton(paint, 0.94, 0.52, 0.52, "#d99a55", "#fff3d6");
  big.rotation.y = 0.14;
  big.position.set(-0.32, 0, 0.02);
  put(
    big,
    sheet(paint, 0.36, 0.25, "#ffffff", (pen, w, h) => {
      pen.fillStyle = "#ffffff";
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = "#16181d";
      barcode(pen, 44, h - 176, w - 88, 128);
      pen.fillRect(44, 46, 250, 34);
      pen.fillStyle = "#b9bdc7";
      pen.fillRect(44, 104, 330, 20);
      pen.fillRect(44, 142, 270, 20);
      pen.fillStyle = "#ff2f55";
      pen.beginPath();
      pen.arc(w - 98, 104, 54, 0, Math.PI * 2);
      pen.fill();
    }),
    [-0.2, 0.19, 0.264],
  );
  put(
    big,
    sheet(
      paint,
      0.2,
      0.2,
      "#d99a55",
      (pen, w, h) => {
        pen.fillStyle = "#e8262a";
        for (const x of [w * 0.28, w * 0.72]) {
          pen.beginPath();
          pen.moveTo(x, h * 0.12);
          pen.lineTo(x + w * 0.2, h * 0.42);
          pen.lineTo(x + w * 0.08, h * 0.42);
          pen.lineTo(x + w * 0.08, h * 0.72);
          pen.lineTo(x - w * 0.08, h * 0.72);
          pen.lineTo(x - w * 0.08, h * 0.42);
          pen.lineTo(x - w * 0.2, h * 0.42);
          pen.closePath();
          pen.fill();
        }
        pen.fillRect(w * 0.06, h * 0.82, w * 0.88, h * 0.08);
      },
      boxOf(big),
    ),
    [0.27, 0.19, 0.264],
  );
  group.add(big);

  const small = carton(paint, 0.46, 0.27, 0.34, "#f0b978", "#ff2f55");
  small.position.set(-0.36, 0.526, 0);
  small.rotation.y = -0.24;
  small.name = "lid";
  group.add(small);

  const tall = makeFigureBox(paint, cast);
  tall.position.set(0.55, 0, 0.02);
  tall.rotation.y = -0.2;
  group.add(tall);
  return group;
}

export function makeCalendar(paint: Painter, now: Date): Group {
  const group = new Group();
  const lean = new Group();
  lean.rotation.x = -0.2;
  lean.position.set(0, 0.035, -0.02);
  group.add(lean);
  put(group, paint.mesh(slab(0.66, 0.05, 0.4, 0.02), "#1d1f26"), [0, 0.025, 0]);
  put(lean, paint.mesh(slab(0.62, 0.66, 0.05, 0.02), "#1d1f26"), [0, 0.33, -0.02]);
  for (const [i, tone] of ["#e6e8ee", "#ffffff"].entries()) {
    put(lean, paint.mesh(slab(0.56, 0.6, 0.022, 0.008), tone), [
      0,
      0.32 - i * 0.006,
      0.014 + i * 0.022,
    ]);
  }
  const page = sheet(paint, 0.545, 0.585, "#ffffff", (pen, w, h) => {
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = "#1d1f26";
    pen.fillRect(0, 0, w, h * 0.26);
    pen.textAlign = "center";
    pen.fillStyle = "#ffffff";
    pen.font = `650 104px ${FONT}`;
    pen.fillText(now.toLocaleDateString("en-US", { month: "short" }), w / 2, h * 0.26 - 48);
    pen.fillStyle = "#ff3b30";
    pen.font = `720 400px ${FONT}`;
    pen.letterSpacing = "-22px";
    pen.fillText(String(now.getDate()), w / 2 - 11, h * 0.86);
  });
  page.name = "page";
  put(lean, page, [0, 0.314, 0.051]);
  for (const x of [-0.15, 0.15]) {
    put(
      lean,
      paint.mesh(new TorusGeometry(0.042, 0.013, 12, 28), "#ffffff"),
      [x, 0.64, 0.016],
      [0, Math.PI / 2, 0],
    );
  }
  return group;
}

export function makePig(paint: Painter): Group {
  const group = new Group();
  const PINK = "#ff8fb8";
  const turn = new Group();
  turn.rotation.y = 0.2;
  group.add(turn);
  const body = put(
    turn,
    paint.mesh(new SphereGeometry(0.27, 64, 48), PINK, { gloss: 0.975 }),
    [0, 0.31, 0],
  );
  body.scale.set(0.96, 0.9, 1.1);
  // The legs run up into the belly and are one part with it, so no line cuts them off.
  const leg = turned(
    [
      [0, 0],
      [0.05, 0],
      [0.066, 0.008],
      [0.07, 0.024],
      [0.072, 0.1],
      [0.076, 0.17],
      [0.076, 0.25],
    ],
    32,
  );
  const hoof = turned(
    [
      [0, -0.002],
      [0.052, -0.002],
      [0.07, 0.007],
      [0.0745, 0.024],
      [0.076, 0.044],
      [0.07, 0.046],
    ],
    32,
  );
  for (const [x, z] of [
    [-0.125, 0.14],
    [0.125, 0.14],
    [-0.125, -0.14],
    [0.125, -0.14],
  ] as const) {
    put(turn, paint.mesh(leg, PINK, { like: body }), [x, 0, z]);
    put(turn, paint.mesh(hoof, "#ff5c98"), [x, 0, z]);
  }
  put(
    turn,
    paint.mesh(
      turned(
        [
          [0.13, -0.08],
          [0.108, 0],
          [0.1, 0.05],
          [0.096, 0.064],
          [0.084, 0.072],
          [0, 0.074],
        ],
        48,
      ),
      "#ff6da3",
    ),
    [0, 0.315, 0.285],
    [Math.PI / 2, 0, 0],
  );
  for (const side of [-1, 1]) {
    const hole = put(turn, paint.mesh(new SphereGeometry(0.02, 14, 10), "#8f1d4d"), [
      side * 0.036,
      0.32,
      0.357,
    ]);
    hole.scale.set(0.9, 1.4, 0.4);
    const eye = put(
      turn,
      paint.mesh(new SphereGeometry(0.026, 18, 14), "#2a0f1f", { gloss: 0.9 }),
      [side * 0.125, 0.405, 0.222],
    );
    eye.scale.set(0.9, 1.25, 0.6);
    const cheek = put(
      turn,
      paint.mesh(new SphereGeometry(0.034, 18, 12), "#ff4f8d", { flat: true }),
      [side * 0.19, 0.325, 0.2],
    );
    cheek.scale.set(0.5, 0.6, 0.7);
    const flap = new Outline();
    flap.moveTo(-0.075, -0.03);
    flap.quadraticCurveTo(-0.075, 0.075, -0.016, 0.118);
    flap.quadraticCurveTo(0, 0.128, 0.016, 0.118);
    flap.quadraticCurveTo(0.075, 0.075, 0.075, -0.03);
    flap.closePath();
    put(
      turn,
      paint.mesh(plate(flap, 0.034, 0.014), "#ff6da3"),
      [side * 0.135, 0.49, 0.115],
      [0.5, side * 0.35, side * -0.5],
    );
  }
  // One and a half turns of tail.
  const curl = Array.from({ length: 22 }, (_, i): Spot => {
    const t = i / 21;
    const a = t * Math.PI * 3.2;
    const r = 0.034 * Math.min(1, t * 5);
    return [Math.sin(a) * r, 0.37 + (1 - Math.cos(a)) * r, -0.27 - t * 0.115];
  });
  put(
    turn,
    paint.mesh(
      strand(curl, (t) => 0.0165 * (1 - 0.35 * t), { steps: 80, sides: 12 }),
      "#ff6da3",
    ),
  );
  const coin = new Group();
  coin.name = "coin";
  coin.position.set(0, 0.63, -0.02);
  turn.add(coin);
  const edge = put(
    coin,
    paint.mesh(new CylinderGeometry(0.135, 0.135, 0.034, 48), "#ffb300"),
    [0, 0, 0],
    [0, 0, Math.PI / 2],
  );
  edge.name = "edge";
  for (const side of [-1, 1]) {
    const front = sheet(paint, 0.22, 0.22, "#ffd54a", (pen, w, h) => {
      pen.clearRect(0, 0, w, h);
      pen.strokeStyle = "#a35a00";
      pen.lineWidth = 62;
      pen.lineCap = "round";
      pen.lineJoin = "round";
      pen.beginPath();
      pen.moveTo(w * 0.3, h * 0.2);
      pen.lineTo(w * 0.5, h * 0.5);
      pen.lineTo(w * 0.7, h * 0.2);
      pen.moveTo(w * 0.5, h * 0.5);
      pen.lineTo(w * 0.5, h * 0.82);
      pen.moveTo(w * 0.32, h * 0.53);
      pen.lineTo(w * 0.68, h * 0.53);
      pen.moveTo(w * 0.32, h * 0.68);
      pen.lineTo(w * 0.68, h * 0.68);
      pen.stroke();
    });
    front.geometry = new CylinderGeometry(0.11, 0.11, 0.006, 48);
    const uv = front.geometry.getAttribute("uv");
    const at = front.geometry.getAttribute("position");
    for (let i = 0; i < at.count; i++)
      uv.setXY(i, at.getX(i) / 0.22 + 0.5, -at.getZ(i) / 0.22 + 0.5);
    front.geometry.rotateX(Math.PI / 2);
    put(coin, front, [side * 0.018, 0, 0], [0, (side * Math.PI) / 2, 0]);
  }
  return group;
}

function slime(paint: Painter, hex: string, size: number): Group {
  const group = new Group();
  put(
    group,
    paint.mesh(
      turned(
        [
          [0, 0],
          [0.7, 0],
          [0.96, 0.14],
          [1, 0.42],
          [0.82, 0.78],
          [0.48, 1.08],
          [0.16, 1.3],
          [0, 1.44],
        ].map(([x = 0, y = 0]) => [x * size, y * size] as const),
        40,
      ),
      hex,
      { gloss: 0.965 },
    ),
  );
  for (const side of [-1, 1]) {
    const eye = put(group, paint.mesh(new SphereGeometry(size * 0.12, 16, 12), "#16181d"), [
      side * size * 0.32,
      size * 0.52,
      size * 0.9,
    ]);
    eye.scale.set(0.9, 1.3, 0.5);
  }
  const mouth = put(
    group,
    paint.mesh(new TorusGeometry(size * 0.13, size * 0.035, 8, 20, Math.PI), "#16181d"),
    [0, size * 0.43, size * 0.96],
    [0, 0, Math.PI],
  );
  mouth.scale.y = 0.8;
  return group;
}

export function makePodium(paint: Painter): Group {
  const group = new Group();
  const step = (x: number, h: number, hex: string, digit: string, ink: string) => {
    const side = 0.2;
    const block = put(group, paint.mesh(slab(0.5, h, 0.46, 0.024), hex), [x, h / 2, 0]);
    put(
      group,
      sheet(
        paint,
        side,
        side,
        hex,
        (pen, w, tall) => {
          pen.clearRect(0, 0, w, tall);
          pen.fillStyle = ink;
          pen.textAlign = "center";
          pen.textBaseline = "alphabetic";
          pen.font = `760 620px ${FONT}`;
          pen.fillText(digit, w / 2, tall * 0.86);
        },
        block,
      ),
      [x, h / 2, 0.232],
    );
  };
  step(0, 0.4, "#ffffff", "1", "#16181d");
  step(-0.51, 0.3, "#ffffff", "2", "#16181d");
  step(0.51, 0.23, "#ffffff", "3", "#16181d");

  const cup = new Group();
  cup.name = "cup";
  cup.position.set(0, 0.4, 0);
  group.add(cup);
  const GOLD = "#ffc21a";
  put(cup, paint.mesh(slab(0.2, 0.07, 0.2, 0.012), "#2a2140"), [0, 0.035, 0]);
  put(
    cup,
    paint.mesh(
      turned(
        [
          [0, 0.07],
          [0.075, 0.07],
          [0.07, 0.09],
          [0.024, 0.12],
          [0.022, 0.16],
          [0.07, 0.19],
          [0.13, 0.26],
          [0.15, 0.38],
          [0.16, 0.4],
          [0.14, 0.4],
          [0.12, 0.3],
          [0, 0.24],
        ],
        48,
      ),
      GOLD,
      { gloss: 0.955, shade: "#e58a00", bothSides: true },
    ),
  );
  for (const side of [-1, 1]) {
    put(
      cup,
      paint.mesh(
        strand(
          [
            [side * 0.13, 0.36, 0],
            [side * 0.225, 0.36, 0],
            [side * 0.21, 0.27, 0],
            [side * 0.1, 0.225, 0],
          ],
          () => 0.016,
        ),
        GOLD,
        { shade: "#e58a00" },
      ),
    );
  }
  put(
    cup,
    paint.mesh(plate(starOutline(5, 0.058, 0.028), 0.036, 0.004), "#ffffff"),
    [0, 0.315, 0.13],
    [0.17, 0, 0],
  );

  const blue = slime(paint, "#2f8dff", 0.145);
  blue.position.set(-0.51, 0.3, 0);
  blue.name = "second";
  group.add(blue);
  const rose = slime(paint, "#ff4fa0", 0.13);
  rose.position.set(0.51, 0.23, 0);
  rose.name = "third";
  group.add(rose);
  return group;
}

/** The edges of a book's pages. */
function leaves() {
  return drawn(8, 128, (pen) => {
    pen.fillStyle = "#fff8e6";
    pen.fillRect(0, 0, 8, 128);
    pen.fillStyle = "#e6d9bd";
    for (const y of [22, 50, 72, 104]) pen.fillRect(0, y, 8, 5);
  });
}

export function makeBooks(paint: Painter): Group {
  const group = new Group();
  const book = (
    y: number,
    w: number,
    h: number,
    cover: string,
    spine: string,
    turn: number,
    x = 0,
  ) => {
    const one = new Group();
    one.position.set(x, y, 0);
    one.rotation.y = turn;
    const board = 0.013;
    for (const at of [board / 2, h - board / 2])
      put(one, paint.mesh(slab(w, board, 0.42, 0.005), cover), [0, at, 0]);
    put(one, paint.mesh(slab(0.022, h, 0.42, 0.01), cover), [-w / 2 + 0.006, h / 2, 0]);
    const pages = new BoxGeometry(w - 0.03, h - board * 2, 0.39);
    put(one, paint.mesh(pages, "#fff8e6", { map: leaves(), shade: "#d9cfe0" }), [0.002, h / 2, 0]);
    put(one, paint.mesh(new BoxGeometry(0.004, h * 0.5, 0.16), spine), [
      -w / 2 - 0.006,
      h / 2,
      0.02,
    ]);
    group.add(one);
  };
  book(0, 0.62, 0.11, "#1fa2ff", "#ffffff", 0.08);
  book(0.112, 0.58, 0.085, "#ffd21f", "#e8262a", -0.1, 0.01);
  book(0.199, 0.6, 0.12, "#ff4fa0", "#ffffff", 0.16, -0.01);
  const stand = new Group();
  stand.name = "stand";
  stand.position.set(0.02, 0.322, -0.03);
  stand.rotation.set(-0.12, -0.18, 0);
  group.add(stand);
  put(stand, paint.mesh(slab(0.32, 0.42, 0.08, 0.01), "#16181d"), [0, 0.21, 0]);
  put(
    stand,
    sheet(paint, 0.29, 0.39, "#ffffff", (pen, w, h) => {
      pen.fillStyle = "#7a3cff";
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = "#ffffff";
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        pen.beginPath();
        pen.moveTo(w / 2 + Math.cos(a) * 170, h * 0.52 + Math.sin(a) * 170);
        pen.lineTo(w / 2 + Math.cos(a - 0.035) * 900, h * 0.52 + Math.sin(a - 0.035) * 900);
        pen.lineTo(w / 2 + Math.cos(a + 0.035) * 900, h * 0.52 + Math.sin(a + 0.035) * 900);
        pen.fill();
      }
      pen.fillStyle = "#ffd21f";
      pen.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 190 : 92;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        pen.lineTo(w / 2 + Math.cos(a) * r, h * 0.52 + Math.sin(a) * r);
      }
      pen.fill();
    }),
    [0, 0.21, 0.044],
  );
  return group;
}

/** One keycap: wide at the foot, with a smaller face let into the top. */
function keycap(paint: Painter, hex: string, face: string, label: string, ink: string): Group {
  const cap = new Group();
  const foot = 0.42;
  const tall = 0.26;
  const body = new RoundedBoxGeometry(foot, tall, foot, 8, 0.06);
  const at = body.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    const k = 1 - 0.24 * ((at.getY(i) + tall / 2) / tall);
    at.setX(i, at.getX(i) * k);
    at.setZ(i, at.getZ(i) * k);
  }
  body.computeVertexNormals();
  put(cap, paint.mesh(body, hex), [0, tall / 2, 0]);
  const top = new Outline();
  roundedRect(top, -0.132, -0.132, 0.264, 0.264, 0.05);
  const dish = paint.mesh(plate(top, 0.01, 0.003), face);
  put(cap, dish, [0, tall + 0.001, 0.004], [-Math.PI / 2, 0, 0]);
  const legend = sheet(
    paint,
    0.24,
    0.24,
    face,
    (pen, w, h) => {
      pen.clearRect(0, 0, w, h);
      pen.fillStyle = ink;
      pen.textAlign = "center";
      pen.font = `650 ${label === "K" ? 540 : 500}px ${FONT}`;
      pen.fillText(label, w / 2, h * 0.8);
    },
    dish,
  );
  put(cap, legend, [0, tall + 0.008, 0.004], [-Math.PI / 2, 0, 0]);
  return cap;
}

/** Two keycaps on a small sloped stand, facing whoever looks in. */
export function makeKeycaps(paint: Painter): Group {
  const group = new Group();
  const lean = 0.8;
  const side = new Outline();
  side.moveTo(0.27, 0);
  side.lineTo(0.27, 0.085);
  side.lineTo(0.235, 0.085);
  side.lineTo(0.235, 0.04);
  side.lineTo(0.2, 0.04);
  side.lineTo(0.2 - Math.cos(lean) * 0.3, 0.04 + Math.sin(lean) * 0.3);
  side.lineTo(-0.06, 0.04 + Math.sin(lean) * 0.3);
  side.lineTo(-0.06, 0);
  side.closePath();
  put(group, paint.mesh(plate(side, 0.6, 0.006), "#ffffff"), [0, 0, 0], [0, -Math.PI / 2, 0]);
  const slope = new Group();
  slope.position.set(0, 0.042, 0.2);
  slope.rotation.x = lean;
  group.add(slope);
  const command = keycap(paint, "#16181d", "#2c303b", "⌘", "#ffffff");
  command.position.set(-0.215, 0, -0.212);
  const k = keycap(paint, "#f5b800", "#ffd21f", "K", "#16181d");
  k.position.set(0.215, 0, -0.212);
  slope.add(command, k);
  return group;
}

/** One side of a jigsaw piece, from one corner to the next, with a knob out or in. */
function jigsawSide(
  outline: Outline,
  from: readonly [number, number],
  along: readonly [number, number],
  knob: number,
): void {
  const length = Math.hypot(...along);
  const [ax, ay] = [along[0] / length, along[1] / length];
  const point = (t: number, out: number): [number, number] => [
    from[0] + ax * t * length + ay * out * knob * length,
    from[1] + ay * t * length - ax * out * knob * length,
  ];
  outline.lineTo(...point(0.36, 0));
  outline.bezierCurveTo(...point(0.43, 0), ...point(0.435, 0.045), ...point(0.405, 0.1));
  outline.bezierCurveTo(...point(0.33, 0.17), ...point(0.38, 0.285), ...point(0.5, 0.285));
  outline.bezierCurveTo(...point(0.62, 0.285), ...point(0.67, 0.17), ...point(0.595, 0.1));
  outline.bezierCurveTo(...point(0.565, 0.045), ...point(0.57, 0), ...point(0.64, 0));
  outline.lineTo(...point(1, 0));
}

export function makePuzzle(paint: Painter): Group {
  const group = new Group();
  const s = 0.235;
  const outline = new Outline();
  outline.moveTo(-s, -s);
  jigsawSide(outline, [-s, -s], [s * 2, 0], -1);
  jigsawSide(outline, [s, -s], [0, s * 2], 1);
  jigsawSide(outline, [s, s], [-s * 2, 0], 1);
  jigsawSide(outline, [-s, s], [0, -s * 2], -1);
  put(
    group,
    paint.mesh(plate(outline, 0.15, 0.014), "#b6ff2e", { shade: "#6fcf00" }),
    [0, 0.05 + s, 0],
    [0, -0.4, 0],
  );
  put(
    group,
    paint.mesh(
      turned(
        [
          [0, 0],
          [0.29, 0],
          [0.3, 0.012],
          [0.3, 0.038],
          [0.288, 0.05],
          [0, 0.05],
        ],
        64,
      ),
      "#ffffff",
    ),
  );
  return group;
}

export function makeBlindBox(paint: Painter): Group {
  const group = new Group();
  const turn = new Group();
  turn.rotation.y = 0.32;
  group.add(turn);
  const box = put(turn, paint.mesh(slab(0.5, 0.5, 0.5, 0.014), "#ffd21f"), [0, 0.25, 0]);
  put(turn, paint.mesh(slab(0.54, 0.13, 0.54, 0.016), "#ff3f8e"), [0, 0.505, 0]);
  const star = paint.mesh(plate(starOutline(5, 0.17, 0.082), 0.012, 0.002), "#ffffff");
  put(turn, star, [0, 0.576, 0], [-Math.PI / 2, 0, 0]);
  const mark = (pen: CanvasRenderingContext2D, w: number, h: number) => {
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = "#16181d";
    pen.textAlign = "center";
    pen.font = `780 660px ${FONT}`;
    pen.fillText("?", w / 2, h * 0.88);
  };
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const spot: Spot = [Math.sin(a) * 0.252, 0.22, Math.cos(a) * 0.252];
    put(turn, sheet(paint, 0.34, 0.34, "#ffd21f", mark, box), spot, [0, a, 0]);
  }
  return group;
}
