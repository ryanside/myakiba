import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { CollectionItemEdit } from "@myakiba/contracts/collection/fields";
import { CONDITIONS, SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { InlineCountCell } from "@/components/cells/inline-count-cell";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { InlineNotesCell } from "@/components/cells/inline-notes-cell";
import { InlineReleaseCell } from "@/components/cells/inline-release-cell";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { PopoverRatingCell } from "@/components/cells/popover-rating-cell";
import { PopoverTagsCell } from "@/components/cells/popover-tags-cell";
import { SelectCell } from "@/components/cells/select-cell";
import type { ItemCollectionEntry, ItemDetail } from "@/components/item/types";
import { StatusTimeline } from "@/components/orders/status-timeline";
import { Badge } from "@/components/reui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineShopCell } from "@/components/vocabulary-fields";
import type { Saving } from "@/data/client";
import { usePendingValue } from "@/hooks/use-pending-value";
import { cn } from "@/lib/utils";
import type { CollectionItemChange } from "@/queries/collection";

type EditedItem = {
  readonly collectionItem: ItemCollectionEntry;
  readonly onEdit: (change: CollectionItemChange) => Saving;
};

type FieldEdit<Field extends keyof CollectionItemEdit> = {
  readonly value: ItemCollectionEntry[Field];
  readonly onSubmit: (value: ItemCollectionEntry[Field]) => Saving;
};

/** One field of a Collection Item, which shows its own edit until it saves, and saves it alone. */
export function EditedField<Field extends keyof CollectionItemEdit>({
  collectionItem,
  onEdit,
  field,
  children,
}: EditedItem & {
  readonly field: Field;
  readonly children: (edit: FieldEdit<Field>) => ReactNode;
}): ReactNode {
  const [value, onSubmit] = usePendingValue(collectionItem[field], (next) =>
    onEdit({ id: collectionItem.id, [field]: next }),
  );
  return children({ value, onSubmit });
}

function FieldRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 text-sm">
      <span className="leading-8 text-muted-foreground">{label}</span>
      <div className="min-w-0 animate-data-in tabular-nums [&_button]:font-normal">{children}</div>
    </div>
  );
}

function LoadingRow({
  label,
  className,
}: {
  readonly label: string;
  readonly className: string;
}): ReactNode {
  return (
    <FieldRow label={label}>
      <Skeleton className={className} />
    </FieldRow>
  );
}

export function LoadingCollectionItemFields(): ReactNode {
  return (
    <>
      <div>
        <LoadingRow label="Count" className="my-1.5 h-5 w-6" />
        <LoadingRow label="Price" className="my-1.5 h-5 w-16" />
        <LoadingRow label="Condition" className="my-1.5 h-5 w-14" />
        <LoadingRow label="Shop" className="my-1.5 h-5 w-24" />
        <LoadingRow label="Shipping" className="my-1.5 h-5 w-20" />
        <LoadingRow label="Release" className="my-1.5 h-5 w-20" />
      </div>
      <StatusTimeline status={undefined} renderDate={() => null} />
      <div>
        <LoadingRow label="Payment" className="my-1.5 h-5 w-20" />
        <LoadingRow label="Score" className="my-1.5 h-5 w-8" />
        <LoadingRow label="Tags" className="my-1.5 h-5 w-20" />
        <div className="text-sm">
          <span className="leading-8 text-muted-foreground">Notes</span>
          <Skeleton className="my-1.5 h-5 w-full" />
        </div>
      </div>
    </>
  );
}

const ADD = "Add";

export function CollectionItemFields({
  collectionItem,
  onEdit,
  item,
  currency,
  locale,
  dateFormat,
}: EditedItem & {
  readonly item: ItemDetail;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
}): ReactNode {
  const edited = { collectionItem, onEdit };
  const isOnCollectionPage = collectionItem.status === "Owned";

  return (
    <>
      <div>
        <FieldRow label="Count">
          <EditedField {...edited} field="count">
            {(edit) => <InlineCountCell label="Count" {...edit} />}
          </EditedField>
        </FieldRow>
        <FieldRow label="Price">
          <EditedField {...edited} field="price">
            {(edit) => (
              <InlineCurrencyCell
                label="Price"
                {...edit}
                currency={currency}
                locale={locale}
                zeroAsEmpty
                placeholder={ADD}
              />
            )}
          </EditedField>
        </FieldRow>
        <FieldRow label="Condition">
          <EditedField {...edited} field="condition">
            {(edit) => <SelectCell label="Condition" options={CONDITIONS} {...edit} />}
          </EditedField>
        </FieldRow>
        <FieldRow label="Shop">
          <EditedField {...edited} field="shop">
            {(edit) => <InlineShopCell {...edit} placeholder={ADD} previewClassName="text-sm" />}
          </EditedField>
        </FieldRow>
        <FieldRow label="Shipping">
          <EditedField {...edited} field="shippingMethod">
            {(edit) => (
              <SelectCell
                label="Shipping method"
                options={SHIPPING_METHODS}
                blank={{ value: "n/a", placeholder: ADD }}
                {...edit}
              />
            )}
          </EditedField>
        </FieldRow>
        {item.releases.length > 0 ? (
          <FieldRow label="Release">
            <EditedField {...edited} field="releaseId">
              {({ value, onSubmit }) => {
                const release = item.releases.find(({ id }) => id === value);
                return (
                  <InlineReleaseCell
                    label="Release"
                    placeholder={ADD}
                    releaseId={value}
                    itemId={item.id}
                    fallback={{
                      releaseDate: release?.date ?? null,
                      releaseType: release?.type ?? null,
                      releasePrice: release?.price ?? null,
                      releaseCurrency: release?.priceCurrency ?? null,
                      releaseBarcode: release?.barcode ?? null,
                    }}
                    currency={currency}
                    dateFormat={dateFormat}
                    onSubmit={onSubmit}
                  />
                );
              }}
            </EditedField>
          </FieldRow>
        ) : null}
      </div>

      <StatusTimeline
        status={collectionItem.status}
        renderDate={(field, cell) => (
          <EditedField {...edited} field={field}>
            {(edit) => <PopoverDatePickerCell {...cell} {...edit} dateFormat={dateFormat} />}
          </EditedField>
        )}
      />

      <div>
        <FieldRow label="Payment">
          <EditedField {...edited} field="paymentDate">
            {(edit) => (
              <PopoverDatePickerCell
                label="Payment Date"
                {...edit}
                dateFormat={dateFormat}
                placeholder={ADD}
              />
            )}
          </EditedField>
        </FieldRow>
        <FieldRow label="Score">
          <EditedField {...edited} field="score">
            {(edit) => <PopoverRatingCell label="Score" {...edit} placeholder={ADD} />}
          </EditedField>
        </FieldRow>
        <FieldRow label="Tags">
          <EditedField {...edited} field="tags">
            {({ value: tags, onSubmit }) => (
              <PopoverTagsCell value={tags} onSubmit={onSubmit} placeholder={ADD}>
                {tags.map((tag, index) => (
                  <Badge
                    // Older Collection Items can repeat a tag.
                    key={`${index}-${tag}`}
                    variant="secondary"
                    size="sm"
                    className={cn(
                      "h-auto min-h-5 max-w-full leading-4 [overflow-wrap:anywhere] whitespace-normal",
                      isOnCollectionPage && "hover:underline",
                    )}
                    render={
                      isOnCollectionPage ? (
                        <Link to="/collection" search={{ tags: [tag] }} />
                      ) : undefined
                    }
                  >
                    {tag}
                  </Badge>
                ))}
              </PopoverTagsCell>
            )}
          </EditedField>
        </FieldRow>
        <div className="text-sm">
          <span className="leading-8 text-muted-foreground">Notes</span>
          <EditedField {...edited} field="notes">
            {(edit) => <InlineNotesCell {...edit} />}
          </EditedField>
        </div>
      </div>
    </>
  );
}
