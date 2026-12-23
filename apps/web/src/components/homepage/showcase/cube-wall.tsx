import { useCallback } from "react";
import type { PointerEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { CUBES } from "./cubes";
import type { Arrangement, CubeName } from "./cubes";
import type { ShowcaseWall } from "./wall";
import { useStage } from "./use-stage";

const cubeNamed = (name: string) => CUBES.find((cube) => cube.name === name);

/** The cubes, drawn in 3D. Each one leads to its part of the page. */
export function CubeWall({
  plan,
  focus,
  onFocus,
  hops,
  className,
}: {
  readonly plan: Arrangement;
  readonly focus: CubeName | null;
  readonly onFocus: (name: CubeName | null) => void;
  /** Items to make hop, taken off the list as they do. */
  readonly hops?: { current: CubeName[] };
  readonly className?: string;
}) {
  const navigate = useNavigate();
  const open = useCallback(
    async (canvas: HTMLCanvasElement) => {
      const [{ ShowcaseWall: Wall }] = await Promise.all([
        import("./wall"),
        document.fonts.load('600 58px "Inter Variable"'),
      ]);
      return new Wall(canvas, plan);
    },
    [plan],
  );
  const before = (wall: ShowcaseWall) => {
    wall.look(focus);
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
      className={cn("block size-full", focus !== null && "cursor-pointer", className)}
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
