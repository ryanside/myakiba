import { useRender } from "@base-ui/react/use-render";
import type { ReactElement, ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface KPICardProps {
  readonly title: string;
  readonly value: string | number | undefined;
  readonly subvalueTitle?: string;
  readonly subvalue?: string | number | undefined;
  readonly isLoading?: boolean;
  /** The page that lists what the value counts. */
  readonly opens?: { readonly page: string; readonly link: ReactElement };
}

export function KPICard({
  title,
  value,
  subvalueTitle,
  subvalue,
  isLoading,
  opens,
}: KPICardProps): ReactNode {
  const link = isLoading ? undefined : opens?.link;
  const children = (
    <>
      <p className="eyebrow">{title}</p>
      {isLoading ? (
        <Skeleton className="my-1 h-6 w-24" />
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="animate-data-in display text-2xl leading-8 font-medium text-foreground tabular-nums group-hover/kpi:underline">
            {value}
          </p>
          {subvalueTitle && subvalue !== undefined && (
            <p className="animate-data-in text-[0.8125rem] whitespace-nowrap text-muted-foreground tabular-nums">
              {subvalue} {subvalueTitle}
            </p>
          )}
        </div>
      )}
      {link ? <span className="sr-only">in {opens?.page}</span> : null}
    </>
  );

  return useRender({
    render: link,
    defaultTagName: "div",
    props: {
      className: cn(
        "flex min-w-0 flex-col gap-0.5",
        link &&
          "group/kpi relative rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background",
      ),
      children,
    },
  });
}

export function KPIGroup({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="grid grid-cols-2 gap-x-10 gap-y-5 lg:grid-cols-4">{children}</div>;
}
