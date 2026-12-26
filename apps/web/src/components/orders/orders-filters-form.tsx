import { moneyDraft, optionalMinorUnits } from "@/lib/money-input";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DraftDialog } from "@/components/draft-dialog";
import { useForm } from "@tanstack/react-form";
import { FieldContent, TitledField } from "@/components/ui/field";
import { VocabularyFilterField } from "@/components/vocabulary-fields";
import { MoneyField } from "@/components/money-field";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { FieldTrigger } from "@/components/ui/field-trigger";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RELEASE_MONTHS } from "@myakiba/contracts/orders/schema";
import type { OrdersPageSearch, ReleaseMonth } from "@myakiba/contracts/orders/schema";
import { SHIPPING_METHODS, ORDER_STATUSES } from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formSubmitHandler } from "@/lib/form-submit";
import { RELEASE_MONTH_LABELS } from "@/lib/release-month";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PAID_CHOICES = { any: undefined, paid: true, unpaid: false } as const;
type PaidChoice = keyof typeof PAID_CHOICES;
const PAID_CHOICE_KEYS = ["any", "paid", "unpaid"] as const satisfies readonly PaidChoice[];
const PAID_CHOICE_LABELS = {
  any: "Paid or unpaid",
  paid: "Paid",
  unpaid: "Unpaid",
} satisfies Record<PaidChoice, string>;

const isReleaseMonth = (value: string | undefined): value is ReleaseMonth =>
  RELEASE_MONTHS.some((month) => month === value);

function paidChoiceOf(paid: boolean | undefined): PaidChoice {
  if (paid === undefined) return "any";
  return paid ? "paid" : "unpaid";
}

interface OrdersFiltersFormProps {
  renderTrigger: React.ReactElement;
  currentFilters?: OrdersPageSearch;
  onApplyFilters: (filters: OrdersPageSearch) => void;
  currency: Currency;
}

export default function OrdersFiltersForm({
  renderTrigger,
  onApplyFilters,
  ...draftProps
}: OrdersFiltersFormProps): React.JSX.Element {
  return (
    <DraftDialog trigger={renderTrigger} className="sm:max-w-lg! px-0">
      {(close) => (
        <OrdersFiltersDraft
          {...draftProps}
          onApplyFilters={(filters) => {
            onApplyFilters(filters);
            close();
          }}
        />
      )}
    </DraftDialog>
  );
}

function OrdersFiltersDraft({
  currentFilters,
  onApplyFilters,
  currency,
}: Omit<OrdersFiltersFormProps, "renderTrigger">): React.JSX.Element {
  const form = useForm({
    defaultValues: {
      shop: currentFilters?.shop ?? [],
      releaseMonth: currentFilters?.releaseMonth ?? null,
      releaseDateStart: currentFilters?.releaseDateStart ?? "",
      releaseDateEnd: currentFilters?.releaseDateEnd ?? "",
      shipMethod: currentFilters?.shipMethod ?? [],
      orderDateStart: currentFilters?.orderDateStart ?? "",
      orderDateEnd: currentFilters?.orderDateEnd ?? "",
      payDateStart: currentFilters?.payDateStart ?? "",
      payDateEnd: currentFilters?.payDateEnd ?? "",
      shipDateStart: currentFilters?.shipDateStart ?? "",
      shipDateEnd: currentFilters?.shipDateEnd ?? "",
      colDateStart: currentFilters?.colDateStart ?? "",
      colDateEnd: currentFilters?.colDateEnd ?? "",
      status: currentFilters?.status ?? [],
      paid: paidChoiceOf(currentFilters?.paid),
      totalMin:
        currentFilters?.totalMin === undefined ? "" : moneyDraft(currentFilters.totalMin, currency),
      totalMax:
        currentFilters?.totalMax === undefined ? "" : moneyDraft(currentFilters.totalMax, currency),
      shippingFeeMin:
        currentFilters?.shippingFeeMin === undefined
          ? ""
          : moneyDraft(currentFilters.shippingFeeMin, currency),
      shippingFeeMax:
        currentFilters?.shippingFeeMax === undefined
          ? ""
          : moneyDraft(currentFilters.shippingFeeMax, currency),
    },
    onSubmit: async ({ value }) => {
      const filters: OrdersPageSearch = {
        shop: value.shop && value.shop.length > 0 ? value.shop : undefined,
        releaseMonth: value.releaseMonth ?? undefined,
        releaseDateStart: value.releaseDateStart || undefined,
        releaseDateEnd: value.releaseDateEnd || undefined,
        shipMethod: value.shipMethod && value.shipMethod.length > 0 ? value.shipMethod : undefined,
        orderDateStart: value.orderDateStart || undefined,
        orderDateEnd: value.orderDateEnd || undefined,
        payDateStart: value.payDateStart || undefined,
        payDateEnd: value.payDateEnd || undefined,
        shipDateStart: value.shipDateStart || undefined,
        shipDateEnd: value.shipDateEnd || undefined,
        colDateStart: value.colDateStart || undefined,
        colDateEnd: value.colDateEnd || undefined,
        status: value.status && value.status.length > 0 ? value.status : undefined,
        paid: PAID_CHOICES[value.paid],
        totalMin: optionalMinorUnits(value.totalMin),
        totalMax: optionalMinorUnits(value.totalMax),
        shippingFeeMin: optionalMinorUnits(value.shippingFeeMin),
        shippingFeeMax: optionalMinorUnits(value.shippingFeeMax),
      };

      onApplyFilters(filters);
    },
  });

  const getMultiSelectDisplay = (items: string[] | undefined, label: string): string => {
    if (!items || items.length === 0) return `Select ${label}`;
    if (items.length === 1 && items[0] !== undefined) return items[0];
    return `${items.length} selected`;
  };

  const handleSubmit = formSubmitHandler(form);

  const formFieldsContent = (
    <div className="grid gap-4">
      {/* Status */}
      <form.Field
        name="status"
        children={(field) => (
          <TitledField title="Status">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <FieldTrigger>{getMultiSelectDisplay(field.state.value, "status")}</FieldTrigger>
                }
              />
              <DropdownMenuContent className="w-(--anchor-width)">
                {ORDER_STATUSES.map((status) => (
                  <DropdownMenuCheckboxItem
                    key={status}
                    checked={field.state.value?.includes(status)}
                    onCheckedChange={(checked) => {
                      const current = field.state.value || [];
                      const updated = checked
                        ? [...current, status]
                        : current.filter((s) => s !== status);
                      field.handleChange(updated);
                    }}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {status}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </TitledField>
        )}
      />

      <form.Field
        name="paid"
        children={(field) => (
          <TitledField title="Paid">
            <Select
              value={field.state.value}
              onValueChange={(value) => field.handleChange(value as PaidChoice)}
            >
              <SelectTrigger className="w-full" aria-label="Paid">
                <SelectValue>{PAID_CHOICE_LABELS[field.state.value]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PAID_CHOICE_KEYS.map((choice) => (
                  <SelectItem key={choice} value={choice}>
                    {PAID_CHOICE_LABELS[choice]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </TitledField>
        )}
      />

      {/* Shipping Method */}
      <form.Field
        name="shipMethod"
        children={(field) => (
          <TitledField title="Shipping Method">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <FieldTrigger>
                    {getMultiSelectDisplay(field.state.value, "shipping method")}
                  </FieldTrigger>
                }
              />
              <DropdownMenuContent className="w-(--anchor-width)">
                <ScrollArea className="h-[200px]">
                  {SHIPPING_METHODS.map((method) => (
                    <DropdownMenuCheckboxItem
                      key={method}
                      checked={field.state.value?.includes(method)}
                      onCheckedChange={(checked) => {
                        const current = field.state.value || [];
                        const updated = checked
                          ? [...current, method]
                          : current.filter((m) => m !== method);
                        field.handleChange(updated);
                      }}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {method}
                    </DropdownMenuCheckboxItem>
                  ))}
                </ScrollArea>
              </DropdownMenuContent>
            </DropdownMenu>
          </TitledField>
        )}
      />

      <form.Field
        name="shop"
        children={(field) => (
          <TitledField title="Shop" className="gap-2">
            <FieldContent>
              <VocabularyFilterField
                filter="orderShops"
                value={field.state.value ?? []}
                onValueChange={field.handleChange}
              />
            </FieldContent>
          </TitledField>
        )}
      />

      <div className="space-y-4">
        <TitledField title="Release Date">
          <form.Field
            name="releaseMonth"
            children={(field) => (
              <ToggleGroup
                value={field.state.value ? [field.state.value] : []}
                onValueChange={(values) => {
                  const month = values.find(isReleaseMonth) ?? null;
                  field.handleChange(month);
                  if (month === null) return;
                  form.setFieldValue("releaseDateStart", "");
                  form.setFieldValue("releaseDateEnd", "");
                }}
                variant="pill"
                size="sm"
                spacing={1.5}
                aria-label="Release month"
              >
                {RELEASE_MONTHS.map((month) => (
                  <ToggleGroupItem key={month} value={month}>
                    {RELEASE_MONTH_LABELS[month]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          />
          <div className="grid grid-cols-2 gap-2">
            <form.Field
              name="releaseDateStart"
              children={(field) => (
                <DatePicker
                  placeholder="From"
                  value={field.state.value || null}
                  onChange={(value) => {
                    field.handleChange(value || "");
                    if (value) form.setFieldValue("releaseMonth", null);
                  }}
                />
              )}
            />
            <form.Field
              name="releaseDateEnd"
              children={(field) => (
                <DatePicker
                  placeholder="To"
                  value={field.state.value || null}
                  onChange={(value) => {
                    field.handleChange(value || "");
                    if (value) form.setFieldValue("releaseMonth", null);
                  }}
                />
              )}
            />
          </div>
        </TitledField>

        {/* Order Date */}
        <TitledField title="Order Date">
          <div className="grid grid-cols-2 gap-2">
            <form.Field
              name="orderDateStart"
              children={(field) => (
                <DatePicker
                  placeholder="From"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
            <form.Field
              name="orderDateEnd"
              children={(field) => (
                <DatePicker
                  placeholder="To"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
          </div>
        </TitledField>

        {/* Payment Date */}
        <TitledField title="Payment Date">
          <div className="grid grid-cols-2 gap-2">
            <form.Field
              name="payDateStart"
              children={(field) => (
                <DatePicker
                  placeholder="From"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
            <form.Field
              name="payDateEnd"
              children={(field) => (
                <DatePicker
                  placeholder="To"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
          </div>
        </TitledField>

        {/* Shipping Date */}
        <TitledField title="Shipping Date">
          <div className="grid grid-cols-2 gap-2">
            <form.Field
              name="shipDateStart"
              children={(field) => (
                <DatePicker
                  placeholder="From"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
            <form.Field
              name="shipDateEnd"
              children={(field) => (
                <DatePicker
                  placeholder="To"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
          </div>
        </TitledField>

        {/* Collection Date */}
        <TitledField title="Collection Date">
          <div className="grid grid-cols-2 gap-2">
            <form.Field
              name="colDateStart"
              children={(field) => (
                <DatePicker
                  placeholder="From"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
            <form.Field
              name="colDateEnd"
              children={(field) => (
                <DatePicker
                  placeholder="To"
                  value={field.state.value || null}
                  onChange={(value) => field.handleChange(value || "")}
                />
              )}
            />
          </div>
        </TitledField>
      </div>

      <TitledField title="Total Range">
        <div className="grid grid-cols-2 gap-2">
          <MoneyField form={form} name="totalMin" currency={currency} placeholder="Min" />
          <MoneyField form={form} name="totalMax" currency={currency} placeholder="Max" />
        </div>
      </TitledField>

      <TitledField title="Shipping Fee Range">
        <div className="grid grid-cols-2 gap-2">
          <MoneyField form={form} name="shippingFeeMin" currency={currency} placeholder="Min" />
          <MoneyField form={form} name="shippingFeeMax" currency={currency} placeholder="Max" />
        </div>
      </TitledField>
    </div>
  );

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader className="pb-4 px-4">
        <DialogTitle>Filters</DialogTitle>
        <DialogDescription>Apply filters to narrow down your orders</DialogDescription>
      </DialogHeader>

      <ScrollArea className="overflow-auto max-h-[60vh] pb-4 w-full">
        <div className="grid gap-4 px-4">{formFieldsContent}</div>
      </ScrollArea>

      <DialogFooter className="px-4! mx-0">
        <form.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting]}
          children={([, isSubmitting]) => (
            <>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={isSubmitting}>
                Apply Filters
              </Button>
            </>
          )}
        />
      </DialogFooter>
    </form>
  );
}
