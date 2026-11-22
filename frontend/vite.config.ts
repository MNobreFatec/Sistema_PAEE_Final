import { readdirSync } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { defineConfig } from "vite";

const projectRoot = process.cwd();
const frontendRoot = resolve(projectRoot, "frontend");

function findHtmlPages(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return findHtmlPages(path);
    }

    return entry.isFile() && extname(entry.name) === ".html" ? [path] : [];
  });
}

const htmlInputs = Object.fromEntries(
  findHtmlPages(frontendRoot).map((path) => [
    relative(frontendRoot, path)
      .split(sep)
      .join("/")
      .replace(/\.html$/i, ""),
    path,
  ]),
);

export default defineConfig({
  root: frontendRoot,
  base: "./",
  css: {
    postcss: resolve(projectRoot, "postcss.config.cjs"),
  },
  server: {
    host: "127.0.0.1",
  },
  build: {
    outDir: resolve(projectRoot, "dist/frontend"),
    emptyOutDir: true,
    rollupOptions: {
      input: htmlInputs,
    },
  },
});
