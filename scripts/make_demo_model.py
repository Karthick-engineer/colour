#!/usr/bin/env python3
"""Generate a small but *real* ONNX model for the in-browser demo & tests.

This does NOT need PyTorch — it builds a valid ONNX graph directly with random
weights, so CI and the e2e suite have a runnable model without a multi-GB torch
install. It mirrors the I/O contract the app expects:

    input  : float32 [1, 3, 224, 224]   (NCHW, name "input")
    logits : float32 [1, 4]             (name "logits")

Graph: GlobalAveragePool -> Flatten -> Gemm(3->4) -> output.

For a *real* model (MobileNet, or Docling's layout model) use
``scripts/export_to_onnx.py`` instead — the browser runtime is identical.
"""

from __future__ import annotations

import json
import os

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "models")
LABELS = ["text", "table", "figure", "title"]
NUM_CLASSES = len(LABELS)


def build() -> onnx.ModelProto:
    rng = np.random.default_rng(42)
    # Gemm weights: pooled features (3) -> classes (NUM_CLASSES).
    w = rng.standard_normal((3, NUM_CLASSES)).astype(np.float32) * 0.1
    b = np.zeros((NUM_CLASSES,), dtype=np.float32)

    nodes = [
        helper.make_node("GlobalAveragePool", ["input"], ["pooled"]),
        helper.make_node("Flatten", ["pooled"], ["flat"], axis=1),
        helper.make_node("Gemm", ["flat", "W", "B"], ["logits"], alpha=1.0, beta=1.0),
    ]
    graph = helper.make_graph(
        nodes,
        "doc-tiny",
        inputs=[helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, 224, 224])],
        outputs=[helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, NUM_CLASSES])],
        initializer=[
            numpy_helper.from_array(w, name="W"),
            numpy_helper.from_array(b, name="B"),
        ],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 9  # compatible with onnxruntime-web 1.27
    onnx.checker.check_model(model)
    return model


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    model = build()
    model_path = os.path.join(OUT_DIR, "doc-tiny.onnx")
    onnx.save(model, model_path)
    with open(os.path.join(OUT_DIR, "doc-tiny.labels.json"), "w") as f:
        json.dump({"labels": LABELS, "input": "input", "output": "logits",
                   "size": 224, "mean": [0.485, 0.456, 0.406],
                   "std": [0.229, 0.224, 0.225]}, f, indent=2)
    print(f"wrote {model_path} ({os.path.getsize(model_path)} bytes)")


if __name__ == "__main__":
    main()
