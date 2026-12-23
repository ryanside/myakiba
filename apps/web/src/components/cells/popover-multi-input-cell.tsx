import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { MaskInput } from "@/components/ui/mask-input";
import { useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { formatCurrencyFromMinorUnits, minorUnitsToMajorString } from "@myakiba/utils/currency";
import { FieldError } from "@/components/ui/field";
import { acceptedMoneyToMinorUnits, moneyInput } from "@/lib/money-input";
import type { Saving } from "@/data/client";
import { formSubmitHandler } from "@/lib/form-submit";
import { cn } from "@/lib/utils";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";

interface PopoverInput {
  readonly title: string;
  readonly type: "currency";
  readonly value: number;
  readonly name: string;
}

interface PopoverMultiInputCellProps {
  readonly inputs: readonly PopoverInput[];
  readonly totalAmount: number;
  readonly currency: string;
  readonly locale: string;
  readonly onSubmit: (newValues: Record<string, number>) => Saving;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly description?: string;
}

const sumOf = (inputs: readonly PopoverInput[]): number =>
  inputs.reduce((sum, { value }) => sum + value, 0);

export function PopoverMultiInputCell({
  inputs,
  totalAmount,
  currency,
  locale,
  onSubmit,
  disabled = false,
  title = "Cost Breakdown",
  description,
}: PopoverMultiInputCellProps): React.JSX.Element {
  // The amounts as they were when the popover opened. The live ones change as other edits save.
  const [opening, setOpening] = useState<readonly PopoverInput[] | null>(null);
  // Each save still waiting, oldest first, so the last amount entered for a fee is the one shown.
  const [waiting, setWaiting] = useState<readonly Record<string, number>[]>([]);

  const latest = Object.assign({}, ...waiting) as Record<string, number>;
  const shown = inputs.map((input) => ({ ...input, value: latest[input.name] ?? input.value }));
  const formattedTotal = formatCurrencyFromMinorUnits(
    totalAmount + sumOf(shown) - sumOf(inputs),
    currency,
    locale,
  );

  const handleSubmit = async (newValues: Record<string, number>): Saving => {
    setWaiting((current) => [...current, newValues]);
    const saved = await onSubmit(newValues);
    setWaiting((current) => current.filter((values) => values !== newValues));
    return saved;
  };

  return (
    <Popover open={opening !== null} onOpenChange={(open) => setOpening(open ? shown : null)}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className={cn(CELL_TRIGGER_CLASS_NAME, "justify-start text-foreground")}
            disabled={disabled}
          >
            {formattedTotal}
          </Button>
        }
      />
      {opening && (
        <PopoverMultiInputCellContent
          inputs={opening}
          currency={currency}
          locale={locale}
          onSubmit={handleSubmit}
          title={title}
          description={description}
          close={() => setOpening(null)}
        />
      )}
    </Popover>
  );
}

function PopoverMultiInputCellContent({
  inputs,
  currency,
  locale,
  onSubmit,
  title,
  description,
  close,
}: {
  readonly inputs: readonly PopoverInput[];
  readonly currency: string;
  readonly locale: string;
  readonly onSubmit: (newValues: Record<string, number>) => Saving;
  readonly title?: string;
  readonly description?: string;
  readonly close: () => void;
}) {
  const firstInputRef = useRef<HTMLInputElement>(null);
  const form = useForm({
    defaultValues: Object.fromEntries(
      inputs.map((input) => [input.name, minorUnitsToMajorString(input.value)]),
    ),
    onSubmit: async ({ value }) => {
      close();
      const changed = inputs.flatMap(({ name, value: opened }) => {
        const amount = acceptedMoneyToMinorUnits(value[name] ?? "");
        return amount === opened ? [] : [[name, amount] as const];
      });
      if (changed.length > 0) await onSubmit(Object.fromEntries(changed));
    },
  });

  return (
    <PopoverContent className="w-72 p-0" align="start">
      <form onSubmit={formSubmitHandler(form)}>
        <PopoverHeader className="px-3 pt-3 pb-2">
          <PopoverTitle className="text-xs">{title}</PopoverTitle>
          {description && <p className="text-[11px] text-muted-foreground">{description}</p>}
        </PopoverHeader>

        <div className="flex flex-col gap-2 px-3 pb-3">
          {inputs.map((input, index) => (
            <form.Field key={input.name} name={input.name} validators={{ onChange: moneyInput }}>
              {(field) => (
                <div className="grid grid-cols-[5.5rem_1fr] items-center gap-x-2 gap-y-1">
                  <Label htmlFor={input.name} className="truncate text-xs text-muted-foreground">
                    {input.title}
                  </Label>
                  <MaskInput
                    ref={index === 0 ? firstInputRef : undefined}
                    id={input.name}
                    name={input.name}
                    mask={input.type}
                    currency={currency}
                    locale={locale}
                    value={field.state.value}
                    invalid={!field.state.meta.isValid}
                    onValueChange={(_, unmasked) => field.handleChange(unmasked)}
                    className="h-7 text-xs"
                  />
                  <FieldError
                    className="col-start-2 text-[11px]"
                    errors={field.state.meta.errors}
                  />
                </div>
              )}
            </form.Field>
          ))}
        </div>

        <Separator />

        <div className="flex justify-end gap-1.5 px-3 py-2">
          <Button type="button" variant="ghost" size="xs" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" size="xs">
            Save
          </Button>
        </div>
      </form>
    </PopoverContent>
  );
}
