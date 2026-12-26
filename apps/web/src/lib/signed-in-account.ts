import { useMemo, useSyncExternalStore } from "react";

let signedIn: string | null = null;
let sendingFor: { readonly account: string | null } | null = null;
const listeners = new Set<() => void>();

/** The account whose data this page holds. It changes as the last account's data is dropped. */
export const signedInAccount = () => signedIn;

export function setSignedInAccount(account: string | null) {
  signedIn = account;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSignedInAccount = () => useSyncExternalStore(subscribe, signedInAccount);

/** The account the component was opened for, which stays its own after another signs in. */
export function useShownAccount(): string | null {
  return useMemo(() => signedIn, []);
}

/** The account a request sent now is for. */
export const accountToSendFor = () => (sendingFor ? sendingFor.account : signedIn);

/**
 * Runs `send` for `account`, so a write that waited goes out as the account that made it. It
 * covers the requests `send` makes before its first await.
 */
export function sendFor<Value>(account: string | null, send: () => Value): Value {
  const outer = sendingFor;
  sendingFor = { account };
  try {
    return send();
  } finally {
    sendingFor = outer;
  }
}
