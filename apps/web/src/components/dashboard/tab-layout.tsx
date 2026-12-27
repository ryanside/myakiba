import type { ReactNode } from "react";

/** Both dashboard tabs lay out through these, so what they share stays put when the tab changes. */
export function DashboardPanels({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="mt-2 grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)]">
      {children}
    </div>
  );
}

export function DashboardBoard({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[1.0625rem] font-medium tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
