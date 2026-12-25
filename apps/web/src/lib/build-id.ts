/** The id of the build this tab opened with. `vite.config.ts` puts it in the HTML, and leaves it out when none is set. */
export const buildId = (): string =>
  document.querySelector<HTMLMetaElement>('meta[name="build-id"]')?.content ?? "dev";
