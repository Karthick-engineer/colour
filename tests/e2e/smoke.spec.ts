import { expect, test } from "@playwright/test";

// Smoke test: the static site renders its shell and Material components without
// requiring the (network-dependent) Pyodide CDN boot to complete.
test.describe("Docling-WASM shell", () => {
  test("renders the landing page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Docling-WASM/);
    await expect(page.locator("h1")).toHaveText("Docling-WASM");
    await expect(page.locator("#dropzone")).toBeVisible();
  });

  test("exposes the file input with supported types", async ({ page }) => {
    await page.goto("/");
    const accept = await page.locator("#fileInput").getAttribute("accept");
    expect(accept).toContain(".pdf");
    expect(accept).toContain(".epub");
    expect(accept).toContain(".png");
  });

  test("upgrades Material web components", async ({ page }) => {
    await page.goto("/");
    // Custom elements are defined only once the module script has run.
    await expect
      .poll(async () =>
        page.evaluate(() => customElements.get("md-filled-button") !== undefined),
      )
      .toBe(true);
    await expect(page.locator("md-switch#gpuEnhance")).toHaveCount(1);
  });

  test("reports WASM capability", async ({ page }) => {
    await page.goto("/");
    await expect
      .poll(async () => page.locator("#cap-wasm").getAttribute("label"))
      .toContain("WASM");
  });
});
