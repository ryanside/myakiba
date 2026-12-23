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

/**
 * `index.html` serves every page but the homepage, which `home.html` replaces. Those pages load `src/pages.tsx`
 * from a script, so its files are named here for the browser to fetch along with that script.
 */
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
    preloadFont("inter-latin-opsz-normal.woff2"),
    preloadPages(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  build: {
    outDir: "../server/dist",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // What every page starts with is one file. Split by who else imports it, it would be 28.
              name: "start",
              tags: ["$initial"],
              // `main.tsx` waits for pages, and their files import this one. In here it would wait for itself.
              test: (id) => !/\/(?:index\.html|src\/main\.tsx)$/u.test(id),
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
});
