import type { InferOk } from "better-result";
import { useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { listInputSchema, MAX_LIST_MEMBERS_PER_ADD } from "@myakiba/contracts/lists/schema";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { useForm } from "@tanstack/react-form";
import { RecordLink } from "@/components/record-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  INPUT_GROUP_BUTTON_CLASS_NAME,
} from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  StatusButton,
  neverShowsSuccess,
  loadingWhileSubmitting,
  useButtonStatus,
} from "@/components/ui/status-button";
import {
  targetNoun,
  useAddTargetsToListsMutation,
  useListOptionsForTargetsQuery,
  useListMutations,
  useRemoveTargetsFromListMutation,
} from "@/hooks/use-lists";
import { cn } from "@/lib/utils";
import type { getListOptionsForTargets } from "@/queries/lists";
import type { Saving } from "@/data/client";
import { formSubmitHandler } from "@/lib/form-submit";
import { capPassed } from "@/lib/list-text";
import { shownMessageOf } from "@/data/api";
import { addToListsFailure, createListFailure } from "@/data/resources/lists";
import { ExternalIcon } from "@/lib/icons";

type ListOptionsForTargets = NonNullable<
  InferOk<Awaited<ReturnType<typeof getListOptionsForTargets>>>
>;

function CreateListForm({
  onCreated,
  disabled,
}: {
  readonly onCreated: (listId: string) => void;
  readonly disabled: boolean;
}): React.JSX.Element {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { createList } = useListMutations({ showCreateErrorToast: false });
  const { status, run } = useButtonStatus();
  const form = useForm({
    defaultValues: { title: "", description: "" },
    validators: { onSubmit: listInputSchema },
    onSubmitInvalid: () => inputRef.current?.focus(),
    onSubmit: async ({ value }) => {
      const created = await run(
        () => createList({ title: value.title.trim(), description: "" }),
        (result) => result.isOk(),
      );
      if (created.isErr()) {
        setSubmitError(createListFailure(created.error.cause, "Couldn't create List. Try again."));
        return;
      }
      form.reset();
      setSubmitError(null);
      onCreated(created.value.id);
    },
  });

  return (
    <form
      onSubmit={formSubmitHandler({
        handleSubmit: async () => {
          if (disabled) return;
          setSubmitError(null);
          await form.handleSubmit();
        },
      })}
    >
      <form.Field name="title">
        {(field) => {
          const isInvalid = !field.state.meta.isValid || submitError !== null;
          return (
            <Field data-invalid={isInvalid ? true : undefined}>
              <FieldLabel htmlFor={inputId}>New List</FieldLabel>
              <InputGroup>
                <form.Subscribe selector={(state) => state.isSubmitting}>
                  {(isSubmitting) => (
                    <>
                      <InputGroupInput
                        ref={inputRef}
                        id={inputId}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          setSubmitError(null);
                          field.handleChange(event.target.value);
                        }}
                        placeholder="List title"
                        aria-invalid={isInvalid ? true : undefined}
                        aria-describedby={isInvalid ? `${inputId}-error` : undefined}
                        disabled={isSubmitting || disabled}
                      />
                      <InputGroupAddon align="inline-end">
                        <StatusButton
                          type="submit"
                          variant="ghost"
                          data-size="xs"
                          className={INPUT_GROUP_BUTTON_CLASS_NAME}
                          status={loadingWhileSubmitting(status, isSubmitting)}
                          successLabel="Created"
                          disabled={disabled}
                        >
                          Create
                        </StatusButton>
                      </InputGroupAddon>
                    </>
                  )}
                </form.Subscribe>
              </InputGroup>
              <FieldError
                id={`${inputId}-error`}
                errors={submitError ? undefined : field.state.meta.errors}
              >
                {submitError}
              </FieldError>
            </Field>
          );
        }}
      </form.Field>
    </form>
  );
}

function ListOptionRow({
  list,
  targets,
  selected,
  isSubmitting,
  onSelectedChange,
  onRemoveStarted,
}: {
  readonly list: ListOptionsForTargets["lists"][number];
  readonly targets: readonly ListTarget[];
  readonly selected: boolean;
  readonly isSubmitting: boolean;
  readonly onSelectedChange: (checked: boolean) => void;
  readonly onRemoveStarted: () => void;
}): React.JSX.Element {
  const removeMutation = useRemoveTargetsFromListMutation(targets);
  const alreadyAdded = list.memberCount === targets.length;
  const descriptionId = `add-to-list-${list.id}-description`;
  const errorId = `add-to-list-${list.id}-error`;
  const isRemoving = removeMutation.isPending;
  const removeFailed = removeMutation.last?.isErr() === true;
  const isDisabled = isSubmitting || isRemoving;
  const removalLabel = `${list.memberCount} selected ${targetNoun(targets, list.memberCount)}`;

  return (
    <Field
      orientation="horizontal"
      data-disabled={isDisabled ? true : undefined}
      aria-busy={isRemoving}
    >
      <Checkbox
        id={`add-to-list-${list.id}`}
        checked={selected}
        disabled={alreadyAdded || isDisabled}
        aria-describedby={list.memberCount > 0 ? descriptionId : undefined}
        onCheckedChange={(checked) => onSelectedChange(checked === true)}
      />
      <FieldContent className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <FieldLabel
            htmlFor={`add-to-list-${list.id}`}
            className="block min-w-0 truncate font-normal"
            title={list.title}
          >
            {list.title}
          </FieldLabel>
          <RecordLink
            record={{ kind: "list", id: list.id }}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${list.title} in a new tab`}
            title={`Open ${list.title} in a new tab`}
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-xs" }),
              "relative size-4.5 rounded-sm after:absolute after:-inset-x-1 after:-top-1.5",
              list.memberCount > 0 ? "after:-bottom-0.5" : "after:-bottom-1.5",
            )}
          >
            <ExternalIcon className="size-3" aria-hidden="true" />
          </RecordLink>
        </div>
        {list.memberCount > 0 ? (
          <FieldDescription
            id={descriptionId}
            className="flex items-center gap-1 text-sm leading-snug"
          >
            <span>
              {alreadyAdded
                ? "Already added."
                : `${list.memberCount} of ${targets.length} already added.`}
            </span>
            <Button
              type="button"
              variant="link"
              size="xs"
              className="h-auto cursor-pointer border-0 p-0 text-sm leading-snug font-normal text-destructive underline-offset-auto transition-none"
              disabled={isDisabled}
              aria-label={`Remove ${removalLabel} from ${list.title}`}
              aria-describedby={removeFailed ? errorId : undefined}
              onClick={async () => {
                onRemoveStarted();
                await removeMutation.run(list.id);
              }}
            >
              {isRemoving ? "Removing..." : "Remove"}
            </Button>
          </FieldDescription>
        ) : null}
        <FieldError id={errorId}>{removeFailed ? "Couldn't remove. Try again." : null}</FieldError>
      </FieldContent>
      <span className="sr-only" role="status">
        {removeMutation.last?.isOk() ? `Removed from ${list.title}.` : ""}
      </span>
    </Field>
  );
}

function AddToListsForm({
  lists,
  targets,
  isSaving,
  addFailure,
  addToLists,
  close,
  onSuccess,
}: {
  readonly lists: ListOptionsForTargets["lists"];
  readonly targets: readonly ListTarget[];
  readonly isSaving: boolean;
  readonly addFailure: Error | null;
  readonly addToLists: (listIds: string[]) => Saving;
  readonly close: () => void;
  readonly onSuccess?: () => void;
}): React.JSX.Element {
  const { status, run } = useButtonStatus();
  const maxLists = Math.floor(MAX_LIST_MEMBERS_PER_ADD / targets.length);
  const form = useForm({
    defaultValues: { selectedListIds: [] as string[] },
    onSubmit: async ({ value }) => {
      const added = await run(() => addToLists(value.selectedListIds), neverShowsSuccess);
      if (added.isErr()) return;
      close();
      onSuccess?.();
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <CreateListForm
        disabled={isSaving}
        onCreated={(listId) =>
          form.setFieldValue("selectedListIds", (current) =>
            current.includes(listId) ? current : [...current, listId],
          )
        }
      />

      {lists.length === 0 ? (
        <Empty className="py-6">
          <EmptyHeader>
            <EmptyTitle>No Lists yet</EmptyTitle>
            <EmptyDescription>Create your first List above.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      <form onSubmit={formSubmitHandler(form)}>
        <form.Field name="selectedListIds" mode="array">
          {(field) => {
            const selectedListIdSet = new Set(field.state.value);
            return lists.length > 0 ? (
              <FieldSet>
                <FieldLegend className="sr-only">Lists</FieldLegend>
                <ScrollArea className="max-h-72 pr-3">
                  <FieldGroup className="gap-3">
                    {lists.map((list) => (
                      <form.Subscribe key={list.id} selector={(state) => state.isSubmitting}>
                        {(isSubmitting) => (
                          <ListOptionRow
                            list={list}
                            targets={targets}
                            selected={selectedListIdSet.has(list.id)}
                            isSubmitting={isSubmitting}
                            onSelectedChange={(checked) =>
                              field.handleChange((current) => {
                                if (!checked) return current.filter((id) => id !== list.id);
                                return current.includes(list.id) ? current : [...current, list.id];
                              })
                            }
                            onRemoveStarted={() =>
                              field.handleChange((current) =>
                                current.filter((id) => id !== list.id),
                              )
                            }
                          />
                        )}
                      </form.Subscribe>
                    ))}
                  </FieldGroup>
                </ScrollArea>
              </FieldSet>
            ) : null;
          }}
        </form.Field>
        <form.Subscribe
          selector={(state) => [state.values.selectedListIds, state.isSubmitting] as const}
        >
          {([selectedListIds, isSubmitting]) => (
            <>
              <FieldError className="mt-4">
                {addFailure ? addToListsFailure(addFailure) : null}
              </FieldError>
              <DialogFooter className="mt-4">
                <DialogClose
                  render={<Button type="button" variant="outline" />}
                  disabled={isSubmitting}
                >
                  Close
                </DialogClose>
                <StatusButton
                  type="submit"
                  status={loadingWhileSubmitting(status, isSubmitting)}
                  disabled={selectedListIds.length === 0 || selectedListIds.length > maxLists}
                >
                  {`Save${capPassed(selectedListIds.length, maxLists, "Lists")}`}
                </StatusButton>
              </DialogFooter>
            </>
          )}
        </form.Subscribe>
      </form>
    </div>
  );
}

export function AddToListsDialog({
  targets,
  targetTitle,
  renderTrigger,
  open,
  onOpenChange,
  onSuccess,
}: {
  readonly targets: readonly ListTarget[];
  readonly targetTitle: string;
  readonly renderTrigger?: ReactElement;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly onSuccess?: () => void;
}): React.JSX.Element {
  const [internalOpen, setInternalOpen] = useState(false);
  const actualOpen = open ?? internalOpen;
  const addMutation = useAddTargetsToListsMutation();
  const { data, isPending, isLoadingError, error } = useListOptionsForTargetsQuery(
    targets,
    actualOpen,
  );
  const lists = data?.lists ?? [];

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen && addMutation.isPending) return;
    if (!nextOpen) addMutation.reset();
    if (open === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  const closeAfterSuccess = (): void => {
    if (open === undefined) setInternalOpen(false);
    onOpenChange?.(false);
  };

  return (
    <Dialog open={actualOpen} onOpenChange={handleOpenChange}>
      {renderTrigger ? <DialogTrigger render={renderTrigger} /> : null}
      {actualOpen ? (
        <DialogContent
          showCloseButton={!addMutation.isPending}
          aria-busy={isPending || addMutation.isPending}
        >
          <DialogHeader>
            <DialogTitle>Add to List</DialogTitle>
            <DialogDescription>
              Choose the Lists that should contain {targetTitle}.
            </DialogDescription>
          </DialogHeader>

          {isPending ? (
            <div className="flex flex-col gap-3 py-2" role="status">
              <span className="sr-only">Loading Lists</span>
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-9 w-full rounded-md" aria-hidden="true" />
              ))}
            </div>
          ) : null}

          {isLoadingError ? (
            <p className="py-6 text-center text-sm text-destructive" role="alert">
              {shownMessageOf(error)}
            </p>
          ) : null}

          {!isPending && !isLoadingError ? (
            <AddToListsForm
              lists={lists}
              targets={targets}
              isSaving={addMutation.isPending}
              addFailure={addMutation.last?.isErr() ? addMutation.last.error.cause : null}
              addToLists={(listIds) => {
                addMutation.reset();
                return addMutation.run({ targets: [...targets], listIds });
              }}
              close={closeAfterSuccess}
              onSuccess={onSuccess}
            />
          ) : null}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
