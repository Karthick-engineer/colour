"""Unit tests for the docling_lite pipeline (runs under CPython in CI).

These exercise the exact modules served to Pyodide, so green here means the
in-browser engine is sound apart from the WASM boot itself.
"""

import io
import zipfile

import pytest

import converters as C
from docling_lite import DocumentConverter, convert_to_payload, SUPPORTED


# --------------------------------------------------------------------------- #
# helpers / heuristics
# --------------------------------------------------------------------------- #
def test_classify_markdown_heading():
    kind, level, content = C._classify_line("## Section title")
    assert kind == "heading"
    assert level == 2
    assert content == "Section title"  # markdown markers stripped


def test_classify_title_case_short_line_is_heading():
    kind, _, _ = C._classify_line("Introduction")
    assert kind == "heading"


def test_classify_regular_sentence_is_paragraph():
    kind, _, _ = C._classify_line("This is a normal sentence that ends with a period.")
    assert kind == "paragraph"


def test_guess_mime_from_png_magic():
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 8
    assert C._guess_mime(png, "x") == "image/png"


def test_guess_mime_from_webp_magic():
    webp = b"RIFF\x00\x00\x00\x00WEBP"
    assert C._guess_mime(webp, "x") == "image/webp"


# --------------------------------------------------------------------------- #
# text / markdown
# --------------------------------------------------------------------------- #
def test_convert_text_produces_blocks():
    src = "# Title\n\nFirst paragraph.\n\nSecond paragraph here."
    blocks, meta = C.convert_text(io.BytesIO(src.encode()))
    kinds = [b.kind for b in blocks]
    assert "heading" in kinds
    assert kinds.count("paragraph") == 2
    assert meta["chars"] == len(src)


# --------------------------------------------------------------------------- #
# image
# --------------------------------------------------------------------------- #
def _png_bytes():
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (3, 2), (10, 200, 30)).save(buf, format="PNG")
    return buf.getvalue()


def test_convert_image_embeds_base64_and_dims():
    blocks, meta = C.convert_image(io.BytesIO(_png_bytes()))
    assert len(blocks) == 1
    img = blocks[0]
    assert img.kind == "image"
    assert img.image_b64
    assert img.mime == "image/png"
    assert meta["dimensions"] == "3×2"


# --------------------------------------------------------------------------- #
# pdf
# --------------------------------------------------------------------------- #
def _blank_pdf(pages=2):
    from pypdf import PdfWriter

    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_convert_pdf_counts_pages_and_notes_no_text():
    blocks, meta = C.convert_pdf(io.BytesIO(_blank_pdf(2)))
    assert meta["pages"] == 2
    assert sum(1 for b in blocks if b.kind == "page_marker") == 2
    assert any(b.kind == "note" for b in blocks)


# --------------------------------------------------------------------------- #
# epub
# --------------------------------------------------------------------------- #
def _minimal_epub():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr(
            "META-INF/container.xml",
            """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf"
    media-type="application/oebps-package+xml"/></rootfiles>
</container>""",
        )
        z.writestr(
            "OEBPS/content.opf",
            """<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Test Book</dc:title>
  </metadata>
  <manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest>
  <spine><itemref idref="c1"/></spine>
</package>""",
        )
        z.writestr(
            "OEBPS/ch1.xhtml",
            """<?xml version="1.0"?>
<html xmlns="http://www.w3.org/1999/xhtml"><body>
  <h1>Chapter One</h1><p>Hello world paragraph.</p>
</body></html>""",
        )
    return buf.getvalue()


def test_convert_epub_reads_title_and_content():
    blocks, meta = C.convert_epub(io.BytesIO(_minimal_epub()))
    assert meta["title"] == "Test Book"
    assert meta["chapters"] == 1
    assert any(b.kind == "heading" and "Chapter One" in b.content for b in blocks)
    assert any(b.kind == "paragraph" and "Hello world" in b.content for b in blocks)


# --------------------------------------------------------------------------- #
# end-to-end through DocumentConverter / payload bridge
# --------------------------------------------------------------------------- #
def test_document_converter_exports_html():
    doc = DocumentConverter().convert("note.md", b"# Hi\n\nBody text.")
    html = doc.export_to_html()
    assert "<!DOCTYPE html>" in html
    assert "<h1>Hi</h1>" in html
    assert "Body text." in html


def test_convert_to_payload_shape():
    payload = convert_to_payload("note.txt", b"Hello.\n\nWorld.")
    assert set(payload) == {"html", "kind", "meta", "num_images", "num_blocks"}
    assert payload["kind"] == "text"
    assert payload["num_blocks"] >= 1


def test_image_payload_marks_images_for_webgpu():
    payload = convert_to_payload("pic.png", _png_bytes())
    assert payload["num_images"] == 1
    assert 'data-docling-image="0"' in payload["html"]


def test_unsupported_extension_raises():
    with pytest.raises(ValueError):
        DocumentConverter().convert("bad.xyz", b"data")


def test_supported_list_matches_dispatch():
    assert ".pdf" in SUPPORTED and ".epub" in SUPPORTED and ".png" in SUPPORTED
