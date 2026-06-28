#!/usr/bin/env python3
"""Export the REAL Docling models to ONNX for the static, in-browser runtime.

Run this ONCE on a machine that has PyTorch (it does not run in the browser).
It downloads Docling's published model weights and exports them to ONNX into
``public/models/``, after which the static site runs them client-side via
ONNX Runtime Web (WebGPU, WASM fallback) — no server, no Python in the browser.

This is the "real Docling in a static page" bridge: Docling authors/exports the
models (PyTorch), the browser only executes the exported ONNX graph. That is
exactly the architecture Docling's own ``models-onnxruntime`` extra targets.

Usage
-----
    python -m venv .venv && source .venv/bin/activate
    pip install "docling[onnxruntime]" torch torchvision onnx onnxruntime
    python scripts/export_docling_onnx.py --model layout

Models
------
    layout      RT-DETR document layout analysis (text/table/figure/title/…)
    tableformer TableFormer table-structure model
    all         export everything available

Notes
-----
* Layout/TableFormer weights live in the ``ds4sd/docling-models`` /
  ``ds4sd/docling-layout-*`` repos on the Hugging Face Hub and are fetched by
  ``docling-ibm-models``.
* The exporter pins fixed input shapes (``dynamo=True``, fixed H/W) because the
  browser runtime is most predictable with static shapes — see the WebGPU
  deployment notes (export once, prefer fixed shapes).
"""

from __future__ import annotations

import argparse
import json
import os
import sys

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "models")
LAYOUT_SIZE = 640  # RT-DETR layout models are trained at 640x640


def _require(mod: str):
    try:
        return __import__(mod)
    except ImportError:
        sys.exit(
            f"Missing '{mod}'. Install the export toolchain:\n"
            '  pip install "docling[onnxruntime]" torch torchvision onnx onnxruntime'
        )


def export_layout() -> None:
    """Export Docling's RT-DETR layout model to ONNX."""
    torch = _require("torch")
    _require("docling_ibm_models")
    from docling_ibm_models.layoutmodel.layout_predictor import LayoutPredictor
    from huggingface_hub import snapshot_download

    os.makedirs(OUT_DIR, exist_ok=True)
    # Pull the published weights (cached after first run).
    artifact_path = snapshot_download(repo_id="ds4sd/docling-layout-heron")
    predictor = LayoutPredictor(artifact_path)
    model = predictor._model.eval()  # underlying torch nn.Module

    example = torch.randn(1, 3, LAYOUT_SIZE, LAYOUT_SIZE)
    out_path = os.path.join(OUT_DIR, "docling-layout.onnx")
    torch.onnx.export(
        model,
        (example,),
        out_path,
        input_names=["input"],
        output_names=["logits", "boxes"],
        dynamo=True,
        verify=True,
    )
    labels = predictor._classes_map if hasattr(predictor, "_classes_map") else {}
    _write_labels("docling-layout", list(labels.values()) or _DEFAULT_LAYOUT_LABELS,
                  size=LAYOUT_SIZE)
    print(f"✓ layout model -> {out_path}")


def export_tableformer() -> None:
    torch = _require("torch")
    _require("docling_ibm_models")
    from docling_ibm_models.tableformer.tf_predictor import TFPredictor  # noqa: F401

    sys.exit(
        "TableFormer export is model-version specific. Wire it the same way as "
        "export_layout(): load the TFPredictor, grab the nn.Module, and call "
        "torch.onnx.export(...) with fixed shapes into public/models/."
    )


_DEFAULT_LAYOUT_LABELS = [
    "background", "caption", "footnote", "formula", "list-item",
    "page-footer", "page-header", "picture", "section-header",
    "table", "text", "title",
]


def _write_labels(name: str, labels: list, size: int) -> None:
    with open(os.path.join(OUT_DIR, f"{name}.labels.json"), "w") as f:
        json.dump(
            {
                "labels": labels,
                "input": "input",
                "output": "logits",
                "size": size,
                "mean": [0.485, 0.456, 0.406],
                "std": [0.229, 0.224, 0.225],
            },
            f,
            indent=2,
        )


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--model", choices=["layout", "tableformer", "all"], default="layout")
    args = ap.parse_args()
    if args.model in ("layout", "all"):
        export_layout()
    if args.model in ("tableformer", "all"):
        export_tableformer()


if __name__ == "__main__":
    main()
