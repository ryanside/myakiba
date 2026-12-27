import type { HTMLAttributes, ReactNode } from "react";
import "./window.css";

export interface WindowProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  url?: ReactNode;
  title?: string;
  body?: HTMLAttributes<HTMLDivElement> &
    Record<`data-${string}`, string | number | boolean | undefined>;
  children?: ReactNode;
}

const isPx = (v: number | string | undefined): v is number => typeof v === "number";

function Lights() {
  return (
    <span className="ss-window__lights">
      <span className="ss-window__dot" />
      <span className="ss-window__dot" />
      <span className="ss-window__dot" />
    </span>
  );
}

export function Window({ url, title, body, className, children, ...rest }: WindowProps) {
  return (
    <div {...rest} className={`ss-window${className ? ` ${className}` : ""}`}>
      <div className="ss-window__bar">
        <Lights />
        {url !== undefined && <span className="ss-window__url">{url}</span>}
        {title !== undefined && <span className="ss-window__title">{title}</span>}
        {url === undefined && title === undefined && <span className="ss-window__spacer" />}
      </div>
      <div {...body} className={`ss-window__body${body?.className ? ` ${body.className}` : ""}`}>
        {children}
      </div>
    </div>
  );
}

const SHORTEST_TEXT_LINE_ASPECT = 3;

const INK = [
  "var(--ss-ink-1)",
  "var(--ss-ink-2)",
  "var(--ss-ink-3)",
  "var(--ss-ink-4)",
  "var(--ss-ink-5)",
];

export interface BarProps extends HTMLAttributes<HTMLSpanElement> {
  w: number | string;
  h?: number;
  tone?: 1 | 2 | 3 | 4 | 5;
  r?: number;
}

export function Bar({ w, h = 6, tone = 3, r = 2, className, style, ...rest }: BarProps) {
  const isTextLine = isPx(w) && w > h * SHORTEST_TEXT_LINE_ASPECT;
  return (
    <span
      {...rest}
      className={`ss-bar${className ? ` ${className}` : ""}`}
      data-text-line={isTextLine || undefined}
      style={{ width: w, height: h, borderRadius: r, background: INK[tone - 1], ...style }}
    />
  );
}

export function Text({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...rest} className={`ss-text${className ? ` ${className}` : ""}`} />;
}
