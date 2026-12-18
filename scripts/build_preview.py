#!/usr/bin/env python3
"""Bundle the site into one self-contained HTML file for private review (no server or network needed).

Inlines the stylesheet, fonts, KaTeX, the data files, the figure, and the ES modules (combined into one module script
that reads the data from an embedded object instead of fetching it). Adds a "draft preview" banner.
Usage: python3 scripts/build_preview.py [--out dist/parry-preview.html]
"""
import argparse, base64, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def data_uri(path, mime):
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def inline_css(css, base):
    # Keep only woff2 sources (the only font files vendored) and inline them.
    css = re.sub(r',\s*url\([^)]*\.(woff|ttf)\)\s*format\("[^"]*"\)', "", css)
    def repl(m):
        ref = m.group(1).strip("'\"")
        return f'url("{data_uri((base / ref).resolve(), "font/woff2")}")' if ref.endswith(".woff2") else m.group(0)
    return re.sub(r"url\(([^)]+\.woff2['\"]?)\)", repl, css)


def bundle_modules(srcs):
    common = (ROOT / "assets/js/common.js").read_text()
    common = re.sub(r"^export\s+", "", common, flags=re.M)
    data = {p.name: json.loads(p.read_text()) for p in sorted((ROOT / "data").glob("*.json"))}
    parts = [f"const __DATA__ = {json.dumps(data, ensure_ascii=False)};", common,
             "loadJSON = (path) => Promise.resolve(__DATA__[path.split('/').pop()]);"]
    for src in srcs:
        js = (ROOT / src).read_text()
        js = re.sub(r"^import .*?;\s*$", "", js, flags=re.M)
        js = re.sub(r"^export\s+", "", js, flags=re.M)
        parts.append(f"// ---- {src}\n{{\n{js}\n}}")
    return "\n".join(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="dist/parry-preview.html")
    out = ROOT / ap.parse_args().out
    html = (ROOT / "index.html").read_text()
    # common.js declares loadJSON as a function; make it reassignable for the embedded-data override.
    srcs = re.findall(r'<script type="module" src="(assets/js/[^"]+)"></script>', html)
    html = re.sub(r'\s*<script type="module" src="assets/js/[^"]+"></script>', "", html)
    js = bundle_modules(srcs).replace("function loadJSON(", "let loadJSON = function (", 1)

    site_css = inline_css((ROOT / "assets/css/site.css").read_text(), ROOT / "assets/css")
    katex_css = inline_css((ROOT / "assets/vendor/katex/katex.min.css").read_text(), ROOT / "assets/vendor/katex")
    katex_js = (ROOT / "assets/vendor/katex/katex.min.js").read_text()
    html = html.replace('<link rel="stylesheet" href="assets/vendor/katex/katex.min.css">', f"<style>{katex_css}</style>")
    html = html.replace('<link rel="stylesheet" href="assets/css/site.css">', f"<style>{site_css}</style>")
    html = html.replace('<script defer src="assets/vendor/katex/katex.min.js"></script>', f"<script>{katex_js}</script>")
    html = re.sub(r'\s*<link rel="preload"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="icon"[^>]*>', "", html)
    banner = ('<div style="background:#fff7e0;border-bottom:1px solid #f0dca0;color:#6b5200;font-size:14px;'
              'text-align:center;padding:7px 12px">Draft preview for co-authors. Not public yet, please do not share.</div>')
    html = html.replace("<body>", "<body>\n" + banner, 1)
    html = html.replace("</body>", f'<script type="module">\n{js}\n</script>\n</body>', 1)
    markup = re.sub(r"<script[^>]*>.*?</script>", "", html, flags=re.S)  # check the markup and styles, not script code
    leftovers = re.findall(r'(?:src|href)="(?!https?:|mailto:|#|data:)[^"]+"', markup) + re.findall(r"url\((?!\"?data:|#)[^)]*\)", markup)  # url(#id) points inside the page (SVG markers)
    if leftovers:
        raise SystemExit(f"unresolved local references: {leftovers[:5]}")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
