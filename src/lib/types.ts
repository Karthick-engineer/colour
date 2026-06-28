// Shared types for the document pipeline. Single source of truth (DRY).

/** Image-enhancement parameters consumed by every ImageProcessor backend. */
export interface EnhanceParams {
  contrast: number; // 1.0 = identity
  saturation: number; // 1.0 = identity
  sharpen: number; // 0.0 = off
}

/** Raw RGBA pixel buffer plus dimensions. */
export interface PixelImage {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA8, length = width*height*4
}

/** A pluggable image-processing backend (WebGPU or Canvas2D). */
export interface ImageProcessor {
  readonly backend: "webgpu" | "canvas2d";
  /** Apply enhancement to an image, returning a new PixelImage. */
  enhance(image: PixelImage, params: EnhanceParams): Promise<PixelImage>;
  /** Release GPU/CPU resources. */
  dispose(): void;
}

/** Result of converting a document. */
export interface ConversionResult {
  name: string;
  kind: string;
  html: string;
  meta: Record<string, unknown>;
  numImages: number;
  numBlocks: number;
  timings: { parseMs: number; gpuMs: number; modelMs: number; totalMs: number };
  backend: ImageProcessor["backend"] | "none";
  /** Set when the ONNX document model ran over the images. */
  model?: {
    backend: "webgpu" | "wasm";
    results: InferenceResult[];
  };
}

/** Progress callback shared across the stack. */
export type ProgressFn = (message: string, fraction: number) => void;

/** Runtime capability probe results. */
export interface Capabilities {
  wasm: boolean;
  webgpu: boolean;
  python: boolean;
}

export const DEFAULT_ENHANCE: EnhanceParams = {
  contrast: 1.12,
  saturation: 1.06,
  sharpen: 0.35,
};

// --- ONNX document model (real Docling models via ONNX Runtime Web) --------

/** Metadata describing an exported document model's I/O contract. */
export interface ModelSpec {
  labels: string[];
  input: string;
  output: string;
  size: number; // square input edge, e.g. 224 or 640
  mean: [number, number, number];
  std: [number, number, number];
}

/** A single classification result. */
export interface Prediction {
  label: string;
  score: number;
  index: number;
}

/** Output of running the document model on one image. */
export interface InferenceResult {
  backend: "webgpu" | "wasm";
  predictions: Prediction[];
  logits: number[];
  timings: { coldMs: number; warmMs: number };
}
