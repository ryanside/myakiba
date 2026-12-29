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
        <div className="flex flex-col">
          <Skeleton className="my-1 h-6 w-24" />
          {subvalueTitle ? <Skeleton className="my-0.5 h-4 w-14 @min-[16rem]/kpi:hidden" /> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-x-2 @min-[16rem]/kpi:flex-row @min-[16rem]/kpi:flex-wrap @min-[16rem]/kpi:items-baseline">
          <p className="animate-data-in display text-lg/8 font-medium text-foreground tabular-nums group-hover/kpi:underline @min-[9.5rem]/kpi:text-xl/8 @min-[11rem]/kpi:text-2xl/8">
            {value}
          </p>
          {subvalueTitle && subvalue !== undefined && (
            <p className="animate-data-in text-[0.8125rem] leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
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
        "@container/kpi flex min-w-0 flex-col gap-0.5",
        link &&
          "group/kpi relative rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      ),
      children,
    },
  });
}

export function KPIGroup({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-10 lg:grid-cols-4">{children}</div>
  );
}
