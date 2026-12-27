import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { env } from "@myakiba/env/server";

const PICTURE_BASE_URL = (
  env.AWS_BUCKET_URL ?? `https://${env.AWS_BUCKET_NAME}.s3.${env.AWS_BUCKET_REGION}.amazonaws.com`
).replace(/\/+$/u, "");

// A literal, not a bound value, so every use of the expression reads the same, as DISTINCT ON
// and ORDER BY need. The URL comes from the server's own config.
const BASE_LITERAL = sql.raw(`'${PICTURE_BASE_URL.replaceAll("'", "''")}/'`);

export function itemImageSql(alias = "item"): SQL<string | null> {
  const row = sql.identifier(alias);
  return sql<
    string | null
  >`(CASE WHEN ${row}.image_key IS NULL THEN ${row}.image ELSE ${BASE_LITERAL} || ${row}.image_key END)`;
}
