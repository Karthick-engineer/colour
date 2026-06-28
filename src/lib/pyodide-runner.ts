import {
  PYODIDE_INDEX_URL,
  PYTHON_MODULES,
  PYTHON_PACKAGES,
} from "./config";
import type { ProgressFn } from "./types";

// Pyodide is loaded via a <script> tag (see Layout.astro); declare the global.
declare global {
  interface Window {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideInterface>;
  }
}

export interface PyodideInterface {
  loadPackage(names: string | string[]): Promise<void>;
  runPythonAsync(code: string): Promise<unknown>;
  globals: { get(name: string): unknown };
  FS: {
    writeFile(path: string, data: string | Uint8Array): void;
    mkdirTree(path: string): void;
  };
  pyimport(name: string): unknown;
}

/**
 * Boots Pyodide once, installs the pure-Python dependencies and mounts the
 * docling_lite modules into the in-browser filesystem. Idempotent: repeated
 * calls return the same instance.
 */
export class PythonRuntime {
  private static instance: Promise<PythonRuntime> | null = null;
  private constructor(readonly py: PyodideInterface) {}

  static get(progress?: ProgressFn): Promise<PythonRuntime> {
    if (!this.instance) this.instance = this.boot(progress);
    return this.instance;
  }

  private static async boot(progress?: ProgressFn): Promise<PythonRuntime> {
    const report = (m: string, f: number) => progress?.(m, f);
    report("Loading Pyodide (Python → WASM)…", 0.1);
    if (!window.loadPyodide) throw new Error("Pyodide script not loaded");
    const py = await window.loadPyodide({ indexURL: PYODIDE_INDEX_URL });

    report("Installing micropip…", 0.3);
    await py.loadPackage("micropip");

    report(`Installing ${PYTHON_PACKAGES.join(", ")}…`, 0.45);
    const micropip = py.pyimport("micropip") as { install(p: string[]): Promise<void> };
    await micropip.install([...PYTHON_PACKAGES]);

    report("Mounting docling_lite…", 0.8);
    py.FS.mkdirTree("/docling");
    for (const mod of PYTHON_MODULES) {
      const source = await (await fetch(`/python/${mod}`)).text();
      py.FS.writeFile(`/docling/${mod}`, source);
    }
    await py.runPythonAsync("import sys; sys.path.insert(0, '/docling')");

    report("Python runtime ready", 1.0);
    return new PythonRuntime(py);
  }
}
