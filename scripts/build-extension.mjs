import * as esbuild from "esbuild";
import { readFile } from "node:fs/promises";

const packageJson = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8")
);

const common = {
  bundle: true,
  sourcemap: true,
  target: "chrome120",
  logLevel: "info",
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version)
  }
};

await esbuild.build({
  ...common,
  entryPoints: ["src/background/index.ts"],
  outfile: "dist/assets/background.js",
  format: "esm"
});

await esbuild.build({
  ...common,
  entryPoints: ["src/content/index.ts"],
  outfile: "dist/assets/content.js",
  format: "iife"
});
