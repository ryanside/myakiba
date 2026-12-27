import { and, eq } from "drizzle-orm";
import { account } from "@myakiba/db/schema/auth";
import { Result } from "better-result";
import { query } from "@/domain/kernel";

export const Settings = {
  accountType: query(
    { action: "settings.getAccountType", internalErrorMessage: "Failed to check account type" },
    async (scope) => {
      const [credentialAccount] = await scope.pool
        .select()
        .from(account)
        .where(and(eq(account.userId, scope.viewer.userId), eq(account.providerId, "credential")))
        .limit(1);

      return Result.ok({ hasCredentialAccount: !!credentialAccount });
    },
  ),
};
