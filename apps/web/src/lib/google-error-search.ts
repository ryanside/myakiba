import * as z from "zod";

export const googleErrorSearch = {
  error: z.coerce.string().optional(),
  error_description: z.coerce.string().optional(),
  forgotten: z.coerce.boolean().optional(),
};
