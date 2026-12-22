import { COLUMNS, ROWS, inkOf, paint, remainsWithin } from "./ink";
import type { Edges, Plate, Sign } from "./ink";

/** Where a piece of the street stands. Rows and columns are the photo's own. */
export type Stand = {
  readonly edges: Edges;
  readonly place: (
    box: HTMLElement,
    dot: number,
  ) => { readonly left: number; readonly top: number };
};

export type Torch = { readonly x: number; readonly y: number; readonly strength: number };

export type Sheet = {
  readonly measure: () => void;
  readonly draw: (dark: boolean, level: (sign: Sign) => number, torch: Torch) => void;
};

/** The dots stay square only when each one is a whole number of the screen's own pixels. */
function dotSize(width: number): number {
  const ratio = window.devicePixelRatio || 1;
  return Math.max(Math.floor((width / COLUMNS) * ratio), Math.ceil(1.5 * ratio)) / ratio;
}

/** One canvas holding one piece of the street. `torch` is where the pointer is on the screen. */
export function createSheet(canvas: HTMLCanvasElement, plate: Plate, stand: Stand): Sheet {
  const context = canvas.getContext("2d");
  const box = canvas.parentElement;
  const frame = new ImageData(COLUMNS, ROWS);
  const pixels = new Uint32Array(frame.data.buffer);
  const remains = remainsWithin(stand.edges);
  let ink: { readonly dark: boolean; readonly pixels: Uint32Array } | undefined;
  let dot = 1;

  return {
    measure: () => {
      if (!box) return;
      dot = dotSize(box.clientWidth);
      const ratio = window.devicePixelRatio || 1;
      const { left, top } = stand.place(box, dot);
      canvas.style.width = `${COLUMNS * dot}px`;
      canvas.style.height = `${ROWS * dot}px`;
      canvas.style.left = `${Math.round(left * ratio) / ratio}px`;
      canvas.style.top = `${Math.round(top * ratio) / ratio}px`;
    },
    draw: (dark, level, torch) => {
      if (ink?.dark !== dark) ink = { dark, pixels: inkOf(plate, remains, dark) };
      const rect = canvas.getBoundingClientRect();
      paint(pixels, plate, ink.pixels, remains, dark, {
        level,
        torch: {
          x: (torch.x - rect.left) / dot,
          y: (torch.y - rect.top) / dot,
          strength: torch.strength,
        },
      });
      context?.putImageData(frame, 0, 0);
    },
  };
}
