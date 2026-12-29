import path from "node:path";

const signedInAt = "2026-01-05T00:00:00.000Z";
export const session = {
  user: {
    id: "user-1",
    name: "Collector",
    email: "collector@example.com",
    emailVerified: true,
    username: "collector",
    createdAt: signedInAt,
    updatedAt: signedInAt,
    currency: "USD",
    locale: "en-US",
    dateFormat: "MM/DD/YYYY",
    hasSeenOnboarding: true,
  },
  session: {
    id: "session-1",
    userId: "user-1",
    token: "token",
    expiresAt: "2099-01-05T00:00:00.000Z",
    createdAt: signedInAt,
    updatedAt: signedInAt,
  },
};

export function buildApp(out: string, serverUrl: string): void {
  const build = Bun.spawnSync(
    [
      "env",
      `VITE_SERVER_URL=${serverUrl}`,
      "VITE_TURNSTILE_SITE_KEY=e2e",
      "bun",
      "run",
      "vite",
      "build",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "error",
    ],
    {
      cwd: path.join(import.meta.dir, ".."),
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error("The app did not build");
}
