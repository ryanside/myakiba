import type { ReactNode } from "react";
import { DatePicker } from "@/components/ui/date-picker";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TitledField } from "@/components/ui/field";
import { FieldTrigger } from "@/components/ui/field-trigger";
import { ScrollArea } from "@/components/ui/scroll-area";
import { multiSelectDisplay } from "@/lib/list-text";

/** A form whose field at `Name` holds a `Value`. */
type FilterForm<Name extends string, Value> = {
  readonly Field: (props: {
    readonly name: Name;
    readonly children: (field: {
      readonly state: { readonly value: Value };
      readonly handleChange: (value: Value) => void;
    }) => ReactNode;
  }) => ReactNode | Promise<ReactNode>;
};

/** A filter that takes any of a fixed set of options. */
export function CheckboxMenuField<Name extends string, Option extends string>({
  form,
  name,
  title,
  placeholder,
  options,
  colorOf,
  scrolls = false,
}: {
  readonly form: FilterForm<Name, NoInfer<Option>[]>;
  readonly name: Name;
  readonly title: string;
  readonly placeholder: string;
  readonly options: readonly Option[];
  readonly colorOf?: (option: Option) => string;
  readonly scrolls?: boolean;
}) {
  return (
    <form.Field
      name={name}
      children={({ state: { value }, handleChange }) => {
        const items = options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option}
            checked={value.includes(option)}
            onCheckedChange={(checked) =>
              handleChange(
                checked ? [...value, option] : value.filter((chosen) => chosen !== option),
              )
            }
          >
            {colorOf ? <span style={{ color: colorOf(option) }}>{option}</span> : option}
          </DropdownMenuCheckboxItem>
        ));
        return (
          <TitledField title={title}>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<FieldTrigger>{multiSelectDisplay(value, placeholder)}</FieldTrigger>}
              />
              <DropdownMenuContent className="w-(--anchor-width)">
                {scrolls ? <ScrollArea className="h-[200px]">{items}</ScrollArea> : items}
              </DropdownMenuContent>
            </DropdownMenu>
          </TitledField>
        );
      }}
    />
  );
}

/** A filter between two dates, held as text and blank when unset. */
export function DateRangeField<Name extends string>({
  form,
  title,
  from,
  to,
}: {
  readonly form: FilterForm<Name, string>;
  readonly title: string;
  readonly from: Name;
  readonly to: Name;
}) {
  const bound = (name: Name, placeholder: string) => (
    <form.Field
      name={name}
      children={(field) => (
        <DatePicker
          placeholder={placeholder}
          value={field.state.value || null}
          onChange={(value) => field.handleChange(value || "")}
        />
      )}
    />
  );
  return (
    <TitledField title={title}>
      <div className="grid grid-cols-2 gap-2">
        {bound(from, "From")}
        {bound(to, "To")}
      </div>
    </TitledField>
  );
}
