import { focusManager } from "@tanstack/react-query";
import { format } from "date-fns";
import { useSyncExternalStore } from "react";

export function readToday(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** What a write that can reach Shipped, Owned or Paid sends, so the server dates it on the collector's day. */
export const onToday = () => ({ query: { today: readToday() } });

function subscribeToDayChange(onChange: () => void): () => void {
  let midnightTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleNextMidnight = () => {
    clearTimeout(midnightTimer);
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    midnightTimer = setTimeout(() => {
      onChange();
      scheduleNextMidnight();
    }, nextMidnight.getTime() - now.getTime());
  };
  scheduleNextMidnight();
  const unsubscribeFocus = focusManager.subscribe(() => {
    scheduleNextMidnight();
    onChange();
  });
  return () => {
    clearTimeout(midnightTimer);
    unsubscribeFocus();
  };
}

export function useToday(): string {
  return useSyncExternalStore(subscribeToDayChange, readToday);
}
