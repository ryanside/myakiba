// Import this after mocking "@/lib/treaty-client": it loads the app's data layer.
import { mock } from "bun:test";
import { Result } from "better-result";
import { useEffect, useRef } from "react";

let answer = () => {};

/** Lets the refresh that `ItemRefresh` started finish. */
export const finishRefresh = () => answer();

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

/** An Item Refresh in flight from the moment this mounts, until the test finishes it. */
export function ItemRefresh() {
  const { run } = useResourceMutation(refreshItemCommand);
  const start = useRef(run);
  useEffect(() => {
    void start.current(98_777);
  }, []);
  return null;
}
