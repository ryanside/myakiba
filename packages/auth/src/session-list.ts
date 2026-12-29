import * as z from "zod";
import type { redis } from "@myakiba/redis/client";
import { decodeJson } from "@myakiba/utils/parse-json";

const LIST_KEY = "active-sessions-";
const SESSION_TOKEN = /^[A-Za-z0-9]{32}$/u;

/**
 * KEYS: the list, then the session to delete, if any.
 * ARGV: the time now, the sessions to add, the token to leave out.
 */
const REWRITE_LIST = `
local now, removed = tonumber(ARGV[1]), ARGV[3]
local expiries = {}
local function add(json)
  local decoded, sessions = pcall(cjson.decode, json)
  if not decoded or type(sessions) ~= "table" then return end
  for _, session in ipairs(sessions) do
    if session.token ~= removed and session.expiresAt > now then
      expiries[session.token] = math.max(expiries[session.token] or 0, session.expiresAt)
    end
  end
end
add(redis.call("GET", KEYS[1]) or "[]")
add(ARGV[2])

local list = {}
for token, expiresAt in pairs(expiries) do
  list[#list + 1] = { token = token, expiresAt = expiresAt }
end
table.sort(list, function(a, b) return a.expiresAt < b.expiresAt end)

if #list == 0 then
  redis.call("DEL", KEYS[1])
else
  redis.call("SET", KEYS[1], cjson.encode(list), "PX", list[#list].expiresAt - now)
end
if KEYS[2] then redis.call("DEL", KEYS[2]) end
`;

const storedSessionSchema = z.object({ session: z.object({ userId: z.string() }) });

type Client = Pick<typeof redis, "get" | "set" | "del" | "eval">;

/**
 * Better Auth keeps a user's sessions in one list, which it reads, changes and writes back, so of
 * two sign-ins at once one was missing from it. Here a write only adds to the list and a deleted
 * session takes itself off, each in one step.
 */
export function sessionStorage(client: Client) {
  return {
    set: async (key: string, value: string, ttl?: number): Promise<void> => {
      if (key.startsWith(LIST_KEY)) {
        await client.eval(REWRITE_LIST, 1, key, Date.now(), value, "");
      } else if (ttl) await client.set(key, value, "EX", ttl);
      else await client.set(key, value);
    },
    /** Better Auth deletes a list it read as empty, and a session may have joined it since. */
    delete: async (key: string): Promise<void> => {
      if (key.startsWith(LIST_KEY)) {
        await client.eval(REWRITE_LIST, 1, key, Date.now(), "[]", "");
        return;
      }
      const stored = SESSION_TOKEN.test(key) ? await client.get(key) : null;
      const session = storedSessionSchema.safeParse(stored && decodeJson(stored).unwrapOr(null));
      if (!session.success) {
        await client.del(key);
        return;
      }
      const list = `${LIST_KEY}${session.data.session.userId}`;
      await client.eval(REWRITE_LIST, 2, list, key, Date.now(), "[]", key);
    },
  };
}
