"""Render a :class:`docling_lite.Document` into a clean, self-contained HTML page.

Image blocks are emitted with a ``data-docling-image`` marker and a placeholder
``src`` so the host page's WebGPU pipeline can locate them, process the pixels on
the GPU, and swap in the enhanced result. The exported HTML is fully standalone
(works without the WebGPU stage — the original base64 image is kept inline).
"""

from __future__ import annotations

import html as _html

_STYLE = """
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { font-family: Georgia, 'Times New Roman', serif; line-height: 1.65;
  max-width: 46rem; margin: 0 auto; padding: 3rem 1.25rem 6rem; color: #1a1a1a; }
h1,h2,h3,h4,h5,h6 { font-family: -apple-system, system-ui, sans-serif;
  line-height: 1.25; margin: 1.8em 0 .6em; }
h1 { font-size: 2rem; } h2 { font-size: 1.55rem; } h3 { font-size: 1.25rem; }
p { margin: 0 0 1em; }
blockquote { border-left: 3px solid #d0d0d0; margin: 1em 0; padding: .2em 1em;
  color: #555; font-style: italic; }
figure { margin: 1.5em 0; text-align: center; }
figure img { max-width: 100%; height: auto; border-radius: 6px;
  box-shadow: 0 2px 10px rgba(0,0,0,.12); }
figcaption { font-size: .8rem; color: #777; margin-top: .5em;
  font-family: system-ui, sans-serif; }
.docling-page { border-top: 1px dashed #ccc; margin: 2.5em 0 1em;
  padding-top: .6em; font: .72rem/1 system-ui, sans-serif; color: #999;
  text-transform: uppercase; letter-spacing: .08em; }
.docling-note { background: #fff8e1; border: 1px solid #ffe082; border-radius: 6px;
  padding: .8em 1em; font-family: system-ui, sans-serif; font-size: .9rem; color: #6b5500; }
.docling-meta { color: #888; font-size: .8rem; font-family: system-ui, sans-serif;
  border-bottom: 1px solid #eee; padding-bottom: 1em; margin-bottom: 2em; }
"""


def _esc(text: str) -> str:
    return _html.escape(text or "")


def render_document(doc) -> str:
    parts = [
        "<!DOCTYPE html>",
        '<html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{_esc(doc.meta.get('title') or doc.name)}</title>",
        f"<style>{_STYLE}</style></head><body>",
    ]
    parts.append(_meta_header(doc))

    img_index = 0
    for block in doc.blocks:
        html, img_index = _render_block(block, img_index)
        if html:
            parts.append(html)

    parts.append("</body></html>")
    return "\n".join(parts)


def _meta_header(doc) -> str:
    bits = [f"<b>{_esc(doc.name)}</b>", f"{doc.kind.upper()}"]
    for key in ("pages", "chapters", "dimensions", "author"):
        if key in doc.meta:
            bits.append(f"{key}: {_esc(str(doc.meta[key]))}")
    if doc.num_images:
        bits.append(f"{doc.num_images} image(s)")
    return f'<div class="docling-meta">{" · ".join(bits)}</div>'


def _render_block(block, img_index):
    k = block.kind
    if k == "heading":
        lvl = min(max(block.level or 2, 1), 6)
        return f"<h{lvl}>{_esc(block.content)}</h{lvl}>", img_index
    if k == "paragraph":
        return f"<p>{_esc(block.content)}</p>", img_index
    if k == "quote":
        return f"<blockquote>{_esc(block.content)}</blockquote>", img_index
    if k == "page_marker":
        return f'<div class="docling-page">{_esc(block.content)}</div>', img_index
    if k == "note":
        return f'<div class="docling-note">{_esc(block.content)}</div>', img_index
    if k == "image" and block.image_b64:
        src = f"data:{block.mime or 'image/png'};base64,{block.image_b64}"
        name = _esc(block.meta.get("name", "image"))
        html = (
            f'<figure><img data-docling-image="{img_index}" '
            f'data-docling-mime="{block.mime or "image/png"}" '
            f'src="{src}" alt="{name}" loading="lazy">'
            f"<figcaption>{name}</figcaption></figure>"
        )
        return html, img_index + 1
    return "", img_index
