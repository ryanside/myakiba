import type { CSSProperties, ReactNode } from "react";
import "./menu.css";

/** A menu: rows for a Popover. `targets` names each item for the cursor; an item highlights while the cursor is over it, as a real menu does. */
export function Menu({
  items,
  targets,
  className,
  style,
  ...rest
}: {
  items: ReactNode[];
  targets?: (string | undefined)[];
  className?: string;
  style?: CSSProperties;
} & Record<`data-${string}`, string | number | boolean | undefined>) {
  return (
    <div
      {...rest}
      className={`ss-menu${className ? ` ${className}` : ""}`}
      style={style}
      role="menu"
    >
      {items.map((item, i) => (
        <div key={i} className="ss-menu__item" data-target={targets?.[i]} role="menuitem">
          {item}
        </div>
      ))}
    </div>
  );
}
