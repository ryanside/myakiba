import type { CSSProperties } from "react";

/** One line of an app's quiet text: a label, a cell or a menu row in a demo. */
export function Words({
  children,
  size = 12,
  ink,
  strong,
  className,
}: {
  readonly children: string | number;
  readonly size?: number;
  /** In the text color; muted without it. */
  readonly ink?: boolean;
  readonly strong?: boolean;
  readonly className?: string;
}) {
  const style: CSSProperties = {
    minWidth: 0,
    overflow: "hidden",
    color: ink ? "var(--foreground)" : "var(--muted-foreground)",
    fontSize: size,
    fontWeight: strong ? 500 : undefined,
    lineHeight: `${size + 4}px`,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };
  return (
    <span className={className} style={style}>
      {children}
    </span>
  );
}
