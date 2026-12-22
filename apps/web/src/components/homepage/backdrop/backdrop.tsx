import { Suspense, lazy, useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

/** Where a backdrop stands: behind the hero, or behind the closing words. */
export type BackdropPlace = "hero" | "closing";
export type BackdropProps = { readonly place: BackdropPlace };

/** The hero's Add sentence sends this on `window` each time it puts figures away. */
export const ADD_EVENT = "home:add";
export type AddDetail = { readonly figures: readonly string[] };

type Entry = {
  readonly label: string;
  readonly View: ComponentType<BackdropProps>;
  /** The room under the closing words, as a CSS length. */
  readonly closingRoom: string;
};

const BACKDROPS = {
  street: {
    label: "Lights on",
    View: lazy(() => import("./street")),
    closingRoom: "max(55vw, 31rem)",
  },
  crossing: {
    label: "Sunday crossing",
    View: lazy(() => import("./crossing")),
    closingRoom: "max(34vw, 22rem)",
  },
  train: {
    label: "Sobu line",
    View: lazy(() => import("./train")),
    closingRoom: "max(30vw, 25rem)",
  },
  capsules: {
    label: "Gachapon",
    View: lazy(() => import("./capsules")),
    closingRoom: "clamp(22rem, 30vw, 34rem)",
  },
} as const satisfies Record<string, Entry>;

type Name = keyof typeof BACKDROPS;
const NAMES = Object.keys(BACKDROPS) as Name[];
const KEY = "home-backdrop";
const listeners = new Set<() => void>();

const isName = (value: string | null): value is Name => NAMES.some((name) => name === value);

function read(): Name {
  const asked = new URLSearchParams(window.location.search).get("bg");
  if (isName(asked)) return asked;
  const kept = window.localStorage.getItem(KEY);
  return isName(kept) ? kept : "street";
}

let current: Name | undefined;
const snapshot = () => (current ??= read());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function choose(name: Name) {
  current = name;
  window.localStorage.setItem(KEY, name);
  for (const listener of listeners) listener();
}

export function useBackdrop(): Entry {
  return BACKDROPS[useSyncExternalStore(subscribe, snapshot)];
}

export function Backdrop({ place }: BackdropProps) {
  const { View } = useBackdrop();
  return (
    <div
      aria-hidden
      data-backdrop={place}
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <Suspense fallback={null}>
        <View place={place} />
      </Suspense>
    </div>
  );
}

/** Only for choosing between the backdrops. It goes away with the ones not chosen. */
export function BackdropSwitcher() {
  const name = useSyncExternalStore(subscribe, snapshot);
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 gap-0.5 rounded-full bg-background p-1 text-xs whitespace-nowrap shadow-lg ring-1 ring-foreground/10">
      {NAMES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === name}
          onClick={() => choose(option)}
          className={cn(
            "h-8 rounded-full px-3 font-medium",
            option === name ? "bg-primary text-primary-foreground" : "text-muted-foreground",
          )}
        >
          {BACKDROPS[option].label}
        </button>
      ))}
    </div>
  );
}
