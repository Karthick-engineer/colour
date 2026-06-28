import { DEFAULT_ENHANCE } from "./types";
import type {
  ConversionResult,
  EnhanceParams,
  ImageProcessor,
  ProgressFn,
} from "./types";
import { PythonRuntime } from "./pyodide-runner";
import { createImageProcessor } from "./webgpu";
import { decodeImage, encodePng } from "./image-utils";
import { getDocumentModel, type DocumentModel } from "./onnx";
import { annotateWithModel } from "./analyze";

interface ConvertOptions {
  enhanceImages?: boolean;
  embedImages?: boolean;
  enhanceParams?: EnhanceParams;
  preferGpu?: boolean;
  /** Run the ONNX document (layout) model over images via ONNX Runtime Web. */
  runModel?: boolean;
  progress?: ProgressFn;
  /** Injected for testing; defaults to the real WebGPU/Canvas2D factory. */
  processorFactory?: (preferGpu: boolean) => Promise<ImageProcessor>;
  /** Injected for testing; defaults to the cached ONNX document model. */
  modelLoader?: () => Promise<DocumentModel>;
}

interface PyPayload {
  html: string;
  kind: string;
  meta: Record<string, unknown>;
  num_images: number;
  num_blocks: number;
}

/**
 * Full pipeline: Python (WASM) parses the document into HTML, then every
 * embedded image is enhanced on the GPU (or CPU fallback) and swapped back in.
 */
export async function convertDocument(
  file: File,
  opts: ConvertOptions = {},
): Promise<ConversionResult> {
  const {
    enhanceImages = true,
    embedImages = true,
    enhanceParams = DEFAULT_ENHANCE,
    preferGpu = true,
    runModel = false,
    progress,
    processorFactory = createImageProcessor,
    modelLoader = getDocumentModel,
  } = opts;

  const t0 = performance.now();
  const runtime = await PythonRuntime.get(progress);

  progress?.("Converting document…", 0.5);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const payload = await runPython(runtime, file.name, bytes, embedImages);
  const parseMs = performance.now() - t0;

  let html = payload.html;
  let backend: ConversionResult["backend"] = "none";
  let gpuMs = 0;
  let modelMs = 0;
  let model: ConversionResult["model"];

  if (enhanceImages && payload.num_images > 0) {
    const gpuStart = performance.now();
    const processor = await processorFactory(preferGpu);
    backend = processor.backend;
    try {
      html = await enhanceEmbeddedImages(html, processor, enhanceParams, progress);
    } finally {
      processor.dispose();
    }
    gpuMs = performance.now() - gpuStart;
  }

  if (runModel && payload.num_images > 0) {
    const modelStart = performance.now();
    try {
      const docModel = await modelLoader();
      const annotated = await annotateWithModel(html, docModel, progress);
      html = annotated.html;
      model = { backend: annotated.backend, results: annotated.results };
    } catch {
      /* model stage is optional; keep the un-annotated HTML on failure */
    }
    modelMs = performance.now() - modelStart;
  }

  progress?.("Done", 1.0);
  return {
    name: file.name,
    kind: payload.kind,
    html,
    meta: payload.meta,
    numImages: payload.num_images,
    numBlocks: payload.num_blocks,
    timings: { parseMs, gpuMs, modelMs, totalMs: performance.now() - t0 },
    backend,
    model,
  };
}

async function runPython(
  runtime: PythonRuntime,
  name: string,
  bytes: Uint8Array,
  embedImages: boolean,
): Promise<PyPayload> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const docling = runtime.py.pyimport("docling_lite") as any;
  const proxy = docling.convert_to_payload(name, bytes, embedImages);
  const obj = proxy.toJs({ dict_converter: Object.fromEntries }) as PyPayload;
  proxy.destroy?.();
  return obj;
}

/**
 * Find <img data-docling-image> elements in the exported HTML, run each through
 * the processor and replace the src with the enhanced PNG. Pure string/DOM work
 * so it is identical across backends (DRY).
 */
export async function enhanceEmbeddedImages(
  html: string,
  processor: ImageProcessor,
  params: EnhanceParams,
  progress?: ProgressFn,
): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const imgs = Array.from(
    doc.querySelectorAll<HTMLImageElement>("img[data-docling-image]"),
  );
  for (let i = 0; i < imgs.length; i++) {
    progress?.(`GPU enhancing image ${i + 1}/${imgs.length}`, 0.6 + 0.3 * (i / imgs.length));
    try {
      const pixels = await decodeImage(imgs[i].src);
      const enhanced = await processor.enhance(pixels, params);
      imgs[i].src = await encodePng(enhanced);
      imgs[i].setAttribute("data-enhanced", processor.backend);
    } catch {
      /* keep original src on failure */
    }
  }
  return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
}
