import { MAX_PICK_TITLE } from "@myakiba/contracts/add/constants";
import { itemPageHtmlSchema } from "@myakiba/contracts/mfc-items/schema";
import { mfcItemIdSchema, portPictureSchema } from "@myakiba/mfc/bridge";
import * as z from "zod";

export const pickCaptureSchema = z.strictObject({
  mfcItemId: mfcItemIdSchema,
  title: z.string().max(MAX_PICK_TITLE).nullable(),
  html: itemPageHtmlSchema,
  picture: portPictureSchema.nullable(),
});

export const fromMfcPageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("mfc-hello") }),
  z.strictObject({ type: z.literal("mfc-pick"), capture: pickCaptureSchema }),
  z.strictObject({ type: z.literal("mfc-unpick"), mfcItemId: mfcItemIdSchema }),
]);

export const mfcPageStateSchema = z.strictObject({
  picked: z.boolean(),
  count: z.number().int().nonnegative(),
  full: z.boolean(),
  refused: z.enum(["full", "storage_failed"]).nullable(),
});

export const PICKS_UNREADABLE = "storage_failed";

export const mfcPageAnswerSchema = z.union([mfcPageStateSchema, z.literal(PICKS_UNREADABLE)]);
