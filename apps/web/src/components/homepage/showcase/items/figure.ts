import { CylinderGeometry, Group, SphereGeometry, TorusGeometry } from "three";
import { drawn, lock, plate, starOutline, strand, turned } from "../geometry";
import type { Spot } from "../geometry";
import type { Painter } from "../toon";

const SKIN = "#ffe0cc";
const HAIR = "#ff4fa0";
const HAIR_SHADE = "#d61f7c";
const CLOTH = "#ffffff";
const NAVY = "#1b1f4b";
const SUN = "#ffd21f";

function face() {
  return drawn(2048, 1024, (pen) => {
    const eye = (x: number, side: number) => {
      const y = 556;
      pen.save();
      pen.translate(x, y);
      pen.fillStyle = "#ffffff";
      pen.beginPath();
      pen.ellipse(0, 6, 62, 84, 0, 0, Math.PI * 2);
      pen.fill();
      pen.save();
      pen.clip();
      pen.fillStyle = "#1a2a8f";
      pen.beginPath();
      pen.ellipse(-side * 4, 10, 50, 78, 0, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#2f8dff";
      pen.beginPath();
      pen.ellipse(-side * 4, 44, 42, 46, 0, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#8be3ff";
      pen.beginPath();
      pen.ellipse(-side * 4, 66, 26, 20, 0, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#0d1445";
      pen.beginPath();
      pen.ellipse(-side * 4, 6, 20, 32, 0, 0, Math.PI * 2);
      pen.fill();
      pen.restore();
      pen.fillStyle = "#ffffff";
      pen.beginPath();
      pen.ellipse(-20, -30, 17, 23, 0, 0, Math.PI * 2);
      pen.ellipse(20, 40, 9, 11, 0, 0, Math.PI * 2);
      pen.fill();
      pen.strokeStyle = "#3a1030";
      pen.lineCap = "round";
      pen.lineJoin = "round";
      pen.lineWidth = 17;
      pen.beginPath();
      pen.moveTo(-side * 60, -34);
      pen.quadraticCurveTo(-side * 20, -96, side * 40, -74);
      pen.quadraticCurveTo(side * 66, -60, side * 78, -22);
      pen.stroke();
      pen.lineWidth = 11;
      pen.beginPath();
      pen.moveTo(side * 66, -44);
      pen.lineTo(side * 92, -58);
      pen.stroke();
      pen.strokeStyle = HAIR_SHADE;
      pen.lineWidth = 10;
      pen.beginPath();
      pen.moveTo(-side * 42, -140);
      pen.quadraticCurveTo(side * 10, -166, side * 58, -140);
      pen.stroke();
      pen.restore();
    };
    eye(512 - 118, -1);
    eye(512 + 118, 1);
    pen.fillStyle = "#ff9db0";
    for (const x of [512 - 208, 512 + 208]) {
      pen.beginPath();
      pen.ellipse(x, 672, 38, 22, 0, 0, Math.PI * 2);
      pen.fill();
    }
    pen.fillStyle = "#a81745";
    pen.strokeStyle = "#5c1030";
    pen.lineWidth = 8;
    pen.lineJoin = "round";
    pen.beginPath();
    pen.moveTo(512 - 38, 690);
    pen.quadraticCurveTo(512, 706, 512 + 38, 690);
    pen.quadraticCurveTo(512 + 30, 748, 512, 750);
    pen.quadraticCurveTo(512 - 30, 748, 512 - 38, 690);
    pen.closePath();
    pen.fill();
    pen.stroke();
    pen.fillStyle = "#ff7d95";
    pen.beginPath();
    pen.ellipse(512, 738, 17, 9, 0, 0, Math.PI * 2);
    pen.fill();
  });
}

/** The scale figure: twin tails, a sailor dress and one arm up. */
export function makeFigure(paint: Painter): Group {
  const figure = new Group();
  const add = (parent: Group, mesh: ReturnType<Painter["mesh"]>, at: Spot = [0, 0, 0]) => {
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  };

  const base = add(
    figure,
    paint.mesh(
      turned(
        [
          [0, 0],
          [0.36, 0],
          [0.375, 0.015],
          [0.375, 0.05],
          [0.355, 0.07],
          [0, 0.07],
        ],
        64,
      ),
      "#ffffff",
    ),
  );
  base.userData.keep = true;
  add(figure, paint.mesh(new CylinderGeometry(0.315, 0.315, 0.012, 64), SUN), [0, 0.072, 0]);
  const star = paint.mesh(plate(starOutline(5, 0.24, 0.12), 0.012, 0), "#ffffff");
  star.rotation.x = -Math.PI / 2;
  add(figure, star, [0, 0.082, 0]);

  const body = new Group();
  body.position.y = 0.08;
  figure.add(body);

  const leg = (side: number, bend: number) => {
    add(
      body,
      paint.mesh(
        strand(
          [
            [side * 0.075, 0.5, 0],
            [side * 0.082, 0.32, 0.012 + bend],
            [side * 0.088, 0.09, bend * -1.4],
          ],
          (t) => 0.06 - 0.02 * t,
        ),
        SKIN,
      ),
    );
    add(
      body,
      paint.mesh(
        strand(
          [
            [side * 0.0825, 0.315, 0.012 + bend],
            [side * 0.085, 0.21, bend * 0.05],
            [side * 0.088, 0.08, bend * -1.4],
          ],
          (t) => 0.066 - 0.008 * t,
        ),
        NAVY,
      ),
    );
    const band = paint.mesh(new TorusGeometry(0.06, 0.013, 10, 32), "#ffffff");
    band.rotation.x = Math.PI / 2;
    add(body, band, [side * 0.083, 0.31, 0.012 + bend]);
    const shoe = paint.mesh(new SphereGeometry(0.078, 24, 16), "#e8262a", { gloss: 0.97 });
    shoe.scale.set(0.88, 0.72, 1.35);
    add(body, shoe, [side * 0.09, 0.05, 0.03 - bend]);
  };
  leg(-1, 0.02);
  leg(1, -0.03);

  const pleats = 14;
  const skirt = turned(
    [
      [0.135, 0.66],
      [0.17, 0.6],
      [0.24, 0.5],
      [0.315, 0.41],
      [0.3, 0.4],
      [0.1, 0.46],
    ],
    pleats * 6,
  );
  const at = skirt.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const z = at.getZ(i);
    const r = Math.hypot(x, z);
    const fold = Math.abs((((Math.atan2(z, x) / (Math.PI * 2)) * pleats + pleats) % 1) - 0.5) * 2;
    const k = 1 + (fold - 0.5) * 0.2 * Math.max(0, (r - 0.13) / 0.18);
    at.setX(i, x * k);
    at.setZ(i, z * k);
    at.setY(i, at.getY(i) + (fold - 0.5) * 0.02 * (r > 0.28 ? 1 : 0));
  }
  skirt.computeVertexNormals();
  add(body, paint.mesh(skirt, "#2f5bff", { bothSides: true, shade: "#1c37c4" }));
  const hem = new TorusGeometry(0.3, 0.012, 8, pleats * 6);
  const hemAt = hem.getAttribute("position");
  for (let i = 0; i < hemAt.count; i++) {
    const x = hemAt.getX(i);
    const y = hemAt.getY(i);
    const fold = Math.abs((((Math.atan2(-y, x) / (Math.PI * 2)) * pleats + pleats) % 1) - 0.5) * 2;
    const k = 1 + (fold - 0.5) * 0.17;
    hemAt.setX(i, x * k);
    hemAt.setY(i, y * k);
  }
  const hemMesh = paint.mesh(hem, "#ffffff");
  hemMesh.rotation.x = Math.PI / 2;
  add(body, hemMesh, [0, 0.43, 0]);

  add(
    body,
    paint.mesh(
      turned(
        [
          [0, 0.62],
          [0.137, 0.64],
          [0.14, 0.7],
          [0.155, 0.78],
          [0.14, 0.85],
          [0.07, 0.9],
          [0, 0.9],
        ],
        48,
      ),
      CLOTH,
    ),
  );
  const belt = paint.mesh(new TorusGeometry(0.137, 0.018, 10, 48), NAVY);
  belt.rotation.x = Math.PI / 2;
  add(body, belt, [0, 0.655, 0]);

  const collar = paint.mesh(
    turned(
      [
        [0.07, 0.9],
        [0.13, 0.865],
        [0.185, 0.8],
        [0.18, 0.79],
        [0.12, 0.85],
      ],
      48,
    ),
    "#2f5bff",
    { bothSides: true },
  );
  collar.scale.z = 0.95;
  add(body, collar);
  for (const side of [-1, 1]) {
    const wing = paint.mesh(
      strand(
        [
          [0, 0.8, 0.165],
          [side * 0.07, 0.835, 0.19],
          [side * 0.15, 0.81, 0.15],
        ],
        (t) => 0.018 + 0.036 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.72),
        { flat: 0.55 },
      ),
      SUN,
    );
    add(body, wing);
    add(
      body,
      paint.mesh(
        strand(
          [
            [0, 0.8, 0.165],
            [side * 0.035, 0.74, 0.185],
            [side * 0.06, 0.67, 0.18],
          ],
          (t) => 0.016 + 0.018 * t,
          { flat: 0.4 },
        ),
        SUN,
      ),
    );
  }
  add(body, paint.mesh(new SphereGeometry(0.03, 20, 14), "#ff8a00"), [0, 0.8, 0.18]);
  add(body, paint.mesh(new CylinderGeometry(0.05, 0.055, 0.1, 24), SKIN), [0, 0.92, 0]);

  const arm = (points: readonly Spot[], hand: Spot) => {
    add(
      body,
      paint.mesh(
        strand(points.slice(1), (t) => 0.043 - 0.008 * t),
        SKIN,
      ),
    );
    const [a, b] = points;
    if (a && b) {
      const mid: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.01, (a[2] + b[2]) / 2];
      add(
        body,
        paint.mesh(
          strand([a, mid, b], (t) => 0.05 + 0.026 * Math.sin(t * Math.PI * 0.8)),
          CLOTH,
        ),
      );
    }
    add(body, paint.mesh(new SphereGeometry(0.055, 24, 18), SKIN), hand);
  };
  arm(
    [
      [0.12, 0.83, 0],
      [0.24, 0.86, 0.04],
      [0.34, 0.96, 0.08],
      [0.36, 1.08, 0.1],
    ],
    [0.365, 1.13, 0.105],
  );
  arm(
    [
      [-0.12, 0.83, 0],
      [-0.23, 0.76, 0.03],
      [-0.285, 0.67, 0.08],
      [-0.2, 0.61, 0.15],
    ],
    [-0.17, 0.605, 0.165],
  );
  for (const [dx, dy, turn] of [
    [-0.026, 0.075, 0.24],
    [0.026, 0.075, -0.24],
  ] as const) {
    const finger = paint.mesh(
      strand(
        [
          [0, -0.04, 0],
          [0, 0, 0],
          [0, 0.045, 0],
        ],
        (t) => 0.018 * (t > 0.9 ? 0.7 : 1),
      ),
      SKIN,
    );
    finger.rotation.z = turn;
    add(body, finger, [0.365 + dx, 1.13 + dy, 0.115]);
  }

  const head = new Group();
  head.position.set(0, 1.2, 0.02);
  head.rotation.z = -0.07;
  body.add(head);
  const skull = paint.mesh(new SphereGeometry(0.3, 64, 48), SKIN, {
    map: face(),
    shade: "#ffb9a4",
  });
  skull.scale.set(1, 0.94, 0.95);
  add(head, skull);

  const hairLine = paint.mesh(
    new SphereGeometry(0.325, 64, 48, Math.PI * 0.98, Math.PI * 1.04, 0, Math.PI * 0.74),
    HAIR,
    { shade: HAIR_SHADE, bothSides: true, gloss: 2 },
  );
  add(head, hairLine, [0, 0.015, -0.005]);
  const crown = paint.more(
    new SphereGeometry(0.329, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.32),
    hairLine,
  );
  add(head, crown, [0, 0.02, 0]);

  const bang = (from: Spot, over: Spot, tip: Spot, thick: number) =>
    add(
      head,
      paint.mesh(strand([from, over, tip], lock(thick, 0.7), { flat: 0.5 }), HAIR, {
        shade: HAIR_SHADE,
      }),
    );
  bang([-0.02, 0.3, 0.12], [-0.1, 0.2, 0.29], [-0.085, 0.045, 0.305], 0.075);
  bang([0.04, 0.3, 0.12], [0.08, 0.2, 0.295], [0.045, 0.06, 0.315], 0.07);
  bang([0.1, 0.28, 0.1], [0.19, 0.17, 0.26], [0.2, 0.02, 0.27], 0.075);
  bang([-0.1, 0.28, 0.1], [-0.21, 0.17, 0.245], [-0.225, 0.02, 0.25], 0.075);
  bang([0.18, 0.24, 0.05], [0.295, 0.06, 0.16], [0.275, -0.22, 0.2], 0.062);
  bang([-0.18, 0.24, 0.05], [-0.3, 0.06, 0.15], [-0.28, -0.22, 0.19], 0.062);
  bang([0, 0.32, 0], [0.1, 0.45, 0.02], [0.2, 0.4, 0.06], 0.022);

  const tail = (side: number, points: readonly Spot[]) => {
    const group = new Group();
    group.position.set(side * 0.27, 0.19, -0.06);
    group.name = side < 0 ? "tail-left" : "tail-right";
    head.add(group);
    add(
      group,
      paint.mesh(
        strand(
          points,
          (t) =>
            0.128 *
            Math.sin(Math.min(1, t * 1.9 + 0.18) * Math.PI * 0.5) *
            (t < 0.45 ? 1 : Math.cos(((t - 0.45) / 0.55) * Math.PI * 0.5) ** 0.75),
          { flat: 0.72, sides: 24, steps: 56 },
        ),
        HAIR,
        { shade: HAIR_SHADE },
      ),
    );
    const inner = points.map(([x, y, z], i): Spot => [
      x * 1.02 + side * 0.045 * (i / points.length),
      y * 0.84,
      z + 0.07,
    ]);
    add(
      group,
      paint.mesh(
        strand(
          inner,
          (t) =>
            0.07 *
            Math.sin(Math.min(1, t * 2 + 0.12) * Math.PI * 0.5) *
            (t < 0.4 ? 1 : Math.cos(((t - 0.4) / 0.6) * Math.PI * 0.5) ** 0.8),
          { flat: 0.6 },
        ),
        HAIR,
        { shade: HAIR_SHADE },
      ),
    );
    const ring = paint.mesh(new TorusGeometry(0.062, 0.03, 14, 32), NAVY);
    ring.rotation.set(0, side * 1.1, side * 0.4);
    add(group, ring, [side * 0.02, 0.02, 0]);
    const bead = paint.mesh(plate(starOutline(5, 0.085, 0.042), 0.05, 0.012), SUN);
    bead.rotation.y = side * 0.35;
    add(group, bead, [side * 0.03, 0.035, 0.1]);
  };
  tail(-1, [
    [0, 0, 0],
    [-0.16, 0.05, -0.02],
    [-0.27, -0.16, 0],
    [-0.24, -0.46, 0.03],
    [-0.32, -0.74, 0.05],
    [-0.42, -0.86, 0.06],
  ]);
  tail(1, [
    [0, 0, 0],
    [0.16, 0.05, -0.04],
    [0.28, -0.14, -0.05],
    [0.27, -0.42, -0.04],
    [0.22, -0.68, 0],
    [0.32, -0.86, 0.04],
  ]);
  return figure;
}
