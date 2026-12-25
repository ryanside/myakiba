import { expect, test } from "bun:test";
import server from "../apps/server/package.json";
import turbo from "../apps/server/turbo.json";

test("the server's cached type check depends on every workspace package it uses", () => {
  const used = Object.entries({ ...server.dependencies, ...server.devDependencies })
    .filter(([name, version]) => version.startsWith("workspace:") && name !== "web")
    .map(([name]) => `${name}#check-types`);
  expect(turbo.tasks["check-types"].dependsOn.toSorted()).toEqual(used.toSorted());
});
