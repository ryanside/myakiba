import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  TextureLoader,
} from "three";
import type { Texture } from "three";
import type { Finish, Painter } from "../toon";
import modelsUrl from "./cast.bin?url";
import sheetUrl from "./cast.avif";
import { bodiesOf } from "./unpack";
import type { Body } from "./unpack";

type Sculpt = { readonly geometry: BufferGeometry; readonly parts: readonly string[] };

export type Cast = {
  readonly figure: Sculpt;
  readonly plush: Sculpt;
  readonly mecha: Sculpt;
  /** Every colour of theirs, on one sheet. */
  readonly sheet: Texture;
};

function sculptOf({ positions, normals, uvs, indices, groups }: Body): Sculpt {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  for (const [i, { start, count }] of groups.entries()) geometry.addGroup(start, count, i);
  return { geometry, parts: groups.map(({ name }) => name) };
}

async function fetchModels(): Promise<Uint8Array> {
  const answer = await fetch(modelsUrl);
  return new Uint8Array(await answer.arrayBuffer());
}

/** A network change drops a preload, and the page's own request gets that failure too, once. */
async function fetchModelsAgain(): Promise<Uint8Array> {
  try {
    return await fetchModels();
  } catch {
    return fetchModels();
  }
}

/** Lets the page answer the reader. */
const breath = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/** Unpacks an item, and lets the page answer the reader before it and halfway. */
async function calmly(work: Generator<undefined, Body>): Promise<Sculpt> {
  for (;;) {
    await breath();
    const step = work.next();
    if (step.done === true) return sculptOf(step.value);
  }
}

async function fetchCast(): Promise<Cast> {
  const [file, sheet] = await Promise.all([
    fetchModelsAgain(),
    new TextureLoader().loadAsync(sheetUrl),
  ]);
  sheet.flipY = false;
  sheet.anisotropy = 8;
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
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
export function artOf(geometry: BufferGeometry): BufferGeometry {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      PORTRAIT.left + uv.getX(i) * PORTRAIT.wide,
      PORTRAIT.top + (1 - uv.getY(i)) * PORTRAIT.tall,
    );
  return geometry;
}

/** Puts a sculpted item together: each part its own number, so a line is drawn where two meet. */
export function sculpted(paint: Painter, sculpt: Sculpt, sheet: Texture): Group {
  const group = new Group();
  const materials = sculpt.parts.map((name) =>
    paint.material("#ffffff", { ...finishOf(name), map: sheet, cut: true, bothSides: true }),
  );
  group.add(new Mesh(sculpt.geometry, materials));
  return group;
}
