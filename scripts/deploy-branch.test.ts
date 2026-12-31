import { expect, test } from "bun:test";
import path from "node:path";

type Job = { if?: string; permissions?: Record<string, string> };

const workflow: { jobs: Record<string, Job> } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "../.github/workflows/deploy-production.yml")).text(),
);

test("a deploy started by hand from another branch publishes no image and calls no webhook", () => {
  const releases = Object.entries(workflow.jobs).filter(
    ([, job]) =>
      job.permissions?.packages === "write" || JSON.stringify(job).includes("COOLIFY_TOKEN"),
  );
  expect(releases.map(([name]) => name)).toEqual(["build-images", "deploy"]);
  expect(releases.map(([, job]) => job.if ?? "runs from any branch")).toEqual([
    `\${{ github.ref == 'refs/heads/main' }}`,
    `\${{ vars.COOLIFY_DEPLOY_ENABLED == 'true' && github.ref == 'refs/heads/main' }}`,
  ]);
});
