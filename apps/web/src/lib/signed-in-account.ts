import { createContext, use, useSyncExternalStore } from "react";

let signedIn: string | null = null;
let lastShown: string | null = null;
let sendingFor: { readonly account: string | null } | null = null;
const listeners = new Set<() => void>();

/** The account whose data this page holds. It changes as the last account's data is dropped. */
export const signedInAccount = () => signedIn;

export function setSignedInAccount(account: string | null) {
  signedIn = account;
  lastShown = account ?? lastShown;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSignedInAccount = () => useSyncExternalStore(subscribe, signedInAccount);

/** The account signed in last, still so after its sign-out, which is the one requests go out for. */
export const useLastSignedInAccount = () => useSyncExternalStore(subscribe, () => lastShown);

const ShownAccount = createContext<string | null>(null);

/** Says whose pages these are. The `(app)` layout sets it, and mounts again for another account. */
export const ShownAccountProvider = ShownAccount.Provider;

/** The account whose page the component is in, signed in or not. A public page is nobody's. */
export const useShownAccount = () => use(ShownAccount);

/** The account of the `sendFor` this runs in, or null outside one. */
export const accountSentFor = () => sendingFor?.account ?? null;

/**
 * The account a request sent now is for. The last account's page stays up after its sign-out
 * until the login page is ready, so its requests still name it.
 */
export const accountToSendFor = () => (sendingFor ? sendingFor.account : lastShown);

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
