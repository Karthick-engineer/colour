import type { ModelSpec, PixelImage, Prediction } from "../types";

/**
 * Convert an RGBA PixelImage into a normalised NCHW Float32 tensor, the layout
 * every exported PyTorch/Docling vision model expects. Mirrors the article's
 * `toCHWFloat32`, extended with mean/std normalisation so it matches the model's
 * training transform (shared normalisation rule across Python + browser).
 *
 * The source image is assumed already resized to `spec.size` × `spec.size`.
 */
export function toNCHWFloat32(image: PixelImage, spec: ModelSpec): Float32Array {
  const { width, height, data } = image;
  const area = width * height;
  const out = new Float32Array(3 * area);
  const [mr, mg, mb] = spec.mean;
  const [sr, sg, sb] = spec.std;
  for (let i = 0; i < area; i++) {
    out[i] = (data[i * 4] / 255 - mr) / sr; // R plane
    out[area + i] = (data[i * 4 + 1] / 255 - mg) / sg; // G plane
    out[area * 2 + i] = (data[i * 4 + 2] / 255 - mb) / sb; // B plane
  }
  return out;
}

/** Numerically stable softmax. */
export function softmax(logits: ArrayLike<number>): number[] {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) max = Math.max(max, logits[i]);
  const exps = Array.from(logits, (v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

/** Turn raw logits into ranked, labelled predictions. */
export function toPredictions(logits: ArrayLike<number>, labels: string[], topK = 3): Prediction[] {
  const probs = softmax(logits);
  return probs
    .map((score, index) => ({ index, score, label: labels[index] ?? `class_${index}` }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
