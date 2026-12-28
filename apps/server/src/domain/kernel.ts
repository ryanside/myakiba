import { status } from "elysia";
import type { ElysiaCustomStatusResponse } from "elysia";
import * as z from "zod";
import type { RequestLogger } from "evlog";
import { asc, desc, sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import type { AnyPgColumn, PgSelect } from "drizzle-orm/pg-core";
import { Result, panic } from "better-result";
import type { AnyTaggedError, Err } from "better-result";
import { customPlanDb, db } from "@myakiba/db/client";
import type { ReadTx } from "@myakiba/db/tx";
import type { Page, PageRequest } from "@myakiba/contracts/shared/pagination";
import type { AnyFailure, Category } from "./failure";
import type { Viewer } from "./viewer";

import {
  FAILURE_STATUS,
  isProceed,
  isFailure,
  bodies,
  poolBodies,
  befores,
  committedStages,
  SNAPSHOT,
  snapshots,
  customPlans,
  proceeding,
} from "./operations";
import type {
  Statement,
  AnyResult,
  AnyOp,
  CommandScope,
  Op,
  Plan,
  PoolScope,
  Prepared,
  Placeholders,
} from "./operations";

export { query, command } from "./operations";
export type { Op } from "./operations";

const pools = { auto: db, custom: customPlanDb } satisfies Record<Plan, ReadTx>;
const readsOf = (plan: Plan) => ({
  pool: pools[plan],
  read: <T>(statement: Prepared<T>, placeholders?: Placeholders) =>
    statement[plan].execute(placeholders),
});

export function prepared<T>(
  name: string,
  build: (pool: ReadTx) => { readonly prepare: (name: string) => Statement<T> },
): Prepared<T> {
  return {
    auto: build(pools.auto).prepare(name),
    custom: build(pools.custom).prepare(name),
  };
}

export async function ping(plan: Plan): Promise<void> {
  await pools[plan].execute(sql`select 1`);
}

type FailureResponse<F> = F extends {
  readonly category: infer C extends Category;
  readonly message: infer M;
}
  ? ElysiaCustomStatusResponse<(typeof FAILURE_STATUS)[C], M>
  : never;

class RollbackWith {
  readonly result: Err<unknown, AnyTaggedError>;

  constructor(result: Err<unknown, AnyTaggedError>) {
    this.result = result;
  }
}

function settle(result: AnyResult): Result<unknown, AnyFailure> {
  if (result.isOk()) return Result.ok(result.value);
  if (isFailure(result.error)) return Result.err(result.error);
  throw result.error;
}

function bodyOf(op: AnyOp) {
  const body = bodies.get(op);
  if (!body) panic(`${op.action} was not built by query() or command(), so it has no body to run`);
  return body;
}

async function readPool(op: AnyOp, viewer: Viewer, input: never, log: RequestLogger) {
  const body = poolBodies.get(op);
  if (!body) panic(`${op.action} has no pool query body to run`);
  const reads = readsOf(customPlans.has(op) ? "custom" : "auto");
  const scope: PoolScope = { viewer, ...reads, log };
  return settle(await body(scope as never, input));
}

async function runInTransaction(
  op: AnyOp,
  viewer: Viewer,
  input: never,
  log: RequestLogger,
): Promise<Result<unknown, AnyFailure>> {
  let handoff: unknown = input;
  const before = befores.get(op);
  if (before) {
    const first = await before(
      {
        viewer,
        ...readsOf("auto"),
        log,
        proceed: (value) => Result.ok(proceeding(value)),
      },
      input,
    );
    if (!isProceed(first)) return settle(first);
    handoff = first.value["~proceed"];
  }
  const stages = committedStages.get(op);
  if (stages) {
    const committed = await db.transaction((tx) =>
      stages.commitFirst(tx, viewer, handoff as never),
    );
    const stored = await stages.store(committed as never);
    if (stored.isErr()) return settle(stored);
    handoff = stored.value;
  }
  const body = bodyOf(op);
  try {
    const result = await db.transaction(
      async (tx) => {
        const scope: CommandScope = { viewer, tx, log };
        const answered = await body(scope as never, handoff as never);
        if (answered.isErr()) throw new RollbackWith(answered);
        return answered;
      },
      snapshots.has(op) ? SNAPSHOT : undefined,
    );
    return settle(result);
  } catch (error) {
    if (error instanceof RollbackWith) return settle(error.result);
    throw error;
  }
}

export async function run<I, T, F extends AnyFailure, M extends string>(
  viewer: Viewer,
  op: Op<I, T, F, M>,
  input: NoInfer<I>,
  log: RequestLogger,
): Promise<Result<T, F>> {
  const settled = poolBodies.has(op as AnyOp)
    ? await readPool(op as AnyOp, viewer, input as never, log)
    : await runInTransaction(op as AnyOp, viewer, input as never, log);
  return settled as Result<T, F>;
}

const loggedCauseSchema = z.object({
  message: z.string(),
  code: z.string().optional(),
  errno: z.string().optional(),
  detail: z.string().optional(),
  constraint: z.string().optional(),
  table: z.string().optional(),
  cause: z.unknown().optional(),
});

/** Error properties are often non-enumerable, so JSON logs need explicit cause fields. */
function errorCauses(error: Error) {
  const causes: Omit<z.infer<typeof loggedCauseSchema>, "cause" | "errno">[] = [];
  const seen = new Set<unknown>([error]);
  let current = error.cause;
  while (current !== undefined && !seen.has(current)) {
    seen.add(current);
    const parsed = loggedCauseSchema.safeParse(current);
    if (!parsed.success) {
      causes.push({ message: String(current) });
      break;
    }
    const { cause, errno, ...fields } = parsed.data;
    // Bun exposes Postgres SQLSTATE as errno, and its own driver error name as code.
    causes.push({ ...fields, code: errno ?? fields.code });
    current = cause;
  }
  return causes;
}

function logOperationError(log: RequestLogger, action: string, error: Error): void {
  log.error(error, { step: action });
  const causes = errorCauses(error);
  if (causes.length > 0) log.set({ errorCauses: causes });
  log.set({ outcome: "error" });
}

type Caller = { readonly viewer: Viewer; readonly log: RequestLogger };

export async function serve<I, T, F extends AnyFailure, M extends string>(
  caller: Caller,
  op: Op<I, T, F, M>,
  input: NoInfer<I>,
): Promise<T | FailureResponse<F> | ElysiaCustomStatusResponse<500, M>> {
  caller.log.set({
    action: caller.log.getContext().action ?? op.action,
    user: { id: caller.viewer.userId },
  });
  try {
    const result = await run(caller.viewer, op, input, caller.log);
    if (result.isOk()) {
      caller.log.set({ outcome: caller.log.getContext().outcome ?? "success" });
      return result.value;
    }
    caller.log.set({ outcome: result.error.category });
    return status(
      FAILURE_STATUS[result.error.category],
      result.error.message,
    ) as FailureResponse<F>;
  } catch (error) {
    logOperationError(
      caller.log,
      op.action,
      error instanceof Error ? error : new Error(String(error)),
    );
    return status(500, op.internalErrorMessage) as ElysiaCustomStatusResponse<500, M>;
  }
}

type SortColumn = AnyColumn | SQL | SQL.Aliased;
type Direction = "asc" | "desc";

type Fields = Readonly<Record<string, SortColumn>>;

type Total =
  | { readonly sum: SortColumn; readonly where?: SQL }
  | { readonly count: SQL }
  | { readonly value: SortColumn };
type Totals = Readonly<Record<string, Total>>;

type SortTerm = readonly [SortColumn, Direction];

type NullPastFirst<TRow, TNames extends PropertyKey> = {
  [K in keyof TRow]: K extends TNames ? TRow[K] | null : TRow[K];
};

type PageOf<
  TRows extends PgSelect,
  TTotals extends Totals,
  TOnlyOnFirst extends PropertyKey = never,
> = Page<NullPastFirst<Awaited<TRows>[number], TOnlyOnFirst>> & {
  readonly [K in keyof TTotals]: number;
};

type PageSource<TFields extends Fields, TRows extends PgSelect, TTotals extends Totals> = {
  readonly select: TFields;
  readonly rows: (fields: TFields) => TRows;
  readonly totals?: TTotals;
};

function windowTotal(total: Total): SQL<number> {
  if ("count" in total) {
    return sql<number>`COUNT(*) FILTER (WHERE ${total.count}) OVER ()`.mapWith(Number);
  }
  if ("value" in total) return sql<number>`${total.value}`.mapWith(Number);
  const filter = total.where ? sql` FILTER (WHERE ${total.where})` : sql``;
  return sql<number>`COALESCE(SUM(${total.sum})${filter} OVER (), 0)`.mapWith(Number);
}

const valuesOf = <T>(row: Readonly<Record<string, T>>, names: readonly string[]) =>
  Object.fromEntries(names.map((name) => [name, row[name]]));

const RESERVED_NAME = /^total_/u;

export async function paginateBy<
  TFields extends Fields,
  TRows extends PgSelect,
  TTotals extends Totals = Record<never, never>,
>(
  window: { readonly limit: number; readonly offset: number },
  source: PageSource<TFields, TRows, TTotals> & {
    readonly orderBy: readonly SortTerm[];
    readonly uniqueKey: SortTerm;
  },
): Promise<PageOf<TRows, TTotals>> {
  const keys = Object.keys(source.select);
  const reserved = keys.find((key) => RESERVED_NAME.test(key));
  if (reserved) panic(`paginateBy reserves the field name ${reserved}, which the list selected`);
  const totals = [
    ["totalCount", sql<number>`COUNT(*) OVER ()`.mapWith(Number)] as const,
    ...Object.entries(source.totals ?? {}).map(
      ([key, total]) => [key, windowTotal(total)] as const,
    ),
  ];
  const totalKeys = totals.map(([key]) => key);
  const totalFields = Object.fromEntries(totals.map(([key, total]) => [`total_${key}`, total]));
  const orderBy = [...source.orderBy, source.uniqueKey].map(([by, direction]) =>
    (direction === "asc" ? asc : desc)(by),
  );
  const fields = { ...source.select, ...totalFields } satisfies Fields;
  const rows = source.rows(fields as TFields);
  // Postgres computes windows before DISTINCT, so the totals would count duplicates.
  if (rows["config"].distinct) panic("paginateBy cannot page a DISTINCT source; page a subquery");
  const page = await rows
    .orderBy(...orderBy)
    .limit(window.limit)
    .offset(window.offset);
  const [first] = page;
  if (first) return pageOf(page, first);
  if (window.offset === 0) return pageOf([], {});
  const [firstRowWithTotals] = await source
    .rows(fields as TFields)
    .orderBy(...orderBy)
    .limit(1);
  if (!firstRowWithTotals) return pageOf([], {});
  const stillPastTheEnd = Number(firstRowWithTotals["total_totalCount"]) <= window.offset;
  if (stillPastTheEnd) return pageOf([], firstRowWithTotals);
  return paginateBy(window, source);

  function pageOf<T>(
    items: readonly Readonly<Record<string, T>>[],
    totalsRow: Readonly<Record<string, T>>,
  ) {
    const result: Page<unknown> = {
      items: items.map((row) => valuesOf(row, keys)),
      totalCount: Number(totalsRow["total_totalCount"] ?? 0),
      ...Object.fromEntries(totalKeys.map((key) => [key, Number(totalsRow[`total_${key}`] ?? 0)])),
    };
    return result as PageOf<TRows, TTotals>;
  }
}

export function paginate<
  TSort extends string,
  TFields extends Fields,
  TRows extends PgSelect,
  TTotals extends Totals = Record<never, never>,
  TOnlyOnFirst extends keyof TFields = never,
>(
  request: PageRequest<TSort>,
  source: PageSource<TFields, TRows, TTotals> & {
    readonly sortBy: { readonly [K in TSort]: SortColumn };
    readonly tiebreak: readonly [...SortColumn[], AnyPgColumn<{ isPrimaryKey: true }>];
    readonly onlyOnFirst?: { readonly count: number; readonly fields: readonly TOnlyOnFirst[] };
  },
): Promise<PageOf<TRows, TTotals, TOnlyOnFirst>> {
  const sort = source.sortBy[request.sort];
  const columns = [sort, ...source.tiebreak.filter((column) => column !== sort)];
  const { onlyOnFirst } = source;
  const order = sql.join(columns.map(request.order === "asc" ? asc : desc), sql`, `);
  const select = onlyOnFirst
    ? Object.fromEntries(
        Object.entries(source.select).map(([key, field]) => [
          key,
          onlyOnFirst.fields.some((name) => name === key)
            ? sql`CASE WHEN ROW_NUMBER() OVER (ORDER BY ${order}) <= ${onlyOnFirst.count} THEN ${field} END`
            : field,
        ]),
      )
    : source.select;
  const page = paginateBy(request, {
    select: select as TFields,
    rows: source.rows,
    orderBy: columns.slice(0, -1).map((column) => [column, request.order] as const),
    uniqueKey: [columns.at(-1) ?? sort, request.order],
    totals: source.totals,
  });
  return page as Promise<PageOf<TRows, TTotals, TOnlyOnFirst>>;
}
