import { useState } from "react";
import type { Saving } from "@/data/client";

function usePendingValue<T>(
  value: T,
  onSubmit: (newValue: T) => Saving,
): readonly [T, (newValue: T) => Promise<void>] {
  const [pending, setPending] = useState<{ readonly value: T } | null>(null);

  const displayValue = pending !== null && !Object.is(pending.value, value) ? pending.value : value;

  const submit = async (newValue: T): Promise<void> => {
    if (Object.is(newValue, displayValue)) return;
    const submitted = { value: newValue };
    setPending(submitted);
    // A failed edit already showed its toast and rolled back, so the cell only drops its draft.
    await onSubmit(newValue);
    // A newer edit still waiting for its save keeps showing.
    setPending((current) => (current === submitted ? null : current));
  };

  return [displayValue, submit] as const;
}

export { usePendingValue };
