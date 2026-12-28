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

type View = { style?: CSSProperties; children: ReactNode; origin: PopoverOrigin };

const FADED_OUT_AFTER_MS = 320;

export function Popover({
  show,
  origin = "top left",
  className,
  style,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { show: boolean; origin?: PopoverOrigin }) {
  const [lastOpen, setLastOpen] = useState<View | null>(null);
  if (
    show &&
    (lastOpen === null ||
      lastOpen.style !== style ||
      lastOpen.children !== children ||
      lastOpen.origin !== origin)
  )
    setLastOpen({ style, children, origin });
  const [fadedOut, setFadedOut] = useState(false);
  if (show && fadedOut) setFadedOut(false);
  useEffect(() => {
    if (show) return;
    const t = setTimeout(() => setFadedOut(true), FADED_OUT_AFTER_MS);
    return () => clearTimeout(t);
  }, [show]);
  const shown = show || fadedOut || !lastOpen ? { style, children, origin } : lastOpen;
  return (
    <div
      {...rest}
      className={`ss-popover${className ? ` ${className}` : ""}`}
      data-show={show || undefined}
      data-instant={(!show && fadedOut) || undefined}
      style={{ ["--ss-popover-origin" as string]: shown.origin, ...shown.style }}
    >
      {shown.children}
    </div>
  );
}
