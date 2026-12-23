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
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";
import type { Finish, Painter } from "../toon";
import modelsUrl from "./cast.bin?url";
import sheetUrl from "./cast.webp";

/** The sculpted items, packed as a list of parts and then their corners. Every row of numbers holds the
    steps from one to the next, so the file deflates to a third. */
const contents = z.record(
  z.enum(["figure", "plush", "mecha"]),
  z.object({
    low: z.tuple([z.number(), z.number(), z.number()]),
    size: z.number(),
    /** The number that stands for the whole size. */
    top: z.number(),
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

const SHEET = 65_535;
const SLANT = 127;

/** Reads rows of steps one after the other. */
class Rows {
  private at: number;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array, at: number) {
    this.bytes = bytes;
    this.at = at;
  }

  /** The low halves of a row's steps stand before their high halves. A step's sign is its last bit. */
  read(count: number, wide: boolean, put: (value: number, i: number) => void): void {
    const low = this.at;
    const high = low + count;
    const turn = wide ? 65_536 : 256;
    let value = 0;
    for (let i = 0; i < count; i++) {
      const coded = (this.bytes[low + i] ?? 0) + (wide ? (this.bytes[high + i] ?? 0) * 256 : 0);
      const step = coded % 2 === 0 ? coded / 2 : -(coded + 1) / 2;
      value = (value + step + turn) % turn;
      put(value, i);
    }
    this.at += wide ? count * 2 : count;
  }
}

function unpack(file: Uint8Array, start: number, item: z.infer<typeof contents>["figure"]) {
  const { low, size, top, corners, count, plain, parts } = item;
  const rows = new Rows(file, start + item.at);
  const geometry = new BufferGeometry();
  const spots = new Float32Array(corners * 3);
  for (const [side, from] of low.entries()) {
    rows.read(corners, true, (value, i) => {
      spots[i * 3 + side] = (value / top) * size + from;
    });
  }
  geometry.setAttribute("position", new BufferAttribute(spots, 3));
  const places = new Float32Array(corners * 2);
  for (const side of [0, 1]) {
    rows.read(corners, true, (value, i) => {
      places[i * 2 + side] = value / SHEET;
    });
  }
  geometry.setAttribute("uv", new BufferAttribute(places, 2));
  const slants = new Float32Array(plain ? 0 : corners * 3);
  if (!plain) {
    for (const side of [0, 1, 2]) {
      rows.read(corners, false, (value, i) => {
        slants[i * 3 + side] = (value > SLANT ? value - 256 : value) / SLANT;
      });
    }
  }
  const index = new Uint16Array(count);
  rows.read(count, true, (value, i) => {
    index[i] = value;
  });
  geometry.setIndex(new BufferAttribute(index, 1));
  for (const [i, [, from, length]] of parts.entries()) geometry.addGroup(from, length, i);
  const names = parts.map(([name]) => name);
  if (plain) {
    const cut = geometry.toNonIndexed();
    cut.computeVertexNormals();
    return { geometry: cut, parts: names };
  }
  geometry.setAttribute("normal", new BufferAttribute(slants, 3));
  return { geometry, parts: names };
}

async function fetchModels(): Promise<Uint8Array> {
  const { body } = await fetch(modelsUrl);
  if (body === null) throw new Error("The models' file is empty");
  // Read as a stream: Chromium cannot make a blob of a file that its preload is still fetching.
  const plain = body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

/** A network change drops a preload, and the page's own request gets that failure too, once. */
async function fetchModelsAgain(): Promise<Uint8Array> {
  try {
    return await fetchModels();
  } catch {
    return fetchModels();
  }
}

async function fetchCast(): Promise<Cast> {
  const [file, sheet] = await Promise.all([
    fetchModelsAgain(),
    new TextureLoader().loadAsync(sheetUrl),
  ]);
  const length = new DataView(file.buffer).getUint32(0, true);
  const list = parseJson(contents, new TextDecoder().decode(file.subarray(4, 4 + length))).unwrap();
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
  if (/^(face|head|hand|skin|ear)/.test(name))
    return { shade: SHADE.skin, flat: name === "face" || name === "head" };
  if (/^(back|side|fringe|tail|nape)/.test(name)) return { shade: SHADE.hair };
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
