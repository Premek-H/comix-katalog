"""Doplní prázdné sloupce Žánr, Cena (Kč), Stran a Tržní cena (Kč) v data/katalog.xlsx ze stránek ComicsDB
nebo obchodu CREW (sloupec Odkaz).

Když stránka žánr neuvádí (typicky nové svazky v obchodě CREW), zkusí se žánr najít:
  1) na ComicsDB podle ISBN,
  2) u jiného svazku stejného příběhu v katalogu (např. „Raven 3“ převezme žánr od „Raven 1-2“).

Přepisuje jen prázdné buňky. Použití: python scripts/fetch_details.py [--limit N] [--debug]
"""
import argparse
import html
import re
import time
import urllib.request
from pathlib import Path

import copy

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
    "krimi": ["detektivka"],
    "thriller": ["thriller"],
    "válečné": ["válečný"],
    "western": ["western"],
    "romantické": ["romantický"],
}


def story_key(title):
    """Klíč příběhu bez čísla svazku: „Modrá CREW 42: Raven 1-2“ → „modrá crew raven“,
    „Okko 3 a 4 – Cyklus země“ → „okko“."""
    t = str(title or "")
    m = re.match(r"^([^:]*?)\s*#?\d+\s*:\s*(.*)$", t)  # „Modrá CREW 42: Raven 1-2“ → edice + příběh
    if m:
        t = m.group(1) + " " + m.group(2)
    t = re.split(r"(?:#|\b)\d", t, maxsplit=1)[0]
    t = re.sub(r"[^\w]+", " ", t.lower()).strip()
    return t if len(t) >= 3 else None


def genres_from_comicsdb_isbn(isbn):
    """Žánr z ComicsDB, když ho stránka obchodu nemá – najde komiks podle ISBN."""
    if not isbn:
        return None, None
    from add_comic import find_comicsdb_by_isbn  # až tady, add_comic importuje tento modul
    url = find_comicsdb_by_isbn(str(isbn))
    if not url:
        return None, None
    return genres_from_html(page_text(url)), url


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


def page_lines(raw):
    text = html.unescape(re.sub(r"<[^>]+>", "\n", raw))
    return [l.strip() for l in text.splitlines() if l.strip()]


def value_after(lines, labels):
    """Hodnota za popiskem (např. „Stran“ → „80“), ať je na stejném nebo dalším řádku."""
    for i, line in enumerate(lines):
        for lab in labels:
            m = re.fullmatch(rf"{lab}\s*:?\s*(.*)", line, re.I)
            if m:
                rest = m.group(1).strip()
                if rest:
                    return rest
                if i + 1 < len(lines):
                    return lines[i + 1]
    return None


def number(text):
    if not text:
        return None
    m = re.search(r"\d[\d\s\u00a0]*(?:[.,]\d+)?", text)
    if not m:
        return None
    try:
        return int(round(float(re.sub(r"[\s\u00a0]", "", m.group(0)).replace(",", "."))))
    except ValueError:
        return None


def details(raw, crew):
    lines = page_lines(raw)
    if crew:
        price = number(value_after(lines, ["Základní cena", "Původní cena", "Doporučená cena", "Běžná cena", "Vaše cena s DPH", "Cena"]))
        pages = number(value_after(lines, ["Počet stran", "Stran", "Rozsah"]))
    else:
        price = number(value_after(lines, ["Původní cena", "Cena"]))
        pages = number(value_after(lines, ["Stran", "Počet stran"]))
    market = None if crew else number(value_after(lines, ["Tržní cena"]))
    return price, pages, market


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
    ap.add_argument("--stav", help="zpracovat jen řádky s tímto Stavem (např. „přidáno“)")
    args = ap.parse_args()

    wb = openpyxl.load_workbook(SRC)
    ws = wb["Katalog"]
    hdr = {c.value: c.column for c in ws[1] if c.value}
    col_link, col_genre, col_title = hdr["Odkaz"], hdr["Žánr"], hdr["Název (ComicsDB)"]
    col_price, col_cover = hdr["Cena (Kč)"], hdr["Obálka"]
    for name in ("Stran", "Tržní cena (Kč)"):
        if name not in hdr:
            c = ws.cell(1, ws.max_column + 1, name)
            src = ws.cell(1, c.column - 1)
            for a in ("font", "fill", "alignment", "border"):
                setattr(c, a, copy.copy(getattr(src, a)))
            ws.column_dimensions[c.column_letter].width = 15
            hdr[name] = c.column
    col_pages, col_market = hdr["Stran"], hdr["Tržní cena (Kč)"]
    empty = lambda r, c: ws.cell(r, c).value in (None, "")

    # žánry podle příběhu z řádků, které už žánr mají (pro svazky, u kterých web žánr neuvádí)
    story_genres = {}
    for r in range(2, ws.max_row + 1):
        key = story_key(ws.cell(r, col_title).value)
        if key and not empty(r, col_genre):
            story_genres.setdefault(key, ws.cell(r, col_genre).value)

    done = missing = errors = 0
    for r in range(2, ws.max_row + 1):
        url = ws.cell(r, col_link).value
        crew = "crew.cz" in str(url)
        if args.stav and ws.cell(r, hdr["Stav"]).value != args.stav:
            continue
        todo = [c for c in (col_genre, col_price, col_pages, col_market, col_cover) if empty(r, c)]
        if not url or not todo or not ("comicsdb.cz" in str(url) or crew):
            continue
        if args.limit and done + missing + errors >= args.limit:
            break
        title = ws.cell(r, col_title).value
        try:
            raw = page_text(str(url).strip())
            genres = genres_from_html(raw, crew) if empty(r, col_genre) else None
            source = ""
            if empty(r, col_genre) and not genres and crew:
                try:
                    genres, cdb = genres_from_comicsdb_isbn(ws.cell(r, hdr["ISBN"]).value)
                    source = f" (žánr z ComicsDB {cdb})" if genres else ""
                except Exception as e:
                    print(f"       ř.{r} hledání na ComicsDB podle ISBN selhalo: {e}")
            if empty(r, col_genre) and not genres:
                key = story_key(title)
                if key in story_genres:
                    genres = [g.strip() for g in story_genres[key].split(",")]
                    source = f" (žánr podle jiného svazku „{key}“)"
            price, pages, market = details(raw, crew)
            if args.debug:
                lines = page_lines(raw)
                idx = [i for i, l in enumerate(lines) if re.search(r"stran|cena", l, re.I)]
                print(f"--- {title}")
                for i in idx[:12]:
                    print("   ", " | ".join(lines[i:i + 3]))
        except Exception as e:  # síť, 404…
            print(f"CHYBA  ř.{r} {title}: {e}")
            errors += 1
            continue
        got = []
        if genres:
            ws.cell(r, col_genre, ", ".join(genres))
            got.append(", ".join(genres) + source)
            key = story_key(title)
            if key:
                story_genres.setdefault(key, ", ".join(genres))
        if price and empty(r, col_price):
            ws.cell(r, col_price, price)
            got.append(f"{price} Kč")
        if pages and empty(r, col_pages):
            ws.cell(r, col_pages, pages)
            got.append(f"{pages} stran")
        cover = re.search(r"(?:https://comicsdb\.cz)?/pics/\d+/b_[^\"'\s>]+", raw) if not crew else None
        if cover and empty(r, col_cover):
            url_c = cover.group(0)
            ws.cell(r, col_cover, url_c if url_c.startswith("http") else "https://comicsdb.cz" + url_c)
            got.append("obálka")
        if market and empty(r, col_market):
            ws.cell(r, col_market, market)
            got.append(f"tržní {market} Kč")
        if got:
            done += 1
            print(f"OK     ř.{r} {title}: {' · '.join(got)}")
        else:
            missing += 1
            print(f"BEZ    ř.{r} {title}")
        time.sleep(1)  # šetrně k ComicsDB

    wb.save(SRC)
    print(f"\nDoplněno {done}, nic nového {missing}, chyb {errors}")


if __name__ == "__main__":
    main()
