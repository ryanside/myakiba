import { beforeEach, expect, test } from "bun:test";
import { createRequestLogger, initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { createTestDatabase } from "../../test/database";

initLogger({ enabled: false });

const db = await createTestDatabase();
const { serve } = await import("@/domain/kernel");
const { Viewer } = await import("@/domain/viewer");
const { Analytics } = await import("./analytics/module");

const userId = "user-1";
const caller = () => ({
  viewer: Viewer.fromSession({ user: { id: userId } }),
  log: createRequestLogger(),
});

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
});

test("relating a section to itself answers 400", async () => {
  expect(
    await serve(caller(), Analytics.sectionRelationships, {
      sectionName: "origins",
      relatedSection: "origins",
      match: "Vocaloid",
      limit: 10,
      offset: 0,
    }),
  ).toMatchObject({ code: 400, response: "Related section must differ from source section" });
});
