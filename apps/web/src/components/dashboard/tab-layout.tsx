import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Both dashboard tabs lay out through these, so what they share stays put when the tab changes. */
export function DashboardPanels({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    // The three columns are narrow below xl, where a title may take two lines, so all keep two.
    <div className="mt-2 grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] lg:max-xl:[&_[data-slot=frame-panel-header]]:min-h-17">
      {children}
    </div>
  );
}

export function DashboardBoard({
  title,
  isLoading,
  children,
}: {
  readonly title: string;
  readonly isLoading: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    // A page shorter than the window cannot stay scrolled, so a loading board fills the window.
    <section className={cn("flex flex-col gap-3", isLoading && "min-h-svh")}>
      <h2 className="text-[1.0625rem] font-medium tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
