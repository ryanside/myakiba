import { expect, test } from "bun:test";
import { bodiesOf } from "../src/components/homepage/showcase/items/unpack";
import type { Body } from "../src/components/homepage/showcase/items/unpack";
import { finished, packed } from "./pack-cast";

const CAST = new URL("../src/components/homepage/showcase/items/cast.bin", import.meta.url);

/** Each part's triangles as text, in an order of their own, since the walk picks its own. */
const trianglesOf = ({ groups, indices, positions, uvs, normals }: Body) =>
  groups.map(({ name, start, count }) => {
    const corners = Array.from(indices.subarray(start, start + count), (corner) =>
      [
        ...positions.subarray(corner * 3, corner * 3 + 3),
        ...uvs.subarray(corner * 2, corner * 2 + 2),
        ...normals.subarray(corner * 3, corner * 3 + 3),
      ]
        .map((value) => (value + 0).toFixed(3))
        .join(" "),
    );
    const triangles = Array.from({ length: count / 3 }, (_, i) => {
      const three = corners.slice(i * 3, i * 3 + 3);
      const first = three.indexOf(three.toSorted()[0] ?? "");
      return [...three.slice(first), ...three.slice(0, first)].join(" | ");
    });
    return { name, triangles: triangles.toSorted() };
  });

/** A bent sheet with a hole, and a loose triangle that belongs to another part. */
const SIDE = 7;
const sheet: Body = (() => {
  const corners = Array.from({ length: SIDE * SIDE }, (_, i) => [i % SIDE, Math.floor(i / SIDE)]);
  const squares = corners.flatMap(([x = 0, y = 0], i) =>
    x === SIDE - 1 || y === SIDE - 1 || (x === 3 && y === 3)
      ? []
      : [i, i + 1, i + SIDE, i + 1, i + SIDE + 1, i + SIDE],
  );
  return {
    positions: Float32Array.from(
      corners.flatMap(([x = 0, y = 0]) => [x / 8, y / 8, ((x * y) % 3) / 8]),
    ),
    normals: Float32Array.from(
      corners.flatMap(([x = 0]) => (x % 2 === 0 ? [0, 0, 1] : [0, -1, 0])),
    ),
    uvs: Float32Array.from(corners.flatMap(([x = 0, y = 0]) => [x / 8, y / 8])),
    indices: Uint16Array.from([...squares, 0, 24, 48]),
    groups: [
      { name: "sheet", start: 0, count: squares.length },
      { name: "loose", start: squares.length, count: 3 },
    ],
  };
})();

test("the page reads back every triangle that was packed", () => {
  const read = bodiesOf(
    packed([sheet, sheet].map((body) => ({ ...body, steps: 6, plain: false }))),
  );

  expect(trianglesOf(finished(read()))).toEqual(trianglesOf(sheet));
  expect(trianglesOf(finished(read()))).toEqual(trianglesOf(sheet));
});

test("the page can read the file it ships", async () => {
  const read = bodiesOf(new Uint8Array(await Bun.file(CAST).arrayBuffer()));
  const items = [read(), read(), read()].map(finished).map(({ groups, indices, positions }) => {
    const heights = positions.filter((_, i) => i % 3 === 1);
    return {
      parts: groups.length,
      triangles: indices.length / 3,
      low: Math.min(...heights).toFixed(2),
      high: Math.max(...heights).toFixed(2),
    };
  });

  expect(items).toEqual([
    { parts: 24, triangles: 11_694, low: "0.00", high: "1.00" },
    { parts: 35, triangles: 8031, low: "0.00", high: "0.94" },
    { parts: 48, triangles: 4919, low: "0.00", high: "1.00" },
  ]);
});
