// Client entry point: imports the @material/web components used in the markup
// and wires the UI to the conversion pipeline. Kept thin — all real logic lives
// in src/lib (DRY, testable).

import "@material/web/button/filled-button.js";
import "@material/web/button/text-button.js";
import "@material/web/switch/switch.js";
import "@material/web/progress/linear-progress.js";
import "@material/web/chips/chip-set.js";
import "@material/web/chips/assist-chip.js";
import "@material/web/tabs/tabs.js";
import "@material/web/tabs/primary-tab.js";
import { styles as typescaleStyles } from "@material/web/typography/md-typescale-styles.js";

import { probeCapabilities } from "../lib/capabilities";
import { PythonRuntime } from "../lib/pyodide-runner";
import { convertDocument } from "../lib/converter";
import type { ConversionResult } from "../lib/types";

if (typescaleStyles.styleSheet) {
  document.adoptedStyleSheets.push(typescaleStyles.styleSheet);
}

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;

const els = {
  dropzone: $("dropzone") as HTMLElement,
  fileInput: $("fileInput") as HTMLInputElement,
  browseBtn: $("browseBtn") as HTMLElement,
  controls: $("controls") as HTMLElement,
  gpuEnhance: $("gpuEnhance") as HTMLInputElement,
  embedImages: $("embedImages") as HTMLInputElement,
  runModel: $("runModel") as HTMLInputElement,
  downloadBtn: $("downloadBtn") as HTMLButtonElement,
  status: $("status") as HTMLElement,
  progress: $("progress") as HTMLElement & { value: number },
  statusText: $("statusText") as HTMLElement,
  output: $("output") as HTMLElement,
  meta: $("meta") as HTMLElement,
  frame: $("renderFrame") as HTMLIFrameElement,
  source: $("sourceView") as HTMLElement,
  tabs: $("viewTabs") as HTMLElement & { activeTabIndex: number },
  capWasm: $("cap-wasm") as HTMLElement & { label: string },
  capWebgpu: $("cap-webgpu") as HTMLElement & { label: string },
  capPy: $("cap-py") as HTMLElement & { label: string },
};

let lastResult: ConversionResult | null = null;

function setStatus(message: string, fraction: number): void {
  els.status.hidden = false;
  els.statusText.textContent = message;
  els.progress.value = Math.min(Math.max(fraction, 0), 1);
}

// ---- capability chips -------------------------------------------------------
async function showCapabilities(): Promise<void> {
  const caps = await probeCapabilities();
  els.capWasm.label = `WASM ${caps.wasm ? "✓" : "✗"}`;
  els.capWebgpu.label = `WebGPU ${caps.webgpu ? "✓" : "✗"}`;
  els.capPy.label = "Python …";
  if (!caps.webgpu) els.gpuEnhance.removeAttribute("selected");
}

// ---- conversion -------------------------------------------------------------
async function handleFile(file: File): Promise<void> {
  els.controls.hidden = false;
  els.output.hidden = true;
  setStatus("Starting…", 0.02);
  try {
    const result = await convertDocument(file, {
      enhanceImages: els.gpuEnhance.hasAttribute("selected"),
      embedImages: els.embedImages.hasAttribute("selected"),
      runModel: els.runModel.hasAttribute("selected"),
      preferGpu: true,
      progress: setStatus,
    });
    lastResult = result;
    els.capPy.label = "Python ✓";
    renderResult(result);
  } catch (err) {
    setStatus(`Error: ${(err as Error).message}`, 1);
  }
}

function renderResult(r: ConversionResult): void {
  els.frame.srcdoc = r.html;
  els.source.textContent = r.html;
  els.meta.innerHTML = metaLine(r);
  els.output.hidden = false;
  els.downloadBtn.removeAttribute("disabled");
  setStatus(
    `Done in ${r.timings.totalMs.toFixed(0)} ms` +
      (r.numImages ? ` · ${r.numImages} image(s) via ${r.backend}` : ""),
    1,
  );
}

function metaLine(r: ConversionResult): string {
  const bits = [`<b>${escapeHtml(r.name)}</b>`, r.kind.toUpperCase()];
  bits.push(`${r.numBlocks} blocks`);
  if (r.numImages) bits.push(`${r.numImages} images (${r.backend})`);
  bits.push(`parse ${r.timings.parseMs.toFixed(0)}ms`);
  if (r.timings.gpuMs) bits.push(`gpu ${r.timings.gpuMs.toFixed(0)}ms`);
  if (r.model) {
    const top = r.model.results[0]?.predictions[0];
    bits.push(
      `<b>model:${r.model.backend}</b>` +
        (top ? ` ${top.label} ${(top.score * 100).toFixed(0)}%` : ""),
    );
  }
  return bits.join(" · ");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

// ---- download ---------------------------------------------------------------
function download(): void {
  if (!lastResult) return;
  const blob = new Blob([lastResult.html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = lastResult.name.replace(/\.[^.]+$/, "") + ".html";
  a.click();
  URL.revokeObjectURL(url);
}

// ---- wiring -----------------------------------------------------------------
function wire(): void {
  els.browseBtn.addEventListener("click", () => els.fileInput.click());
  els.dropzone.addEventListener("click", (e) => {
    if (e.target === els.browseBtn) return;
    els.fileInput.click();
  });
  els.fileInput.addEventListener("change", () => {
    const f = els.fileInput.files?.[0];
    if (f) handleFile(f);
  });

  ["dragenter", "dragover"].forEach((ev) =>
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      els.dropzone.classList.add("drag");
    }),
  );
  ["dragleave", "drop"].forEach((ev) =>
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("drag");
    }),
  );
  els.dropzone.addEventListener("drop", (e) => {
    const f = (e as DragEvent).dataTransfer?.files?.[0];
    if (f) handleFile(f);
  });

  els.downloadBtn.addEventListener("click", download);

  els.tabs.addEventListener("change", () => {
    const rendered = els.tabs.activeTabIndex === 0;
    els.frame.hidden = !rendered;
    els.source.hidden = rendered;
  });
}

// ---- boot -------------------------------------------------------------------
async function boot(): Promise<void> {
  wire();
  await showCapabilities();
  // Warm up Pyodide in the background so the first conversion is fast.
  setStatus("Booting Python runtime…", 0.05);
  try {
    await PythonRuntime.get(setStatus);
    els.capPy.label = "Python ✓";
    els.status.hidden = true;
  } catch (err) {
    els.capPy.label = "Python ✗";
    setStatus(`Python failed to load: ${(err as Error).message}`, 1);
  }
}

boot();
