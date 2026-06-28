import { defineConfig } from "astro/config";

// Static output — the whole app is client-side, so it deploys to any static
// host (GitHub Pages, Netlify, S3, …). Set `site`/`base` for project pages.
export default defineConfig({
  output: "static",
  build: {
    assets: "assets",
  },
  vite: {
    // Pyodide is loaded from a CDN <script>, never bundled. ONNX Runtime Web
    // loads its own .wasm assets at runtime from /ort, so keep it out of
    // dep-prebundling to avoid wasm resolution issues.
    optimizeDeps: { exclude: ["pyodide", "onnxruntime-web"] },
  },
});
