// Copy ONNX Runtime Web's wasm/mjs assets into public/ort so the static site
// serves them from its own origin (offline-capable, no CDN dependency). Run
// automatically via the `predev`/`prebuild` npm hooks.
import { cp, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, "..", "node_modules", "onnxruntime-web", "dist");
const dest = join(root, "..", "public", "ort");

await mkdir(dest, { recursive: true });
const files = await readdir(src);
let n = 0;
for (const f of files) {
  // Ship only what the wasm + webgpu(jsep) execution providers need.
  if (/\.(wasm|mjs)$/.test(f)) {
    await cp(join(src, f), join(dest, f));
    n++;
  }
}
console.log(`[setup-ort] copied ${n} ORT assets -> public/ort`);
