import { BASE_ERROR_CODES } from "better-auth";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import type { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tryGetCurrentAuthEndpointContext } from "@better-auth/core/context";
import * as z from "zod";

type Database = ReturnType<typeof drizzleAdapter>;
type Adapter = ReturnType<Database>;

const uniqueViolationSchema = z.object({ cause: z.object({ errno: z.literal("23505") }) });
const signInSchema = z.object({
  providerId: z.string(),
  accountId: z.string(),
  userId: z.string(),
});
type SignIn = z.infer<typeof signInSchema>;
const newUserSchema = z.object({ email: z.string() });

/** The same person's sign-in that another request saved first. Another person's stays an error. */
async function savedSignIn<R>(adapter: Adapter, signIn: SignIn, refusal: Error) {
  const saved = await adapter.findOne<R>({
    model: "account",
    where: Object.entries(signIn).map(([field, value]) => ({ field, value })),
  });
  if (!saved) throw refusal;
  return saved;
}

async function refuseTakenEmail(adapter: Adapter, email: string): Promise<void> {
  const taken = await adapter.findOne({ model: "user", where: [{ field: "email", value: email }] });
  if (taken) {
    throw APIError.from("BAD_REQUEST", BASE_ERROR_CODES.USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL);
  }
}

/**
 * Better Auth looks for a row and then creates it, so of two requests at once one hits a unique key.
 * That request answers here what it would have answered had it come later. Only an admin is told that
 * an email is taken: sign-up must not say so, and a Google callback needs the error as it is to send
 * the browser to the sign-in page.
 *
 * It changes the adapter it is given, because Better Auth's transactions hold that very object and
 * would create past a copy.
 */
export function answerCreateRaces(database: Database): Database {
  return (options: BetterAuthOptions) => {
    const adapter = database(options);
    const { create } = adapter;
    adapter.create = async (row) => {
      try {
        return await create(row);
      } catch (error) {
        const hitUniqueKey = uniqueViolationSchema.safeParse(error).success;
        if (!(error instanceof Error) || !hitUniqueKey) throw error;
        if (row.model === "account") {
          return await savedSignIn(adapter, signInSchema.parse(row.data), error);
        }
        if (
          row.model === "user" &&
          tryGetCurrentAuthEndpointContext()?.path === "/admin/create-user"
        ) {
          await refuseTakenEmail(adapter, newUserSchema.parse(row.data).email);
        }
        throw error;
      }
    };
    return adapter;
  };
}
