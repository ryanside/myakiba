import { dataOf } from "@/data/api";
import { app } from "@/lib/treaty-client";

export function getVersion() {
  return dataOf(app.api.version.get(), "Failed to get version");
}
