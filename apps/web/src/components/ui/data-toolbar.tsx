import type { ReactNode } from "react";

export const TOOLBAR_LABEL_CLASS = "@max-[58rem]/toolbar:sr-only";

export const TOOLBAR_SEARCH_CLASS =
  "@min-[37.5rem]/toolbar:w-40 @min-[37.5rem]/toolbar:grow @min-[37.5rem]/toolbar:max-w-64";

export function DataToolbar({
  query,
  columns,
  view,
  add,
  chips,
}: {
  readonly query: ReactNode;
  readonly columns: ReactNode;
  readonly view: ReactNode;
  readonly add: ReactNode;
  readonly chips: ReactNode;
}): React.JSX.Element {
  return (
    <div className="@container/toolbar flex w-full flex-wrap items-center gap-2">
      <div className="contents @min-[37.5rem]/toolbar:flex @min-[37.5rem]/toolbar:flex-auto @min-[37.5rem]/toolbar:items-center @min-[37.5rem]/toolbar:gap-2">
        <div className="flex min-w-0 items-center gap-2 @max-[37.5rem]/toolbar:basis-full @min-[37.5rem]/toolbar:contents">
          {query}
        </div>
        {columns}
      </div>
      <div className="ml-auto flex items-center gap-2">
        {view}
        {add}
      </div>
      {chips}
    </div>
  );
}
