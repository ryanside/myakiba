import mdx from "@mdx-js/rollup";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import remarkFrontmatter from "remark-frontmatter";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import type { Plugin } from "vite";
import { defineConfig } from "vite";

const dirname = import.meta.dirname;

const buildIdTag = (): Plugin => {
  let buildId: string | undefined;
  return {
    name: "build-id-tag",
    configResolved({ env }) {
      buildId = env.VITE_BUILD_ID;
    },
    transformIndexHtml: () =>
      buildId
        ? [{ tag: "meta", attrs: { name: "build-id", content: buildId }, injectTo: "head" }]
        : [],
  };
};

const preloadFont = (fileName: string): Plugin => ({
  name: "preload-font",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(_html, { bundle }) {
      const asset = Object.values(bundle ?? {}).find(
        (output) =>
          output.type === "asset" &&
          output.originalFileNames.some((name) => name.endsWith(fileName)),
      );
      if (!asset) throw new Error(`preload-font: ${fileName} is not in the bundle`);

      return [
        {
          tag: "link",
          attrs: {
            rel: "preload",
            href: `/${asset.fileName}`,
            as: "font",
            type: "font/woff2",
            crossorigin: true,
          },
          injectTo: "head",
        },
      ];
    },
  },
});

const preloadPages = (): Plugin => ({
  name: "preload-pages",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle = {} }) {
      const chunks = new Map(
        Object.values(bundle).flatMap((output) =>
          output.type === "chunk" ? [[output.fileName, output] as const] : [],
        ),
      );
      const pages = [...chunks.values()].find(
        ({ facadeModuleId }) => facadeModuleId === path.join(dirname, "src/pages.tsx"),
      );
      if (!pages) throw new Error("preload-pages: src/pages.tsx is not in the bundle");

      const scripts = new Set([pages.fileName]);
      for (const file of scripts)
        for (const next of chunks.get(file)?.imports ?? []) scripts.add(next);
      const styles = [...scripts].flatMap((file) => [
        ...(chunks.get(file)?.viteMetadata?.importedCss ?? []),
      ]);
      const missing = (files: Iterable<string>) =>
        [...new Set(files)].filter((file) => !html.includes(file));

      return [
        ...missing(scripts).map((file) => ({
          rel: "modulepreload",
          crossorigin: true,
          href: `/${file}`,
        })),
        ...missing(styles).map((file) => ({
          rel: "stylesheet",
          crossorigin: true,
          href: `/${file}`,
        })),
      ].map((attrs) => ({ tag: "link", attrs, injectTo: "head" as const }));
    },
  },
});

const holdStylesForLoadingSign = (): Plugin => ({
  name: "hold-styles-for-loading-sign",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (html) =>
      html.replaceAll(
        /<link rel="stylesheet"([^>]*)>/gu,
        '<link rel="preload" as="style"$1><link rel="stylesheet" disabled$1>',
      ),
  },
});

export default defineConfig({
  plugins: [
    {
      enforce: "pre",
      ...mdx({
        remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
      }),
    },
    tailwindcss(),
    tanstackRouter({ autoCodeSplitting: true }),
    react({ include: /\.(js|jsx|mdx|ts|tsx)$/ }),
    buildIdTag(),
    preloadFont("inter-core.woff2"),
    preloadFont("orbitron-core.woff2"),
    preloadPages(),
    holdStylesForLoadingSign(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  build: {
    outDir: "../server/dist",
    rolldownOptions: {
      treeshake: {
        // Without this, `lib/icons.ts` puts every direction icon in the homepage's code.
        moduleSideEffects: [{ test: /\/src\/components\/icons\//u, sideEffects: false }],
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: "start",
              tags: ["$initial"],
              test: (id) => !/\/(?:index\.html|src\/main\.tsx)$/u.test(id),
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
});
