import * as z from "zod";

/** What Better Auth adds to the page's URL when a Google sign-in comes back failed. */
export const googleErrorSearch = {
  /** Its code, `access_denied` for Cancel. */
  error: z.coerce.string().optional(),
  /** Google's own words for it, which no page shows. */
  error_description: z.coerce.string().optional(),
  /** Set when the server has forgotten the page the sign-in started on. */
  forgotten: z.coerce.boolean().optional(),
};
