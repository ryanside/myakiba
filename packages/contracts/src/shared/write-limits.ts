import * as z from "zod";

export const WRITE_LIMITS = {
  title: 1000,
  shop: 200,
  shops: 100,
  notes: 10_000,
  tag: 100,
  tags: 100,
  label: 200,
  id: 64,
  ids: 5000,
  name: 100,
  imageUrl: 2048,
} as const;

export const idListSchema = z.array(z.string().max(WRITE_LIMITS.id)).max(WRITE_LIMITS.ids);
