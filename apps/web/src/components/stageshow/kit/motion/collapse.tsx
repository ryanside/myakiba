import { useLayoutEffect, useRef, useState } from "react";
import type { HTMLAttributes, ReactNode } from "react";
import "./collapse.css";

export function Collapse({
  open,
  solid = false,
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  open: boolean;
  solid?: boolean;
  children: ReactNode;
}) {
  const [moving, setMoving] = useState(false);
  const [tall, setTall] = useState(false);
  const inner = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useLayoutEffect(() => {
    const h = inner.current?.scrollHeight ?? 0;
    if (h) setTall(h > 44);
    if (was.current === open) return;
    was.current = open;
    setMoving(true);
    // No transitionend without a transition (reduced motion): never leave it moving
    const t = setTimeout(() => setMoving(false), 900);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div
      {...rest}
      className={`ss-collapse${className ? ` ${className}` : ""}`}
      data-open={open || undefined}
      data-reveal="clip"
      data-solid={solid || undefined}
      data-moving={moving || undefined}
      data-tall={tall || undefined}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && e.propertyName === "grid-template-rows")
          setMoving(false);
        rest.onTransitionEnd?.(e);
      }}
    >
      <div ref={inner} className="ss-collapse__inner" data-crop>
        {children}
      </div>
    </div>
  );
}
