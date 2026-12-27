import type { ReactNode, Ref } from "react";
import { MacGrab, MacIbeam, MacPointer, MacPointingHand, MacResizeEW } from "./cursors";
import type { Point } from "./measure";
import "./cursor.css";

// The cursor a stage draws: the glyph for each kind, where its hotspot sits,
// and the two styles.

/** pointer: the arrow. hand: the pointing hand, for links and buttons. grab: the
 * closed hand while something is held. resize-ew: over an edge that drags. */
export type CursorKind = "pointer" | "ibeam" | "hand" | "grab" | "resize-ew";
/** real: the macOS pointer. large: the same, 1.5x, for a demo that runs small. */
export type CursorStyle = "real" | "large";

const GLYPHS = {
  pointer: MacPointer,
  ibeam: MacIbeam,
  hand: MacPointingHand,
  grab: MacGrab,
  "resize-ew": MacResizeEW,
} satisfies Record<CursorKind, () => ReactNode>;

// Where each glyph's hotspot sits inside its box, so the point is the click.
const HOTSPOT = {
  pointer: { x: 7.5, y: 5.25 },
  ibeam: { x: 5, y: 8 },
  hand: { x: 9.75, y: 3.25 },
  grab: { x: 12, y: 12 },
  "resize-ew": { x: 10.5, y: 10.5 },
} satisfies Record<CursorKind, Point>;

/** The cursor element. The stage moves it (a transform on cursorRef) and marks it pressed or idle. */
export function Cursor({
  cursorRef,
  style = "real",
  kind,
}: {
  cursorRef: Ref<HTMLDivElement>;
  style?: CursorStyle;
  kind: CursorKind;
}) {
  return (
    <div ref={cursorRef} className="ss-cursor" data-style={style} data-kind={kind} aria-hidden>
      <div className="ss-cursor__press">
        {(Object.keys(GLYPHS) as CursorKind[]).map((k) => {
          const Glyph = GLYPHS[k];
          const hot = HOTSPOT[k];
          return (
            <div
              key={k}
              className="ss-cursor__glyph"
              data-glyph={k}
              data-active={k === kind}
              style={{
                marginLeft: -hot.x,
                marginTop: -hot.y,
                transformOrigin: `${hot.x}px ${hot.y}px`,
              }}
            >
              <Glyph />
            </div>
          );
        })}
      </div>
    </div>
  );
}
