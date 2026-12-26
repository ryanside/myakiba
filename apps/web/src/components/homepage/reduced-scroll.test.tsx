import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { BoothRow } from "./booth-row";
import { CubeWall } from "./showcase/cube-wall";
import { SHELF } from "./showcase/cubes";
import * as stage from "./showcase/use-stage";

const scrolled = mock((_options?: boolean | ScrollIntoViewOptions) => {});
beforeEach(() => {
  spyOn(Element.prototype, "scrollIntoView").mockImplementation(scrolled);
});
afterEach(() => {
  cleanup();
  mock.restore();
  scrolled.mockClear();
  document.body.replaceChildren();
});

const MOTION = [
  ["slides", "false", "smooth"],
  ["jumps when motion is reduced", "true", "instant"],
] as const;

test.each(MOTION)("a dot under a demo row %s", (_, reduce, behavior) => {
  localStorage.setItem("appearance:reduceMotion", reduce);
  const items = [
    { cube: "Collection", demo: "layouts", title: "Layouts" },
    { cube: "Collection", demo: "score", title: "Score" },
  ] as const;
  render(<BoothRow items={items} />);
  fireEvent.click(screen.getByRole("button", { name: "Show “Score”" }));
  expect(scrolled.mock.calls).toMatchObject([[{ behavior }]]);
});

test.each(MOTION)("a cube on the shelf %s to its section", async (_, reduce, behavior) => {
  localStorage.setItem("appearance:reduceMotion", reduce);
  document.body.innerHTML = '<section id="collection"></section>';
  // happy-dom draws no WebGL, so the wall says which cube is under the pointer.
  spyOn(stage, "useStage").mockImplementation(
    () =>
      ({
        canvasRef: { current: document.createElement("canvas") },
        stageRef: { current: { cubeAt: () => "Collection" } },
      }) as never,
  );
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <CubeWall plan={SHELF} focus={null} onFocus={() => {}} />,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const { container } = render(<RouterProvider router={router} />);
  const canvas = container.querySelector("canvas");
  if (!canvas) throw new Error("The shelf has no canvas");
  fireEvent.click(canvas);
  expect(scrolled.mock.calls).toMatchObject([[{ behavior }]]);
});
