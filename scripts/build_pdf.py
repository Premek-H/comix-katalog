"""Vytvoří PDF katalogy ze site/data.json: site/katalog.pdf (vše) a site/na-prodej.pdf (kusy navíc).

Obálky stahuje z webu a ukládá do složky .covers (cache). Spouští se po scripts/build.py.
Použití: python scripts/build_pdf.py [--bez-obalek]
"""
import argparse
import datetime as dt
import hashlib
import io
import json
import time
import unicodedata
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data.json"
CACHE = ROOT / ".covers"
WEB = "https://premek-h.github.io/comix-katalog/"
UA = "comix-katalog/1.0 (osobni katalog sbirky; github.com/Premek-H/comix-katalog)"
ACCENT = colors.HexColor("#c8102e")
MUTED = colors.HexColor("#6b6b70")

FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu", "/Library/Fonts", "C:/Windows/Fonts"]


def register_fonts():
    for d in FONT_DIRS:
        reg, bold = Path(d) / "DejaVuSans.ttf", Path(d) / "DejaVuSans-Bold.ttf"
        if reg.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("Sans", str(reg)))
            pdfmetrics.registerFont(TTFont("Sans-Bold", str(bold)))
            pdfmetrics.registerFontFamily("Sans", normal="Sans", bold="Sans-Bold")
            return
    raise SystemExit("Nenašel jsem písmo DejaVuSans (potřebné pro češtinu).")


def cz_key(s):
    # Přibližné české řazení: „ch“ za „h“, háčky za základní písmeno.
    s = (s or "").lower().replace("ch", "h\uffff")
    out = []
    for ch in s:
        base = unicodedata.normalize("NFD", ch)[0]
        out.append(base + ("\u0001" if ch in "čřšžě" else ""))
    return "".join(out)


def cover(url, offline):
    """Vrátí zmenšenou obálku jako bajty JPEG, nebo None."""
    if not url:
        return None
    CACHE.mkdir(exist_ok=True)
    path = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".jpg")
    if not path.exists():
        if offline:
            return None
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            raw = urllib.request.urlopen(req, timeout=30).read()
            from PIL import Image as PILImage
            img = PILImage.open(io.BytesIO(raw)).convert("RGB")
            img.thumbnail((360, 540))
            img.save(path, "JPEG", quality=80)
            time.sleep(0.3)
        except Exception as e:
            print(f"obálka nejde stáhnout: {url} ({e})")
            return None
    return path.read_bytes()


def cover_flowable(data, w, h):
    if not data:
        t = Table([[""]], colWidths=w, rowHeights=h)
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#e3e0d8"))]))
        return t
    iw, ih = ImageReader(io.BytesIO(data)).getSize()
    scale = min(w / iw, h / ih)
    return Image(io.BytesIO(data), width=iw * scale, height=ih * scale)


def kc(n):
    return f"{n:,}".replace(",", "\u00a0") + "\u00a0Kč"


def item_text(k, styles, prodej):
    lines = [f'<font name="Sans-Bold" size="9.5">{escape(k["nazev"])}</font>']
    meta = " · ".join(x for x in [k.get("nakladatel"), k.get("rok")] if x)
    if meta:
        lines.append(escape(meta))
    if k.get("serie") and k.get("cisla"):
        lines.append(f'Série: {escape(k["serie"])} #{", ".join(map(str, k["cisla"]))}')
    autori = list(dict.fromkeys([k.get("scenar"), k.get("kresba")]))
    autori = " / ".join(a for a in autori if a)
    if autori:
        if len(autori) > 110:
            autori = autori[:107].rsplit(",", 1)[0] + "…"
        lines.append(f'<font color="#6b6b70">{escape(autori)}</font>')
    if k.get("zanry"):
        lines.append(f'<font color="#6b6b70">{escape(", ".join(k["zanry"]))}</font>')
    detail = []
    if k.get("stran"):
        detail.append(f'{k["stran"]} stran')
    if k.get("isbn"):
        detail.append(f'ISBN {escape(k["isbn"])}')
    if detail:
        lines.append(" · ".join(detail))
    ceny = []
    if k.get("cena") is not None:
        ceny.append(f"cena {kc(k['cena'])}")
    if k.get("trzni") is not None:
        ceny.append(f"tržní {kc(k['trzni'])}")
    if ceny:
        lines.append(f'<font name="Sans-Bold">{" · ".join(ceny)}</font>')
    if prodej:
        lines.append(f'<font color="#c8102e" name="Sans-Bold">Na prodej: {k["pocet"] - 1}\u00a0ks</font>')
    elif k.get("pocet", 1) > 1:
        lines.append(f'<font color="#c8102e">Výtisků: {k["pocet"]}</font>')
    return Paragraph("<br/>".join(lines), styles["item"])


def build(items, out, title, subtitle, prodej, offline):
    styles = {
        "item": ParagraphStyle("item", fontName="Sans", fontSize=8, leading=10.5),
        "h1": ParagraphStyle("h1", fontName="Sans-Bold", fontSize=26, leading=32, textColor=ACCENT),
        "sub": ParagraphStyle("sub", fontName="Sans", fontSize=11, leading=16, textColor=MUTED),
    }
    today = dt.date.today().strftime("%-d. %-m. %Y")

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Sans", 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(12 * mm, 8 * mm, f"{title} · {today} · {WEB}")
        canvas.drawRightString(A4[0] - 12 * mm, 8 * mm, str(doc.page))
        canvas.restoreState()

    doc = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=12 * mm, rightMargin=12 * mm,
                            topMargin=12 * mm, bottomMargin=14 * mm, title=title, author="Comix katalog")
    story = [Paragraph(escape(title), styles["h1"]), Spacer(1, 2 * mm),
             Paragraph(f"{escape(subtitle)}<br/>Stav k {today} · aktuální verze: {WEB}", styles["sub"]), Spacer(1, 6 * mm)]

    cw, ch = 27 * mm, 40 * mm
    col_w = (A4[0] - 24 * mm) / 2
    rows, row = [], []
    for k in items:
        row += [cover_flowable(cover(k.get("obalka"), offline), cw, ch), item_text(k, styles, prodej)]
        if len(row) == 4:
            rows.append(row)
            row = []
    if row:
        rows.append(row + ["", ""] * ((4 - len(row)) // 2))
    if not rows:
        story.append(Paragraph("Zatím tu nic není.", styles["sub"]))
    else:
        t = Table(rows, colWidths=[cw + 3 * mm, col_w - cw - 3 * mm] * 2, rowHeights=ch + 3.5 * mm)
        t.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#e3e0d8")),
        ]))
        story.append(t)
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    print(f"{out.relative_to(ROOT)}: {len(items)} položek")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bez-obalek", action="store_true", help="nestahovat obálky (jen z cache)")
    args = ap.parse_args()
    register_fonts()
    data = json.loads(DATA.read_text(encoding="utf-8"))
    items = sorted(data["komiksy"], key=lambda k: cz_key(k["nazev"]))
    vytisku = sum(k["pocet"] for k in items)
    stran = sum((k.get("stran") or 0) * k["pocet"] for k in items)
    build(items, ROOT / "site" / "katalog.pdf", "Comix katalog",
          f"{len(items)} titulů · {vytisku} výtisků · {stran:,} stran".replace(",", "\u00a0"), False, args.bez_obalek)
    prodej = [k for k in items if k["pocet"] > 1]
    build(prodej, ROOT / "site" / "na-prodej.pdf", "Comix katalog – na prodej",
          f"{sum(k['pocet'] - 1 for k in prodej)} kusů na prodej. Ceny jsou původní a tržní podle ComicsDB.", True, args.bez_obalek)


if __name__ == "__main__":
    main()
