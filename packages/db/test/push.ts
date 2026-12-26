import path from "node:path";

export const PUSH_TIMEOUT = 60_000;
const SCHEMA = path.join(import.meta.dir, "../src/schema");

// drizzle-kit 0.31.10 rewrites this default on every push of today's schema.
export const REPEATED_ON_EVERY_PUSH = [
  `ALTER TABLE "entry_to_item" ALTER COLUMN "roles" SET DEFAULT '{}'::text[]`,
];

export const PICTURE_LEDGER = [
  `CREATE TABLE "picture" (\n\t"owner_id" text NOT NULL,\n\t"key" text NOT NULL,\n\t"bytes" integer NOT NULL,\n\t"created_at" timestamp DEFAULT now() NOT NULL,\n\t"reserved_at" timestamp DEFAULT now() NOT NULL\n)`,
  `ALTER TABLE "item" ADD COLUMN "image_key" text`,
  `ALTER TABLE "picture" ADD CONSTRAINT "picture_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action`,
  `CREATE UNIQUE INDEX "picture_owner_id_key_idx" ON "picture" USING btree ("owner_id","key")`,
];

export const TRASH = [
  `CREATE TABLE "trash" (\n\t"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,\n\t"user_id" text NOT NULL,\n\t"batch_id" uuid NOT NULL,\n\t"kind" text NOT NULL,\n\t"title" text NOT NULL,\n\t"order_id" text,\n\t"version" integer NOT NULL,\n\t"snapshot" jsonb NOT NULL,\n\t"deleted_at" timestamp DEFAULT clock_timestamp() NOT NULL\n)`,
  `ALTER TABLE "trash" ADD CONSTRAINT "trash_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action`,
  `CREATE INDEX "trash_user_id_batch_id_idx" ON "trash" USING btree ("user_id","batch_id")`,
  `CREATE INDEX "trash_user_id_deleted_at_id_idx" ON "trash" USING btree ("user_id","deleted_at" DESC NULLS LAST,"id")`,
];

export const RELEASE_PRECISION = [
  `ALTER TABLE "item_release" ADD COLUMN "date_precision" text NOT NULL`,
  `ALTER TABLE "order" ADD COLUMN "release_date_precision" text DEFAULT 'day' NOT NULL`,
  `ALTER TABLE "item_release" ADD CONSTRAINT "item_release_date_precision_check" CHECK ("item_release"."date_precision" IN ('day', 'month', 'year'))`,
  `ALTER TABLE "order" ADD CONSTRAINT "order_release_date_precision_check" CHECK ("order"."release_date_precision" IN ('day', 'month', 'year'))`,
];

export const MANUAL_ORDER = [
  `ALTER TABLE "collection" ADD COLUMN "manual_rank" integer`,
  `ALTER TABLE "collection" ADD COLUMN "order_rank" integer`,
  `ALTER TABLE "order" ADD COLUMN "manual_rank" integer`,
  `ALTER TABLE "order" ADD COLUMN "board_place" numeric`,
  `ALTER TABLE "order" ADD COLUMN "board_date_place" numeric`,
];

export const COLLECTION_KEY_INDEXES = [
  `CREATE INDEX "collection_item_id_idx" ON "collection" USING btree ("item_id")`,
  `CREATE INDEX "collection_release_id_idx" ON "collection" USING btree ("release_id") WHERE "collection"."release_id" IS NOT NULL`,
];

export const COVERED_LINK_INDEX = [`DROP INDEX "entry_to_item_item_id_idx"`];

/** Pushes the app schema as push-schema.ts does: no TTY, so any prompt fails. */
export async function pushSchema(url: string) {
  const child = Bun.spawn(
    [
      "bunx",
      "drizzle-kit",
      "push",
      "--verbose",
      "--dialect=postgresql",
      `--schema=${SCHEMA}`,
      `--url=${url}`,
      "--schemaFilters=public",
    ],
    { cwd: path.join(import.meta.dir, ".."), stdin: "ignore", stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const output = `${stdout}\n${stderr}`;
  const [, executed = ""] = /current statements:\n([\s\S]*?)\n\n\S*\[/.exec(output) ?? [];
  // Push orders a migrated database's tables differently from a fresh one's.
  const statements = executed
    .replaceAll("--> statement-breakpoint", "")
    .split(/;\n/)
    .map((statement) => statement.trim().replace(/;$/, ""))
    .filter(Boolean)
    .toSorted();
  return {
    applied: ["Changes applied", "No changes detected"].some((done) => output.includes(done)),
    statements,
    output,
  };
}

export async function dbPush(url: string) {
  // Bun opens all ten of a pool's connections at once, and test files that run in parallel share
  // the server's 100, so push gets three.
  const capped = new URL(url);
  capped.searchParams.set("max", "3");
  const child = Bun.spawn(["bun", "src/scripts/push-schema.ts"], {
    cwd: path.join(import.meta.dir, ".."),
    env: { ...process.env, DATABASE_URL: capped.toString() },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, output: `${stdout}\n${stderr}` };
}
