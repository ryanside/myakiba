import { mock } from "bun:test";

/**
 * Imported by a test about what an outage shows. A read that got no answer is asked again without a wait. A
 * replay runs the test at revisions before the module, which ask nothing again.
 */
const askAgain = await import("@/lib/ask-again").catch(() => null);
if (askAgain) {
  await mock.module("@/lib/ask-again", () => ({ ...askAgain, askAgainDelay: () => 0 }));
  await mock.module("@/lib/pause", () => ({ pause: async () => {} }));
}
