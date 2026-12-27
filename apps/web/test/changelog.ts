import { mock } from "bun:test";

type Entry = {
  readonly slug: string;
  readonly title: string;
  readonly date: string;
  readonly summary: string;
  readonly cover?: { readonly src: string; readonly alt: string };
};

export async function mockViteOnlyChangelog(entries: readonly Entry[] = []): Promise<void> {
  await mock.module("@/lib/changelog", () => ({
    changelogEntries: entries,
    formatChangelogDate: String,
    loadChangelogEntry: (slug: string) => {
      const metadata = entries.find((entry) => entry.slug === slug);
      return metadata ? { Content: () => null, metadata } : null;
    },
  }));
}
