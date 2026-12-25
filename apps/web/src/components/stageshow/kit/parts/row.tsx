import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import "./row.css";

export interface RowProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** On the left: an icon tile, a thumbnail. */
  lead?: ReactNode;
  /** The first line: a name, a title. A `Text` or a `Bar`. */
  title: ReactNode;
  /** The second line: a preview, a description. A `Text` or a `Bar`. */
  subtitle?: ReactNode;
  /** Inset of the row's fill, in px. 12 by default; a dense list takes 8. */
  pad?: number;
}

/**
 * One row of a list. The anatomy is fixed so a list reads as a product and not
 * a wireframe: the lead centered on the two lines, the title 4 to 6px above its
 * subtitle (the air comes from the row's padding, not the gap). Anything
 * passed as children (a toggle, a chevron) trails at the end of that line.
 * A title with no subtitle is a one-line row: the title plus the padding, no
 * second line reserved, so a file or settings list stays slim.
 */
export function Row({
  lead,
  title,
  subtitle,
  pad = 12,
  className,
  style,
  children,
  ...rest
}: RowProps) {
  return (
    <div
      {...rest}
      className={`ss-row${className ? ` ${className}` : ""}`}
      data-lead={lead ? "" : undefined}
      style={{ "--ss-row-pad": `${pad}px`, ...style } as CSSProperties}
    >
      {lead && <span className="ss-row__lead">{lead}</span>}
      <span className="ss-row__body">
        <span className="ss-row__head">
          <span className="ss-row__title">{title}</span>
        </span>
        {subtitle && <span className="ss-row__subtitle">{subtitle}</span>}
      </span>
      {children}
    </div>
  );
}
