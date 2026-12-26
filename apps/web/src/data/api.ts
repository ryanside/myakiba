import { isTaggedError, Panic, Result, UnhandledException } from "better-result";
import * as z from "zod";
import { ApiInvalid } from "@/lib/errors/api-invalid";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { ApiRejected } from "@/lib/errors/api-rejected";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { ApiUnreachable } from "@/lib/errors/api-unreachable";
import { ApiUnreadable } from "@/lib/errors/api-unreadable";

/**
 * What an Eden call resolves with. Eden answers a fetch that threw with a synthetic 503 and no
 * `response`, so a 503 without one means nothing answered.
 */
export type EdenAnswer<Data = unknown> =
  | { readonly data: Data; readonly error: null; readonly response?: Response }
  | {
      readonly data: null;
      readonly error: { readonly status: number; readonly value: unknown };
      readonly response?: Response;
    };

type OkData<Answer extends EdenAnswer> = Extract<Answer, { error: null }>["data"];

export type ApiFailure =
  | ApiUnreachable
  | ApiNotFound
  | ApiRejected
  | ApiInvalid
  | ApiServerError
  | ApiUnreadable;

/**
 * How one call words its failures. `fallback` is the call's own text. `empty` is the text for a 2xx
 * without data, for a call that requires data.
 */
export type Wording = {
  readonly fallback: string;
  readonly empty?: string;
};

/** A visible character: not whitespace and not an invisible format character such as U+200B. */
const serverMessage = z.string().regex(/[^\s\p{Cf}]/u);

function decode(
  { data, error, response }: EdenAnswer,
  wording: Wording,
): Result<unknown, ApiFailure> {
  if (!error) {
    if (wording.empty !== undefined && !data) {
      return Result.err(new ApiUnreadable({ cause: null, message: wording.empty }));
    }
    return Result.ok(data);
  }
  const { status, value: body } = error;
  if (status === 503 && response === undefined) {
    return Result.err(new ApiUnreachable({ cause: body, message: wording.fallback }));
  }
  if (status >= 500) {
    return Result.err(new ApiServerError({ status, body, message: wording.fallback }));
  }
  // Only a 4xx text body with visible text is a message the server wrote for the user.
  const serverText = status >= 400 ? serverMessage.safeParse(body).data : undefined;
  const message = serverText ?? wording.fallback;
  if (status === 404) return Result.err(new ApiNotFound({ body, message }));
  if (status === 422) return Result.err(new ApiInvalid({ body, message }));
  return Result.err(new ApiRejected({ status, body, message }));
}

/**
 * The one reader of Eden's `{ data, error }`. It turns one call into a Result whose failure's
 * `message` is the text the call shows users. A body Eden could not read shows the call's
 * fallback, and a Panic stays a Panic, so a defect never reads as an answer.
 */
export function call<Answer extends EdenAnswer>(
  request: PromiseLike<Answer>,
  wording: Wording & { readonly empty: string },
): Promise<Result<NonNullable<OkData<Answer>>, ApiFailure>>;
export function call<Answer extends EdenAnswer>(
  request: PromiseLike<Answer>,
  wording: Wording,
): Promise<Result<OkData<Answer>, ApiFailure>>;
export async function call(
  request: PromiseLike<EdenAnswer>,
  wording: Wording,
): Promise<Result<unknown, ApiFailure>> {
  let answered: EdenAnswer;
  try {
    answered = await request;
  } catch (error) {
    if (Panic.is(error)) throw error;
    return Result.err(new ApiUnreadable({ cause: error, message: wording.fallback }));
  }
  return decode(answered, wording);
}

/** A call that must answer with data. An answer without any fails with the same text. */
export function dataOf<Answer extends EdenAnswer>(request: PromiseLike<Answer>, failed: string) {
  return call(request, { fallback: failed, empty: failed });
}

/** The text the server wrote for the user: a 4xx body with visible text. */
function serverTextOf(failure: ApiFailure): string | undefined {
  switch (failure._tag) {
    case "ApiNotFound":
    case "ApiInvalid":
      return serverMessage.safeParse(failure.body).data;
    case "ApiRejected":
      return failure.status >= 400 ? serverMessage.safeParse(failure.body).data : undefined;
    default:
      return undefined;
  }
}

function isApiFailure(error: Error): error is ApiFailure {
  return (
    error instanceof ApiUnreachable ||
    error instanceof ApiNotFound ||
    error instanceof ApiRejected ||
    error instanceof ApiInvalid ||
    error instanceof ApiServerError ||
    error instanceof ApiUnreadable
  );
}

function isRejection(failure: ApiFailure): boolean {
  if (failure._tag === "ApiRejected") return failure.status >= 400;
  return failure._tag === "ApiNotFound" || failure._tag === "ApiInvalid";
}

const NO_ANSWER_TEXT = "The server didn't answer.";
const REJECTED_TEXT = "The server rejected this request.";

/**
 * What a screen shows for a failed request: the server's message for the user, else `fallback`,
 * else how the request failed. A 4xx without text was rejected, and anything else got no answer.
 * Another declared failure or a Panic shows its own message, which is safe text. The message of an
 * untagged error or an UnhandledException is a diagnostic, so it is never shown.
 */
export function shownMessageOf(error: Error | null, fallback?: string): string {
  if (error === null) return fallback ?? NO_ANSWER_TEXT;
  if (isApiFailure(error)) {
    return serverTextOf(error) ?? fallback ?? (isRejection(error) ? REJECTED_TEXT : NO_ANSWER_TEXT);
  }
  if (isTaggedError(error) && !UnhandledException.is(error)) return error.message;
  return fallback ?? NO_ANSWER_TEXT;
}
