import { Suspense } from "react";
import type { ReactNode } from "react";

/** Where a scene stands: behind the hero, behind a section, or behind the closing words. */
export type BackdropPlace = "hero" | "section" | "closing";
export type BackdropProps = { readonly place: BackdropPlace };

/** The hero's Add sentence sends this on `window` each time it puts figures away. */
export const ADD_EVENT = "home:add";
export type AddDetail = { readonly figures: readonly string[] };

/** A section's last layer: a scene from edge to edge, behind everything else in it. */
export function Backdrop({ children }: { readonly children: ReactNode }) {
  return (
    <div
      aria-hidden
      data-backdrop
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  );
}
