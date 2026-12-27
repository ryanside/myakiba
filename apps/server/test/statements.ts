import type { Query } from "drizzle-orm";
import type { PgSession } from "drizzle-orm/pg-core";
import type { createTestDatabase } from "./database";

type Prepared = { execute: <T>(...values: never[]) => Promise<T> };
type Prepare = (this: PgSession, query: Query, ...rest: never[]) => Prepared;

export async function recordStatements<Routers>(
  db: Awaited<ReturnType<typeof createTestDatabase>>,
  importRouters: () => Promise<Routers>,
): Promise<{ readonly statements: Query[]; readonly routers: Routers }> {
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
  return { statements, routers: await importRouters() };
}
