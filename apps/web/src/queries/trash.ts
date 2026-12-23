import type { PurgeBody, RestoreBody } from "@myakiba/contracts/trash/schema";
import { call } from "@/data/api";
import { app } from "@/lib/treaty-client";

export function getTrash(limit: number, offset: number) {
  return call(app.api.trash.get({ query: { limit, offset } }), {
    fallback: "Failed to load Trash",
    empty: "Failed to load Trash",
  });
}

export function restoreTrash(body: RestoreBody) {
  return call(app.api.trash.restore.post(body), {
    fallback: "Failed to restore",
    empty: "Failed to restore",
  });
}

export function purgeTrash(body: PurgeBody) {
  return call(app.api.trash.delete(body), { fallback: "Failed to delete from Trash" });
}
