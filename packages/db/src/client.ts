import * as authSchema from "./schema/auth";
import * as figureSchema from "./schema/figure";
import { drizzle } from "drizzle-orm/bun-sql";
import { SQL } from "bun";
import { env } from "@myakiba/env/shared";

const schema = {
  ...authSchema,
  ...figureSchema,
};

const client = new SQL({
  url: env.DATABASE_URL,
});

export const db = drizzle({ client, schema });

/**
 * Postgres plans each statement again for the values it is called with, instead of keeping one
 * plan for every collector. The kernel sends it the reads of a query with `plan: "custom"`.
 *
 * Seven connections, because the Dashboard sends seven reads at once and fewer would make one
 * request wait for itself. Bun opens them all on first use, beside the ten of `db`.
 */
const customPlanClient = new SQL({
  url: env.DATABASE_URL,
  max: 7,
  connection: { plan_cache_mode: "force_custom_plan" },
});

export const customPlanDb = drizzle({ client: customPlanClient, schema });
