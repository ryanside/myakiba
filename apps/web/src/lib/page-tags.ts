const SITE = "https://myakiba.app";

/** A public page's tags for search engines and link previews. */
export function pageTags({
  path,
  title,
  shareTitle = title,
  description,
  image,
}: {
  readonly path: string;
  readonly title: string;
  readonly shareTitle?: string;
  readonly description: string;
  readonly image?: string | undefined;
}) {
  const url = `${SITE}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: shareTitle },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      ...(image === undefined ? [] : [{ property: "og:image", content: `${SITE}${image}` }]),
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
