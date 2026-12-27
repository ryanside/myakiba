import type { ReactNode } from "react";

export function PageHeader({
  title,
  meta,
  actions,
}: {
  readonly title: ReactNode;
  readonly meta?: ReactNode;
  readonly actions?: ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <div className="flex items-center gap-1.5">
          <h1 className="min-w-0 page-title break-words">{title}</h1>
        </div>
        {meta === undefined ? null : (
          // A count that loads late keeps a usual count's room, or it would push the actions to a new line.
          <p className="min-w-26 text-[1.0625rem] leading-6 text-muted-foreground tabular-nums">
            {meta ?? "\u00A0"}
          </p>
        )}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
