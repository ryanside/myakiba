import { useState } from "react";
import { Result } from "better-result";
import type { Saving } from "@/data/client";

/**
 * Shows an edit of a value whose row does not hold unsaved edits, until its save settles. An Order
 * row holds its own, from the save queue, so an Order cell must not use this.
 */
function usePendingValue<T>(
  value: T,
  onSubmit: (newValue: T) => Saving,
): readonly [T, (newValue: T) => Saving] {
  const [pending, setPending] = useState<{ readonly value: T } | null>(null);

  const displayValue = pending !== null && !Object.is(pending.value, value) ? pending.value : value;

  const submit = async (newValue: T): Saving => {
    if (Object.is(newValue, displayValue)) return Result.ok();
    const submitted = { value: newValue };
    setPending(submitted);
    // A failed edit already showed its toast and rolled back, so the cell only drops its draft.
    const saved = await onSubmit(newValue);
    // A newer edit still waiting for its save keeps showing.
    setPending((current) => (current === submitted ? null : current));
    return saved;
  };

  return [displayValue, submit] as const;
}

export { usePendingValue };
