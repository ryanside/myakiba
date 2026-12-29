import { expect, test } from "bun:test";
import { snapshot, testDatabases } from "../../test/database";
import {
  ACCOUNT_KEY,
  COLLECTION_KEY_INDEXES,
  COVERED_LINK_INDEX,
  MANUAL_ORDER,
  PICTURE_LEDGER,
  PUSH_TIMEOUT,
  REPEATED_ON_EVERY_PUSH,
  TRASH,
  USER_FORMAT_CHECKS,
  pushSchema,
} from "../../test/push";
import { ownerGuardsInstalled, ownershipMismatches } from "../../test/ownership";
import { migratePaid } from "../paid/migrate";
import { migrateOrderPaid } from "../paid/order-paid";
import { migrateReleasePrecision } from "../release-precision/migrate";
import { isItemOwnershipMigrated, migrateItemOwnership } from "./migrate";
import { seedSharedItems } from "./seed";

const databases = testDatabases();

test(
  "pushes the owned schema onto a migrated database with no prompt and no lost row",
  async () => {
    const seeded = await databases.legacyTemplate(seedSharedItems);
    const { sql, url } = await databases.create(seeded);
    await migrateItemOwnership(sql);
    await migratePaid(sql);
    await migrateOrderPaid(sql);
    await migrateReleasePrecision(sql);
    const before = await snapshot(sql);
    expect(await ownerGuardsInstalled(sql)).toBe(true);
    expect(await pushSchema(url)).toMatchObject({
      applied: true,
      statements: [
        ...REPEATED_ON_EVERY_PUSH,
        ...PICTURE_LEDGER,
        ...TRASH,
        ...MANUAL_ORDER,
        ...COLLECTION_KEY_INDEXES,
        ...COVERED_LINK_INDEX,
        ...USER_FORMAT_CHECKS,
        ...ACCOUNT_KEY,
      ].toSorted(),
    });
    const after = await snapshot(sql);
    expect(after.rows).toEqual({ ...before.rows, picture: "", trash: "" });
    expect(after.triggers).toEqual(before.triggers);
    expect(after.functions).toEqual(before.functions);
    expect(await isItemOwnershipMigrated(sql)).toBe(true);
    expect(await ownershipMismatches(sql)).toEqual([]);
    expect(await pushSchema(url)).toMatchObject({
      applied: true,
      statements: REPEATED_ON_EVERY_PUSH,
    });
    expect(await snapshot(sql)).toEqual(after);
  },
  PUSH_TIMEOUT,
);
