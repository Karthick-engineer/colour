import { afterEach, describe, expect, it, vi } from "vitest";
import { hasWasm, hasWebGPU, probeCapabilities } from "../../src/lib/capabilities";

describe("capabilities", () => {
  afterEach(() => {
    delete (navigator as { gpu?: unknown }).gpu;
    vi.restoreAllMocks();
  });

  it("detects WebAssembly in the jsdom env", () => {
    expect(hasWasm()).toBe(true);
  });

  it("returns false when navigator.gpu is missing", async () => {
    expect(await hasWebGPU()).toBe(false);
  });

  it("returns true when an adapter is available", async () => {
    (navigator as unknown as { gpu: unknown }).gpu = {
      requestAdapter: async () => ({}),
    };
    expect(await hasWebGPU()).toBe(true);
  });

  it("returns false when requestAdapter resolves null", async () => {
    (navigator as unknown as { gpu: unknown }).gpu = {
      requestAdapter: async () => null,
    };
    expect(await hasWebGPU()).toBe(false);
  });

  it("probe reports python=false before boot", async () => {
    const caps = await probeCapabilities();
    expect(caps.wasm).toBe(true);
    expect(caps.python).toBe(false);
  });
});
