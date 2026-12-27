import { TaggedError } from "better-result";
import type {
  Panic,
  Result,
  AnyTaggedError,
  InferErr,
  InferOk,
  Ok,
  UnhandledException,
} from "better-result";
import type { RequestLogger } from "evlog";
import type { ReadTx, Tx } from "@myakiba/db/tx";
import type { AnyFailure, Category } from "./failure";
import type { Viewer } from "./viewer";

export const FAILURE_STATUS = {
  bad_request: 400,
  forbidden: 403,
  conflict: 409,
  payload_too_large: 413,
  not_found: 404,
  too_many_requests: 429,
} as const satisfies Record<Category, number>;

/** A `before` that hands its value to the body. Only `BeforeScope.proceed` makes one. */
type Proceed<P> = { readonly "~proceed": P };

/** The handoffs the kernel made, so that a lookalike object is never read as one. */
const handoffs = new WeakSet<object>();

export const proceeding = <P>(value: P): Proceed<P> => {
  const handoff = { "~proceed": value };
  handoffs.add(handoff);
  return handoff;
};

export const isProceed = (result: AnyResult): result is Ok<Proceed<unknown>, AnyTaggedError> =>
  result.isOk() &&
  typeof result.value === "object" &&
  result.value !== null &&
  handoffs.has(result.value);

export function isFailure(error: AnyTaggedError): error is AnyFailure {
  return (
    TaggedError.is(error) &&
    "category" in error &&
    typeof error.category === "string" &&
    Object.hasOwn(FAILURE_STATUS, error.category)
  );
}

/** The failures among an Err's errors, which the client may see. */
export type PublicOf<E> = E extends AnyFailure ? E : never;

/** An Err the client never sees. */
type InternalOf<E> = E extends AnyFailure ? never : E;

export type ReadScope = {
  readonly viewer: Viewer;
  readonly tx: ReadTx;
  /** The request's wide event. The kernel sets `action`, `user` and `outcome`. */
  readonly log: RequestLogger;
};

/** The values a prepared read binds to its `sql.placeholder(name)` slots. */
export type Placeholders = Readonly<Record<string, string | number | boolean | Date | null>>;
export type Statement<T> = { readonly execute: (placeholders?: Placeholders) => Promise<T> };
/** How Postgres plans a pool read. Each has a pool of its own in the kernel. */
export type Plan = "auto" | "custom";
/** The statement on each pool. The query that reads it picks the pool, so the two never disagree. */
export type Prepared<T> = Readonly<Record<Plan, Statement<T>>>;

/** A query without `snapshot` reads from the pool, so it can also run reads built once by `prepared()`. */
type PoolScope = ReadScope & {
  readonly read: <T>(statement: Prepared<T>, placeholders?: Placeholders) => Promise<T>;
};

/** A command's `before`: the pool, plus the one way to hand a value to the body. */
type BeforeScope = PoolScope & {
  readonly proceed: <P>(value: P) => Ok<Proceed<P>, never>;
};

export type CommandScope = Omit<ReadScope, "tx"> & {
  readonly tx: Tx;
};

/**
 * A tagged error class an operation lists in `operational`: an outage it has no answer
 * for, such as Redis not answering. It is never a Failure, which the client sees.
 */
type OperationalClass = abstract new (...args: never[]) => AnyTaggedError;
type Operational = readonly OperationalClass[];

/**
 * A listed Failure fails to compile at its place in the list, and so does a class whose
 * instances TS reads as `any`, such as a bare `tagged("Tag")`, which would list every error.
 */
type Listable<O extends Operational> = {
  readonly [K in keyof O]: O[K] extends OperationalClass
    ? 0 extends 1 & InstanceType<O[K]>
      ? { readonly fix: "list a class declared as extends tagged(tag)<Props>" }
      : InstanceType<O[K]> extends AnyFailure
        ? { readonly fix: "a Failure answers its own status; never list it in operational" }
        : O[K]
    : O[K];
};
/** What a body may leave for the 500. A Panic or an UnhandledException is never answered. */
type OperationalOf<O extends Operational> = Exclude<
  InstanceType<O[number]>,
  Panic | UnhandledException
>;

type OpConfig<M extends string, O extends Operational = Operational> = {
  /** The wide event's `action`, such as "orders.delete_item". */
  readonly action: string;
  /** The 500 body for a defect, a throw or an operational error. */
  readonly failure: M;
  /**
   * Internal errors the operation answers with its logged 500, as if they were thrown.
   * The log carries the error and its cause.
   */
  readonly operational?: O & Listable<O>;
};

type QueryConfig<M extends string, O extends Operational> = OpConfig<M, O> &
  (
    | {
        /** Reads every statement from one snapshot, for a body whose reads must agree with each other. */
        readonly snapshot: true;
        readonly plan?: never;
      }
    | {
        readonly snapshot?: undefined;
        /**
         * Plans every read again on each call, prepared ones included. Without it Postgres may keep
         * one plan for every collector, which suits an average collection and is slow for the
         * largest. Planning costs time too, and some reads get slower, so measure before you set it.
         */
        readonly plan?: "custom";
      }
  );

/** Only `serve` and `run` can execute an operation, because its body lives in `bodies`. */
export type Op<I, T, F extends AnyFailure, M extends string> = OpConfig<M> & {
  /** Type-only: carries the operation's types for `serve`. Never set at runtime. */
  readonly "~types"?: {
    readonly input: (input: I) => void;
    readonly value: T;
    readonly failure: F;
  };
};

/** An Err holds a Failure, an internal tagged error or a Panic. */
export type AnyResult = Result<unknown, AnyTaggedError>;

/**
 * better-result widens `Result.ok("Saved")` to `Ok<string>`, which would hide a message
 * body's literal from Eden, so a body whose answer is a plain `string` fails to compile.
 */
type Literal<T> = [T] extends [never]
  ? unknown
  : unknown extends T
    ? unknown
    : string extends T
      ? { readonly fix: 'write a string answer as Result.ok("…" as const)' }
      : unknown;

/** An internal Err with nowhere to go fails to compile at the body. */
type Handled<E, D> = [Exclude<InternalOf<E>, D>] extends [never]
  ? unknown
  : { readonly fix: "an internal error needs a class in operational, or must be a Failure" };

/** A defect is thrown with `panic(...)`, so that no hook can mistake it for an expected failure. */
type NoPanic<E> = [Extract<E, Panic>] extends [never]
  ? unknown
  : { readonly fix: "throw a defect with panic(...); never return a Panic as an Err" };

/**
 * A body's return type is `R & Checked<…>`: TS infers R from the body, then checks the
 * body against the intersection. A failed check names its fix as a missing `fix` property.
 */
type Checked<Answer, E, D> = Literal<InferOk<Answer>> & Handled<E, D> & NoPanic<E>;

export type AnyOp = Op<never, unknown, AnyFailure, string>;
type Body = (scope: never, input: never) => Promise<AnyResult>;
type Hook = (scope: BeforeScope, input: never) => Promise<AnyResult>;

export const bodies = new WeakMap<AnyOp, Body>();
export const poolBodies = new WeakMap<
  AnyOp,
  (scope: PoolScope, input: never) => Promise<AnyResult>
>();
export const befores = new WeakMap<AnyOp, Hook>();
/** A command's declared `reserve` and the `store` that takes what it returned. */
type Stages<V> = {
  readonly reserve: (tx: Tx, viewer: Viewer, value: never) => Promise<V>;
  readonly store: (reserved: V) => Promise<AnyResult>;
};
export const reservations = new WeakMap<AnyOp, Stages<unknown>>();

export const SNAPSHOT = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
export const snapshots = new WeakSet<AnyOp>();
export const customPlans = new WeakSet<AnyOp>();
/**
 * A read. The body takes the scope and one input object, never positional params, and
 * returns a Result whose errors are all Failures or listed in `operational`. Without
 * `snapshot` it reads the pool, where parallel reads may see different commits; with it, one
 * repeatable-read, read-only snapshot.
 */
export function query<
  I,
  R extends AnyResult,
  const M extends string,
  const S extends true | undefined = undefined,
  const O extends Operational = [],
>(
  config: QueryConfig<M, O> & { readonly snapshot?: S },
  body: (
    scope: S extends true ? ReadScope : PoolScope,
    input: I,
  ) => Promise<R & Checked<R, InferErr<R>, OperationalOf<O>>>,
): Op<I, InferOk<R>, PublicOf<InferErr<R>>, M> {
  const op = { action: config.action, failure: config.failure };
  if (config.snapshot) {
    bodies.set(op, body as Body);
    snapshots.add(op);
  } else {
    poolBodies.set(op, body);
    if (config.plan === "custom") customPlans.add(op);
  }
  return op;
}

type Before<I, B extends AnyResult> = (scope: BeforeScope, input: I) => Promise<B>;

/** What a `before` hands the body. */
type HandoffOf<B> = B extends Ok<Proceed<infer P>, unknown> ? P : never;
/** What a `before` answers by itself, without the transaction. */
type AnswerOf<B> = B extends Ok<Proceed<unknown>, unknown> ? never : B;

/**
 * A write whose `before` needs a record committed before an effect outside the database, such as
 * a picture's ledger row before the picture is stored. Once `before` proceeds, the kernel runs
 * `reserve` once, in a transaction of its own that commits at once, so the body's rollback never
 * undoes it. Then `store` runs outside any transaction with what `reserve` returned: its Ok value
 * is the body's input, and its Err answers without the body.
 */
export function command<
  I,
  B extends AnyResult,
  V,
  S extends AnyResult,
  R extends AnyResult,
  const M extends string,
  const O extends Operational = [],
>(
  config: OpConfig<M, O> & {
    readonly before: Before<I, B>;
    readonly reserve: (tx: Tx, viewer: Viewer, value: HandoffOf<B>) => Promise<V>;
    readonly store: (reserved: V) => Promise<S>;
  },
  body: (
    scope: CommandScope,
    input: InferOk<S>,
  ) => Promise<R & Checked<AnswerOf<B> | R, InferErr<B | S | R>, OperationalOf<O>>>,
): Op<I, InferOk<AnswerOf<B> | R>, PublicOf<InferErr<B | S | R>>, M>;
/**
 * A write. Everything the body does through `scope.tx` commits together or not at all:
 * any Err or throw rolls it back. `before` runs first, for work such as parsing or a network call,
 * and reads the pool outside the transaction. It returns `scope.proceed(value)` to run
 * the body with `value`, or a Result that answers without opening a transaction. A row
 * it read can change before the body runs, so the body must re-check inside the
 * transaction anything it writes against. Its effects outside the database, such as a
 * stored file, are never rolled back. An internal error must be listed in `operational`.
 */
export function command<
  I,
  B extends AnyResult,
  R extends AnyResult,
  const M extends string,
  const O extends Operational = [],
>(
  config: OpConfig<M, O> & {
    readonly before: Before<I, B>;
    readonly reserve?: never;
    readonly store?: never;
  },
  body: (
    scope: CommandScope,
    input: HandoffOf<B>,
  ) => Promise<R & Checked<AnswerOf<B> | R, InferErr<B | R>, OperationalOf<O>>>,
): Op<I, InferOk<AnswerOf<B> | R>, PublicOf<InferErr<B | R>>, M>;
// Only the overloads above take a `before`: it reads the pool, so it can never be handed a Tx.
export function command<
  I,
  R extends AnyResult,
  const M extends string,
  const O extends Operational = [],
>(
  config: OpConfig<M, O> & {
    readonly before?: never;
    readonly reserve?: never;
    readonly store?: never;
  },
  body: (scope: CommandScope, input: I) => Promise<R & Checked<R, InferErr<R>, OperationalOf<O>>>,
): Op<I, InferOk<R>, PublicOf<InferErr<R>>, M>;
export function command<V>(
  config: OpConfig<string> & { readonly before?: Before<never, AnyResult> } & Partial<Stages<V>>,
  body: (scope: CommandScope, input: never) => Promise<AnyResult>,
): AnyOp {
  const op = { action: config.action, failure: config.failure };
  bodies.set(op, body as Body);
  if (config.before) befores.set(op, config.before);
  if (config.reserve && config.store) {
    reservations.set(op, { reserve: config.reserve, store: config.store } as Stages<unknown>);
  }
  return op;
}
