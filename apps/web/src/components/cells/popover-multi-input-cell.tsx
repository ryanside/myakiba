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
import { useState } from "react";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { FieldError } from "@/components/ui/field";
import { acceptedMoneyToMinorUnits, moneyDraft, moneyInput } from "@/lib/money-input";
import type { Saving } from "@/data/client";
import { formSubmitHandler } from "@/lib/form-submit";
import { cn } from "@/lib/utils";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { useCellPopover } from "./use-cell-popover";

interface PopoverInput {
  readonly title: string;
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
  const { isOpen, setIsOpen, ignoredWhileFadingOut } = useCellPopover();
  const [opening, setOpening] = useState({ formKey: 0, inputs });
  const formattedTotal = formatCurrencyFromMinorUnits(totalAmount, currency, locale);

  const handleOpenChange = (open: boolean) => {
    if (open) setOpening(({ formKey }) => ({ formKey: formKey + 1, inputs }));
    setIsOpen(open);
  };

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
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
      <PopoverContent className="w-72 p-0" align="start">
        <PopoverMultiInputForm
          key={opening.formKey}
          inputs={opening.inputs}
          currency={currency}
          locale={locale}
          onSubmit={onSubmit}
          title={title}
          description={description}
          ignoredWhileFadingOut={ignoredWhileFadingOut}
          close={() => setIsOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function PopoverMultiInputForm({
  inputs,
  currency,
  locale,
  onSubmit,
  title,
  description,
  ignoredWhileFadingOut,
  close,
}: {
  readonly inputs: readonly PopoverInput[];
  readonly currency: string;
  readonly locale: string;
  readonly onSubmit: (newValues: Record<string, number>) => Saving;
  readonly title?: string;
  readonly description?: string;
  readonly ignoredWhileFadingOut: ReturnType<typeof useCellPopover>["ignoredWhileFadingOut"];
  readonly close: () => void;
}) {
  const save = ignoredWhileFadingOut(async (typed: Readonly<Record<string, string>>) => {
    close();
    const changed = inputs.flatMap(({ name, value: opened }) => {
      const amount = acceptedMoneyToMinorUnits(typed[name] ?? "");
      return amount === opened ? [] : [[name, amount] as const];
    });
    if (changed.length > 0) await onSubmit(Object.fromEntries(changed));
  });
  const form = useForm({
    defaultValues: Object.fromEntries(
      inputs.map((input) => [input.name, moneyDraft(input.value, currency)]),
    ),
    onSubmit: ({ value }) => save(value),
  });

  return (
    <form onSubmit={formSubmitHandler(form)}>
      <PopoverHeader className="px-3 pt-3 pb-2">
        <PopoverTitle className="text-xs">{title}</PopoverTitle>
        {description && <p className="text-[11px] text-muted-foreground">{description}</p>}
      </PopoverHeader>

      <div className="flex flex-col gap-2 px-3 pb-3">
        {inputs.map((input) => (
          <form.Field key={input.name} name={input.name} validators={{ onChange: moneyInput }}>
            {(field) => (
              <div className="grid grid-cols-[5.5rem_1fr] items-center gap-x-2 gap-y-1">
                <Label htmlFor={input.name} className="truncate text-xs text-muted-foreground">
                  {input.title}
                </Label>
                <MaskInput
                  id={input.name}
                  name={input.name}
                  currency={currency}
                  locale={locale}
                  value={field.state.value}
                  invalid={!field.state.meta.isValid}
                  onValueChange={(_, unmasked) => field.handleChange(unmasked)}
                  className="h-7 text-base md:pointer-fine:text-xs"
                />
                <FieldError className="col-start-2 text-[11px]" errors={field.state.meta.errors} />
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
  );
}
