import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Result } from "better-result";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { InlineTextCell } from "@/components/cells/inline-text-cell";
import { DebouncedInput } from "@/components/debounced-input";
import { Command, CommandEmpty, CommandItem, CommandList } from "@/components/ui/command";
import { DatePicker } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/field";
import { FieldTrigger } from "@/components/ui/field-trigger";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { ShopInput } from "@/components/vocabulary-fields";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useRead, useRootedInfiniteRead } from "@/data/client";
import { orders } from "@/data/resources/orders";
import { searches } from "@/data/resources/search";
import { formatReleaseDate } from "@/lib/date-display";
import { latestReleaseDate } from "@myakiba/contracts/shared/release-date";
import { getCurrencyLocale } from "@/lib/locale";
import { parseMoneyInputToMinorUnits, zeroPlaceholder } from "@/lib/money-input";
import { cn } from "@/lib/utils";
import { PaidField } from "@/components/orders/payment";
import type { AddController } from "./add-controller";
import {
  AmountInput,
  DateField,
  EnumSelect,
  LabeledField,
  OrderStatusSelect,
} from "@/components/form-fields";
import { orderFieldId } from "./commit-input";
import type { OrderFields } from "./commit-input";
import { FieldGroup, hasOwnValue, plannedPrice, THUMBNAIL } from "./row-fields";

const FEES = [
  { field: "shippingFee", label: "Shipping Fee" },
  { field: "taxes", label: "Taxes" },
  { field: "duties", label: "Duties" },
  { field: "tariffs", label: "Tariffs" },
  { field: "miscFees", label: "Miscellaneous Fees" },
] as const;

function sumOf(amounts: readonly (number | null)[]): number | null {
  return amounts.reduce(
    (sum, amount) => (sum === null || amount === null ? null : sum + amount),
    0,
  );
}

const feeTotal = (fields: OrderFields) =>
  sumOf(FEES.map(({ field }) => parseMoneyInputToMinorUnits(fields[field]).unwrapOr(null)));

function priceTotal(c: AddController): number | null {
  if (c.pending) return null;
  return sumOf(
    c.selectedRows.map(({ row, item }) =>
      c.unreadReleases.has(row.itemId) && !hasOwnValue(row, "price")
        ? null
        : plannedPrice(row, c.releaseOf(row, item), c.currency),
    ),
  );
}

function Amount({
  label,
  value,
  currency,
  className,
}: {
  readonly label: string;
  readonly value: number | null;
  readonly currency: AddController["currency"];
  readonly className?: string;
}) {
  return (
    <span className={className}>
      {label}{" "}
      {value === null
        ? "—"
        : formatCurrencyFromMinorUnits(value, currency, getCurrencyLocale(currency))}
    </span>
  );
}

function OrderPicture({ images }: { readonly images: readonly string[] }) {
  if (images.length === 0) {
    return (
      <span className="flex size-8 shrink-0 items-center justify-center">
        <OrderIcon />
      </span>
    );
  }
  return (
    <ImageThumbnail
      images={images}
      title="This Order"
      decorative
      showRemainingCount
      className={THUMBNAIL}
      fallbackIcon={<OrderIcon />}
    />
  );
}

/** The Order's picture and title, in the shape of a table row's picture and title. */
function SectionHeading({
  images,
  title,
  aside,
}: {
  readonly images: readonly string[] | null;
  readonly title: ReactNode;
  readonly aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        {images === null ? null : <OrderPicture images={images} />}
        {title}
      </div>
      {aside}
    </div>
  );
}

const OrderIcon = () => (
  <HugeiconsIcon icon={PackageIcon} className="size-5 text-muted-foreground" aria-hidden="true" />
);

const SECTION = "flex flex-col gap-3";
const TOTAL = "text-sm font-medium tabular-nums";

/** The Order the sentence names: a new one's fields, or the existing one to join. */
export function OrderDetails({ controller: c }: { readonly controller: AddController }) {
  const { order } = c.resolvedForm;
  return order.kind === "new" ? (
    <NewOrderDetails controller={c} />
  ) : (
    <ExistingOrder controller={c} />
  );
}

function ExistingOrder({ controller: c }: { readonly controller: AddController }) {
  const form = c.resolvedForm;
  const chosen = form.order.kind === "existing" ? form.order.order : null;
  const { data: order } = useRead(orders.detail, chosen?.id ?? "", { enabled: chosen !== null });
  if (form.order.kind !== "existing") return null;
  return (
    <section aria-label="Existing Order" className={SECTION}>
      <SectionHeading
        // Until an Order is chosen, the sentence's own icon above says what this is.
        images={chosen === null ? null : (order?.images ?? [])}
        title={
          <div className="min-w-0 flex-1">
            <ExistingOrderPicker
              order={chosen}
              failed={c.orderReadError !== null}
              issue={c.issues.find((issue) => issue.fieldId === orderFieldId("existing"))?.message}
              onChange={(next) => c.setForm({ ...form, order: { kind: "existing", order: next } })}
            />
          </div>
        }
        aside={
          order ? (
            <Amount
              label="Total after adding"
              value={sumOf([order.total, priceTotal(c)])}
              currency={c.currency}
              className={TOTAL}
            />
          ) : null
        }
      />
    </section>
  );
}

/** A new Order's details, all on screen, so an issue the commit reports is on a visible field. */
function NewOrderDetails({ controller: c }: { readonly controller: AddController }) {
  const id = useId();
  const form = c.resolvedForm;
  if (form.order.kind !== "new") return null;
  const { fields } = form.order;
  const set = (patch: Partial<OrderFields>) =>
    c.setForm({ ...form, order: { kind: "new", fields: { ...fields, ...patch } } });
  const fees = feeTotal(fields);
  // The commit moves a blank Release Date to the latest of its rows' releases, so it says so first.
  const latestRelease = latestReleaseDate(
    c.selectedRows.map(({ row, item }) => c.releaseOf(row, item)?.date ?? null),
  );

  return (
    <section aria-label="New Order" className={SECTION}>
      <SectionHeading
        images={c.selectedRows.flatMap(({ item }) => (item.image ? [item.image] : []))}
        title={
          <div className="min-w-0 flex-1">
            <InlineTextCell
              label="Order title"
              value={fields.title?.trim() || c.newOrderTitle}
              previewClassName="text-sm font-medium"
              fitContent
              // Until the Items load, the default title is about to change, and the icon would jump.
              previewIcon={
                c.pending && !fields.title?.trim() ? null : (
                  <HugeiconsIcon
                    icon={Edit03Icon}
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )
              }
              onTyping={(text) => {
                const typedTitle = text ?? undefined;
                if (typedTitle !== fields.typedTitle) set({ typedTitle });
              }}
              onSubmit={async (title) => {
                set({ title, typedTitle: undefined });
                return Result.ok();
              }}
            />
          </div>
        }
        aside={
          <div className="flex flex-wrap items-baseline gap-x-4">
            {fees === 0 ? null : (
              <Amount
                label="Fees"
                value={fees}
                currency={c.currency}
                className="text-sm text-muted-foreground tabular-nums"
              />
            )}
            <Amount
              label="Total"
              value={sumOf([priceTotal(c), fees])}
              currency={c.currency}
              className={TOTAL}
            />
          </div>
        }
      />
      <FieldGroup title="Basics" className="@4xl:grid-cols-5">
        <LabeledField id={`${id}-status`} label="Status">
          <OrderStatusSelect
            id={`${id}-status`}
            value={fields.status}
            onChange={(status) => set({ status })}
          />
        </LabeledField>
        <PaidField id={`${id}-paid`} paid={fields.paid} onPaidChange={(paid) => set({ paid })} />
        <LabeledField id={`${id}-shop`} label="Shop" className="col-span-2 @4xl:col-span-1">
          <ShopInput
            id={`${id}-shop`}
            value={fields.shop}
            maxLength={200}
            placeholder="Enter shop name"
            title={fields.shop || undefined}
            onValueChange={(shop) => set({ shop })}
          />
        </LabeledField>
        <LabeledField id={`${id}-shipping`} label="Shipping Method" className="col-span-2">
          <EnumSelect
            id={`${id}-shipping`}
            value={fields.shippingMethod}
            options={SHIPPING_METHODS}
            onChange={(shippingMethod) => set({ shippingMethod })}
          />
        </LabeledField>
      </FieldGroup>
      <FieldGroup title="Dates" className="@4xl:grid-cols-5">
        <DateField
          id={`${id}-order-date`}
          label="Order Date"
          value={fields.orderDate}
          onChange={(orderDate) => set({ orderDate })}
        />
        <LabeledField id={`${id}-release-date`} label="Release Date">
          <DatePicker
            id={`${id}-release-date`}
            value={fields.releaseDate}
            placeholder={
              latestRelease === null
                ? "Select date"
                : formatReleaseDate(latestRelease, c.dateFormat)
            }
            onChange={(releaseDate) => set({ releaseDate })}
          />
        </LabeledField>
        <DateField
          id={`${id}-payment-date`}
          label="Payment Date"
          value={fields.paymentDate}
          onChange={(paymentDate) => set({ paymentDate })}
        />
        <DateField
          id={`${id}-shipping-date`}
          label="Shipping Date"
          value={fields.shippingDate}
          onChange={(shippingDate) => set({ shippingDate })}
        />
        <div className="col-span-2 @4xl:col-span-1">
          <DateField
            id={`${id}-collection-date`}
            label="Collection Date"
            value={fields.collectionDate}
            onChange={(collectionDate) => set({ collectionDate })}
          />
        </div>
      </FieldGroup>
      <FieldGroup title="Costs" className="@4xl:grid-cols-5">
        {FEES.map(({ field, label }) => {
          const fieldId = orderFieldId(field);
          const issue = c.issues.find((candidate) => candidate.fieldId === fieldId);
          return (
            <LabeledField
              key={field}
              id={fieldId}
              label={label}
              error={issue?.message}
              className="last:col-span-2 @4xl:last:col-span-1"
            >
              <AmountInput
                id={fieldId}
                value={fields[field]}
                currency={c.currency}
                placeholder={zeroPlaceholder(c.currency)}
                invalid={issue !== undefined}
                onChange={(value) => set({ [field]: value })}
              />
            </LabeledField>
          );
        })}
      </FieldGroup>
      <LabeledField id={`${id}-notes`} label="Notes">
        <Textarea
          id={`${id}-notes`}
          placeholder="Add any notes..."
          maxLength={WRITE_LIMITS.notes}
          value={fields.notes}
          onChange={(event) => set({ notes: event.target.value })}
        />
      </LabeledField>
    </section>
  );
}

/** Searches the viewer's Orders by title, and reads only while it is open. */
function ExistingOrderPicker({
  order,
  failed,
  issue,
  onChange,
}: {
  readonly order: { readonly id: string; readonly title: string | null } | null;
  readonly failed: boolean;
  readonly issue: string | undefined;
  readonly onChange: (order: { readonly id: string; readonly title: string }) => void;
}) {
  const fieldId = orderFieldId("existing");
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const { data, isPending, error, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useRootedInfiniteRead(searches.orders, title, { enabled: open });
  const results = data?.pages.flatMap((page) => page.orderIdsAndTitles) ?? [];
  const untitled = failed ? "Couldn't load the Order" : "Loading the Order…";

  return (
    <div className="grid gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <FieldTrigger
              id={fieldId}
              role="combobox"
              aria-label="Order"
              aria-expanded={open}
              aria-controls={listId}
              aria-invalid={issue === undefined ? undefined : true}
              aria-describedby={issue === undefined ? undefined : `${fieldId}-error`}
              className="max-w-md min-w-0 font-normal"
            >
              <span
                className={cn("min-w-0 truncate", order === null && "text-muted-foreground")}
                title={order?.title ?? undefined}
              >
                {order ? (order.title ?? untitled) : "Choose an Order"}
              </span>
            </FieldTrigger>
          }
        />
        <PopoverContent
          aria-label="Choose an Order"
          className="w-(--anchor-width) p-0"
          align="start"
        >
          <Command label="Search Orders by title" shouldFilter={false}>
            <DebouncedInput
              value={title}
              onChange={(value) => setTitle(value)}
              placeholder="Search Orders by title"
              isCommandInput
            />
            <CommandList id={listId}>
              {results.map((result) => (
                <CommandItem
                  key={result.id}
                  value={result.id}
                  onSelect={() => {
                    onChange(result);
                    setOpen(false);
                  }}
                >
                  <ImageThumbnail
                    images={result.images}
                    title={result.title}
                    decorative
                    className={THUMBNAIL}
                    fallbackIcon={<OrderIcon />}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{result.title}</span>
                </CommandItem>
              ))}
              {results.length === 0 && !isPending ? (
                <CommandEmpty className="px-3 text-muted-foreground">
                  {error ? "Couldn't load your Orders. Try again." : "No Orders match."}
                </CommandEmpty>
              ) : null}
              {hasNextPage ? (
                <CommandItem
                  value="more-orders"
                  disabled={isFetchingNextPage}
                  onSelect={() => fetchNextPage()}
                  className="justify-center text-muted-foreground"
                >
                  Show more Orders
                </CommandItem>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {issue === undefined ? null : (
        <FieldError id={`${fieldId}-error`} className="text-xs">
          {issue}
        </FieldError>
      )}
    </div>
  );
}
