"""Doplní prázdný sloupec Žánr v data/katalog.xlsx ze stránek ComicsDB nebo obchodu CREW (sloupec Odkaz).

Přepisuje jen prázdné buňky. Použití: python scripts/fetch_genres.py [--limit N] [--debug]
"""
import argparse
import html
import re
import time
import urllib.request
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "katalog.xlsx"
UA = "comix-katalog/1.0 (osobni katalog sbirky; github.com/Premek-H/comix-katalog)"
LABELS = ("CdbID", "ISBN", "ISSN", "Nakladatel", "Vydáno", "Rok", "Formát", "Vazba", "Počet stran",
          "Scénář", "Kresba", "Cena", "Originál", "Série", "Edice", "Překlad", "Tisk", "Barva", "Jazyk")


def page_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read().decode("utf-8", "replace")
    raw = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", raw)
    return raw


# Žánry obchodu CREW převedené na názvy používané v ComicsDB
CREW_MAP = {
    "akční a dobrodružné": ["akční", "dobrodružný"],
    "fantasy a sci-fi": ["fantasy", "sci-fi"],
    "humorné": ["humorný"],
    "historické": ["historický"],
    "horor": ["horor"],
    "detektivky a krimi": ["detektivka"],
    "superhrdinové": ["superhrdinský"],
    "erotické": ["erotický"],
    "pro děti": ["dětský"],
}


def genres_from_html(raw, crew=False):
    if crew:
        found = []
        for g in text_after_label(raw):
            found += CREW_MAP.get(g.lower(), [g.lower()])
        return list(dict.fromkeys(found))
    # 1) odkazy na žánry (ne odkazy na jiné komiksy, jejichž adresa slovo „žánr“ obsahuje)
    links = re.findall(r'(?is)<a[^>]+href="(?![^"]*(?:/comics/|prehled))[^"]*(?:genre|zanr)[^"]*"[^>]*>(.*?)</a>', raw)
    found = [html.unescape(re.sub(r"<[^>]+>", "", g)).strip() for g in links]
    found = [g for g in found if g and len(g) < 40 and not g.lower().startswith(("žánr", "zanr", "genre"))]
    if found:
        return list(dict.fromkeys(found))
    return text_after_label(raw)


def text_after_label(raw):
    """Text za popiskem „Žánr“/„Žánry“ až po další popisek."""
    text = html.unescape(re.sub(r"<[^>]+>", "\n", raw))
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for i, line in enumerate(lines):
        if re.fullmatch(r"Žánr[y]?\s*:?", line):
            out = []
            for nxt in lines[i + 1:i + 12]:
                if nxt.rstrip(":") in LABELS or nxt.endswith(":"):
                    break
                out += [g.strip() for g in nxt.split(",") if g.strip()]
            return list(dict.fromkeys(out))
        m = re.match(r"Žánr[y]?\s*:\s*(.+)", line)
        if m:
            return [g.strip() for g in m.group(1).split(",") if g.strip()]
    return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--debug", action="store_true")
    args = ap.parse_args()

    wb = openpyxl.load_workbook(SRC)
    ws = wb["Katalog"]
    hdr = {c.value: c.column for c in ws[1] if c.value}
    col_link, col_genre, col_title = hdr["Odkaz"], hdr["Žánr"], hdr["Název (ComicsDB)"]

    done = missing = errors = 0
    for r in range(2, ws.max_row + 1):
        url = ws.cell(r, col_link).value
        crew = "crew.cz" in str(url)
        if not url or ws.cell(r, col_genre).value or not ("comicsdb.cz" in str(url) or crew):
            continue
        if args.limit and done + missing + errors >= args.limit:
            break
        title = ws.cell(r, col_title).value
        try:
            raw = page_text(str(url).strip())
            genres = genres_from_html(raw, crew)
            if args.debug:
                i = raw.find("Žánr")
                print(f"--- {title}\n{raw[max(0, i - 300):i + 900] if i >= 0 else '(Žánr nenalezen)'}\n")
        except Exception as e:  # síť, 404…
            print(f"CHYBA  ř.{r} {title}: {e}")
            errors += 1
            continue
        if genres:
            ws.cell(r, col_genre, ", ".join(genres))
            done += 1
            print(f"OK     ř.{r} {title}: {', '.join(genres)}")
        else:
            missing += 1
            print(f"BEZ    ř.{r} {title}")
        time.sleep(1)  # šetrně k ComicsDB

    wb.save(SRC)
    print(f"\nDoplněno {done}, bez žánru {missing}, chyb {errors}")


if __name__ == "__main__":
    main()
