import { isTaggedError, Panic, UnhandledException } from "better-result";

export const DEFECT_TEXT = "Something went wrong. Reload the page and try again";

export function asPanic(cause: unknown): Panic {
  if (Panic.is(cause) && cause.message === DEFECT_TEXT) return cause;
  return new Panic({ message: DEFECT_TEXT, cause });
}

function isDeclaredFailure(cause: unknown): boolean {
  return isTaggedError(cause) && !Panic.is(cause) && !UnhandledException.is(cause);
}

export function asFailure<Failure>(cause: Failure): Failure | Panic {
  return isDeclaredFailure(cause) ? cause : asPanic(cause);
}

export function reportDefect(cause: unknown): void {
  const defect = asPanic(cause);
  console.error(defect, defect.cause);
}
