import type { PurgeBody, RestoreBody } from "@myakiba/contracts/trash/schema";
import { call, dataOf } from "@/data/api";
import { app } from "@/lib/treaty-client";

export function getTrash(limit: number, offset: number) {
  return dataOf(app.api.trash.get({ query: { limit, offset } }), "Failed to load Trash");
}

export function restoreTrash(body: RestoreBody) {
  return dataOf(app.api.trash.restore.post(body), "Failed to restore");
}

export function purgeTrash(body: PurgeBody) {
  return call(app.api.trash.delete(body), { fallback: "Failed to delete from Trash" });
}
