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

/** Extensions the UI advertises / accepts. Mirrors docling_lite.SUPPORTED. */
export const SUPPORTED_EXTENSIONS = [
  ".pdf", ".epub",
  ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp",
  ".txt", ".md", ".csv", ".html", ".htm",
] as const;

export const ACCEPT_ATTR = SUPPORTED_EXTENSIONS.join(",");

/** GPU compute workgroup size — must match @workgroup_size in the WGSL. */
export const WORKGROUP = 8;
