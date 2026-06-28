import {
  DOC_MODEL_LABELS_URL,
  DOC_MODEL_URL,
} from "../config";
import type { InferenceResult, ModelSpec, PixelImage } from "../types";
import { decodeImage } from "../image-utils";
import { createSession, getOrt, type Session } from "./session";
import { toNCHWFloat32, toPredictions } from "./preprocess";

/**
 * A document analysis model running entirely in the browser via ONNX Runtime
 * Web. Load Docling's exported layout model (or the bundled demo) and call
 * `analyze()` on a page/image — inference runs on WebGPU when available, WASM
 * otherwise. This is the "real Docling model in a static page" execution layer.
 */
export class DocumentModel {
  private constructor(
    private readonly s: Session,
    readonly spec: ModelSpec,
  ) {}

  get backend(): "webgpu" | "wasm" {
    return this.s.backend;
  }

  static async load(
    modelUrl: string = DOC_MODEL_URL,
    labelsUrl: string = DOC_MODEL_LABELS_URL,
  ): Promise<DocumentModel> {
    const spec = (await (await fetch(labelsUrl)).json()) as ModelSpec;
    const session = await createSession(modelUrl, {
      batch: 1,
      height: spec.size,
      width: spec.size,
    });
    return new DocumentModel(session, spec);
  }

  /** Run the model on an already-RGBA image (must be spec.size square). */
  async analyzePixels(image: PixelImage): Promise<InferenceResult> {
    const { spec } = this;
    const ort = await getOrt();
    const tensor = new ort.Tensor(
      "float32",
      toNCHWFloat32(image, spec),
      [1, 3, spec.size, spec.size],
    );

    const run = async (): Promise<Float32Array> => {
      const result = await this.s.session.run({ [spec.input]: tensor });
      const out = result[spec.output] ?? Object.values(result)[0];
      return out.data as Float32Array;
    };

    // Cold vs warm timing — the warm run reflects real steady-state cost.
    const t0 = performance.now();
    await run();
    const t1 = performance.now();
    const logits = await run();
    const t2 = performance.now();

    return {
      backend: this.s.backend,
      logits: Array.from(logits),
      predictions: toPredictions(logits, spec.labels),
      timings: { coldMs: t1 - t0, warmMs: t2 - t1 },
    };
  }

  /** Convenience: decode + resize an image URL, then analyze. */
  async analyzeUrl(src: string): Promise<InferenceResult> {
    const image = await decodeImage(src, this.spec.size);
    return this.analyzePixels(image);
  }

  dispose(): void {
    void this.s.session.release();
  }
}
