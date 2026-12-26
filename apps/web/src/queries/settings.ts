import { dataOf } from "@/data/api";
import { app } from "@/lib/treaty-client";

export function getAccountType() {
  return dataOf(app.api.settings["account-type"].get(), "Failed to get account type");
}
