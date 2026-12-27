import type { PageFetch } from "./capture";

export type ContentGlobal = { readonly content?: { readonly fetch?: PageFetch } | null };

export function pageFetchOf(global: ContentGlobal, ownFetch: PageFetch): PageFetch {
  const page = global.content;
  const pageWindowFetch = page?.fetch;
  if (!pageWindowFetch) return ownFetch;
  return (url, init) => pageWindowFetch.call(page, url, init);
}
