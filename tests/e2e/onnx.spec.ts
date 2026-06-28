import { expect, test } from "@playwright/test";

// Proves the REAL ONNX model executes in-browser via ONNX Runtime Web. In
// headless Chromium WebGPU is usually unavailable, so this exercises the WASM
// execution-provider fallback — exactly the "works everywhere" path. On a
// WebGPU-capable browser the same page reports backend: "webgpu".
test("runs the document model in the browser (ORT-Web)", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/selftest");
  const result = page.locator("#result");

  await expect(result).toHaveAttribute("data-ok", "true", { timeout: 25_000 });
  await expect(result).toHaveAttribute("data-logits", "4");

  const backend = await result.getAttribute("data-backend");
  expect(["webgpu", "wasm"]).toContain(backend);
});
