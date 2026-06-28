import { afterEach, describe, expect, it } from "vitest";
import { createImageProcessor } from "../../src/lib/webgpu";
import { Canvas2DProcessor } from "../../src/lib/webgpu/canvas2d";

describe("createImageProcessor", () => {
  afterEach(() => {
    delete (navigator as { gpu?: unknown }).gpu;
  });

  it("falls back to Canvas2D when WebGPU is unavailable", async () => {
    const proc = await createImageProcessor(true);
    expect(proc.backend).toBe("canvas2d");
    expect(proc).toBeInstanceOf(Canvas2DProcessor);
  });

  it("uses Canvas2D when GPU is not preferred", async () => {
    const proc = await createImageProcessor(false);
    expect(proc.backend).toBe("canvas2d");
  });

  it("falls back to Canvas2D when adapter request throws", async () => {
    (navigator as unknown as { gpu: unknown }).gpu = {
      requestAdapter: async () => {
        throw new Error("boom");
      },
    };
    const proc = await createImageProcessor(true);
    expect(proc.backend).toBe("canvas2d");
  });
});
