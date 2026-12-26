import { useState } from "react";
import { authClient, decodeAuth } from "@/lib/auth-client";

/**
 * A form's check that a username is free. Only an answer about the username is an error. A check
 * that got no answer is a notice, because the server checks the username again when it saves.
 */
export function useUsernameCheck() {
  const [notices, setNotices] = useState<ReadonlyMap<string, string | undefined>>(new Map());
  // By username, since an older check can answer after a newer one.
  const setNotice = (username: string, notice?: string) =>
    setNotices((all) => new Map(all).set(username, notice));

  const problemWith = async (username: string): Promise<string | undefined> => {
    const checked = await decodeAuth(() => authClient.isUsernameAvailable({ username }));
    if (checked.isOk()) {
      setNotice(username);
      return checked.value.available === false ? "Username is already taken" : undefined;
    }
    if (checked.error.status === 422) return checked.error.message;
    setNotice(username, checked.error.message || "Couldn't check that username");
    return undefined;
  };

  const noticeFor = (username: string) => notices.get(username);

  return { problemWith, noticeFor };
}
