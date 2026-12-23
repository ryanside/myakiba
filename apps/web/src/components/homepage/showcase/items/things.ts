import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, TorusGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { FONT, Outline, drawn, plate, roundedRect, starOutline, strand, turned } from "../geometry";
import type { Spot } from "../geometry";
import type { Painter } from "../toon";

function put(parent: Group, mesh: Mesh, at: Spot = [0, 0, 0], turn: Spot = [0, 0, 0]): Mesh {
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  parent.add(mesh);
  return mesh;
}

const slab = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 5, r);

/** A decal: a thin sheet with a picture on its front. */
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
  const geometry = plate(outline, 0.006, 0);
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

export function makeParcels(paint: Painter): Group {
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

  const tall = new Group();
  tall.position.set(0.55, 0, 0.02);
  tall.rotation.y = -0.2;
  put(tall, paint.mesh(slab(0.4, 0.62, 0.32, 0.016), "#ffffff"), [0, 0.31, 0]);
  put(
    tall,
    sheet(paint, 0.33, 0.46, "#ff4fa0", (pen, w, h) => {
      pen.fillStyle = "#1fa2ff";
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = "#ffd21f";
      pen.beginPath();
      pen.moveTo(0, h);
      pen.lineTo(w, h * 0.42);
      pen.lineTo(w, h);
      pen.fill();
      pen.fillStyle = "#ffffff";
      pen.beginPath();
      pen.arc(w / 2, h * 0.36, w * 0.24, 0, Math.PI * 2);
      pen.fill();
      pen.beginPath();
      pen.ellipse(w / 2, h * 0.88, w * 0.34, h * 0.32, 0, 0, Math.PI * 2);
      pen.fill();
      pen.beginPath();
      pen.ellipse(w * 0.33, h * 0.14, w * 0.07, h * 0.13, -0.2, 0, Math.PI * 2);
      pen.ellipse(w * 0.67, h * 0.14, w * 0.07, h * 0.13, 0.2, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#16181d";
      pen.beginPath();
      pen.arc(w * 0.42, h * 0.36, 14, 0, Math.PI * 2);
      pen.arc(w * 0.58, h * 0.36, 14, 0, Math.PI * 2);
      pen.fill();
    }),
    [0, 0.33, 0.164],
  );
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
    paint.mesh(new SphereGeometry(0.27, 48, 36), PINK, { gloss: 0.975 }),
    [0, 0.32, 0],
  );
  body.scale.set(0.96, 0.9, 1.1);
  for (const [x, z] of [
    [-0.13, 0.15],
    [0.13, 0.15],
    [-0.13, -0.15],
    [0.13, -0.15],
  ] as const) {
    put(turn, paint.mesh(new CylinderGeometry(0.066, 0.056, 0.14, 24), PINK), [x, 0.07, z]);
  }
  put(
    turn,
    paint.mesh(new CylinderGeometry(0.098, 0.108, 0.1, 36), "#ff6da3"),
    [0, 0.33, 0.3],
    [Math.PI / 2, 0, 0],
  );
  for (const side of [-1, 1]) {
    const hole = put(turn, paint.mesh(new SphereGeometry(0.02, 14, 10), "#8f1d4d"), [
      side * 0.035,
      0.335,
      0.348,
    ]);
    hole.scale.set(0.9, 1.4, 0.4);
    const eye = put(
      turn,
      paint.mesh(new SphereGeometry(0.026, 18, 14), "#2a0f1f", { gloss: 0.9 }),
      [side * 0.125, 0.415, 0.222],
    );
    eye.scale.set(0.9, 1.25, 0.6);
    const cheek = put(
      turn,
      paint.mesh(new SphereGeometry(0.034, 18, 12), "#ff4f8d", { flat: true }),
      [side * 0.185, 0.335, 0.2],
    );
    cheek.scale.set(0.5, 0.6, 0.7);
    put(
      turn,
      paint.mesh(
        strand(
          [
            [side * 0.12, 0.5, 0.11],
            [side * 0.17, 0.58, 0.12],
            [side * 0.2, 0.62, 0.17],
          ],
          (t) => 0.072 * (1 - t) ** 0.7,
          { flat: 0.45 },
        ),
        "#ff6da3",
      ),
    );
  }
  put(
    turn,
    paint.mesh(
      strand(
        [
          [0, 0.36, -0.28],
          [0.03, 0.4, -0.34],
          [0.05, 0.36, -0.36],
          [0.02, 0.34, -0.38],
          [0.03, 0.4, -0.42],
        ],
        (t) => 0.02 * (1 - 0.5 * t),
      ),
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
    const block = put(group, paint.mesh(slab(0.5, h, 0.46, 0.024), hex), [x, h / 2, 0]);
    put(
      group,
      sheet(
        paint,
        0.3,
        0.3,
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
      [x, h / 2 + 0.005, 0.233],
    );
  };
  step(0, 0.4, "#ffffff", "1", "#16181d");
  step(-0.51, 0.27, "#ffffff", "2", "#16181d");
  step(0.51, 0.19, "#ffffff", "3", "#16181d");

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
    paint.mesh(plate(starOutline(5, 0.07, 0.034), 0.03, 0.008), "#ffffff"),
    [0, 0.315, 0.145],
    [-0.12, 0, 0],
  );

  const blue = slime(paint, "#2f8dff", 0.145);
  blue.position.set(-0.51, 0.27, 0);
  blue.name = "second";
  group.add(blue);
  const rose = slime(paint, "#ff4fa0", 0.13);
  rose.position.set(0.51, 0.19, 0);
  rose.name = "third";
  group.add(rose);
  return group;
}

export function makeBunny(paint: Painter): Group {
  const group = new Group();
  const FUR = "#ffffff";
  const SHADE = "#cfd3f2";
  const turn = new Group();
  turn.rotation.y = -0.22;
  group.add(turn);
  const body = put(
    turn,
    paint.mesh(new SphereGeometry(0.2, 40, 30), FUR, { shade: SHADE }),
    [0, 0.19, -0.02],
  );
  body.scale.set(1, 0.95, 0.9);
  for (const side of [-1, 1]) {
    const foot = put(turn, paint.mesh(new SphereGeometry(0.085, 28, 20), FUR, { shade: SHADE }), [
      side * 0.13,
      0.075,
      0.17,
    ]);
    foot.scale.set(0.9, 0.85, 1.15);
    const pad = put(turn, paint.mesh(new SphereGeometry(0.04, 20, 14), "#ff8fb8"), [
      side * 0.135,
      0.08,
      0.252,
    ]);
    pad.scale.set(1, 1, 0.4);
    put(
      turn,
      paint.mesh(
        strand(
          [
            [side * 0.15, 0.27, 0.03],
            [side * 0.21, 0.2, 0.09],
            [side * 0.17, 0.15, 0.16],
          ],
          (t) => 0.05 + 0.012 * t,
        ),
        FUR,
        { shade: SHADE },
      ),
    );
    const ear = new Group();
    ear.name = side < 0 ? "ear-left" : "ear-right";
    ear.position.set(side * 0.09, 0.6, -0.01);
    turn.add(ear);
    const bent = side > 0;
    const line: readonly Spot[] = bent
      ? [
          [0, 0, 0],
          [0.04, 0.12, 0],
          [0.1, 0.17, 0.03],
          [0.17, 0.09, 0.07],
        ]
      : [
          [0, 0, 0],
          [-0.03, 0.12, 0],
          [-0.045, 0.21, 0],
          [-0.05, 0.27, 0],
        ];
    put(
      ear,
      paint.mesh(
        strand(
          line,
          (t) => 0.056 * (0.8 + 0.2 * Math.sin(t * Math.PI)) * Math.sqrt(Math.max(0, 1 - t ** 5)),
          { flat: 0.62 },
        ),
        FUR,
        { shade: SHADE },
      ),
    );
    if (!bent)
      put(
        ear,
        paint.mesh(
          strand(
            line.slice(0, 3).map(([x, y, z]): Spot => [x, y * 0.86 + 0.03, z + 0.03]),
            (t) => 0.034 * Math.sin((0.12 + t * 0.8) * Math.PI),
            { flat: 0.5 },
          ),
          "#ff8fb8",
        ),
      );
  }
  const head = put(
    turn,
    paint.mesh(new SphereGeometry(0.215, 44, 32), FUR, { shade: SHADE }),
    [0, 0.47, 0.02],
  );
  head.scale.set(1.06, 0.9, 0.92);
  for (const side of [-1, 1]) {
    const eye = put(
      turn,
      paint.mesh(new SphereGeometry(0.024, 18, 14), "#16181d", { gloss: 0.9 }),
      [side * 0.085, 0.475, 0.208],
    );
    eye.scale.set(1, 1.2, 0.5);
    const cheek = put(
      turn,
      paint.mesh(new SphereGeometry(0.03, 18, 12), "#ffb0cb", { flat: true }),
      [side * 0.14, 0.425, 0.186],
    );
    cheek.scale.set(1, 0.62, 0.4);
  }
  put(turn, paint.mesh(new SphereGeometry(0.017, 14, 10), "#ff4f8d"), [0, 0.445, 0.22]);
  const RIBBON = "#e8262a";
  for (const side of [-1, 1]) {
    put(
      turn,
      paint.mesh(
        strand(
          [
            [0, 0.3, 0.2],
            [side * 0.06, 0.325, 0.215],
            [side * 0.115, 0.305, 0.19],
          ],
          (t) => 0.014 + 0.032 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.75),
          { flat: 0.6 },
        ),
        RIBBON,
      ),
    );
  }
  put(turn, paint.mesh(new SphereGeometry(0.026, 16, 12), RIBBON), [0, 0.3, 0.212]);
  return group;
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
    put(one, paint.mesh(slab(w, h, 0.42, 0.012), cover), [0, h / 2, 0]);
    put(one, paint.mesh(new BoxGeometry(w * 0.94, h * 0.72, 0.012), "#fff8e6"), [0, h / 2, 0.206]);
    put(one, paint.mesh(new BoxGeometry(0.012, h * 0.55, 0.16), spine), [-w / 2, h / 2, 0.02]);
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

export function makeKeycaps(paint: Painter): Group {
  const group = new Group();
  const cap = (
    x: number,
    z: number,
    turn: number,
    hex: string,
    label: string,
    ink: string,
    name: string,
  ) => {
    const one = new Group();
    one.name = name;
    one.position.set(x, 0, z);
    one.rotation.y = turn;
    const geometry = new RoundedBoxGeometry(0.42, 0.3, 0.42, 6, 0.05);
    const at = geometry.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const k = 1 - 0.26 * ((at.getY(i) + 0.15) / 0.3);
      at.setX(i, at.getX(i) * k);
      at.setZ(i, at.getZ(i) * k);
    }
    geometry.computeVertexNormals();
    const key = put(one, paint.mesh(geometry, hex, { gloss: 0.985 }), [0, 0.15, 0]);
    put(
      one,
      sheet(
        paint,
        0.25,
        0.25,
        hex,
        (pen, w, h) => {
          pen.clearRect(0, 0, w, h);
          pen.fillStyle = ink;
          pen.textAlign = "center";
          pen.font = `650 ${label === "K" ? 560 : 520}px ${FONT}`;
          pen.fillText(label, w / 2, h * 0.8);
        },
        key,
      ),
      [0, 0.302, 0],
      [-Math.PI / 2, 0, 0],
    );
    tilt.add(one);
  };
  const tilt = new Group();
  tilt.rotation.x = 0.82;
  tilt.position.set(0, 0.2, -0.1);
  cap(-0.19, 0.03, 0, "#16181d", "⌘", "#ffffff", "command");
  cap(0.24, -0.02, 0, "#ffd21f", "K", "#16181d", "k");
  group.add(tilt);
  return group;
}

export function makePuzzle(paint: Painter): Group {
  const group = new Group();
  const outline = new Outline();
  const s = 0.23;
  const k = 0.075;
  outline.moveTo(-s, -s);
  outline.lineTo(-0.05, -s);
  outline.absarc(0, -s + k * 0.55, k, Math.PI * 1.24, Math.PI * -0.24, true);
  outline.lineTo(s, -s);
  outline.lineTo(s, -0.05);
  outline.absarc(s + k * 0.6, 0, k, Math.PI * 1.24, Math.PI * 0.76, false);
  outline.lineTo(s, s);
  outline.lineTo(0.05, s);
  outline.absarc(0, s + k * 0.6, k, Math.PI * -0.24, Math.PI * 1.24, false);
  outline.lineTo(-s, s);
  outline.lineTo(-s, 0.05);
  outline.absarc(-s + k * 0.55, 0, k, Math.PI * 0.76, Math.PI * -0.76, true);
  outline.closePath();
  const piece = put(
    group,
    paint.mesh(plate(outline, 0.17, 0.028), "#b6ff2e", { gloss: 0.985, shade: "#6fcf00" }),
    [0, 0.3, 0.02],
    [0, -0.4, 0.16],
  );
  piece.name = "piece";
  put(
    group,
    paint.mesh(
      turned(
        [
          [0, 0],
          [0.19, 0],
          [0.2, 0.02],
          [0.19, 0.045],
          [0.06, 0.05],
          [0, 0.05],
        ],
        48,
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
  const box = put(turn, paint.mesh(slab(0.5, 0.56, 0.5, 0.016), "#ffd21f"), [0, 0.28, 0]);
  put(turn, paint.mesh(new BoxGeometry(0.512, 0.09, 0.512), "#ff3f8e"), [0, 0.46, 0]);
  const mark = (pen: CanvasRenderingContext2D, w: number, h: number) => {
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = "#16181d";
    pen.textAlign = "center";
    pen.font = `780 660px ${FONT}`;
    pen.fillText("?", w / 2, h * 0.88);
  };
  put(turn, sheet(paint, 0.36, 0.36, "#ffd21f", mark, box), [0, 0.215, 0.253]);
  put(
    turn,
    sheet(paint, 0.36, 0.36, "#ffd21f", mark, box),
    [-0.253, 0.215, 0],
    [0, -Math.PI / 2, 0],
  );
  return group;
}

/** The next preorder: a tin robot. It stays a prototype until it ships. */
export function makeRobot(paint: Painter): Group {
  const group = new Group();
  const TIN = "#ff5a36";
  const CREAM = "#fff3d6";
  const TEAL = "#17b5a6";
  put(
    group,
    paint.mesh(
      turned(
        [
          [0, 0],
          [0.33, 0],
          [0.345, 0.018],
          [0.335, 0.05],
          [0, 0.05],
        ],
        64,
      ),
      CREAM,
    ),
  );
  for (const side of [-1, 1]) {
    put(group, paint.mesh(slab(0.19, 0.11, 0.3, 0.045), TEAL), [side * 0.135, 0.105, 0.035]);
    put(group, paint.mesh(new CylinderGeometry(0.052, 0.052, 0.22, 24), CREAM), [
      side * 0.135,
      0.25,
      0,
    ]);
    for (const y of [0.21, 0.27, 0.33]) {
      put(
        group,
        paint.mesh(new TorusGeometry(0.054, 0.014, 10, 28), TEAL),
        [side * 0.135, y, 0],
        [Math.PI / 2, 0, 0],
      );
    }
    put(group, paint.mesh(new SphereGeometry(0.085, 28, 20), TEAL), [side * 0.315, 0.78, 0]);
    const reach: readonly Spot[] =
      side < 0
        ? [
            [-0.33, 0.77, 0],
            [-0.43, 0.64, 0.04],
            [-0.38, 0.5, 0.12],
          ]
        : [
            [0.33, 0.77, 0],
            [0.45, 0.86, 0.03],
            [0.44, 1.02, 0.06],
          ];
    put(
      group,
      paint.mesh(
        strand(reach, () => 0.045),
        CREAM,
      ),
    );
    const [x = 0, y = 0, z = 0] = reach.at(-1) ?? [];
    const claw = put(
      group,
      paint.mesh(new TorusGeometry(0.066, 0.028, 14, 28, Math.PI * 1.45), TEAL),
      [x, y + side * 0.05, z],
    );
    claw.rotation.z = side < 0 ? Math.PI * 1.27 : Math.PI * -0.23 + Math.PI / 2 + 0.72;
    put(
      group,
      paint.mesh(new CylinderGeometry(0.055, 0.055, 0.07, 28), TEAL),
      [side * 0.235, 1.12, 0],
      [0, 0, Math.PI / 2],
    );
  }
  put(group, paint.mesh(slab(0.52, 0.5, 0.36, 0.07), TIN), [0, 0.61, 0]);
  put(group, paint.mesh(slab(0.34, 0.24, 0.03, 0.014), CREAM), [0, 0.65, 0.18]);
  put(
    group,
    paint.mesh(new CylinderGeometry(0.062, 0.062, 0.02, 32), "#ffc21a"),
    [-0.07, 0.67, 0.2],
    [Math.PI / 2, 0, 0],
  );
  for (const [i, tone] of [TIN, TEAL].entries()) {
    put(
      group,
      paint.mesh(new CylinderGeometry(0.026, 0.026, 0.03, 20), tone),
      [0.085, 0.705 - i * 0.075, 0.2],
      [Math.PI / 2, 0, 0],
    );
  }
  put(group, paint.mesh(new CylinderGeometry(0.1, 0.12, 0.07, 32), CREAM), [0, 0.89, 0]);
  put(group, paint.mesh(slab(0.42, 0.34, 0.34, 0.09), TIN), [0, 1.09, 0]);
  put(group, paint.mesh(slab(0.34, 0.2, 0.04, 0.018), "#1d1f26"), [0, 1.1, 0.165]);
  for (const side of [-1, 1]) {
    const eye = put(
      group,
      paint.mesh(new CylinderGeometry(0.052, 0.052, 0.02, 32), "#8be3ff"),
      [side * 0.08, 1.11, 0.188],
      [Math.PI / 2, 0, 0],
    );
    eye.scale.set(1, 1, 1.15);
  }
  put(group, paint.mesh(new CylinderGeometry(0.014, 0.014, 0.13, 14), CREAM), [0, 1.31, 0]);
  put(group, paint.mesh(new SphereGeometry(0.052, 24, 18), "#ffc21a"), [0, 1.4, 0]);
  return group;
}
