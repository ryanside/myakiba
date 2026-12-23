import { useCallback } from "react";
import type { PointerEvent, RefObject } from "react";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { CUBES } from "./cubes";
import type { Arrangement, CubeName } from "./cubes";
import type { ShowcaseWall } from "./wall";
import { fontReady, loadModels, useStage } from "./use-stage";

const cubeNamed = (name: string) => CUBES.find((cube) => cube.name === name);

/** The cubes, drawn in 3D. Each one leads to its part of the page. */
export function CubeWall({
  plan,
  focus,
  onFocus,
  hops,
  leavesFor,
  className,
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  /** Items to make hop, taken off the list as they do. */
  readonly hops?: { current: CubeName[] };
  /** What the wall uncovers: it swings aside as this comes up the window, and is out once it fills it.
      This grows by `--grown`, from 0 to 1, and is done once there is room for all of it in the window. */
  readonly leavesFor?: RefObject<HTMLElement | null>;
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
      const box = uncovered.getBoundingClientRect();
      const top = box.top + window.scrollY;
      const way = Math.max(1, (top - 72) * 1.5);
      const whole = Math.max(way / 3, top + box.height - window.innerHeight);
      wall.leave(window.scrollY / way);
      uncovered.style.setProperty("--grown", Math.min(1, (wall.out * way) / whole).toFixed(3));
    } else wall.leave(0);
    const hop = hops?.current.shift();
    if (hop !== undefined) wall.hop(hop);
  };
  const { canvasRef, stageRef } = useStage(open, before);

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
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  readonly hops?: { current: CubeName[] };
}) {
  return (
    <div className="home-strip">
      <div>
        <CubeWall plan={plan} focus={focus} onFocus={onFocus} {...(hops && { hops })} />
      </div>
    </div>
  );
}
