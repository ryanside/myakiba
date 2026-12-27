import * as z from "zod";
import { WRITE_LIMITS } from "../shared/write-limits";

const shopTermSchema = z.object({
  value: z.string(),
  uses: z.number().int(),
  ownedUses: z.number().int(),
  orderUses: z.number().int(),
  lastUsedAt: z.string(),
});

const tagTermSchema = z.object({
  value: z.string(),
  uses: z.number().int(),
  ownedUses: z.number().int(),
  lastUsedAt: z.string(),
});

const scaleTermSchema = z.object({
  value: z.string(),
  ownedUses: z.number().int(),
});

export type ShopTerm = z.infer<typeof shopTermSchema>;
export type TagTerm = z.infer<typeof tagTermSchema>;

export const vocabularyResponseSchema = z.object({
  shops: z.array(shopTermSchema),
  unassignedShop: shopTermSchema.pick({ ownedUses: true, orderUses: true }),
  tags: z.array(tagTermSchema),
  scales: z.array(scaleTermSchema),
});

export type VocabularyResponse = z.infer<typeof vocabularyResponseSchema>;

export const renameShopSchema = z
  .strictObject({
    from: z
      .array(z.string().min(1, "Shop is required").max(WRITE_LIMITS.shop))
      .min(1, "Shop is required")
      .max(WRITE_LIMITS.shops)
      .refine((from) => new Set(from).size === from.length, { error: "Shops must be unique" }),
    to: z.string().trim().min(1, "Shop is required").max(WRITE_LIMITS.shop),
  })
  .refine(({ from, to }) => !from.includes(to), { error: "The new name matches an old one" });

export type RenameShop = z.infer<typeof renameShopSchema>;

export type ShopUses = { readonly collectionItems: number; readonly orders: number };
