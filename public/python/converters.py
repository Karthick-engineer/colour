"""Format-specific converters that turn raw bytes into a list of ``Block``s.

Every converter shares the same signature so :class:`docling_lite.DocumentConverter`
can dispatch uniformly (DRY):

    convert_xxx(stream, *, embed_images=True, progress=None) -> (blocks, meta)

Each returns ``(list[Block], dict)`` where the dict is document-level metadata.
"""

from __future__ import annotations

import base64
import html as _html
import zipfile
from typing import Callable, Optional, Tuple

# ``Block`` is defined in docling_lite; import lazily to avoid a circular import
# at module load time (docling_lite imports this module).
def _Block(*args, **kwargs):
    from docling_lite import Block

    return Block(*args, **kwargs)


Progress = Optional[Callable[[str, float], None]]


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


# --------------------------------------------------------------------------- #
# PDF
# --------------------------------------------------------------------------- #
def convert_pdf(stream, *, embed_images=True, progress: Progress = None):
    from pypdf import PdfReader

    reader = PdfReader(stream)
    meta = {"pages": len(reader.pages)}
    info = getattr(reader, "metadata", None)
    if info:
        if info.title:
            meta["title"] = str(info.title)
        if info.author:
            meta["author"] = str(info.author)

    blocks = []
    total = len(reader.pages) or 1
    for i, page in enumerate(reader.pages):
        if progress:
            progress(f"PDF page {i + 1}/{total}", 0.1 + 0.7 * (i / total))
        blocks.append(_Block(kind="page_marker", content=f"Page {i + 1}", level=0,
                             meta={"page": i + 1}))
        text = page.extract_text() or ""
        for para in _split_paragraphs(text):
            kind, level, content = _classify_line(para)
            blocks.append(_Block(kind=kind, content=content, level=level,
                                 meta={"page": i + 1}))

        if embed_images:
            for img in _extract_pdf_images(page):
                blocks.append(img)

    if not any(b.kind in ("paragraph", "heading") for b in blocks):
        blocks.append(_Block(
            kind="note",
            content="No extractable text layer found (the PDF may be scanned). "
                    "OCR is not available in the browser build.",
        ))
    return blocks, meta


def _extract_pdf_images(page):
    out = []
    try:
        for image_file in page.images:
            data = image_file.data
            name = getattr(image_file, "name", "image")
            mime = _guess_mime(data, name)
            out.append(_Block(kind="image", image_b64=_b64(data), mime=mime,
                              meta={"name": name}))
    except Exception:
        # Image extraction is best-effort; never fail the whole conversion.
        pass
    return out


# --------------------------------------------------------------------------- #
# EPUB
# --------------------------------------------------------------------------- #
def convert_epub(stream, *, embed_images=True, progress: Progress = None):
    # EPUB is a ZIP of (X)HTML; parse without ebooklib to stay dependency-light.
    from lxml import html as lxml_html

    zf = zipfile.ZipFile(stream)
    meta = {}
    spine = _epub_spine(zf)
    meta["title"] = _epub_title(zf) or "Untitled"
    meta["chapters"] = len(spine)

    blocks = []
    total = len(spine) or 1
    for i, href in enumerate(spine):
        if progress:
            progress(f"Chapter {i + 1}/{total}", 0.1 + 0.7 * (i / total))
        try:
            raw = zf.read(href)
        except KeyError:
            continue
        tree = lxml_html.fromstring(raw)
        blocks.append(_Block(kind="page_marker", content=f"Chapter {i + 1}",
                             meta={"href": href}))
        _walk_html(tree, blocks)

    if embed_images:
        for name in zf.namelist():
            low = name.lower()
            if low.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp")):
                data = zf.read(name)
                blocks.append(_Block(kind="image", image_b64=_b64(data),
                                     mime=_guess_mime(data, name),
                                     meta={"name": name.split("/")[-1]}))
    return blocks, meta


def _epub_spine(zf):
    """Return ordered list of content document paths from the OPF, best-effort."""
    from lxml import etree

    try:
        container = etree.fromstring(zf.read("META-INF/container.xml"))
        ns = {"c": "urn:oasis:names:tc:opendocument:xmlns:container"}
        opf_path = container.find(".//c:rootfile", ns).get("full-path")
    except Exception:
        opf_path = next((n for n in zf.namelist() if n.endswith(".opf")), None)
    if not opf_path:
        return [n for n in zf.namelist() if n.lower().endswith((".xhtml", ".html"))]

    base = opf_path.rsplit("/", 1)[0] + "/" if "/" in opf_path else ""
    opf = etree.fromstring(zf.read(opf_path))
    nsmap = {"o": "http://www.idpf.org/2007/opf"}
    manifest = {}
    for item in opf.findall(".//o:manifest/o:item", nsmap):
        manifest[item.get("id")] = item.get("href")
    spine = []
    for ref in opf.findall(".//o:spine/o:itemref", nsmap):
        href = manifest.get(ref.get("idref"))
        if href:
            spine.append(base + href)
    return spine or [base + h for h in manifest.values()
                     if h.lower().endswith((".xhtml", ".html"))]


def _epub_title(zf):
    from lxml import etree

    try:
        opf_path = next((n for n in zf.namelist() if n.endswith(".opf")), None)
        opf = etree.fromstring(zf.read(opf_path))
        title = opf.find(".//{http://purl.org/dc/elements/1.1/}title")
        return title.text if title is not None else None
    except Exception:
        return None


def _walk_html(node, blocks):
    """Flatten relevant HTML elements into semantic blocks."""
    tag = (node.tag if isinstance(node.tag, str) else "").lower()
    if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
        text = _text(node)
        if text:
            blocks.append(_Block(kind="heading", content=text, level=int(tag[1])))
        return
    if tag in ("p", "li", "blockquote"):
        text = _text(node)
        if text:
            kind = "quote" if tag == "blockquote" else "paragraph"
            blocks.append(_Block(kind=kind, content=text))
        return
    for child in node:
        _walk_html(child, blocks)


def _text(node):
    from lxml import etree

    return " ".join(etree.tostring(node, method="text", encoding="unicode").split())


# --------------------------------------------------------------------------- #
# Image
# --------------------------------------------------------------------------- #
def convert_image(stream, *, embed_images=True, progress: Progress = None):
    data = stream.read()
    meta = {}
    try:
        from PIL import Image

        im = Image.open(__import__("io").BytesIO(data))
        meta["dimensions"] = f"{im.width}×{im.height}"
        meta["mode"] = im.mode
        meta["format"] = im.format or "?"
    except Exception:
        pass
    mime = _guess_mime(data, "image")
    block = _Block(kind="image", image_b64=_b64(data), mime=mime,
                   meta={"name": "source", "primary": True})
    return [block], meta


# --------------------------------------------------------------------------- #
# Text / Markdown / CSV
# --------------------------------------------------------------------------- #
def convert_text(stream, *, embed_images=True, progress: Progress = None):
    raw = stream.read()
    text = raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw
    blocks = []
    for para in _split_paragraphs(text):
        kind, level, content = _classify_line(para)
        blocks.append(_Block(kind=kind, content=content, level=level))
    return blocks, {"chars": len(text)}


def convert_html(stream, *, embed_images=True, progress: Progress = None):
    from lxml import html as lxml_html

    raw = stream.read()
    tree = lxml_html.fromstring(raw)
    blocks = []
    body = tree.find(".//body")
    _walk_html(body if body is not None else tree, blocks)
    return blocks, {}


# --------------------------------------------------------------------------- #
# Shared helpers
# --------------------------------------------------------------------------- #
def _split_paragraphs(text: str):
    chunks = [c.strip() for c in text.replace("\r\n", "\n").split("\n\n")]
    return [c for c in chunks if c]


def _classify_line(text: str) -> Tuple[str, int, str]:
    """Heuristically classify a chunk of text.

    Returns ``(kind, level, cleaned_text)`` — Markdown ``#`` markers are stripped
    from heading content so the exported HTML is clean.
    """
    stripped = text.strip()
    if stripped.startswith("#"):
        level = len(stripped) - len(stripped.lstrip("#"))
        content = stripped.lstrip("#").strip()
        return "heading", min(max(level, 1), 6), content
    # Short, title-cased, no terminal punctuation -> likely a heading.
    if len(stripped) <= 80 and "\n" not in stripped and stripped[-1:] not in ".!?,;:":
        words = stripped.split()
        if 0 < len(words) <= 12 and (stripped.isupper() or stripped.istitle()):
            return "heading", 2, stripped
    return "paragraph", 0, stripped


_MAGIC = [
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
    (b"BM", "image/bmp"),
]


def _guess_mime(data: bytes, name: str) -> str:
    for magic, mime in _MAGIC:
        if data[: len(magic)] == magic:
            return mime
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    ext = name.lower().rsplit(".", 1)[-1] if "." in name else ""
    return {
        "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
        "gif": "image/gif", "bmp": "image/bmp", "webp": "image/webp",
    }.get(ext, "image/png")
