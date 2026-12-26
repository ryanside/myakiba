import { useEffect, useRef } from "react";
import type { AnyRouter } from "@tanstack/react-router";
import { Result } from "better-result";
import { forgetAccountStorage } from "@/lib/account-storage";
import { authClient, classifySession, recheckOnReturn } from "@/lib/auth-client";
import { forgetDeletions } from "@/data/undo";
import { useClearServerData, useResetServerData } from "@/data/resources/session";
import type { SessionSource } from "@/lib/session";
import { setSignedInAccount } from "@/lib/signed-in-account";
import { toast } from "@/components/ui/toast";
import { SessionReloadFailed } from "@/lib/errors/session-reload-failed";

export function SessionWatch({ router, sessions }: { router: AnyRouter; sessions: SessionSource }) {
  const sessionState = authClient.useSession();
  const { data: session } = sessionState;
  const state = classifySession(sessionState);
  const userId = session?.user.id ?? null;
  const settled = useRef(false);
  const confirmedUserId = useRef<string | null>(null);
  const clearServerData = useClearServerData();
  const resetServerData = useResetServerData();

  useEffect(() => {
    if (state === "pending") return;
    // Before anything reads for this account, and before the last one's page can paint an answer.
    setSignedInAccount(userId);
    let resetting: Promise<void> | undefined;
    if (confirmedUserId.current !== null && confirmedUserId.current !== userId) {
      forgetAccountStorage();
      forgetDeletions();
      toast.close();
      // Reads on screen keep their data through a clear, so another account resets them instead.
      if (userId === null) clearServerData();
      else resetting = resetServerData();
    }
    confirmedUserId.current = userId;
    sessions.settle({ session, unavailable: state === "unavailable" });
    if (!settled.current) {
      settled.current = true;
      return;
    }
    async function reload() {
      const reloaded = await Result.tryPromise({
        try: () => Promise.all([resetting, router.invalidate()]),
        catch: (cause) => new SessionReloadFailed({ cause }),
      });
      if (reloaded.isErr()) toast.add({ type: "error", title: reloaded.error.message });
    }
    void reload();
  }, [router, sessions, session, userId, state, clearServerData, resetServerData]);

  useEffect(recheckOnReturn, []);

  return null;
}
