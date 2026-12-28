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
 * The Dashboard sends seven reads at once, and with fewer connections one request would wait for
 * itself. Bun opens all seven on first use, beside the ten of `db`.
 */
const customPlanClient = new SQL({
  url: env.DATABASE_URL,
  max: 7,
  connection: { plan_cache_mode: "force_custom_plan" },
});

export const customPlanDb = drizzle({ client: customPlanClient, schema });
