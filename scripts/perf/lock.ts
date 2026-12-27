import { BAD_PATHS, clientAddress, sessionCookie, userId } from "./paths";
import type { Path } from "./paths";
import type { Side } from "./stack";

/** Headers a client can act on. Dates and lengths say nothing the body does not. */
const KEY_HEADERS = [
  "content-type",
  "cache-control",
  "pragma",
  "vary",
  "location",
  "www-authenticate",
  "retry-after",
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "access-control-expose-headers",
  "content-security-policy",
  "x-frame-options",
];
const AT_ONCE = 12;

/** The answer to each request, by who asked: `user path` to a hash of its status, headers and body. */
export type Lock = Readonly<Record<string, string>>;

/** The signed user, another collector, nobody, and a cookie whose signature is wrong. */
function lockedRequests(paths: readonly Path[]) {
  const asked = new Map<
    string,
    {
      readonly key: string;
      readonly path: string;
      readonly headers: Readonly<Record<string, string>>;
    }
  >();
  const ask = (who: string, path: string, cookie: string) => {
    const key = `${who} ${path}`;
    asked.set(key, { key, path, headers: { ...(cookie && { cookie }), ...clientAddress(who) } });
  };
  paths.forEach(({ user, path }, at) => {
    ask(user, path, sessionCookie(user));
    const other = userId(1 + ((at * 7) % 413));
    ask(other, path, sessionCookie(other));
    ask("nobody", path, "");
  });
  for (const path of BAD_PATHS) {
    ask(userId(1), path, sessionCookie(userId(1)));
    ask("nobody", path, "");
  }
  ask("forged", "/api/dashboard", sessionCookie(userId(1)).replace("perfuser0001", "perfuser0002"));
  return [...asked.values()];
}

async function answer(
  side: Side,
  path: string,
  sent: Readonly<Record<string, string>>,
): Promise<string> {
  const response = await fetch(`${side.url}${path}`, {
    headers: { ...sent, origin: "http://localhost:3000", accept: "application/json" },
    redirect: "manual",
  });
  // The session copy is encrypted with a new nonce each time, so only the cookie's name and attributes can match.
  const setCookies = response.headers
    .getSetCookie()
    .map((cookie) => cookie.replace(/[=][^;]*/u, ""));
  const headers = KEY_HEADERS.map((name) => `${name}: ${response.headers.get(name)}`);
  return [response.status, ...headers, ...setCookies, "", await response.text()].join("\n");
}

export async function takeLock(side: Side, paths: readonly Path[]): Promise<Lock> {
  const requests = lockedRequests(paths);
  const lock: Record<string, string> = {};
  let next = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let request = requests[next++]; request; request = requests[next++]) {
        lock[request.key] = Bun.hash(await answer(side, request.path, request.headers)).toString(
          36,
        );
      }
    }),
  );
  return lock;
}

export const brokenKeys = (recorded: Lock, now: Lock): string[] =>
  [...new Set([...Object.keys(recorded), ...Object.keys(now)])].filter(
    (key) => recorded[key] !== now[key],
  );
