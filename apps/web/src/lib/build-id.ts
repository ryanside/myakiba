export const buildId = (): string =>
  document.querySelector<HTMLMetaElement>('meta[name="build-id"]')?.content ?? "dev";
