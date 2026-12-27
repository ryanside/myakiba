import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

const SCREEN_WIDTH = 1440;
const SCREEN_HEIGHT = 900;

export function ShowcaseFrame({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setScale(box.clientWidth / SCREEN_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={label}
      className="relative overflow-hidden"
      style={{ aspectRatio: `${SCREEN_WIDTH} / ${SCREEN_HEIGHT}` }}
    >
      <div
        inert
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 origin-top-left overflow-hidden bg-background text-foreground select-none"
        style={{
          width: SCREEN_WIDTH,
          height: SCREEN_HEIGHT,
          transform: `scale(${scale ?? 1})`,
          visibility: scale === null ? "hidden" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
