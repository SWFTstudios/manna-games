// Bundles src/client into public/js. Wrangler runs this before dev and deploy.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
await build({
  absWorkingDir: root,
  entryPoints: ["src/client/hub.ts", "src/client/host.ts", "src/client/controller.ts"],
  outdir: "public/js",
  bundle: true,
  minify: true,
  sourcemap: "linked",
  format: "esm",
  target: ["es2022", "safari16"],
  logLevel: "warning",
});
