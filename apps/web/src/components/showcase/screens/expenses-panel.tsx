import type { ReactNode } from "react";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { cn } from "@/lib/utils";

export const DATA_LAYER = "will-change-[opacity]";

export const usd = (cents: number): string => formatCurrencyFromMinorUnits(cents, "USD", "en-US");

export function Panel({
  title,
  action = null,
  className,
  panelClassName,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly className?: string;
  readonly panelClassName?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={cn("relative -mx-3 flex flex-col", className)}>
      <header
        className={cn(
          "flex flex-row items-center justify-between gap-2 px-3",
          action ? "py-1" : "py-2",
        )}
      >
        <div className="text-base font-medium">{title}</div>
        {action}
      </header>
      <div className={cn("relative grow overflow-hidden rounded-2xl p-3", panelClassName)}>
        {children}
      </div>
    </div>
  );
}
