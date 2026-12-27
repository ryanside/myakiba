import { useEffect, useState } from "react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import "./popover.css";

export type PopoverOrigin =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "center"
  | `${"top" | "bottom" | "center"} ${"left" | "right" | "center"}`
  | `${"left" | "right"} center`;

type Held = { style?: CSSProperties; children: ReactNode; origin: PopoverOrigin };

export function Popover({
  show,
  origin = "top left",
  className,
  style,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { show: boolean; origin?: PopoverOrigin }) {
  const [held, setHeld] = useState<Held | null>(null);
  if (
    show &&
    (held === null || held.style !== style || held.children !== children || held.origin !== origin)
  )
    setHeld({ style, children, origin });
  const [released, setReleased] = useState(false);
  if (show && released) setReleased(false);
  useEffect(() => {
    if (show) return;
    const t = setTimeout(() => setReleased(true), 320);
    return () => clearTimeout(t);
  }, [show]);
  const shown = show || released || !held ? { style, children, origin } : held;
  return (
    <div
      {...rest}
      className={`ss-popover${className ? ` ${className}` : ""}`}
      data-show={show || undefined}
      data-instant={(!show && released) || undefined}
      style={{ ["--ss-popover-origin" as string]: shown.origin, ...shown.style }}
    >
      {shown.children}
    </div>
  );
}
