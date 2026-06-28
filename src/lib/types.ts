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
  timings: { parseMs: number; gpuMs: number; totalMs: number };
  backend: ImageProcessor["backend"] | "none";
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
