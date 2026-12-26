import { getVersion } from "@/queries/version";
import { rootedRead } from "../client";

export const version = {
  current: rootedRead("version", {
    key: () => ["version"] as const,
    load: getVersion,
    refetchInterval: 60 * 1000,
    retry: false,
  }),
};
