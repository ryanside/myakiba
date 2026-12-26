import { mock } from "bun:test";
import { Result } from "better-result";
import { useEffect, useRef } from "react";

let answer = () => {};

/** Lets the refresh that `ItemRefresh` started finish. */
export const finishRefresh = () => answer();

/** Mocks the extension's refresh and gives a component with an Item Refresh in flight from its mount until `finishRefresh`. Each suite calls this after mocking "@/lib/treaty-client", since a mock another file made can replace this one. */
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
