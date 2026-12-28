import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import "./row.css";

export interface RowProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  lead?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  pad?: number;
}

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
