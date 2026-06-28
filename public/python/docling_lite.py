"""docling_lite — a lightweight, browser-friendly document converter.

Inspired by IBM's `docling` API surface (``DocumentConverter().convert(source)``
yielding a document you can ``export_to_html()``), but implemented entirely with
pure-Python dependencies that run inside Pyodide/WASM:

    pypdf          -> PDF text + structure extraction
    ebooklib+lxml  -> EPUB unpacking
    Pillow         -> image inspection / normalisation

The full upstream docling stack relies on native ML models (layout analysis,
table structure, OCR) that cannot run in the browser. ``docling_lite`` keeps the
same ergonomics and produces clean, semantic HTML, while heavy image work is
offloaded to the JavaScript WebGPU pipeline on the host page.
"""

from __future__ import annotations

import io
import os
from dataclasses import dataclass, field
from typing import Callable, Optional

from converters import (
    convert_pdf,
    convert_epub,
    convert_image,
    convert_text,
    convert_html,
)
from html_export import render_document

# Map of extension -> (kind, converter)
_DISPATCH = {
    ".pdf": ("pdf", convert_pdf),
    ".epub": ("epub", convert_epub),
    ".png": ("image", convert_image),
    ".jpg": ("image", convert_image),
    ".jpeg": ("image", convert_image),
    ".gif": ("image", convert_image),
    ".bmp": ("image", convert_image),
    ".webp": ("image", convert_image),
    ".tif": ("image", convert_image),
    ".tiff": ("image", convert_image),
    ".txt": ("text", convert_text),
    ".md": ("text", convert_text),
    ".csv": ("text", convert_text),
    ".html": ("html", convert_html),
    ".htm": ("html", convert_html),
}

SUPPORTED = sorted(_DISPATCH.keys())


@dataclass
class Block:
    """A semantic unit of a document (heading, paragraph, table, image, …)."""

    kind: str
    content: str = ""
    level: int = 0
    # For image blocks: base64 payload + mime so the WebGPU stage can pick it up.
    image_b64: Optional[str] = None
    mime: Optional[str] = None
    meta: dict = field(default_factory=dict)


@dataclass
class Document:
    name: str
    kind: str
    blocks: list = field(default_factory=list)
    meta: dict = field(default_factory=dict)

    # ---- docling-style export helpers -------------------------------------
    def export_to_html(self) -> str:
        return render_document(self)

    @property
    def num_images(self) -> int:
        return sum(1 for b in self.blocks if b.kind == "image")

    @property
    def num_blocks(self) -> int:
        return len(self.blocks)

    def image_blocks(self):
        return [b for b in self.blocks if b.kind == "image"]


class DocumentConverter:
    """Tiny analogue of ``docling.document_converter.DocumentConverter``."""

    def convert(
        self,
        name: str,
        data: bytes,
        *,
        embed_images: bool = True,
        progress: Optional[Callable[[str, float], None]] = None,
    ) -> Document:
        ext = os.path.splitext(name.lower())[1]
        if ext not in _DISPATCH:
            raise ValueError(
                f"Unsupported file type {ext!r}. Supported: {', '.join(SUPPORTED)}"
            )
        kind, fn = _DISPATCH[ext]

        def _p(msg, frac=0.0):
            if progress:
                progress(msg, frac)

        _p(f"Parsing {kind.upper()} …", 0.1)
        blocks, meta = fn(io.BytesIO(data), embed_images=embed_images, progress=_p)
        _p("Building document model …", 0.9)

        doc = Document(name=name, kind=kind, blocks=blocks, meta=meta)
        _p("Done", 1.0)
        return doc


def convert_to_payload(name: str, data, embed_images: bool = True) -> dict:
    """JS bridge: convert bytes and return a plain dict (Pyodide → JS Map).

    ``data`` may be a Python ``bytes`` or a JS ``Uint8Array`` proxy; ``bytes()``
    normalises both.
    """
    doc = DocumentConverter().convert(name, bytes(data), embed_images=embed_images)
    return {
        "html": doc.export_to_html(),
        "kind": doc.kind,
        "meta": dict(doc.meta),
        "num_images": doc.num_images,
        "num_blocks": doc.num_blocks,
    }
