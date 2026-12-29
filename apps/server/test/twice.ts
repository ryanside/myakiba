import { sql } from "drizzle-orm";
import { decodeJson } from "@myakiba/utils/parse-json";
import type { JsonValue } from "@myakiba/utils/parse-json";
import { holdOpen } from "./lock-waits";

export type Dump = { readonly [table: string]: readonly JsonValue[] };

const DEADLINE_MS = 10_000;

async function database() {
  const { db } = await import("@myakiba/db/client");
  return db;
}

async function publicTables(): Promise<string[]> {
  const db = await database();
  const tables = await db.execute<{ name: string }>(
    sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`,
  );
  return tables.map(({ name }) => name);
}

export async function everyRow(): Promise<Dump> {
  const db = await database();
  const tables = await publicTables();
  const dumped = await Promise.all(
    tables.map(async (table) => {
      const rows = await db.execute<{ row: JsonValue }>(
        sql`SELECT to_jsonb(t) AS row FROM ${sql.identifier(table)} t`,
      );
      return [table, rows.map(({ row }) => row)] as const;
    }),
  );
  return Object.fromEntries(dumped);
}

const TIMESTAMP = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}[\d.]*Z?/gu;
const GENERATED = [
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gu,
  /\b[a-p][a-z2-7]{23}\b/gu,
  /\b[A-Za-z0-9]{32}\b/gu,
];

/** Two runs never get the same generated ids and times, so those become the same words in both. */
export function comparable(after: Dump, before: Dump, fixedIds: readonly string[] = []): Dump {
  const earlier = JSON.stringify(before);
  const nameless = (row: JsonValue) =>
    GENERATED.reduce(
      (text, pattern) =>
        text.replaceAll(pattern, (id) => (fixedIds.includes(id) ? id : "a generated id")),
      JSON.stringify(row).replaceAll(TIMESTAMP, (time) =>
        earlier.includes(time) ? "a time before" : "a new time",
      ),
    );
  return Object.fromEntries(
    Object.entries(after).map(([table, rows]) => [
      table,
      rows
        .map(nameless)
        .toSorted()
        .map((row) => decodeJson(row).unwrap()),
    ]),
  );
}

type Send<T> = () => Promise<T>;

async function together<T>(first: Send<T>, second: Send<T>): Promise<[T, T]> {
  return Promise.all([first(), second()]);
}

async function oneAfterTheOther<T>(first: Send<T>, second: Send<T>): Promise<[T, T]> {
  return [await first(), await second()];
}

/**
 * Sends both while every table refuses locks and writes but still answers reads, and lets go once
 * neither can get further. So both have read the state before either of them changed it.
 */
async function bothPastTheirReads<T>(first: Send<T>, second: Send<T>): Promise<[T, T]> {
  const db = await database();
  const names = await publicTables();
  const tables = sql.join(
    names.map((table) => sql.identifier(table)),
    sql`, `,
  );
  const release = await holdOpen((tx) => tx.execute(sql`LOCK TABLE ${tables} IN EXCLUSIVE MODE`));
  let finished = 0;
  const counted = async (send: Send<T>) => {
    try {
      return await send();
    } finally {
      finished += 1;
    }
  };
  const both = Promise.all([counted(first), counted(second)]);
  try {
    const deadline = Date.now() + DEADLINE_MS;
    for (;;) {
      const [row] = await db.execute<{ waiting: number }>(
        sql`SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND datname = current_database()`,
      );
      if ((row?.waiting ?? 0) + finished >= 2) break;
      if (Date.now() > deadline) throw new Error("A request neither finished nor reached a lock");
      await Bun.sleep(1);
    }
  } finally {
    await release();
  }
  return both;
}

export const MEETINGS = [
  ["both past their reads", bothPastTheirReads],
  ["at once", together],
  ["at once, again", together],
  ["at once, a third time", together],
  ["one after the other", oneAfterTheOther],
] as const;
