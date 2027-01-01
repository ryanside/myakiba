import { useId, useRef, useState } from "react";
import type { KeyboardEvent, Ref } from "react";
import type { Currency } from "@myakiba/contracts/shared/types";
import { StartIn } from "@/components/filters/filter-popup";
import type { EditorBodyProps } from "@/components/filters/filter-rows";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { MaskInput, NO_CURRENCY } from "@/components/ui/mask-input";
import { useAfterPress } from "@/hooks/use-after-press";
import type { AmountField } from "@/lib/filter-fields";
import { getCurrencyLocale } from "@/lib/locale";
import {
  MONEY_INPUT_HINT,
  moneyDraft,
  moneyInput,
  optionalMinorUnits,
  zeroPlaceholder,
} from "@/lib/money-input";

const isAmount = (text: string): boolean => moneyInput.safeParse(text).success;

function useAmountText(stored: number | undefined, currency: Currency) {
  const shownFor = (amount: number | undefined) =>
    amount === undefined ? "" : moneyDraft(amount, currency);
  const [text, setText] = useState(() => shownFor(stored));
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) {
    setSeen(stored);
    if (!isAmount(text) || optionalMinorUnits(text) !== stored) setText(shownFor(stored));
  }
  return [text, setText] as const;
}

export function AmountsEditor({
  field,
  ownCurrency,
  filters,
  setFilters,
}: EditorBodyProps & {
  readonly field: AmountField;
  readonly ownCurrency: Currency;
}): React.JSX.Element {
  const first = useRef<HTMLInputElement>(null);
  const ofFilter = field.currencyOf?.(filters);
  const currency = ofFilter ?? ownCurrency;
  const showsCurrency = field.currencyOf === undefined || ofFilter !== undefined;
  const least = filters[field.min];
  const most = filters[field.max];
  const [min, setMin] = useAmountText(least, currency);
  const [max, setMax] = useAmountText(most, currency);
  const afterPress = useAfterPress();
  const [problem, setProblem] = useState<string | null>(null);

  const apply = (): void => {
    if (!isAmount(min) || !isAmount(max)) {
      setProblem(MONEY_INPUT_HINT);
      return;
    }
    const next = { min: optionalMinorUnits(min), max: optionalMinorUnits(max) };
    if (next.min !== undefined && next.max !== undefined && next.min > next.max) {
      setProblem("Min is above Max");
      return;
    }
    setProblem(null);
    if (next.min === least && next.max === most) return;
    setFilters(() => ({ [field.min]: next.min, [field.max]: next.max }));
  };

  const shared = {
    currency,
    showsCurrency,
    invalid: problem !== null,
    onEnter: apply,
    onLeave: () => afterPress(apply),
  };
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 p-3 in-data-[slot=sheet-content]:**:data-[slot=mask-input]:h-11">
      <Bound
        {...shared}
        ref={first}
        label="Min"
        placeholder={zeroPlaceholder(currency)}
        text={min}
        onType={setMin}
      />
      <Bound {...shared} label="Max" placeholder="Any" text={max} onType={setMax} />
      {problem ? <FieldError className="col-span-2 text-xs">{problem}</FieldError> : null}
      <StartIn part={first} />
    </div>
  );
}

function Bound({
  ref,
  label,
  placeholder,
  currency,
  showsCurrency,
  invalid,
  text,
  onType,
  onEnter,
  onLeave,
}: {
  readonly ref?: Ref<HTMLInputElement>;
  readonly label: string;
  readonly placeholder: string;
  readonly currency: Currency;
  readonly showsCurrency: boolean;
  readonly invalid: boolean;
  readonly text: string;
  readonly onType: (text: string) => void;
  readonly onEnter: () => void;
  readonly onLeave: () => void;
}): React.JSX.Element {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <MaskInput
        ref={ref}
        id={id}
        currency={showsCurrency ? currency : NO_CURRENCY}
        locale={getCurrencyLocale(currency)}
        placeholder={placeholder}
        invalid={invalid}
        value={text}
        onValueChange={(_masked, unmasked) => onType(unmasked)}
        onBlur={onLeave}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) onEnter();
        }}
      />
    </div>
  );
}
