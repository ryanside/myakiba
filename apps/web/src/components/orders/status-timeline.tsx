import type { ReactNode } from "react";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import {
  Timeline,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from "@/components/reui/timeline";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const STATUS_STEPS = [
  { status: "Ordered", field: "orderDate", label: "Order Date" },
  { status: "Shipped", field: "shippingDate", label: "Shipping Date" },
  { status: "Owned", field: "collectionDate", label: "Collection Date" },
] as const satisfies readonly { status: OrderStatus; field: string; label: string }[];

type StepField = (typeof STATUS_STEPS)[number]["field"];

type StepDateCell = {
  readonly label: string;
  readonly placeholder: string;
  readonly triggerClassName: string;
};

export function StatusTimeline({
  status,
  renderDate,
}: {
  readonly status: OrderStatus | undefined;
  readonly renderDate: (field: StepField, cell: StepDateCell) => ReactNode;
}) {
  const activeStep = STATUS_STEPS.findIndex((step) => step.status === status) + 1;
  return (
    <Timeline orientation="horizontal" value={activeStep}>
      {STATUS_STEPS.map(({ status: title, field, label }, index) => {
        const step = index + 1;
        const ahead = status !== undefined && step > activeStep;
        return (
          <TimelineItem key={title} step={step}>
            <TimelineIndicator
              className={cn(
                "group-data-completed/timeline-item:bg-primary",
                step === activeStep && "ring-4 ring-primary/15",
              )}
            />
            <TimelineSeparator />
            <TimelineHeader>
              <TimelineTitle className={cn(ahead && "text-muted-foreground")}>
                {title}
              </TimelineTitle>
            </TimelineHeader>
            <TimelineDate>
              {status === undefined ? (
                <Skeleton className="my-1.5 h-3 w-12 max-w-full" />
              ) : (
                renderDate(field, {
                  label,
                  placeholder: ahead ? "Pending" : "Add date",
                  triggerClassName: "h-6 w-auto animate-data-in text-xs text-muted-foreground",
                })
              )}
            </TimelineDate>
          </TimelineItem>
        );
      })}
    </Timeline>
  );
}
