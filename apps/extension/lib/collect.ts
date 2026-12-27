import { mfcItemIdSchema, portPictureSchema } from "@myakiba/mfc/bridge";
import { Panic, Result, ResultDeserializationError, panic } from "better-result";
import type { ResultCodec, StandardSchemaOutput, StandardSchemaV1 } from "better-result";
import * as z from "zod";
import { CollectorAnswerInvalid } from "./errors/collector-answer-invalid";
import type { CollectorInjectionFailed } from "./errors/collector-injection-failed";
import { MfcPageFetchFailed } from "./errors/mfc-page-fetch-failed";
import { PictureFetchFailed } from "./errors/picture-fetch-failed";
import { PictureRejected } from "./errors/picture-rejected";
import { PictureTimedOut } from "./errors/picture-timed-out";

export const PAGE_TIMEOUT_MS = 45_000;

const pageRequestSchema = z.strictObject({
  kind: z.literal("page"),
  mode: z.enum(["fetch", "document"]),
  mfcItemId: mfcItemIdSchema,
});
export type PageRequest = z.output<typeof pageRequestSchema>;

const collectRequestSchema = z.discriminatedUnion("kind", [
  pageRequestSchema,
  z.strictObject({ kind: z.literal("gated-picture"), url: z.string() }),
  z.strictObject({ kind: z.literal("public-picture"), url: z.string() }),
]);
export type CollectRequest = z.output<typeof collectRequestSchema>;

declare global {
  /** The collector is a bundled file and takes no arguments, so the background leaves its request here. */
  var myakibaCollectRequest: CollectRequest | undefined;
  var myakibaCollectAbort: AbortController | undefined;
}

/**
 * Chrome injects this as source text, so it cannot use module scope. Chrome can run a later func injection,
 * such as the stop, before it has read the collector file.
 */
export function armCollector(request: CollectRequest): void {
  globalThis.myakibaCollectRequest = request;
  globalThis.myakibaCollectAbort = new AbortController();
}

/** Chrome injects this as source text, so it cannot use module scope. */
export function stopCollector(): void {
  globalThis.myakibaCollectAbort?.abort();
}

export async function runArmed<T>(
  work: (request: CollectRequest, signal: AbortSignal) => Promise<T>,
): Promise<T | CollectorDefect> {
  const request = collectRequestSchema.parse(globalThis.myakibaCollectRequest);
  globalThis.myakibaCollectRequest = undefined;
  const controller = globalThis.myakibaCollectAbort ?? new AbortController();
  try {
    return await work(request, controller.signal);
  } catch (error) {
    return reportDefect(error);
  } finally {
    if (globalThis.myakibaCollectAbort === controller) globalThis.myakibaCollectAbort = undefined;
  }
}

export const NO_STATUS = 0;

const collectedPageSchema = z.strictObject({
  status: z.number().int(),
  cfMitigated: z.string().nullable(),
  retryAfter: z.string().nullable(),
  html: z.string(),
});
export type CollectedPage = z.output<typeof collectedPageSchema>;

const errorSummarySchema = z.strictObject({ name: z.string(), message: z.string() });

const pageFetchFailedWireSchema = z.strictObject({
  _tag: z.literal("MfcPageFetchFailed"),
  mfcItemId: mfcItemIdSchema,
  cause: errorSummarySchema,
});

export const pageAnswerCodec = Result.codec({
  serialize: {
    ok: collectedPageSchema,
    err: z
      .instanceof(MfcPageFetchFailed)
      .transform(({ _tag, mfcItemId, cause }) => ({ _tag, mfcItemId, cause })),
  },
  deserialize: {
    ok: collectedPageSchema,
    err: pageFetchFailedWireSchema.transform(
      ({ mfcItemId, cause }) => new MfcPageFetchFailed({ mfcItemId, cause }),
    ),
  },
});

export type PictureFailure = PictureRejected | PictureFetchFailed | PictureTimedOut;

const pictureFailureSummarySchema = z.strictObject({
  _tag: z.enum(["PictureRejected", "PictureFetchFailed", "PictureTimedOut"]),
  message: z.string(),
});

export type PictureFailureSummary = z.output<typeof pictureFailureSummarySchema>;

export const pictureAnswerCodec = Result.codec({
  serialize: {
    ok: portPictureSchema.nullable(),
    err: z
      .union([
        z.instanceof(PictureRejected),
        z.instanceof(PictureFetchFailed),
        z.instanceof(PictureTimedOut),
      ])
      .transform(({ _tag, message }) => ({ _tag, message })),
  },
  deserialize: { ok: portPictureSchema.nullable(), err: pictureFailureSummarySchema },
});

const collectorDefectSchema = z.strictObject({
  defect: z.strictObject({ name: z.string(), message: z.string(), stack: z.string().nullable() }),
});

/**
 * What the collector answers for a defect in the tab, in place of a Result. A Panic cannot cross to the background, so
 * it crosses as this, and `readAnswer` panics with it there.
 */
export type CollectorDefect = z.output<typeof collectorDefectSchema>;

export function reportDefect(cause: unknown): CollectorDefect {
  // better-result wraps a Panic thrown in one of its callbacks, such as a catch handler that rethrows it, in a Panic of
  let defect = cause;
  while (Panic.is(defect) && Panic.is(defect.cause)) defect = defect.cause;
  return {
    defect:
      defect instanceof Error
        ? { name: defect.name, message: defect.message, stack: defect.stack ?? null }
        : { name: "thrown value", message: String(defect), stack: null },
  };
}

export type CollectorFailure = CollectorInjectionFailed | CollectorAnswerInvalid;

export type PageCollectFailure = CollectorFailure | MfcPageFetchFailed;

export type AnswerCodec<Ok extends StandardSchemaV1, Fails extends StandardSchemaV1> = Pick<
  ResultCodec<StandardSchemaV1, StandardSchemaV1, Ok, Fails>,
  "deserialize"
>;

type CollectorInjection = { readonly result?: unknown };

export async function readAnswer<Ok extends StandardSchemaV1, Fails extends StandardSchemaV1>(
  codec: AnswerCodec<Ok, Fails>,
  injection: CollectorInjection | undefined,
  tabId: number,
  kind: CollectRequest["kind"],
): Promise<Result<StandardSchemaOutput<Ok>, StandardSchemaOutput<Fails> | CollectorAnswerInvalid>> {
  const reported = collectorDefectSchema.safeParse(injection?.result);
  if (reported.success) {
    const { name, message, stack } = reported.data.defect;
    const cause = new Error(message);
    cause.name = name;
    if (stack !== null) cause.stack = stack;
    panic(`The collector's ${kind} run in tab ${tabId} hit a defect: ${name}: ${message}`, cause);
  }
  const decoded = await codec.deserialize(injection?.result);
  return decoded.mapError((failure) =>
    ResultDeserializationError.is(failure)
      ? new CollectorAnswerInvalid({ tabId, kind, issues: failure.issues ?? [] })
      : failure,
  );
}
