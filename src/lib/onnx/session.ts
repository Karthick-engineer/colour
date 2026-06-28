import { ORT_WASM_PATH } from "../config";
// Type-only import is erased at build time, so merely importing this module does
// NOT pull the (browser-only) ORT runtime into Node/test environments.
import type * as OrtNs from "onnxruntime-web/webgpu";

export type Ort = typeof OrtNs;

export interface Session {
  session: OrtNs.InferenceSession;
  backend: "webgpu" | "wasm";
}

let ortNs: Ort | null = null;

/** Lazily import + configure ONNX Runtime Web (browser only). */
export async function getOrt(): Promise<Ort> {
  if (!ortNs) {
    ortNs = await import("onnxruntime-web/webgpu");
    ortNs.env.wasm.wasmPaths = ORT_WASM_PATH; // serve assets from our origin
    ortNs.env.wasm.numThreads = 1; // no COOP/COEP requirement on static hosts
    ortNs.env.logLevel = "warning";
  }
  return ortNs;
}

function webGpuAvailable(): boolean {
  return typeof navigator !== "undefined" && !!(navigator as { gpu?: unknown }).gpu;
}

/**
 * Create an inference session that prefers the WebGPU execution provider and
 * falls back to WASM — prefer WebGPU for throughput, keep WASM in the provider
 * list so unsupported browsers still work. Fixed input dims + graph capture
 * improve repeat-run performance.
 */
export async function createSession(
  modelUrl: string,
  freeDims?: Record<string, number>,
): Promise<Session> {
  const ort = await getOrt();
  const hasWebGPU = webGpuAvailable();
  try {
    // NB: we intentionally do NOT set enableGraphCapture. It can speed up
    // repeat WebGPU runs but requires inputs pre-bound as GPU buffers; feeding
    // plain CPU tensors (as we do) then fails with "External buffer must be
    // provided". ORT copies CPU inputs to the GPU automatically without it.
    const session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: hasWebGPU ? ["webgpu", "wasm"] : ["wasm"],
      ...(freeDims ? { freeDimensionOverrides: freeDims } : {}),
    });
    return { session, backend: hasWebGPU ? "webgpu" : "wasm" };
  } catch {
    const session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
    });
    return { session, backend: "wasm" };
  }
}
