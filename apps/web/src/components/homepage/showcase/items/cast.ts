import { reportDefect } from "@/lib/as-panic";
import { pause } from "@/lib/pause";
import { drawn } from "../geometry";
import { breathe } from "../gl/breathe";
import type { Picture } from "../gl/renderer";
import type { Solid } from "../gl/solids";
import { Group } from "../gl/group";
import { Mesh } from "../gl/mesh";
import type { Finish, Painter } from "../toon";
import modelsUrl from "./cast.bin?url";
import sheetUrl from "./cast.avif";
import { bodiesOf } from "./unpack";
import type { Body } from "./unpack";

type Sculpt = { readonly geometry: Solid; readonly parts: readonly string[] };

export type Cast = {
  readonly figure: Sculpt;
  readonly plush: Sculpt;
  readonly mecha: Sculpt;
  readonly sheet: Picture;
};

function sculptOf({ positions, normals, uvs, indices, groups }: Body): Sculpt {
  return {
    geometry: {
      spots: positions,
      slants: normals,
      places: uvs,
      corners: indices,
      runs: groups.map(({ start, count }) => [start, count] as const),
    },
    parts: groups.map(({ name }) => name),
  };
}

async function calmly(work: Generator<undefined, Body>): Promise<Sculpt> {
  for (;;) {
    await breathe();
    const step = work.next();
    if (step.done === true) return sculptOf(step.value);
  }
}

async function fetchModels(): Promise<Uint8Array> {
  const answer = await fetch(modelsUrl);
  if (!answer.ok) throw new Error(`${modelsUrl} answered ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

async function fetchSheet(): Promise<Picture> {
  const answer = await fetch(sheetUrl, { priority: "low" });
  // From the file's bytes the browser reads the colours beside the page's work, not in the first picture.
  const source = await createImageBitmap(
    new Blob([await answer.arrayBuffer()], { type: "image/avif" }),
    {
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    },
  );
  return { source: () => source, flip: false };
}

const FIRST_WAIT_MS = 250;
const PATIENCE_MS = 4000;

async function askAgain<T>(ask: () => Promise<T>): Promise<T> {
  const asked = performance.now();
  for (let wait = FIRST_WAIT_MS; ; wait *= 2) {
    try {
      return await ask();
    } catch (error) {
      const late = performance.now() - asked > PATIENCE_MS;
      if (wait >= PATIENCE_MS || (late && wait > FIRST_WAIT_MS)) throw error;
    }
    await pause(wait);
  }
}

const NOBODY: Sculpt = {
  geometry: {
    spots: new Float32Array(),
    slants: new Float32Array(),
    places: new Float32Array(),
    corners: new Uint16Array(),
    runs: [],
  },
  parts: [],
};

let cast: Promise<Cast> | undefined;

async function fetchCast(): Promise<Cast> {
  try {
    const [file, sheet] = await Promise.all([askAgain(fetchModels), askAgain(fetchSheet)]);
    const read = bodiesOf(file);
    const figure = await calmly(read());
    const plush = await calmly(read());
    return { figure, plush, mecha: await calmly(read()), sheet };
  } catch (error) {
    // This canvas shows its other items, and the next one to open asks for the figures again.
    cast = undefined;
    reportDefect(error);
    return { figure: NOBODY, plush: NOBODY, mecha: NOBODY, sheet: drawn(1, 1, () => {}) };
  }
}

export function loadCast(): Promise<Cast> {
  cast ??= fetchCast();
  return cast;
}

const SKIN = "#f3b7ab";
const FIGURE: ReadonlyMap<string, Finish> = new Map([
  ["face", { shade: SKIN, flat: true }],
  ["skin", { shade: SKIN }],
  ["print", { shade: "#d8b0d8", flat: true }],
  ["hair", { shade: "#b98ac0" }],
  ["yellow", { shade: "#f2a070" }],
  ["pink", { shade: "#d79be0" }],
  ["navy", { shade: "#9a92d8" }],
  ["white", { shade: "#c3cbf0" }],
]);

function finishOf(name: string): Finish {
  const finish = FIGURE.get(name);
  if (finish) return finish;
  if (/^(head|hand|ear)/.test(name)) return { shade: SKIN, flat: name === "head" };
  if (/^(back|fringe)/.test(name)) return { shade: "#dc8bd0" };
  return { shade: "#bdb4e6" };
}

const PORTRAIT = { left: 0, top: 514 / 888, wide: 192 / 800, tall: 192 / 888 };

export function artOf(geometry: Solid): Solid {
  const places = geometry.places.map((place, i) =>
    i % 2 === 0
      ? PORTRAIT.left + place * PORTRAIT.wide
      : PORTRAIT.top + (1 - place) * PORTRAIT.tall,
  );
  return { ...geometry, places };
}

export function sculpted(paint: Painter, sculpt: Sculpt, sheet: Picture): Group {
  const group = new Group();
  const materials = sculpt.parts.map((name) =>
    paint.material("#ffffff", { ...finishOf(name), map: sheet, cut: true, bothSides: true }),
  );
  group.add(new Mesh(sculpt.geometry, ...materials));
  return group;
}
