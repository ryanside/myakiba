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

type Proceed<P> = { readonly "~proceed": P };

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

export type PublicOf<E> = E extends AnyFailure ? E : never;

type InternalOf<E> = E extends AnyFailure ? never : E;

export type ReadScope = {
  readonly viewer: Viewer;
  readonly tx: ReadTx;
  readonly log: RequestLogger;
};

export type Placeholders = Readonly<Record<string, string | number | boolean | Date | null>>;
export type Statement<T> = { readonly execute: (placeholders?: Placeholders) => Promise<T> };
export type Plan = "auto" | "custom";
export type Prepared<T> = Readonly<Record<Plan, Statement<T>>>;

export type PoolScope = Omit<ReadScope, "tx"> & {
  readonly pool: ReadTx;
  readonly read: <T>(statement: Prepared<T>, placeholders?: Placeholders) => Promise<T>;
};

type BeforeScope = PoolScope & {
  readonly proceed: <P>(value: P) => Ok<Proceed<P>, never>;
};

export type CommandScope = Omit<ReadScope, "tx"> & {
  readonly tx: Tx;
};

type OperationalClass = abstract new (...args: never[]) => AnyTaggedError;
type Operational = readonly OperationalClass[];

type IsAny<T> = 0 extends 1 & T ? true : false;

type Listable<O extends Operational> = {
  readonly [K in keyof O]: O[K] extends OperationalClass
    ? IsAny<InstanceType<O[K]>> extends true
      ? { readonly fix: "list a class declared as extends tagged(tag)<Props>" }
      : InstanceType<O[K]> extends AnyFailure
        ? { readonly fix: "a Failure answers its own status; never list it in operational" }
        : O[K]
    : O[K];
};
type OperationalOf<O extends Operational> = Exclude<
  InstanceType<O[number]>,
  Panic | UnhandledException
>;

type OpConfig<M extends string, O extends Operational = Operational> = {
  readonly action: string;
  readonly internalErrorMessage: M;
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
         * Plans every read again on each call, prepared ones included, where Postgres may otherwise
         * keep one plan for every collector. Some reads get slower, so measure first.
         */
        readonly plan?: "custom";
      }
  );

export type Op<I, T, F extends AnyFailure, M extends string> = OpConfig<M> & {
  readonly "~types"?: {
    readonly input: (input: I) => void;
    readonly value: T;
    readonly failure: F;
  };
};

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

type Handled<E, D> = [Exclude<InternalOf<E>, D>] extends [never]
  ? unknown
  : { readonly fix: "an internal error needs a class in operational, or must be a Failure" };

type NoPanic<E> = [Extract<E, Panic>] extends [never]
  ? unknown
  : { readonly fix: "throw a defect with panic(...); never return a Panic as an Err" };

type Checked<Answer, E, D> = Literal<InferOk<Answer>> & Handled<E, D> & NoPanic<E>;

export type AnyOp = Op<never, unknown, AnyFailure, string>;
type Body = (scope: never, input: never) => Promise<AnyResult>;
type Hook = (scope: BeforeScope, input: never) => Promise<AnyResult>;

export const bodies = new WeakMap<AnyOp, Body>();
export const poolBodies = new WeakMap<AnyOp, Body>();
export const befores = new WeakMap<AnyOp, Hook>();
type Stages<V> = {
  readonly commitFirst: (tx: Tx, viewer: Viewer, value: never) => Promise<V>;
  readonly store: (committed: V) => Promise<AnyResult>;
};
export const committedStages = new WeakMap<AnyOp, Stages<unknown>>();

export const SNAPSHOT = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
export const snapshots = new WeakSet<AnyOp>();
export const customPlans = new WeakSet<AnyOp>();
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
  const op = { action: config.action, internalErrorMessage: config.internalErrorMessage };
  if (config.snapshot) {
    bodies.set(op, body as Body);
    snapshots.add(op);
  } else {
    poolBodies.set(op, body as Body);
    if (config.plan === "custom") customPlans.add(op);
  }
  return op;
}

type Before<I, B extends AnyResult> = (scope: BeforeScope, input: I) => Promise<B>;

type HandoffOf<B> = B extends Ok<Proceed<infer P>, unknown> ? P : never;
type AnswerOf<B> = B extends Ok<Proceed<unknown>, unknown> ? never : B;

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
    readonly commitFirst: (tx: Tx, viewer: Viewer, value: HandoffOf<B>) => Promise<V>;
    readonly store: (committed: V) => Promise<S>;
  },
  body: (
    scope: CommandScope,
    input: InferOk<S>,
  ) => Promise<R & Checked<AnswerOf<B> | R, InferErr<B | S | R>, OperationalOf<O>>>,
): Op<I, InferOk<AnswerOf<B> | R>, PublicOf<InferErr<B | S | R>>, M>;
export function command<
  I,
  B extends AnyResult,
  R extends AnyResult,
  const M extends string,
  const O extends Operational = [],
>(
  config: OpConfig<M, O> & {
    readonly before: Before<I, B>;
    readonly commitFirst?: never;
    readonly store?: never;
  },
  body: (
    scope: CommandScope,
    input: HandoffOf<B>,
  ) => Promise<R & Checked<AnswerOf<B> | R, InferErr<B | R>, OperationalOf<O>>>,
): Op<I, InferOk<AnswerOf<B> | R>, PublicOf<InferErr<B | R>>, M>;
export function command<
  I,
  R extends AnyResult,
  const M extends string,
  const O extends Operational = [],
>(
  config: OpConfig<M, O> & {
    readonly before?: never;
    readonly commitFirst?: never;
    readonly store?: never;
  },
  body: (scope: CommandScope, input: I) => Promise<R & Checked<R, InferErr<R>, OperationalOf<O>>>,
): Op<I, InferOk<R>, PublicOf<InferErr<R>>, M>;
export function command<V>(
  config: OpConfig<string> & { readonly before?: Before<never, AnyResult> } & Partial<Stages<V>>,
  body: (scope: CommandScope, input: never) => Promise<AnyResult>,
): AnyOp {
  const op = { action: config.action, internalErrorMessage: config.internalErrorMessage };
  bodies.set(op, body as Body);
  if (config.before) befores.set(op, config.before);
  if (config.commitFirst && config.store) {
    committedStages.set(op, {
      commitFirst: config.commitFirst,
      store: config.store,
    } as Stages<unknown>);
  }
  return op;
}
