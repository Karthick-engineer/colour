import type { DocumentModel } from "./onnx";
import type { InferenceResult, ProgressFn } from "./types";

export interface AnnotateOutput {
  html: string;
  results: InferenceResult[];
  backend: "webgpu" | "wasm";
}

/**
 * Run the document model over every embedded image and annotate the exported
 * HTML with the predicted region label (e.g. text / table / figure / title).
 * This is the in-browser equivalent of Docling's layout pass — real model,
 * running on WebGPU via ONNX Runtime Web.
 */
export async function annotateWithModel(
  html: string,
  model: DocumentModel,
  progress?: ProgressFn,
): Promise<AnnotateOutput> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const imgs = Array.from(
    doc.querySelectorAll<HTMLImageElement>("img[data-docling-image]"),
  );
  const results: InferenceResult[] = [];

  for (let i = 0; i < imgs.length; i++) {
    progress?.(`Layout model ${i + 1}/${imgs.length} (${model.backend})`, 0.85 + 0.1 * (i / imgs.length));
    try {
      const res = await model.analyzeUrl(imgs[i].src);
      results.push(res);
      const top = res.predictions[0];
      if (top) {
        imgs[i].setAttribute("data-docling-label", top.label);
        imgs[i].setAttribute("data-docling-score", top.score.toFixed(3));
        const fig = imgs[i].closest("figure");
        const cap = fig?.querySelector("figcaption");
        if (cap) {
          cap.textContent =
            `${cap.textContent ?? ""} · ${top.label} ` +
            `(${(top.score * 100).toFixed(1)}%, ${res.backend})`;
        }
      }
    } catch {
      /* annotation is best-effort; never fail the conversion */
    }
  }

  return {
    html: "<!DOCTYPE html>\n" + doc.documentElement.outerHTML,
    results,
    backend: model.backend,
  };
}
