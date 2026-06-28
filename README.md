# Docling-WASM

A high-performance, **100% client-side** document renderer that turns **PDF,
EPUB, images and text** into clean, structured **HTML** — and serves entirely as
a **static website**.

- **Python in the browser** — CPython compiled to WebAssembly via
  [Pyodide](https://pyodide.org). A small [`docling`](https://github.com/DS4SD/docling)-inspired
  engine (`docling_lite`) parses documents into a semantic block model and
  exports HTML.
- **WebGPU acceleration** — embedded/extracted images are enhanced on the GPU
  with a WGSL compute shader (contrast → saturation → unsharp mask), with an
  exact Canvas2D/CPU fallback.
- **Static & offline-capable** — built with [Astro](https://astro.build); deploy
  the `dist/` folder to any static host. Nothing is ever uploaded — all parsing
  happens locally.
- **Material Design 3 UI** — built from [`@material/web`](https://github.com/material-components/material-web)
  components.

## Architecture

```
public/
  python/        docling_lite engine (served to Pyodide at runtime)
    docling_lite.py   DocumentConverter + Document model + JS bridge
    converters.py     per-format parsers (PDF/EPUB/image/text/html)
    html_export.py    Document -> standalone HTML
  shaders/
    image_process.wgsl  GPU compute shader for image enhancement
src/
  lib/
    types.ts            shared interfaces (single source of truth)
    config.ts           versions, package & module lists, constants
    capabilities.ts     WASM / WebGPU / Python probes
    pyodide-runner.ts   boots & caches the Python runtime (singleton)
    image-utils.ts      decode/encode images (OffscreenCanvas)
    converter.ts        orchestration: Python parse -> GPU enhance -> HTML
    webgpu/
      index.ts          createImageProcessor() factory
      webgpu.ts         WebGPUProcessor   (implements ImageProcessor)
      canvas2d.ts       Canvas2DProcessor (implements ImageProcessor)
  components/      Astro UI partials composed from @material/web
  layouts/ pages/  Astro shell + landing page
  app/main.ts      thin client entry wiring UI -> lib
```

### Design notes

- **One `ImageProcessor` interface, two backends.** The WebGPU and Canvas2D
  implementations are interchangeable and selected by `createImageProcessor()`;
  the rest of the app depends only on the interface. The CPU fallback mirrors the
  WGSL math exactly, so output is consistent regardless of backend (DRY).
- **Uniform converter signature.** Every format parser shares
  `convert_xxx(stream, *, embed_images, progress) -> (blocks, meta)` so
  `DocumentConverter` dispatches without special-casing.
- **Config in one place.** Pyodide version, package list and supported
  extensions live in `src/lib/config.ts` (TS) / `docling_lite._DISPATCH` (Py).

## Develop

```bash
npm install
npm run dev            # http://localhost:4321
```

## Build (static site)

```bash
npm run build          # -> dist/
npm run preview        # serve the built site locally
```

## Test

```bash
npm test               # Vitest unit tests (TypeScript)
npm run test:e2e       # Playwright smoke tests (built site)

pip install -r requirements-dev.txt
npm run test:py        # pytest for the docling_lite engine
```

The Python tests import the **same modules** that are shipped to Pyodide
(`public/python`), so passing them validates the in-browser engine logic apart
from the WASM boot itself.

## Notes & limits

- Scanned/image-only PDFs have no text layer; OCR models from upstream docling
  don't run in the browser, so such pages produce a note instead of text.
- Image enhancement requires a browser with WebGPU (Chrome/Edge 113+, or recent
  Safari/Firefox). Without it the app transparently uses the Canvas2D fallback.
