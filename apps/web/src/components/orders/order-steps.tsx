import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import { CELL_TRIGGER_CLASS_NAME } from "@/components/cells/cell-trigger";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { STATUS_LOOKS, StatusIcon } from "@/components/order-status";
import { STATUS_STEPS } from "@/components/orders/status-timeline";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { EditOrderField } from "@/lib/orders";
import { cn } from "@/lib/utils";

export function OrderSteps({
  order,
  dateFormat,
  onEditField,
}: {
  readonly order: Order | undefined;
  readonly dateFormat: DateFormat;
  readonly onEditField: EditOrderField;
}): ReactNode {
  const current = STATUS_STEPS.findIndex(({ status }) => status === order?.status);
  return (
    <div role="group" aria-label="Status">
      <ol>
        {STATUS_STEPS.map(({ status, field, label }, step) => {
          const isCurrent = step === current;
          const isAhead = step > current;
          return (
            <li
              key={status}
              className="group/step relative flex min-h-8 items-center justify-between gap-4"
            >
              <Button
                variant="ghost"
                aria-pressed={isCurrent}
                disabled={!order}
                onClick={() => (isCurrent ? undefined : onEditField("status", status))}
                className={cn(
                  CELL_TRIGGER_CLASS_NAME,
                  "w-auto gap-2 disabled:opacity-100",
                  !isCurrent && "font-normal",
                  isAhead && "text-muted-foreground",
                )}
              >
                <span className="grid size-4 place-content-center">
                  {isCurrent ? (
                    <StatusIcon status={status} />
                  ) : (
                    <span
                      className={cn(
                        "size-2 rounded-full border-[1.5px]",
                        isAhead ? "border-muted-foreground/50" : "border-foreground bg-foreground",
                      )}
                    />
                  )}
                </span>
                {isCurrent ? (
                  <Badge variant={STATUS_LOOKS[status].badge} size="lg">
                    {status}
                  </Badge>
                ) : (
                  status
                )}
              </Button>
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute top-6.5 left-[7.25px] h-3 w-[1.5px] group-last/step:hidden",
                  step < current ? "bg-foreground" : "bg-border",
                )}
              />
              {order ? (
                <PopoverDatePickerCell
                  label={label}
                  value={order[field]}
                  dateFormat={dateFormat}
                  onSubmit={(date) => onEditField(field, date)}
                  placeholder={isAhead ? "Pending" : "Add date"}
                  triggerClassName={cn(
                    "w-auto animate-data-in font-normal",
                    isAhead && "text-muted-foreground",
                  )}
                />
              ) : (
                <Skeleton className="h-4 w-20" />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
