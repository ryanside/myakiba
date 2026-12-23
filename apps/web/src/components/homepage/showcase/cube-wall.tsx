import { useCallback, useImperativeHandle } from "react";
import type { PointerEvent, RefObject } from "react";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { CUBES } from "./cubes";
import type { Arrangement, CubeName } from "./cubes";
import type { ShowcaseWall } from "./wall";
import { fontReady, loadModels, useStage } from "./use-stage";

const cubeNamed = (name: string) => CUBES.find((cube) => cube.name === name);

/** Where a cube stands in the window, once the cubes are drawn. */
export type Spot = (name: CubeName) => { readonly x: number; readonly y: number } | null;

/** The cubes, drawn in 3D. Each one leads to its part of the page. */
export function CubeWall({
  plan,
  focus,
  onFocus,
  hops,
  leavesFor,
  spotRef,
  className,
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  /** Items to make hop, taken off the list as they do. */
  readonly hops?: { current: CubeName[] };
  /** What the wall uncovers: it swings aside as this comes up the window, and is out once it fills it. */
  readonly leavesFor?: RefObject<HTMLElement | null>;
  readonly spotRef?: RefObject<Spot | null>;
  readonly className?: string;
}) {
  const navigate = useNavigate();
  const open = useCallback(
    async (canvas: HTMLCanvasElement) => {
      const [{ ShowcaseWall: Wall }, cast] = await Promise.all([
        import("./wall"),
        loadModels(),
        fontReady(600),
      ]);
      return new Wall(canvas, plan, cast);
    },
    [plan],
  );
  const before = (wall: ShowcaseWall) => {
    wall.look(focus);
    const uncovered = leavesFor?.current;
    if (uncovered && window.innerWidth >= 1024) {
      const top = uncovered.getBoundingClientRect().top;
      wall.leave(window.scrollY / Math.max(1, (top + window.scrollY - 72) * 1.5));
    } else wall.leave(0);
    const hop = hops?.current.shift();
    if (hop !== undefined) wall.hop(hop);
  };
  const { canvasRef, stageRef } = useStage(open, before);

  useImperativeHandle(
    spotRef,
    () => (name) => {
      const box = canvasRef.current?.getBoundingClientRect();
      const at = stageRef.current?.spot(name);
      return box && at
        ? { x: box.left + at[0] * box.width, y: box.top + at[1] * box.height }
        : null;
    },
    [canvasRef, stageRef],
  );

  const under = (event: PointerEvent<HTMLCanvasElement> | MouseEvent): CubeName | null => {
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box) return null;
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    return stageRef.current?.cubeAt(x, y) ?? null;
  };

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn(
        "pointer-events-auto block size-full",
        focus !== null && "cursor-pointer",
        className,
      )}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") onFocus(under(event));
      }}
      onPointerLeave={() => onFocus(null)}
      onClick={async (event) => {
        const href = cubeNamed(under(event.nativeEvent) ?? "")?.href;
        if (href === undefined) return;
        if (href === "/signup") await navigate({ to: href });
        else document.querySelector(href)?.scrollIntoView({ behavior: "smooth" });
      }}
    />
  );
}

/** On a small screen the cubes stand in one long strip, which slides sideways under a finger. */
export function CubeStrip({
  plan,
  focus,
  onFocus,
  hops,
  spotRef,
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  readonly hops?: { current: CubeName[] };
  readonly spotRef?: RefObject<Spot | null>;
}) {
  return (
    <div className="home-strip">
      <div>
        <CubeWall
          plan={plan}
          focus={focus}
          onFocus={onFocus}
          {...(hops && { hops })}
          {...(spotRef && { spotRef })}
        />
      </div>
    </div>
  );
}
