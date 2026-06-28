import type { Capabilities } from "./types";

/** Detect WebAssembly support. */
export function hasWasm(): boolean {
  return typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
}

/** Detect a usable WebGPU adapter (async — actually requests an adapter). */
export async function hasWebGPU(): Promise<boolean> {
  const gpu = (navigator as unknown as { gpu?: GPU }).gpu;
  if (!gpu) return false;
  try {
    const adapter = await gpu.requestAdapter();
    return adapter != null;
  } catch {
    return false;
  }
}

/** Probe all runtime capabilities. `python` flips true once Pyodide has booted. */
export async function probeCapabilities(): Promise<Capabilities> {
  return {
    wasm: hasWasm(),
    webgpu: await hasWebGPU(),
    python: false,
  };
}
