// Bundles engine.js into app/ui/companion/engine.js. The app's pages load no
// remote or inline script (its CSP), so the engine ships inside the app.
import { build } from "esbuild";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { version } = JSON.parse(readFileSync(here("node_modules/three/package.json"), "utf8"));
const outfile = here("../../app/ui/companion/engine.js");
await build({
  entryPoints: [here("engine.js")],
  outfile,
  bundle: true,
  minify: true,
  format: "esm",
  target: "chrome120",
  legalComments: "none",
  banner: { js: `// three.js ${version}, MIT License, Copyright 2010-2026 three.js authors. Built by tools/companion/build.mjs.` },
});
console.log(`engine.js: ${Math.round(statSync(outfile).size / 1024)} KB`);
