// Compresses a model exported from Blender: node model.mjs <from.glb> [to.glb].
// Without a second file it is the app's companion.
// Textures go (the page draws the knit), equal keyframes go, and numbers are
// stored in fewer bits, which the engine reads without a decoder.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, resample, weld } from "@gltf-transform/functions";
import { statSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

const [from, out] = process.argv.slice(2);
if (!from) throw new Error("usage: node model.mjs <from.glb> [to.glb]");
const to = out ?? fileURLToPath(new URL("../../app/ui/companion/pilot.glb", import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(from);
for (const t of doc.getRoot().listTextures()) t.dispose();
await doc.transform(
  resample({ tolerance: 1e-3 }),
  dedup(),
  weld(),
  ...(doc.getRoot().listMeshes().length ? [quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8, quantizeWeight: 8, quantizationVolume: "scene" })] : []), // only a movement: nothing to pack
  prune({ keepAttributes: true }),
);
await io.write(to, doc);
console.log(`${basename(to)}: ${Math.round(statSync(from).size / 1024)} KB -> ${Math.round(statSync(to).size / 1024)} KB`);
