import type { Query } from "drizzle-orm";
import type { PgSession } from "drizzle-orm/pg-core";
import type { createTestDatabase } from "./database";

type Prepared = { execute: <T>(...values: never[]) => Promise<T> };
type Prepare = (this: PgSession, query: Query, ...rest: never[]) => Prepared;

/**
 * Records each statement a route runs, in order, until the list is emptied. Call it before the
 * routers load, because they prepare some of theirs then.
 */
export function recordStatements(db: Awaited<ReturnType<typeof createTestDatabase>>): Query[] {
  const statements: Query[] = [];
  const sessions: { prepareQuery: Prepare } = Object.getPrototypeOf(db._.session);
  const prepareQuery = sessions.prepareQuery;
  sessions.prepareQuery = function (query, ...rest) {
    const prepared = prepareQuery.call(this, query, ...rest);
    const execute = prepared.execute.bind(prepared);
    prepared.execute = <T>(...values: never[]): Promise<T> => {
      statements.push(query);
      return execute<T>(...values);
    };
    return prepared;
  };
  return statements;
}
