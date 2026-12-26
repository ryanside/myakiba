import { useState } from "react";
import { authClient, decodeAuth } from "@/lib/auth-client";

/**
 * A form's check that a username is free. Only an answer about the username is an error. A check
 * that got no answer is a notice, because the server checks the username again when it saves.
 */
export function useUsernameCheck() {
  const [failed, setFailed] = useState<{ readonly username: string; readonly message: string }>();

  const problemWith = async (username: string): Promise<string | undefined> => {
    const checked = await decodeAuth(() => authClient.isUsernameAvailable({ username }));
    if (checked.isOk()) {
      setFailed(undefined);
      return checked.value.available === false ? "Username is already taken" : undefined;
    }
    if (checked.error.status === 422) return checked.error.message;
    setFailed({ username, message: checked.error.message || "Couldn't check that username" });
    return undefined;
  };

  const noticeFor = (username: string) =>
    failed?.username === username ? failed.message : undefined;

  return { problemWith, noticeFor };
}
