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

const STEPS = [
  { status: "Ordered", field: "orderDate", label: "Order Date" },
  { status: "Shipped", field: "shippingDate", label: "Shipping Date" },
  { status: "Owned", field: "collectionDate", label: "Collection Date" },
] as const satisfies readonly { readonly status: OrderStatus; [key: string]: string }[];

type StepField = (typeof STEPS)[number]["field"];

/** What a step's date cell takes as it is. */
type StepDateCell = {
  readonly label: string;
  readonly placeholder: string;
  readonly triggerClassName: string;
};

/** The steps an Order or a Collection Item goes through, up to its status, each with its date cell. */
export function StatusTimeline({
  status,
  renderDate,
}: {
  /** Undefined while the page loads. */
  readonly status: OrderStatus | undefined;
  readonly renderDate: (field: StepField, cell: StepDateCell) => ReactNode;
}) {
  const activeStep = STEPS.findIndex((step) => step.status === status) + 1;
  return (
    <Timeline orientation="horizontal" value={activeStep}>
      {STEPS.map(({ status: title, field, label }, index) => {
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
