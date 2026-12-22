import { Fragment, Suspense } from "react";
import type { ReactNode } from "react";
import { useVariant } from "@/components/homepage/variants";

/** The hero's Add sentence sends this on `window` each time it puts figures away. */
export const ADD_EVENT = "home:add";
export type AddDetail = { readonly figures: readonly string[] };

/** A section's last layer: a scene from edge to edge, behind everything else in it. */
export function Backdrop({ children }: { readonly children: ReactNode }) {
  const effect = useVariant("effect");
  return (
    <div
      aria-hidden
      data-backdrop
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <Suspense fallback={null}>
        <Fragment key={effect}>{children}</Fragment>
      </Suspense>
    </div>
  );
}
