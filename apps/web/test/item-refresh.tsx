import { mock } from "bun:test";
import { Result } from "better-result";
import { useEffect, useRef } from "react";

let answer = () => {};

export const finishRefresh = () => answer();

export async function mockItemRefresh() {
  const realRefresh = await import("@/data/item-refresh");
  await mock.module("@/data/item-refresh", () => ({
    ...realRefresh,
    refreshItemWithExtension: () =>
      new Promise((resolve) => {
        answer = () =>
          resolve(
            Result.ok({
              saved: "refreshed",
              picture: "absent",
              selections: { moved: 0, cleared: 0 },
            }),
          );
      }),
  }));
  const { refreshItemCommand } = await import("@/data/resources/item");
  const { useResourceMutation } = await import("@/data/client");

  return function ItemRefresh() {
    const { run } = useResourceMutation(refreshItemCommand);
    const start = useRef(run);
    useEffect(() => {
      void start.current(98_777);
    }, []);
    return null;
  };
}
