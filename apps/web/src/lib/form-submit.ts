import type { FormEvent } from "react";
import { reportDefect } from "./as-panic";

type Submittable = { readonly handleSubmit: () => Promise<void> };

export async function runSubmit(submit: Submittable["handleSubmit"]): Promise<void> {
  try {
    await submit();
  } catch (submitError) {
    reportDefect(submitError);
  }
}

export function formSubmitHandler(form: Submittable) {
  return async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    event.stopPropagation();
    await runSubmit(() => form.handleSubmit());
  };
}
