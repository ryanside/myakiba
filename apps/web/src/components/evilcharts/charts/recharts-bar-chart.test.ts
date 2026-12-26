import { expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { useLoadingData } from "./recharts-bar-chart";

test("loading bars keep their heights until the shimmer leaves the chart, then take new ones", () => {
  const { result, rerender } = renderHook(({ isLoading }) => useLoadingData(isLoading), {
    initialProps: { isLoading: true },
  });
  const first = result.current.loadingData;
  expect(first).toHaveLength(12);

  rerender({ isLoading: true });
  expect(result.current.loadingData).toBe(first);

  act(() => result.current.onShimmerExit());
  const second = result.current.loadingData;
  expect(second).toHaveLength(12);
  expect(second).not.toEqual(first);

  act(() => result.current.onShimmerExit());
  expect(result.current.loadingData).not.toEqual(second);
});

test("a shimmer that leaves after the chart has loaded changes nothing", () => {
  const { result } = renderHook(() => useLoadingData(false));
  const first = result.current.loadingData;

  act(() => result.current.onShimmerExit());

  expect(result.current.loadingData).toBe(first);
});
