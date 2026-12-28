import type { MDXContent } from "mdx/types";
import { z } from "zod";
import { parseLocalDateOnly } from "@myakiba/utils/date-only";

const coverSchema = z.strictObject({
  src: z.string().trim().min(1),
  alt: z.string().trim().min(1),
});

const changelogFrontmatterSchema = z.strictObject({
  title: z.string().trim().min(1),
  date: z.iso.date(),
  summary: z.string().trim().min(1),
  cover: coverSchema.optional(),
});

const loadedEntries = Object.entries(
  import.meta.glob<{ readonly default: MDXContent; readonly frontmatter: unknown }>(
    "../content/changelog/*.mdx",
    { eager: true },
  ),
)
  .map(([path, module]) => {
    const parsed = changelogFrontmatterSchema.safeParse(module.frontmatter);
    if (!parsed.success) {
      throw new Error(`Invalid changelog frontmatter in ${path}: ${parsed.error.message}`);
    }
    const slug = path.slice(path.lastIndexOf("/") + 1, -".mdx".length);
    return { Content: module.default, metadata: { ...parsed.data, slug } };
  })
  .toSorted((left, right) => right.metadata.date.localeCompare(left.metadata.date));

export const changelogEntries = loadedEntries.map((entry) => entry.metadata);

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

export function formatChangelogDate(value: string): string {
  const date = parseLocalDateOnly(value);
  return date ? dateFormatter.format(date) : value;
}

export function loadChangelogEntry(slug: string) {
  return loadedEntries.find((entry) => entry.metadata.slug === slug) ?? null;
}
