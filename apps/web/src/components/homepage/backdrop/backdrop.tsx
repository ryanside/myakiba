import { Fragment, Suspense } from "react";
import type { ReactNode } from "react";
import { Finish } from "@/components/homepage/effect/finish";
import { cn } from "@/lib/utils";
import { useVariant } from "@/components/homepage/variants";

/** The hero's Add sentence sends this on `window` each time it puts figures away. */
export const ADD_EVENT = "home:add";
export type AddDetail = { readonly figures: readonly string[] };

/** A section's last layer: a scene from edge to edge, behind everything else in it. */
export function Backdrop({
  children,
  holes = false,
}: {
  readonly children: ReactNode;
  /** The page shows between what the scene draws, so the scene finishes its own dots. */
  readonly holes?: boolean;
}) {
  const effect = useVariant("effect");
  return (
    <div
      aria-hidden
      data-backdrop
      className={cn(
        "pointer-events-none isolate absolute inset-0 -z-10 overflow-hidden",
        !holes && "bg-background",
      )}
    >
      <Suspense fallback={null}>
        <Fragment key={effect}>
          {children}
          {holes ? null : <Finish />}
        </Fragment>
      </Suspense>
    </div>
  );
}
