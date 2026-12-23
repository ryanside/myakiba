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
  /** Every colour of theirs, on one sheet. */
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

/** Unpacks an item, and lets the page answer the reader before it and halfway. */
async function calmly(work: Generator<undefined, Body>): Promise<Sculpt> {
  for (;;) {
    await breathe();
    const step = work.next();
    if (step.done === true) return sculptOf(step.value);
  }
}

async function fetchModels(): Promise<Uint8Array> {
  const answer = await fetch(modelsUrl);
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
  return { source, flip: false };
}

/** A network change drops a preload, and the page's own request gets that failure too, once. */
async function again<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch {
    return ask();
  }
}

async function fetchCast(): Promise<Cast> {
  const [file, sheet] = await Promise.all([again(fetchModels), again(fetchSheet)]);
  const read = bodiesOf(file);
  const figure = await calmly(read());
  const plush = await calmly(read());
  return { figure, plush, mecha: await calmly(read()), sheet };
}

let cast: Promise<Cast> | undefined;

/** Fetched once: the wall, the turntable and the shelf share it. */
export function loadCast(): Promise<Cast> {
  cast ??= fetchCast();
  return cast;
}

/** The darker step is the sheet's own colour, seen through one of these. */
const SHADE = {
  skin: "#f3b7ab",
  hair: "#dc8bd0",
  cloth: "#bdb4e6",
} as const;

function finishOf(name: string): Finish {
  if (/^(face|head|hand|skin|ear)/.test(name))
    return { shade: SHADE.skin, flat: name === "face" || name === "head" };
  if (/^(back|side|fringe|tail|nape)/.test(name)) return { shade: SHADE.hair };
  return { shade: SHADE.cloth, gloss: name.startsWith("shoe") ? 0.985 : undefined };
}

/** The character's portrait on the sheet: its left, top and size, each as a share of the sheet's own. */
const PORTRAIT = { left: 1116 / 1312, top: 548 / 824, wide: 192 / 1312, tall: 192 / 824 };

/** Lays the character's portrait over a flat part. */
export function artOf(geometry: Solid): Solid {
  const places = geometry.places.map((place, i) =>
    i % 2 === 0
      ? PORTRAIT.left + place * PORTRAIT.wide
      : PORTRAIT.top + (1 - place) * PORTRAIT.tall,
  );
  return { ...geometry, places };
}

/** Puts a sculpted item together: each part its own number, so a line is drawn where two meet. */
export function sculpted(paint: Painter, sculpt: Sculpt, sheet: Picture): Group {
  const group = new Group();
  const materials = sculpt.parts.map((name) =>
    paint.material("#ffffff", { ...finishOf(name), map: sheet, cut: true, bothSides: true }),
  );
  group.add(new Mesh(sculpt.geometry, ...materials));
  return group;
}
