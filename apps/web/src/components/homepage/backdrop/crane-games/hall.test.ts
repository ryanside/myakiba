import { describe, expect, test } from "bun:test";
import { layHall } from "./hall";

describe("the row of crane games", () => {
  test("stands one machine under each tile", () => {
    const tiles = [339, 720, 1101] as const;
    const { machines, scale, playing } = layHall(1440, 1251, tiles);
    const middles = machines.map(({ left, width }) => (left + width / 2) * scale);
    for (const tile of tiles) {
      expect(middles.some((middle) => Math.abs(middle - tile) <= scale)).toBe(true);
    }
    expect(Math.abs((playing.left + playing.width / 2) * scale - 720)).toBeLessThanOrEqual(scale);
  });

  for (const width of [360, 390, 820, 1023]) {
    test(`fills a ${width} wide page whose tiles swipe`, () => {
      const hall = layHall(width, 900);
      const [first] = hall.machines;
      const last = hall.machines.at(-1);
      expect(first?.left).toBeLessThanOrEqual(0);
      expect((last?.left ?? 0) + (last?.width ?? 0)).toBeGreaterThanOrEqual(hall.width);
      expect(hall.sitters).toEqual([]);
    });
  }
});
