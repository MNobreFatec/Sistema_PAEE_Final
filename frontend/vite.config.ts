import { readdirSync } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { defineConfig, loadEnv } from "vite";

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

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, projectRoot, ["PORT"]);
  const backendPort = process.env.PORT || environment.PORT || "3000";

  return {
    root: frontendRoot,
    envDir: projectRoot,
    base: "./",
    css: {
      postcss: resolve(projectRoot, "postcss.config.cjs"),
    },
    server: {
      host: "127.0.0.1",
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${backendPort}`,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: resolve(projectRoot, "dist/frontend"),
      emptyOutDir: true,
      rollupOptions: {
        input: htmlInputs,
      },
    },
  };
});
