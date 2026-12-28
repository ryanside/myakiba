import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

// Back panel geometry follows React Bits' Folder (flap mode, left tab) in a 200 x 160 box.
const BACK_WIDTH = 200;
const BACK_HEIGHT = 160;
const CORNER = 13;
const SHOULDER = 10;
const SHOULDER_BEND = SHOULDER * 0.6;
const TAB_HEIGHT = 15;
const TAB_FOOT_LEFT = 16;
const TAB_TOP_LEFT = TAB_FOOT_LEFT + SHOULDER;
const TAB_TOP_RIGHT = 80;
const TAB_FOOT_RIGHT = TAB_TOP_RIGHT + SHOULDER;

const BACK_WITH_TAB = [
  `M 0 ${TAB_HEIGHT + CORNER}`,
  `Q 0 ${TAB_HEIGHT} ${CORNER} ${TAB_HEIGHT}`,
  `L ${TAB_FOOT_LEFT} ${TAB_HEIGHT}`,
  `C ${TAB_FOOT_LEFT + SHOULDER_BEND} ${TAB_HEIGHT} ${TAB_TOP_LEFT - SHOULDER_BEND} 0 ${TAB_TOP_LEFT} 0`,
  `L ${TAB_TOP_RIGHT} 0`,
  `C ${TAB_TOP_RIGHT + SHOULDER_BEND} 0 ${TAB_FOOT_RIGHT - SHOULDER_BEND} ${TAB_HEIGHT} ${TAB_FOOT_RIGHT} ${TAB_HEIGHT}`,
  `L ${BACK_WIDTH - CORNER} ${TAB_HEIGHT}`,
  `Q ${BACK_WIDTH} ${TAB_HEIGHT} ${BACK_WIDTH} ${TAB_HEIGHT + CORNER}`,
  `L ${BACK_WIDTH} ${BACK_HEIGHT - CORNER}`,
  `Q ${BACK_WIDTH} ${BACK_HEIGHT} ${BACK_WIDTH - CORNER} ${BACK_HEIGHT}`,
  `L ${CORNER} ${BACK_HEIGHT}`,
  `Q 0 ${BACK_HEIGHT} 0 ${BACK_HEIGHT - CORNER}`,
  "Z",
].join(" ");

type PaperSlot = {
  readonly xCqw: number;
  readonly yCqw: number;
  readonly degrees: number;
  readonly extraLiftCqw: number;
  readonly z: number;
};

const PAPER_SLOTS = [
  [{ xCqw: 0, yCqw: 0, degrees: -2, extraLiftCqw: 4, z: 1 }],
  [
    { xCqw: -12, yCqw: 3, degrees: -7, extraLiftCqw: 1, z: 1 },
    { xCqw: 12, yCqw: 1, degrees: 6, extraLiftCqw: 3, z: 2 },
  ],
  [
    { xCqw: -20, yCqw: 5, degrees: -10, extraLiftCqw: 0, z: 1 },
    { xCqw: 20, yCqw: 4, degrees: 9, extraLiftCqw: 0, z: 2 },
    { xCqw: 0, yCqw: 0, degrees: 1, extraLiftCqw: 5, z: 3 },
  ],
  [
    { xCqw: -24, yCqw: 7, degrees: -12, extraLiftCqw: 0, z: 1 },
    { xCqw: 24, yCqw: 6, degrees: 11, extraLiftCqw: 0, z: 2 },
    { xCqw: -8, yCqw: 2, degrees: -4, extraLiftCqw: 4, z: 3 },
    { xCqw: 9, yCqw: 0, degrees: 4, extraLiftCqw: 5, z: 4 },
  ],
] as const satisfies readonly (readonly PaperSlot[])[];

const BLANK_SLOTS = [
  { xCqw: -8, yCqw: 4, degrees: -6, extraLiftCqw: 2, z: 1 },
  { xCqw: 7, yCqw: 0, degrees: 4, extraLiftCqw: 4, z: 2 },
] as const satisfies readonly PaperSlot[];

function paperStyle(slot: PaperSlot, index: number): CSSProperties {
  return {
    "--x": slot.xCqw,
    "--y": slot.yCqw,
    "--r": slot.degrees,
    "--extra-lift": slot.extraLiftCqw,
    "--delay": `${index * 34}ms`,
    zIndex: slot.z,
  } as CSSProperties;
}

function Papers({ images }: { readonly images: readonly string[] }): React.JSX.Element {
  const papers = images.slice(0, 4);
  const slots = PAPER_SLOTS[papers.length - 1];

  if (!slots) {
    return (
      <>
        {BLANK_SLOTS.map((slot, index) => (
          <span
            key={index}
            className="folder-paper folder-paper-blank"
            style={paperStyle(slot, index)}
          >
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        ))}
      </>
    );
  }

  return (
    <>
      {papers.map((image, index) => (
        <span
          key={image}
          className="folder-paper"
          style={paperStyle(slots[index] ?? slots[0], index)}
        >
          <img src={image} alt="" loading="lazy" decoding="async" draggable={false} />
        </span>
      ))}
    </>
  );
}

export function Folder({
  images,
  enter = false,
  compact = false,
  className,
  children,
}: {
  readonly images: readonly string[];
  readonly enter?: boolean;
  readonly compact?: boolean;
  readonly className?: string;
  readonly children?: ReactNode;
}): React.JSX.Element {
  return (
    <div
      data-slot="folder"
      data-enter={enter ? "" : undefined}
      data-compact={compact ? "" : undefined}
      className={cn("folder", className)}
    >
      <svg
        aria-hidden="true"
        className="folder-back"
        viewBox={`0 0 ${BACK_WIDTH} ${BACK_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <path d={BACK_WITH_TAB} />
      </svg>
      <span aria-hidden="true" className="folder-papers">
        <Papers images={images} />
      </span>
      <div className="folder-front">
        {children ? <div className="folder-content">{children}</div> : null}
      </div>
    </div>
  );
}

export function FolderLabel({
  title,
  description,
}: {
  readonly title: string;
  readonly description?: string | null;
}): React.JSX.Element {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="line-clamp-2 text-sm leading-snug font-medium text-pretty [overflow-wrap:anywhere]">
        {title}
      </span>
      {description ? (
        <span className="folder-description line-clamp-2 text-xs leading-4 text-pretty text-muted-foreground">
          {description}
        </span>
      ) : null}
    </span>
  );
}
