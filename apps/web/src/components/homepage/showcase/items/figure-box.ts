import { FONT, drawn, roundedRect } from "../geometry";
import { Outline } from "../gl/outline";
import { pictured, plate } from "../gl/plates";
import type { Picture } from "../gl/renderer";
import { brick, plane, turned } from "../gl/solids";
import { Group } from "../gl/group";
import { Mesh } from "../gl/mesh";
import type { Painter } from "../toon";
import { artOf, sculpted } from "./cast";
import type { Cast } from "./cast";

const WIDE = 0.46;
const TALL = 0.68;
const DEEP = 0.36;
const NAVY = "#232c78";
const PINK = "#ff4fa3";
const CREAM = "#ffffff";
const WINDOW = { x: 0.035, y: 0.16, w: 0.39, h: 0.455 };
const PX = 2000;

function power(pen: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  pen.lineWidth = r * 0.34;
  pen.lineCap = "round";
  pen.beginPath();
  pen.arc(x, y, r, -Math.PI * 0.28, Math.PI * 1.28);
  pen.moveTo(x, y - r * 1.15);
  pen.lineTo(x, y - r * 0.2);
  pen.stroke();
}

function frontArt(): Picture {
  const w = WIDE * PX;
  const h = TALL * PX;
  return drawn(w, h, (pen) => {
    pen.fillStyle = PINK;
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = "#ff6db4";
    for (let x = -h; x < w; x += 92) {
      pen.beginPath();
      pen.moveTo(x, h);
      pen.lineTo(x + h, 0);
      pen.lineTo(x + h + 40, 0);
      pen.lineTo(x + 40, h);
      pen.fill();
    }
    pen.fillStyle = NAVY;
    pen.fillRect(0, h - 296, w, 296);
    pen.fillStyle = CREAM;
    pen.fillRect(0, h - 296, w, 14);
    pen.font = `italic 800 196px ${FONT}`;
    pen.fillText("1/7", 52, h - 76);
    pen.fillStyle = PINK;
    pen.font = `italic 700 68px ${FONT}`;
    pen.fillText("SCALE", 400, h - 150);
    pen.fillText("FIGURE", 400, h - 76);
    pen.strokeStyle = CREAM;
    power(pen, w - 122, h - 148, 54);
  });
}

function sideArt(): Picture {
  const w = DEEP * PX;
  const h = TALL * PX;
  return drawn(w, h, (pen) => {
    pen.fillStyle = NAVY;
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = PINK;
    pen.fillRect(0, h * 0.62, w, 14);
    pen.fillStyle = CREAM;
    pen.font = `italic 800 210px ${FONT}`;
    pen.fillText("1/7", 48, h * 0.62 + 232);
    pen.strokeStyle = PINK;
    power(pen, 104, h - 118, 46);
  });
}

function discArt(): Picture {
  const w = WIDE * PX;
  const h = TALL * PX;
  return drawn(w, h, (pen) => {
    pen.fillStyle = "#ffc4e0";
    pen.fillRect(0, 0, w, h);
    const x = w / 2;
    const y = h * 0.42;
    for (const [r, hex] of [
      [400, "#ffffff"],
      [376, "#ffe1ef"],
      [300, "#ffd24a"],
      [214, "#ffe9a8"],
      [128, "#ffffff"],
      [62, "#ffc4e0"],
    ] as const) {
      pen.fillStyle = hex;
      pen.beginPath();
      pen.arc(x, y, r, 0, Math.PI * 2);
      pen.fill();
    }
  });
}

export function makeFigureBox(paint: Painter, { figure, sheet }: Cast): Group {
  const box = new Group();
  const wall = 0.012;

  const front = new Outline();
  roundedRect(front, -WIDE / 2, -TALL / 2, WIDE, TALL, 0.008);
  const hole = new Outline();
  roundedRect(hole, -WIDE / 2 + WINDOW.x, -TALL / 2 + WINDOW.y, WINDOW.w, WINDOW.h, 0.035);
  front.holes.push(hole);
  const face = paint.mesh(pictured(plate(front, wall, 0), WIDE, TALL), "#ffffff", {
    map: frontArt(),
  });
  face.position.set(0, TALL / 2, DEEP / 2);
  box.add(face);

  const back = paint.mesh(plane(WIDE, TALL), "#ffffff", { map: discArt(), flat: true });
  back.position.set(0, TALL / 2, -DEEP / 2 + 0.02);
  box.add(back);
  const shell = paint.material(PINK, { bothSides: true });
  for (const y of [wall / 2, TALL - wall / 2]) {
    const lid = new Mesh(brick(WIDE, wall, DEEP), shell);
    lid.position.set(0, y, 0);
    box.add(lid);
  }
  const rear = new Mesh(brick(WIDE, TALL, wall), shell);
  rear.position.set(0, TALL / 2, -DEEP / 2 + wall / 2);
  box.add(rear);

  const side = sideArt();
  for (const end of [-1, 1]) {
    const flank = paint.mesh(brick(wall, TALL, DEEP), NAVY);
    flank.position.set(end * (WIDE / 2 - wall / 2), TALL / 2, 0);
    const print = paint.mesh(plane(DEEP, TALL), "#ffffff", { map: side, like: flank });
    print.rotation.y = (end * Math.PI) / 2;
    print.position.set(end * (WIDE / 2 + 0.001), TALL / 2, 0);
    print.noShadow = true;
    const portrait = paint.mesh(artOf(plane(0.3, 0.3)), "#ffffff", {
      map: sheet,
      like: flank,
    });
    portrait.rotation.y = (end * Math.PI) / 2;
    portrait.position.set(end * (WIDE / 2 + 0.002), TALL * 0.68, 0);
    portrait.noShadow = true;
    box.add(flank, print, portrait);
  }

  const inside = sculpted(paint, figure, sheet);
  inside.traverse((part) => {
    part.noShadow = true;
  });
  inside.scale.setScalar(0.405);
  inside.rotation.y = -0.12;
  inside.position.set(-0.006, WINDOW.y + 0.012, 0.03);
  const base = paint.mesh(
    turned(
      [
        [0, 0],
        [0.13, 0],
        [0.135, 0.006],
        [0.13, 0.014],
        [0, 0.014],
      ],
      40,
    ),
    "#ffffff",
  );
  base.position.set(0, WINDOW.y - 0.002, 0.03);
  base.noShadow = true;
  box.add(base);
  box.add(inside);
  return box;
}
