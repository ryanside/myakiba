import type { CSSProperties } from "react";
import { CUBES, WALL } from "@/components/homepage/showcase/cubes";
import "./cabinet.css";
import "./entrance.css";

const PLACES = CUBES.map((cube) => {
  const [col, row] = WALL.places[cube.name] ?? [0, 0];
  return { name: cube.name, col, row, wide: cube.wide, tall: cube.tall };
});

/** The empty shelf, standing exactly where the 3D one will, so the page can show it from its first paint. */
export function Cabinet() {
  return (
    <div aria-hidden className="home-cabinet">
      <div className="home-cabinet-stand">
        <div className="home-cabinet-body">
          <div className="home-cabinet-side" />
          <div className="home-cabinet-front">
            {PLACES.map(({ name, col, row, wide, tall }) => (
              <div
                key={name}
                className="home-cabinet-cube"
                style={
                  { "--col": col, "--row": row, "--wide": wide, "--tall": tall } as CSSProperties
                }
              />
            ))}
          </div>
          <svg className="home-cabinet-lines" viewBox="0 0 3.44 5.66">
            <path pathLength={1} d="M0 0V5.66" />
            {PLACES.map(({ name, col, row, wide, tall }) => (
              <rect
                key={name}
                pathLength={1}
                x={0.11 + col * 1.11}
                y={0.11 + row * 1.11}
                width={wide * 1.11 - 0.11}
                height={tall * 1.11 - 0.11}
                rx={0.07}
                style={{ "--col": col, "--row": row } as CSSProperties}
              />
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
}
