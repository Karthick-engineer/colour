import type { EnhanceParams, ImageProcessor, PixelImage } from "../types";

/**
 * CPU fallback that mirrors the WGSL compute shader exactly (DRY contract):
 * contrast → saturation → unsharp-mask, so output matches the GPU path.
 */
export class Canvas2DProcessor implements ImageProcessor {
  readonly backend = "canvas2d" as const;

  async enhance(image: PixelImage, p: EnhanceParams): Promise<PixelImage> {
    const { width, height, data } = image;
    const src = data;
    const out = new Uint8ClampedArray(src.length);

    const at = (x: number, y: number, c: number) => {
      const cx = Math.min(Math.max(x, 0), width - 1);
      const cy = Math.min(Math.max(y, 0), height - 1);
      return src[(cy * width + cx) * 4 + c] / 255;
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        let r = src[i] / 255;
        let g = src[i + 1] / 255;
        let b = src[i + 2] / 255;

        // contrast around 0.5
        r = (r - 0.5) * p.contrast + 0.5;
        g = (g - 0.5) * p.contrast + 0.5;
        b = (b - 0.5) * p.contrast + 0.5;

        // saturation against luma
        const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
        r = luma + (r - luma) * p.saturation;
        g = luma + (g - luma) * p.saturation;
        b = luma + (b - luma) * p.saturation;

        // unsharp mask
        if (p.sharpen > 0) {
          const br = (at(x - 1, y, 0) + at(x + 1, y, 0) + at(x, y - 1, 0) + at(x, y + 1, 0)) * 0.25;
          const bg = (at(x - 1, y, 1) + at(x + 1, y, 1) + at(x, y - 1, 1) + at(x, y + 1, 1)) * 0.25;
          const bb = (at(x - 1, y, 2) + at(x + 1, y, 2) + at(x, y - 1, 2) + at(x, y + 1, 2)) * 0.25;
          r += (r - br) * p.sharpen;
          g += (g - bg) * p.sharpen;
          b += (b - bb) * p.sharpen;
        }

        out[i] = clamp8(r);
        out[i + 1] = clamp8(g);
        out[i + 2] = clamp8(b);
        out[i + 3] = src[i + 3];
      }
    }
    return { width, height, data: out };
  }

  dispose(): void {
    /* nothing to release */
  }
}

function clamp8(v: number): number {
  return Math.min(255, Math.max(0, Math.round(v * 255)));
}
