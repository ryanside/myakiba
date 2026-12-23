import * as z from "zod";
import { WRITE_LIMITS } from "./write-limits";

export const positionOrderInputSchema = z.strictObject({
  movedIds: z
    .array(z.string().trim().min(1).max(WRITE_LIMITS.id))
    .min(1)
    .max(WRITE_LIMITS.ids)
    .refine((movedIds) => new Set(movedIds).size === movedIds.length, {
      error: "Moved IDs must be unique",
    }),
  anchorId: z.string().trim().min(1).max(WRITE_LIMITS.id).nullable(),
  placement: z.enum(["before", "after"]),
});

export type PositionOrderInput = z.infer<typeof positionOrderInputSchema>;
