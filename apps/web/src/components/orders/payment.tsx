import type { ComponentProps, ReactNode } from "react";
import { Badge } from "@/components/reui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export function PaymentBadge({
  paid,
  size,
}: {
  readonly paid: boolean;
  readonly size?: ComponentProps<typeof Badge>["size"];
}) {
  return (
    <Badge variant={paid ? "success-light" : "warning-light"} size={size}>
      {paid ? "Paid" : "Unpaid"}
    </Badge>
  );
}

export function PaidCheckbox({
  paid,
  label,
  disabled,
  onPaidChange,
}: {
  readonly paid: boolean;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPaidChange: (paid: boolean) => void;
}) {
  return (
    <Checkbox
      aria-label={label}
      checked={paid}
      disabled={disabled}
      onCheckedChange={() => onPaidChange(!paid)}
    />
  );
}

interface PaidToggleProps {
  readonly id: string;
  readonly paid: boolean;
  readonly onPaidChange: (paid: boolean) => void;
  readonly children?: ReactNode;
}

export function PaidToggle({ id, paid, onPaidChange, children = "Paid" }: PaidToggleProps) {
  return (
    <div className="flex h-8 items-center gap-2">
      <Checkbox id={id} checked={paid} onCheckedChange={(next) => onPaidChange(next === true)} />
      <Label htmlFor={id} className="cursor-pointer">
        {children}
      </Label>
    </div>
  );
}

export function PaidField(props: PaidToggleProps) {
  return (
    <div className="grid gap-1.5">
      <span aria-hidden="true" className="invisible text-sm leading-none font-medium">
        Paid
      </span>
      <PaidToggle {...props} />
    </div>
  );
}
