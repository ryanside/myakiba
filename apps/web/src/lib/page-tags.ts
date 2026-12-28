export const SITE = "https://myakiba.app";
export const SITE_ORIGINS: readonly string[] = [SITE, "https://www.myakiba.app"];

export function pageTags({
  path,
  title,
  shareTitle = title,
  description,
  image = "/og-image-v2.png",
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
      { property: "og:image", content: `${SITE}${image}` },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
