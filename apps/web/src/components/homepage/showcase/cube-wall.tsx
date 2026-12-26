import { useCallback } from "react";
import type { PointerEvent, RefObject } from "react";
import { useNavigate } from "@tanstack/react-router";
import { cabinetStands } from "@/components/homepage/entrance";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import { CUBES } from "./cubes";
import type { Arrangement, CubeName } from "./cubes";
import type { ShowcaseWall } from "./wall";
import { fontReady, loadModels, useStage } from "./use-stage";

const cubeNamed = (name: string) => CUBES.find((cube) => cube.name === name);

export function CubeWall({
  plan,
  focus,
  onFocus,
  hops,
  leavesFor,
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  readonly hops?: { current: CubeName[] };
  readonly leavesFor?: RefObject<HTMLElement | null>;
}) {
  const navigate = useNavigate();
  const { reduce } = useMotionPreference();
  const open = useCallback(
    async (canvas: HTMLCanvasElement) => {
      const [{ ShowcaseWall: Wall }, cast] = await Promise.all([
        import("./wall"),
        loadModels(),
        fontReady(600),
      ]);
      const wall = await Wall.open(canvas, plan, cast);
      await cabinetStands();
      return wall;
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
      className={cn("pointer-events-auto block size-full", focus !== null && "cursor-pointer")}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") onFocus(under(event));
      }}
      onPointerLeave={() => onFocus(null)}
      onClick={async (event) => {
        const href = cubeNamed(under(event.nativeEvent) ?? "")?.href;
        if (href === undefined) return;
        if (href === "/signup") await navigate({ to: href });
        else
          document.querySelector(href)?.scrollIntoView({ behavior: reduce ? "instant" : "smooth" });
      }}
    />
  );
}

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
