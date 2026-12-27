import type { ReactNode, Ref } from "react";
import { MacGrab, MacIbeam, MacPointer, MacPointingHand, MacResizeEW } from "./cursors";
import type { Point } from "./measure";
import "./cursor.css";

export type CursorKind = "pointer" | "ibeam" | "hand" | "grab" | "resize-ew";
export type CursorStyle = "real" | "large";

const GLYPHS = {
  pointer: MacPointer,
  ibeam: MacIbeam,
  hand: MacPointingHand,
  grab: MacGrab,
  "resize-ew": MacResizeEW,
} satisfies Record<CursorKind, () => ReactNode>;

const HOTSPOT = {
  pointer: { x: 7.5, y: 5.25 },
  ibeam: { x: 5, y: 8 },
  hand: { x: 9.75, y: 3.25 },
  grab: { x: 12, y: 12 },
  "resize-ew": { x: 10.5, y: 10.5 },
} satisfies Record<CursorKind, Point>;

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
