import { expect, test } from "bun:test";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { planRankMove } from "./manual-rank";
import type { RankedRow } from "./manual-rank";

type Row = RankedRow & { readonly createdAt: number };

/** The order the lists read in: rank descending with nulls first, then newest first. */
const inOrder = (rows: readonly Row[]): Row[] =>
  rows.toSorted(
    (a, b) =>
      (b.rank ?? Infinity) - (a.rank ?? Infinity) ||
      b.createdAt - a.createdAt ||
      b.id.localeCompare(a.id),
  );
const idsOf = (rows: readonly RankedRow[]) => rows.map(({ id }) => id);

function moved(rows: readonly Row[], move: PositionOrderInput): Row[] {
  const plan = planRankMove(inOrder(rows), move);
  if (plan.kind === "not_found") throw new Error("A row of the move is gone");
  const ranks = new Map(plan.updates.map(({ id, rank }) => [id, rank]));
  return rows.map((row) => ({ ...row, rank: ranks.get(row.id) ?? row.rank }));
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

test("thousands of random moves, with rows added, deleted and restored between them, each give the order asked for", () => {
  const random = seeded(20_261_223);
  const below = (limit: number) => Math.floor(random() * limit);
  let added = 0;
  const newRow = (): Row => ({
    id: `row-${String((added += 1)).padStart(6, "0")}`,
    rank: null,
    createdAt: below(5),
  });
  const wrong: object[] = [];
  let moves = 0;

  for (let list = 0; list < 1500; list += 1) {
    let rows = Array.from({ length: 1 + below(12) }, newRow);
    const deleted: Row[] = [];
    for (let step = 0; step < 12; step += 1) {
      const chance = random();
      if (chance < 0.15) {
        rows.push(newRow());
        continue;
      }
      if (chance < 0.25 && rows.length > 1) {
        deleted.push(...rows.splice(below(rows.length), 1));
        continue;
      }
      const restored = chance < 0.35 ? deleted.pop() : undefined;
      if (restored) {
        rows.push(restored);
        continue;
      }
      const shown = inOrder(rows);
      const movedIds = idsOf(shown.filter(() => random() < 0.25));
      const rest = idsOf(shown).filter((id) => !movedIds.includes(id));
      const anchor = below(rest.length + 1);
      if (movedIds.length === 0) continue;
      const placement = random() < 0.5 ? "before" : "after";
      const anchorId = rest[anchor] ?? null;
      const end = placement === "before" ? 0 : rest.length;
      const place = anchorId === null ? end : anchor + (placement === "after" ? 1 : 0);
      const asked = rest.toSpliced(place, 0, ...movedIds);

      rows = moved(rows, { movedIds, anchorId, placement });
      moves += 1;
      const got = idsOf(inOrder(rows));
      if (got.join(",") !== asked.join(","))
        wrong.push({ shown, movedIds, anchorId, placement, got });
    }
  }

  expect(moves).toBeGreaterThan(9000);
  expect(wrong).toEqual([]);
});

const unplaced = (...ids: readonly string[]): Row[] =>
  ids.map((id, index) => ({ id, rank: null, createdAt: ids.length - index }));

test("rows above every row a move changes stay unplaced, so a row added later still lands on top", () => {
  const rows = moved(unplaced("a", "b", "c", "d"), {
    movedIds: ["d"],
    anchorId: "b",
    placement: "after",
  });

  expect(rows.map(({ id, rank }) => [id, rank])).toEqual([
    ["a", null],
    ["b", null],
    ["c", 1],
    ["d", 2],
  ]);
  expect(idsOf(inOrder([...rows, { id: "new", rank: null, createdAt: 9 }]))).toEqual([
    "new",
    "a",
    "b",
    "d",
    "c",
  ]);
});

test("a short move in a placed list changes only the rows it passes", () => {
  const placed = moved(unplaced("a", "b", "c", "d", "e"), {
    movedIds: ["e"],
    anchorId: null,
    placement: "before",
  });

  const plan = planRankMove(inOrder(placed), {
    movedIds: ["b"],
    anchorId: "c",
    placement: "after",
  });

  expect(plan).toMatchObject({ kind: "moved" });
  expect(plan.kind === "moved" && idsOf(plan.updates).toSorted()).toEqual(["b", "c"]);
});

test.each([
  { movedIds: ["gone"], anchorId: "a" },
  { movedIds: ["a"], anchorId: "gone" },
])("a move of %o answers that a row is gone", ({ movedIds, anchorId }) => {
  expect(
    planRankMove(unplaced("a", "b"), { movedIds: [...movedIds], anchorId, placement: "before" }),
  ).toEqual({
    kind: "not_found",
  });
});

test("a move onto a row that moves too changes nothing", () => {
  expect(
    planRankMove(unplaced("a", "b", "c"), {
      movedIds: ["a", "b"],
      anchorId: "b",
      placement: "after",
    }),
  ).toEqual({ kind: "moved", updates: [] });
});
