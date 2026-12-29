import { HugeiconsIcon } from "@hugeicons/react";
import { feeDrafts, orderOf } from "@/lib/order-form-values";
import { MoneyField } from "@/components/money-field";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import { useForm } from "@tanstack/react-form";
import { Button } from "@/components/ui/button";
import {
  StatusButton,
  neverShowsSuccess,
  loadingWhileSubmitting,
  useButtonStatus,
} from "@/components/ui/status-button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { ShopInput } from "@/components/vocabulary-fields";
import { Label } from "@/components/ui/label";
import { DateField, EnumSelect, LabeledField, OrderStatusSelect } from "@/components/form-fields";
import { FieldError } from "@/components/ui/field";
import { FormSection } from "@/components/ui/form-section";
import * as z from "zod";
import type { OrderDraft, NewOrder } from "@myakiba/contracts/orders/schema";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { Spinner } from "@/components/ui/spinner";
import { orders, useOrderEditsUnsaved } from "@/data/resources/orders";
import { Textarea } from "../ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useRead, useRootedInfiniteRead } from "@/data/client";
import { searches } from "@/data/resources/search";
import { DebouncedInput } from "@/components/debounced-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ScrollArea } from "../ui/scroll-area";
import { SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { PaidField } from "@/components/orders/payment";
import type { Saving } from "@/data/client";
import { formSubmitHandler } from "@/lib/form-submit";
import { shownMessageOf } from "@/data/api";
import { DisclosureIcon } from "@/lib/icons";

type UnifiedItemMoveFormProps = {
  readonly renderTrigger?: React.ReactElement;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly selectedItems: {
    readonly collectionIds: ReadonlySet<string>;
    readonly orderIds: ReadonlySet<string>;
  };
  onMoveToExisting: (
    targetOrderId: string,
    collectionIds: ReadonlySet<string>,
    orderIds?: ReadonlySet<string>,
  ) => Saving;
  onMoveToNew: (values: NewOrder, collectionIds: ReadonlySet<string>) => Saving;
  readonly clearSelections?: () => void;
  readonly currency: Currency;
  readonly intent?: "move" | "add";
};

export default function UnifiedItemMoveForm({
  renderTrigger,
  open,
  onOpenChange,
  intent = "move",
  ...props
}: UnifiedItemMoveFormProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const actualOpen = open ?? internalOpen;

  const setOpen = (nextOpen: boolean): void => {
    if (open === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  return (
    <Dialog open={actualOpen} onOpenChange={setOpen}>
      {renderTrigger ? <DialogTrigger render={renderTrigger} /> : null}
      {actualOpen ? (
        <UnifiedItemMoveFormContent {...props} intent={intent} close={() => setOpen(false)} />
      ) : null}
    </Dialog>
  );
}

function UnifiedItemMoveFormContent({
  selectedItems,
  onMoveToExisting,
  onMoveToNew,
  clearSelections,
  currency,
  intent = "move",
  close,
}: Omit<UnifiedItemMoveFormProps, "renderTrigger" | "open" | "onOpenChange"> & {
  readonly close: () => void;
}) {
  const [moveMode, setMoveMode] = useState<"existing" | "new">("existing");
  const targetOrderListId = useId();
  const destinationLabelId = useId();
  const sourceOrderIds = selectedItems.orderIds.size > 0 ? selectedItems.orderIds : undefined;
  const selectedCount = selectedItems.collectionIds.size;
  const actionLabel = intent === "add" ? "Assign" : "Move";
  const dialogTitle = intent === "add" ? "Assign Order" : "Move Items";
  const existingSubmitLabel = intent === "add" ? "Assign Order" : "Move Items";
  const newSubmitLabel = intent === "add" ? "Assign to New Order" : "Move to New Order";

  const [orderSearch, setOrderSearch] = useState({
    title: "",
  });

  const [popoverOpen, setPopoverOpen] = useState(false);

  const {
    data: orderPages,
    isPending: isOrdersPending,
    isFetchingNextPage: isFetchingMoreOrders,
    hasNextPage: hasMoreOrders,
    fetchNextPage: fetchMoreOrders,
    error: orderSearchError,
  } = useRootedInfiniteRead(searches.orders, orderSearch.title, {
    enabled: orderSearch.title.length > 0 && moveMode === "existing",
  });

  const orderResults = orderPages?.pages.flatMap((page) => page.orderIdsAndTitles) ?? [];

  const { status: buttonStatus, run } = useButtonStatus();

  const existingOrderForm = useForm({
    defaultValues: {
      targetOrder: { id: "", title: "" },
    },
    onSubmit: async ({ value }) => {
      const moved = await run(
        () => onMoveToExisting(value.targetOrder.id, selectedItems.collectionIds, sourceOrderIds),
        neverShowsSuccess,
      );
      if (moved.isErr()) return;
      clearSelections?.();
      close();
    },
  });

  return (
    <DialogContent className="grid-rows-[auto_minmax(0,1fr)] sm:max-w-lg! px-0">
      <DialogHeader className="px-4">
        <DialogTitle>{dialogTitle}</DialogTitle>
        <DialogDescription>
          {actionLabel} the selected {selectedCount} item{selectedCount === 1 ? "" : "s"} to an
          existing order or create a new order.
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-4">
        <div className="grid shrink-0 gap-2 px-4">
          <Label id={destinationLabelId}>Destination</Label>
          <RadioGroup
            aria-labelledby={destinationLabelId}
            value={moveMode}
            onValueChange={(value) => setMoveMode(value as "existing" | "new")}
          >
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="existing" id="existing" />
              <Label htmlFor="existing" className="font-normal cursor-pointer">
                Existing Order
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="new" id="new" />
              <Label htmlFor="new" className="font-normal cursor-pointer">
                New Order
              </Label>
            </div>
          </RadioGroup>
        </div>

        {moveMode === "existing" ? (
          <form onSubmit={formSubmitHandler(existingOrderForm)}>
            <ScrollArea className="gap-4 py-4 mb-4 w-full overflow-auto">
              <div className="px-4">
                <existingOrderForm.Field
                  name="targetOrder"
                  validators={{
                    onChange: z.object({
                      id: z.string().nonempty("Choose an Order"),
                      title: z.string(),
                    }),
                  }}
                  children={(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={field.name}>Select Order:</Label>
                      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                        <PopoverTrigger
                          render={
                            <Button
                              id={field.name}
                              variant="outline"
                              role="combobox"
                              aria-controls={targetOrderListId}
                              aria-expanded={popoverOpen}
                              className="press-none w-full justify-between"
                              type="button"
                            >
                              {field.state.value.title || "Select target order"}
                              <HugeiconsIcon
                                icon={DisclosureIcon}
                                data-icon="inline-end"
                                className="shrink-0 opacity-50"
                              />
                            </Button>
                          }
                        />
                        <PopoverContent className="w-(--anchor-width) p-0">
                          <Command shouldFilter={false}>
                            <DebouncedInput
                              value={orderSearch.title}
                              onChange={(value) => setOrderSearch({ title: value })}
                              placeholder="Search orders by title..."
                              isCommandInput
                            />
                            <CommandList id={targetOrderListId}>
                              {orderSearch.title.length === 0 && !orderSearchError && (
                                <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                                  Type to search for orders
                                </div>
                              )}
                              {orderSearchError && (
                                <CommandEmpty>
                                  Could not load orders. {shownMessageOf(orderSearchError)}
                                </CommandEmpty>
                              )}
                              {orderSearch.title.length > 0 &&
                                isOrdersPending &&
                                !orderSearchError && (
                                  <div className="flex items-center justify-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                                    <HugeiconsIcon
                                      icon={Loading03Icon}
                                      className="size-4 animate-spin"
                                    />
                                    Searching...
                                  </div>
                                )}
                              {orderSearch.title.length > 0 &&
                              orderResults.length === 0 &&
                              !isOrdersPending &&
                              !orderSearchError ? (
                                <CommandEmpty>No orders found.</CommandEmpty>
                              ) : null}
                              {orderResults.length > 0 && (
                                <>
                                  <CommandGroup>
                                    {orderResults.map((order) => (
                                      <CommandItem
                                        key={order.id}
                                        value={order.id}
                                        data-checked={field.state.value.id === order.id}
                                        onSelect={() => {
                                          field.handleChange({ id: order.id, title: order.title });
                                          setPopoverOpen(false);
                                        }}
                                      >
                                        {order.title}
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                  {hasMoreOrders && (
                                    <div className="px-2 pb-2">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="w-full justify-center text-xs"
                                        onClick={() => fetchMoreOrders()}
                                        disabled={isFetchingMoreOrders}
                                      >
                                        {isFetchingMoreOrders ? (
                                          <>
                                            <HugeiconsIcon
                                              icon={Loading03Icon}
                                              data-icon="inline-start"
                                              className="animate-spin"
                                            />
                                            Loading...
                                          </>
                                        ) : (
                                          "Load more"
                                        )}
                                      </Button>
                                    </div>
                                  )}
                                </>
                              )}
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      <FieldError className="text-xs" errors={field.state.meta.errors} />
                    </div>
                  )}
                />
              </div>
            </ScrollArea>
            <DialogFooter className="px-4! mx-0">
              <existingOrderForm.Subscribe
                selector={(state) => [state.isSubmitting]}
                children={([isSubmitting]) => (
                  <DialogClose
                    disabled={isSubmitting}
                    render={<Button variant="outline" type="button" />}
                  >
                    Cancel
                  </DialogClose>
                )}
              />
              <existingOrderForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting] as const}
                children={([canSubmit, isSubmitting]) => (
                  <StatusButton
                    type="submit"
                    status={loadingWhileSubmitting(buttonStatus, isSubmitting)}
                    disabled={!canSubmit}
                    variant="default"
                  >
                    {existingSubmitLabel}
                  </StatusButton>
                )}
              />
            </DialogFooter>
          </form>
        ) : (
          <NewOrderDestination
            collectionIds={selectedItems.collectionIds}
            onMoveToNew={onMoveToNew}
            clearSelections={clearSelections}
            close={close}
            currency={currency}
            submitLabel={newSubmitLabel}
          />
        )}
      </div>
    </DialogContent>
  );
}

type NewOrderDestinationProps = {
  readonly collectionIds: ReadonlySet<string>;
  readonly onMoveToNew: UnifiedItemMoveFormProps["onMoveToNew"];
  readonly clearSelections?: () => void;
  readonly close: () => void;
  readonly currency: Currency;
  readonly submitLabel: string;
};

function NewOrderDestination(props: NewOrderDestinationProps) {
  const dialogOpening = useMemo(() => crypto.randomUUID(), []);
  const collectionIds = [...props.collectionIds].toSorted();
  const draft = useRead(
    orders.newOrderDraft,
    { dialogOpening, collectionIds },
    { enabled: !useOrderEditsUnsaved() },
  );
  if (draft.isSuccess) {
    return (
      <NewOrderForm
        key={collectionIds.join(",")}
        {...props}
        collectionIds={new Set(collectionIds)}
        initial={draft.data}
      />
    );
  }

  return (
    <div className="flex justify-center px-4 py-6 text-sm text-muted-foreground">
      {draft.isError ? draft.error.message : <Spinner />}
    </div>
  );
}

function NewOrderForm({
  initial,
  collectionIds,
  onMoveToNew,
  clearSelections,
  close,
  currency,
  submitLabel,
}: NewOrderDestinationProps & { readonly initial: OrderDraft }) {
  const { status: buttonStatus, run } = useButtonStatus();
  const newOrderForm = useForm({
    defaultValues: {
      ...initial,
      title: "New Order",
      ...feeDrafts(initial, currency),
    },
    onSubmit: async ({ value }) => {
      const moved = await run(() => onMoveToNew(orderOf(value), collectionIds), neverShowsSuccess);
      if (moved.isErr()) return;
      clearSelections?.();
      close();
    },
  });

  return (
    <form className="flex min-h-0 flex-col" onSubmit={formSubmitHandler(newOrderForm)}>
      <div className="min-h-32 overflow-y-auto w-full max-h-[60vh] py-2 scroll-fade-b">
        <div className="flex flex-col gap-3 px-4">
          <FormSection title="Basics">
            <div className="grid grid-cols-2 gap-3">
              <newOrderForm.Field
                name="title"
                validators={{ onChange: z.string().trim().min(1, "Title is required") }}
                children={(field) => (
                  <div className="grid gap-1.5">
                    <Label htmlFor={field.name}>Title</Label>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      type="text"
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="Enter order title"
                    />
                    <FieldError className="text-xs" errors={field.state.meta.errors} />
                  </div>
                )}
              />
              <newOrderForm.Field
                name="shop"
                children={(field) => (
                  <div className="grid gap-1.5">
                    <Label htmlFor={field.name}>Shop</Label>
                    <ShopInput
                      id={field.name}
                      name={field.name}
                      value={field.state.value ?? ""}
                      onBlur={field.handleBlur}
                      onValueChange={field.handleChange}
                      placeholder="Enter shop name"
                    />
                  </div>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <newOrderForm.Field
                name="status"
                children={(field) => (
                  <LabeledField id={field.name} label="Status">
                    <OrderStatusSelect
                      id={field.name}
                      value={field.state.value}
                      onChange={field.handleChange}
                    />
                  </LabeledField>
                )}
              />
              <newOrderForm.Field
                name="paid"
                children={(field) => (
                  <PaidField
                    id={field.name}
                    paid={field.state.value}
                    onPaidChange={field.handleChange}
                  />
                )}
              />
            </div>
            <newOrderForm.Field
              name="shippingMethod"
              children={(field) => (
                <LabeledField id={field.name} label="Shipping Method">
                  <EnumSelect
                    id={field.name}
                    value={field.state.value}
                    options={SHIPPING_METHODS}
                    onChange={field.handleChange}
                  />
                </LabeledField>
              )}
            />
          </FormSection>

          <FormSection title="Timeline">
            <div className="grid grid-cols-2 gap-3">
              <newOrderForm.Field
                name="orderDate"
                children={(field) => (
                  <DateField
                    id={field.name}
                    label="Order Date"
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              />
              <newOrderForm.Field
                name="paymentDate"
                children={(field) => (
                  <DateField
                    id={field.name}
                    label="Payment Date"
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              />
              <newOrderForm.Field
                name="shippingDate"
                children={(field) => (
                  <DateField
                    id={field.name}
                    label="Shipping Date"
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              />
              <newOrderForm.Field
                name="collectionDate"
                children={(field) => (
                  <DateField
                    id={field.name}
                    label="Collection Date"
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              />
            </div>
          </FormSection>

          <FormSection title="Fees & Charges">
            <div className="grid grid-cols-2 gap-3">
              <MoneyField
                form={newOrderForm}
                name="shippingFee"
                currency={currency}
                label="Shipping"
              />

              <MoneyField form={newOrderForm} name="taxes" currency={currency} label="Taxes" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <MoneyField form={newOrderForm} name="duties" currency={currency} label="Duties" />

              <MoneyField form={newOrderForm} name="tariffs" currency={currency} label="Tariffs" />
            </div>

            <MoneyField
              form={newOrderForm}
              name="miscFees"
              currency={currency}
              label="Miscellaneous"
            />
          </FormSection>

          <FormSection title="Notes" defaultOpen={false}>
            <newOrderForm.Field
              name="notes"
              children={(field) => (
                <div className="grid gap-1.5">
                  <Textarea
                    id={field.name}
                    name={field.name}
                    value={field.state.value ?? ""}
                    onBlur={field.handleBlur}
                    maxLength={WRITE_LIMITS.notes}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="Add any notes..."
                    rows={3}
                  />
                </div>
              )}
            />
          </FormSection>
        </div>
      </div>
      <DialogFooter className="px-4! mx-0">
        <newOrderForm.Subscribe
          selector={(state) => [state.isSubmitting]}
          children={([isSubmitting]) => (
            <DialogClose
              disabled={isSubmitting}
              render={<Button variant="outline" type="button" />}
            >
              Cancel
            </DialogClose>
          )}
        />
        <newOrderForm.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting] as const}
          children={([canSubmit, isSubmitting]) => (
            <StatusButton
              type="submit"
              status={loadingWhileSubmitting(buttonStatus, isSubmitting)}
              disabled={!canSubmit}
              variant="default"
            >
              {submitLabel}
            </StatusButton>
          )}
        />
      </DialogFooter>
    </form>
  );
}
