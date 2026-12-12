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
  server: { proxy: { "/api": "http://localhost:8080", "/flow-dictionary.txt": "http://localhost:8080" } },
  build: {
    outDir: fileURLToPath(new URL("./dist/", import.meta.url)),
    emptyOutDir: true,
    rolldownOptions: { input: pages },
  },
});
