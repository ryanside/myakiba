import { SEARCH_MAX_LENGTH } from "@myakiba/contracts/shared/constants";
import * as z from "zod";
import { isInternalPath } from "./auth-redirect-url";

const MAX_RETURN_PATH = 2048;

const preset = <T extends z.ZodType>(schema: T) =>
  z.union([schema, z.unknown().transform((): z.output<T> | undefined => undefined)]).optional();

export const addSearchSchema = z.object({
  to: preset(
    z.union([
      z.enum(["collection", "order-new", "wishlist", "none"]),
      z.string().regex(/^order:[a-z0-9]{8,64}$/),
    ]),
  ),
  item: preset(z.string().regex(/^[a-z0-9]{8,64}$/)),
  mfc: preset(z.coerce.number().int().positive()),
  q: preset(z.string().trim().max(SEARCH_MAX_LENGTH)),
  from: preset(z.literal("mfc")),
  returnTo: preset(z.string().max(MAX_RETURN_PATH).refine(isInternalPath)),
});

export type AddSearch = z.infer<typeof addSearchSchema>;
