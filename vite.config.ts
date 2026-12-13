import { globSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL("./src/", import.meta.url));

const pages = Object.fromEntries([
  ["home", join(root, "index.html")],
  ...globSync("*/index.html", { cwd: root })
    .map((file) => dirname(file))
    .filter((page) => page !== "public")
    .map((page) => [page, join(root, page, "index.html")]),
]);

export default defineConfig({
  root,
  publicDir: "public",
  appType: "mpa",
  plugins: [
    {
      // Each page's script holds the first frame until it has run, so the cover carried from the start page is up
      // before anything shows (src/lib/cover.ts); the build drops the attribute from the source HTML, so it is set
      // here. The Latin UI font is preloaded so that cover's "Dictora" is drawn in it from that first frame: the font
      // is otherwise fetched only once text is laid out, and the first frame showed the fallback.
      name: "dictora-first-frame",
      transformIndexHtml: {
        order: "post",
        handler: (html, ctx) => {
          const font = Object.keys(ctx.bundle ?? {}).find((f) =>
            /anek-latin-latin-wdth-normal-[\w-]+\.woff2$/.test(f),
          );
          return {
            html: html.replace(
              /<script type="module" crossorigin/g,
              '<script type="module" blocking="render" crossorigin',
            ),
            tags: font
              ? [
                  {
                    tag: "link",
                    attrs: {
                      rel: "preload",
                      href: `/${font}`,
                      as: "font",
                      type: "font/woff2",
                      crossorigin: true,
                    },
                    injectTo: "head",
                  },
                ]
              : [],
          };
        },
      },
    },
  ],
  server: { proxy: { "/api": "http://localhost:8080", "/flow-dictionary.txt": "http://localhost:8080" } },
  build: {
    outDir: fileURLToPath(new URL("./dist/", import.meta.url)),
    emptyOutDir: true,
    rolldownOptions: { input: pages },
  },
});
