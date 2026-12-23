import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  TextureLoader,
  Uint16BufferAttribute,
} from "three";
import type { Texture } from "three";
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";
import type { Finish, Painter } from "../toon";
import modelsUrl from "./cast.bin?url";
import sheetUrl from "./cast.webp";

/** The sculpted items, packed as a list of parts and then their corners. */
const contents = z.record(
  z.enum(["figure", "plush", "mecha"]),
  z.object({
    low: z.tuple([z.number(), z.number(), z.number()]),
    size: z.number(),
    corners: z.number(),
    count: z.number(),
    /** Flat faces only: the slants follow from the corners and are not in the file. */
    plain: z.boolean(),
    parts: z.array(z.tuple([z.string(), z.number(), z.number()])),
    at: z.number(),
  }),
);

type Sculpt = { readonly geometry: BufferGeometry; readonly parts: readonly string[] };

export type Cast = {
  readonly figure: Sculpt;
  readonly plush: Sculpt;
  readonly mecha: Sculpt;
  /** Every colour of theirs, on one sheet. */
  readonly sheet: Texture;
};

const CORNER = 65_535;
const evened = (bytes: number) => Math.ceil(bytes / 4) * 4;

function unpack(file: ArrayBuffer, start: number, item: z.infer<typeof contents>["figure"]) {
  const { low, size, corners, count, plain, parts } = item;
  let at = start + item.at;
  const reserve = (bytes: number) => {
    const from = at;
    at += evened(bytes);
    return from;
  };
  const spots = new Uint16Array(file, reserve(corners * 6), corners * 3);
  const places = new Uint16Array(file, reserve(corners * 4), corners * 2);
  const slants = plain ? null : new Int8Array(file, reserve(corners * 3), corners * 3);
  const index = new Uint16Array(file, reserve(count * 2), count);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(
      Array.from(spots, (v, i) => (v / CORNER) * size + (low[i % 3] ?? 0)),
      3,
    ),
  );
  geometry.setAttribute(
    "uv",
    new Float32BufferAttribute(
      Array.from(places, (v) => v / CORNER),
      2,
    ),
  );
  geometry.setIndex(new Uint16BufferAttribute(index, 1));
  for (const [i, [, from, length]] of parts.entries()) geometry.addGroup(from, length, i);
  if (slants === null) {
    const cut = geometry.toNonIndexed();
    cut.computeVertexNormals();
    return { geometry: cut, parts: parts.map(([name]) => name) };
  }
  geometry.setAttribute(
    "normal",
    new Float32BufferAttribute(
      Array.from(slants, (v) => v / 127),
      3,
    ),
  );
  return { geometry, parts: parts.map(([name]) => name) };
}

async function fetchCast(): Promise<Cast> {
  const [response, sheet] = await Promise.all([
    fetch(modelsUrl),
    new TextureLoader().loadAsync(sheetUrl),
  ]);
  const file = await response.arrayBuffer();
  const length = new DataView(file).getUint32(0, true);
  const list = parseJson(
    contents,
    new TextDecoder().decode(new Uint8Array(file, 4, length)),
  ).unwrap();
  sheet.flipY = false;
  sheet.anisotropy = 8;
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
  return {
    figure: unpack(file, 4 + length, list.figure),
    plush: unpack(file, 4 + length, list.plush),
    mecha: unpack(file, 4 + length, list.mecha),
    sheet,
  };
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
  if (/^(face|head|hand|skin)/.test(name))
    return { shade: SHADE.skin, flat: name === "face" || name === "head" };
  if (/^(back|side|fringe|tail|flick|nape)/.test(name)) return { shade: SHADE.hair };
  return { shade: SHADE.cloth, gloss: name.startsWith("shoe") ? 0.985 : undefined };
}

/** Lays the character's portrait, one square of the sheet, over a flat part. */
export function artOf(geometry: BufferGeometry): BufferGeometry {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.875 + uv.getX(i) * 0.125, 0.75 + (1 - uv.getY(i)) * 0.25);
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
