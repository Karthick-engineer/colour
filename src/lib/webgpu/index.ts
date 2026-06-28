import type { ImageProcessor } from "../types";
import { Canvas2DProcessor } from "./canvas2d";
import { WebGPUProcessor } from "./webgpu";

export type { ImageProcessor };
export { Canvas2DProcessor, WebGPUProcessor };

/**
 * Return the best available image processor. Tries WebGPU first and falls back
 * to the Canvas2D/CPU implementation if WebGPU is unavailable or fails to
 * initialise. Callers depend only on the {@link ImageProcessor} interface, so
 * the rest of the app is agnostic to which backend is in use (DRY).
 */
export async function createImageProcessor(
  preferGpu = true,
): Promise<ImageProcessor> {
  if (preferGpu) {
    try {
      return await WebGPUProcessor.create();
    } catch {
      /* fall through to CPU */
    }
  }
  return new Canvas2DProcessor();
}
