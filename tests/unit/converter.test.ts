import { describe, expect, it, vi } from "vitest";
import type { EnhanceParams, ImageProcessor, PixelImage } from "../../src/lib/types";

// Stub the browser-only image codecs so the swap logic is testable in jsdom.
vi.mock("../../src/lib/image-utils", () => ({
  decodeImage: vi.fn(async () => ({
    width: 1,
    height: 1,
    data: new Uint8ClampedArray([10, 20, 30, 255]),
  })),
  encodePng: vi.fn(async () => "data:image/png;base64,ENHANCED"),
}));

import { enhanceEmbeddedImages } from "../../src/lib/converter";

class FakeProcessor implements ImageProcessor {
  readonly backend = "webgpu" as const;
  calls = 0;
  async enhance(image: PixelImage, _p: EnhanceParams): Promise<PixelImage> {
    this.calls++;
    return image;
  }
  dispose(): void {}
}

const params: EnhanceParams = { contrast: 1, saturation: 1, sharpen: 0 };

describe("enhanceEmbeddedImages", () => {
  it("replaces every tagged image src and marks the backend", async () => {
    const html = `<!DOCTYPE html><html><body>
      <img data-docling-image="0" src="data:image/png;base64,AAA">
      <img data-docling-image="1" src="data:image/png;base64,BBB">
    </body></html>`;
    const proc = new FakeProcessor();
    const out = await enhanceEmbeddedImages(html, proc, params);

    expect(proc.calls).toBe(2);
    expect(out).toContain("data:image/png;base64,ENHANCED");
    expect(out).not.toContain("base64,AAA");
    expect(out.match(/data-enhanced="webgpu"/g)).toHaveLength(2);
  });

  it("ignores images without the docling marker", async () => {
    const html = `<html><body><img src="data:image/png;base64,KEEP"></body></html>`;
    const proc = new FakeProcessor();
    const out = await enhanceEmbeddedImages(html, proc, params);
    expect(proc.calls).toBe(0);
    expect(out).toContain("base64,KEEP");
  });

  it("keeps the original src when the processor throws", async () => {
    const html = `<img data-docling-image="0" src="data:image/png;base64,ORIG">`;
    const failing: ImageProcessor = {
      backend: "webgpu",
      enhance: async () => {
        throw new Error("gpu lost");
      },
      dispose() {},
    };
    const out = await enhanceEmbeddedImages(html, failing, params);
    expect(out).toContain("base64,ORIG");
  });
});
