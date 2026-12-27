import type { HTMLAttributes, ReactNode } from "react";
import "./window.css";

export interface WindowProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** The address. A string, or any node: roll just the path with `<>site.app/<Roll>{path}</Roll></>`. */
  url?: ReactNode;
  /** App: the window title, centered in a plain title bar. */
  title?: string;
  /** Props for the content column (data-crop, a class), which sits inside the window's own clip. */
  body?: HTMLAttributes<HTMLDivElement> &
    Record<`data-${string}`, string | number | boolean | undefined>;
  children?: ReactNode;
}

const isPx = (v: number | string | undefined): v is number => typeof v === "number";

/** The traffic lights, centered in the 38px bar. */
function Lights() {
  return (
    <span className="ss-window__lights">
      <span className="ss-window__dot" />
      <span className="ss-window__dot" />
      <span className="ss-window__dot" />
    </span>
  );
}

/** Window chrome: a browser (`url`, an address bar) or an app (`title`, a plain title bar). */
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
  /** 1 (faintest) to 5 */
  tone?: 1 | 2 | 3 | 4 | 5;
  r?: number;
}

/** A placeholder: a line of text, a value, an icon slot or a pill. A line
 * (a numeric `w` over three times `h`) gives way in a narrow row as text would;
 * an icon slot, a dot or a percentage width keeps its size. */
export function Bar({ w, h = 6, tone = 3, r = 2, className, style, ...rest }: BarProps) {
  const gives = isPx(w) && w > h * 3;
  return (
    <span
      {...rest}
      className={`ss-bar${className ? ` ${className}` : ""}`}
      data-shrink={gives || undefined}
      style={{ width: w, height: h, borderRadius: r, background: INK[tone - 1], ...style }}
    />
  );
}

/** Text on one line, so a label never breaks by accident. */
export function Text({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...rest} className={`ss-text${className ? ` ${className}` : ""}`} />;
}
