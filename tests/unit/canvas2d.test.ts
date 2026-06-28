import { describe, expect, it } from "vitest";
import { Canvas2DProcessor } from "../../src/lib/webgpu/canvas2d";
import type { PixelImage } from "../../src/lib/types";

function solid(width: number, height: number, rgba: [number, number, number, number]): PixelImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data.set(rgba, i * 4);
  }
  return { width, height, data };
}

describe("Canvas2DProcessor", () => {
  const proc = new Canvas2DProcessor();

  it("reports the canvas2d backend", () => {
    expect(proc.backend).toBe("canvas2d");
  });

  it("is identity for neutral params", async () => {
    const img = solid(4, 4, [120, 130, 140, 255]);
    const out = await proc.enhance(img, { contrast: 1, saturation: 1, sharpen: 0 });
    expect(Array.from(out.data)).toEqual(Array.from(img.data));
  });

  it("increases contrast away from mid-grey", async () => {
    // A value above 0.5 should move further up with contrast > 1.
    const img = solid(2, 2, [200, 200, 200, 255]);
    const out = await proc.enhance(img, { contrast: 1.5, saturation: 1, sharpen: 0 });
    expect(out.data[0]).toBeGreaterThan(200);
  });

  it("desaturates toward luma when saturation < 1", async () => {
    const img = solid(2, 2, [255, 0, 0, 255]);
    const out = await proc.enhance(img, { contrast: 1, saturation: 0, sharpen: 0 });
    // Fully desaturated => all channels equal the luma of pure red.
    expect(out.data[0]).toBe(out.data[1]);
    expect(out.data[1]).toBe(out.data[2]);
  });

  it("preserves the alpha channel", async () => {
    const img = solid(2, 2, [10, 20, 30, 128]);
    const out = await proc.enhance(img, { contrast: 1.3, saturation: 1.2, sharpen: 0.5 });
    expect(out.data[3]).toBe(128);
  });

  it("preserves dimensions", async () => {
    const img = solid(7, 3, [50, 60, 70, 255]);
    const out = await proc.enhance(img, { contrast: 1.1, saturation: 1, sharpen: 0.2 });
    expect(out.width).toBe(7);
    expect(out.height).toBe(3);
    expect(out.data.length).toBe(7 * 3 * 4);
  });
});
