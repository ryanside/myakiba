import { useState } from "react";
import { authClient, decodeAuth } from "@/lib/auth-client";

export function useUsernameCheck() {
  const [notices, setNotices] = useState<ReadonlyMap<string, string | undefined>>(new Map());
  const setNotice = (username: string, notice?: string) =>
    setNotices((all) => new Map(all).set(username, notice));

  const problemWith = async (username: string): Promise<string | undefined> => {
    const checked = await decodeAuth(() => authClient.isUsernameAvailable({ username }));
    if (checked.isOk()) {
      setNotice(username);
      return checked.value.available === false ? "Username is already taken" : undefined;
    }
    if (checked.error.status === 422) return checked.error.shown ?? "Username is invalid";
    setNotice(username, checked.error.shown || "Couldn't check that username");
    return undefined;
  };

  const noticeFor = (username: string) => notices.get(username);

  return { problemWith, noticeFor };
}
