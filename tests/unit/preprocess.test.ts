import { describe, expect, it } from "vitest";
import { softmax, toNCHWFloat32, toPredictions } from "../../src/lib/onnx/preprocess";
import type { ModelSpec, PixelImage } from "../../src/lib/types";

const spec: ModelSpec = {
  labels: ["text", "table", "figure", "title"],
  input: "input",
  output: "logits",
  size: 2,
  mean: [0, 0, 0],
  std: [1, 1, 1],
};

describe("toNCHWFloat32", () => {
  it("produces a planar CHW tensor of the right length", () => {
    const img: PixelImage = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
      ]),
    };
    const t = toNCHWFloat32(img, spec);
    expect(t.length).toBe(3 * 4); // 3 channels × 4 pixels
    // R plane first: pixel0 R=255 -> 1.0, pixel1 R=0 -> 0
    expect(t[0]).toBeCloseTo(1);
    expect(t[1]).toBeCloseTo(0);
    // G plane starts at index 4: pixel1 G=255 -> 1.0
    expect(t[4 + 1]).toBeCloseTo(1);
    // B plane starts at index 8: pixel2 B=255 -> 1.0
    expect(t[8 + 2]).toBeCloseTo(1);
  });

  it("applies mean/std normalisation", () => {
    const normSpec: ModelSpec = { ...spec, mean: [0.5, 0.5, 0.5], std: [0.5, 0.5, 0.5] };
    const img: PixelImage = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 128, 255]),
    };
    const t = toNCHWFloat32(img, normSpec);
    expect(t[0]).toBeCloseTo((1 - 0.5) / 0.5); // R = 1.0 normalised
    expect(t[1]).toBeCloseTo((0 - 0.5) / 0.5); // G = 0 normalised
  });
});

describe("softmax", () => {
  it("sums to 1 and is monotonic", () => {
    const p = softmax([1, 2, 3]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(p[2]).toBeGreaterThan(p[0]);
  });

  it("is numerically stable for large inputs", () => {
    const p = softmax([1000, 1001]);
    expect(p.every((v) => Number.isFinite(v))).toBe(true);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});

describe("toPredictions", () => {
  it("ranks labels by score and respects topK", () => {
    const preds = toPredictions([0.1, 5.0, 0.2, 1.0], spec.labels, 2);
    expect(preds).toHaveLength(2);
    expect(preds[0].label).toBe("table"); // index 1 had the highest logit
    expect(preds[0].score).toBeGreaterThan(preds[1].score);
  });

  it("falls back to class_N when labels are missing", () => {
    const preds = toPredictions([0.1, 0.2], [], 2);
    expect(preds[0].label).toMatch(/^class_\d$/);
  });
});
