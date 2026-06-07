import * as esbuild from "esbuild";

const common = {
  bundle: true,
  sourcemap: true,
  target: "chrome120",
  logLevel: "info"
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
