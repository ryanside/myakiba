import { FONT, drawn, roundedRect, starOutline } from "../geometry";
import { Outline } from "../gl/outline";
import { pictured, plate } from "../gl/plates";
import type { Picture } from "../gl/renderer";
import { brick, plane } from "../gl/solids";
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
const GOLD = "#ffc629";
/** The window in the front, from the box's own corner. */
const WINDOW = { x: 0.035, y: 0.15, w: 0.39, h: 0.45 };

function star(pen: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  pen.beginPath();
  for (const [right, up] of starOutline(5, size, size * 0.48).points())
    pen.lineTo(x + right, y - up);
  pen.fill();
}

function frontArt(): Picture {
  return drawn(920, 1360, (pen) => {
    pen.fillStyle = PINK;
    pen.fillRect(0, 0, 920, 1360);
    pen.fillStyle = "#ffffff";
    for (const [x, y, size] of [
      [70, 80, 34],
      [838, 92, 24],
      [770, 50, 12],
    ] as const)
      star(pen, x, y, size);
    pen.fillStyle = NAVY;
    pen.beginPath();
    pen.moveTo(0, 1128);
    pen.lineTo(920, 1068);
    pen.lineTo(920, 1360);
    pen.lineTo(0, 1360);
    pen.fill();
    pen.fillStyle = GOLD;
    pen.beginPath();
    pen.moveTo(0, 1112);
    pen.lineTo(920, 1052);
    pen.lineTo(920, 1074);
    pen.lineTo(0, 1134);
    pen.fill();
    pen.fillStyle = "#ffffff";
    pen.font = `italic 800 176px ${FONT}`;
    pen.fillText("1/7", 62, 1302);
    pen.font = `italic 700 62px ${FONT}`;
    pen.fillText("SCALE", 372, 1234);
    pen.fillText("FIGURE", 372, 1302);
    pen.fillStyle = GOLD;
    pen.beginPath();
    pen.arc(800, 1238, 58, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = "#ffffff";
    star(pen, 800, 1240, 38);
  });
}

function sideArt(): Picture {
  return drawn(720, 1360, (pen) => {
    pen.fillStyle = NAVY;
    pen.fillRect(0, 0, 720, 1360);
    pen.fillStyle = "#ffffff";
    pen.font = `italic 800 190px ${FONT}`;
    pen.fillText("1/7", 60, 1260);
    pen.fillStyle = GOLD;
    pen.fillRect(60, 1040, 600, 14);
  });
}

/** A scale figure's carton: a window on the front, the figure behind it, its portrait on the sides. */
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

  const back = paint.mesh(plane(WIDE, TALL), "#ffd0e6", { flat: true, glare: 0.62 });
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
    portrait.position.set(end * (WIDE / 2 + 0.002), TALL * 0.66, 0);
    portrait.noShadow = true;
    box.add(flank, print, portrait);
  }

  const inside = sculpted(paint, figure, sheet);
  inside.traverse((part) => {
    part.noShadow = true;
  });
  inside.scale.setScalar(0.43);
  inside.position.set(0.004, WINDOW.y - 0.02, 0.01);
  box.add(inside);
  return box;
}
