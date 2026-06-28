// Centralised configuration constants. Change versions / lists in one place.

export const PYODIDE_VERSION = "0.26.2";
export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** Pure-Python wheels installed via micropip inside Pyodide. */
export const PYTHON_PACKAGES = ["pypdf", "lxml", "Pillow"] as const;

/** Python modules served from /public/python and mounted into the VM. */
export const PYTHON_MODULES = [
  "docling_lite.py",
  "converters.py",
  "html_export.py",
] as const;

export const SHADER_URL = "/shaders/image_process.wgsl";

// --- ONNX Runtime Web (real Docling models run here, in-browser) ----------
/** Where the ORT wasm/mjs assets are served from (copied by scripts/setup-ort.mjs). */
export const ORT_WASM_PATH = "/ort/";
/**
 * Document model served as ONNX. Defaults to the tiny bundled demo so the site
 * works out-of-the-box; run `python scripts/export_docling_onnx.py` to drop the
 * real Docling layout model in and point this at it.
 */
export const DOC_MODEL_URL = "/models/doc-tiny.onnx";
export const DOC_MODEL_LABELS_URL = "/models/doc-tiny.labels.json";

/** Extensions the UI advertises / accepts. Mirrors docling_lite.SUPPORTED. */
export const SUPPORTED_EXTENSIONS = [
  ".pdf", ".epub",
  ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp",
  ".txt", ".md", ".csv", ".html", ".htm",
] as const;

export const ACCEPT_ATTR = SUPPORTED_EXTENSIONS.join(",");

/** GPU compute workgroup size — must match @workgroup_size in the WGSL. */
export const WORKGROUP = 8;
