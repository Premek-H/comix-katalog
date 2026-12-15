"""Přidá komiksy do data/katalog.xlsx podle odkazu (ComicsDB / obchod CREW) nebo ISBN.

Vstup: text s odkazy nebo ISBN (jeden na řádek), ze souboru nebo stdin.
Údaje, které tento skript nenajde (žánr, cena, stran, obálka), doplní potom scripts/fetch_details.py.

Použití: python scripts/add_comic.py vstup.txt [--dry-run] [--report vysledek.md]
"""
import argparse
import copy
import html
import re
import sys
import urllib.parse
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_details import SRC, page_lines, page_text  # noqa: E402

URL_RE = re.compile(r"https?://(?:www\.)?(?:comicsdb\.cz/comics/\d+[^\s)>\]]*|obchod\.crew\.cz/detail/[^\s)>\]]+)")
ISBN_RE = re.compile(r"\b(?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dXx]\b")
STOP = ("CdbID", "ISBN", "ISSN", "Nakladatel", "Vydáno", "Vydání", "Rok", "Formát", "Vazba", "Stran", "Počet stran",
        "Scénář", "Kresba", "Barvy", "Obálka", "Překlad", "Žánry", "Žánr", "Tisk", "Původní cena", "Tržní cena",
        "Série", "Edice", "Originál", "Jazyk", "Hodnocení", "Tagy", "Země", "Původní nakladatel", "Lettering")


DEBUG = "--dry-run" in sys.argv


def isbn_digits(s):
    return re.sub(r"[^0-9Xx]", "", str(s or "")).upper()


def values_after(lines, label):
    """Všechny hodnoty za popiskem až po další popisek (např. více autorů pod „Scénář“)."""
    for i, line in enumerate(lines):
        m = re.fullmatch(rf"{label}\s*:?\s*(.*)", line, re.I)
        if not m:
            continue
        out = [m.group(1)] if m.group(1) else []
        for nxt in lines[i + 1:i + 40]:
            if nxt.rstrip(":").strip() in STOP or (nxt.endswith(":") and len(nxt) < 30):
                break
            out.append(nxt)
        vals = [v.strip(" ,") for part in out for v in part.split(",")]
        return [v for v in vals if v and v not in ("&", "a")]
    return []


def title_of(raw):
    for pat in (r'<meta[^>]+property="og:title"[^>]+content="([^"]+)"', r"(?is)<h1[^>]*>(.*?)</h1>", r"(?is)<title>(.*?)</title>"):
        m = re.search(pat, raw)
        if m:
            t = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip()
            return re.sub(r"\s*[|–-]\s*(ComicsDB|CREW).*$", "", t).strip()
    return None


def find_comicsdb_by_isbn(isbn):
    """Najde komiks na ComicsDB podle ISBN přes vyhledávací formulář webu."""
    home = page_text("https://comicsdb.cz/")
    if DEBUG:
        for f in re.findall(r"(?is)<form\b.*?</form>", home):
            print("   FORM:", re.sub(r"\s+", " ", f)[:600])
    for form in re.findall(r"(?is)<form\b[^>]*>.*?</form>", home):
        action = re.search(r'action="([^"]*)"', form)
        name = re.search(r'<input[^>]+type="(?:search|text)"[^>]*name="([^"]+)"', form) or \
            re.search(r'<input[^>]+name="([^"]+)"[^>]*type="(?:search|text)"', form)
        if not name:
            continue
        url = urllib.parse.urljoin("https://comicsdb.cz/", action.group(1) if action else "/")
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode({name.group(1): isbn})
        res = page_text(url)
        links = list(dict.fromkeys(re.findall(r'href="((?:https://comicsdb\.cz)?/comics/\d+/[^"]+)"', res)))
        for link in links[:5]:
            full = urllib.parse.urljoin("https://comicsdb.cz/", link)
            if isbn_digits(isbn) in isbn_digits(" ".join(values_after(page_lines(page_text(full)), "ISBN(?:/ISSN)?"))):
                return full
    return None


def parse_page(url, raw):
    lines = page_lines(raw)
    crew = "crew.cz" in url
    year = None
    for lab in ("Vydáno", "Vydání", "Rok vydání", "Datum vydání", "Rok"):
        m = re.search(r"\b(19|20)\d{2}\b", " ".join(values_after(lines, lab)))
        if m:
            year = m.group(0)
            break
    if not year:
        m = re.search(r"vydání,\s*[^\d\n]*((?:19|20)\d{2})", "\n".join(lines))
        year = m.group(1) if m else None
    isbn = next(iter(values_after(lines, "ISBN(?:/ISSN)?")), None)
    return {
        "Název (ComicsDB)": title_of(raw),
        "Scénář (ComicsDB)": ", ".join(values_after(lines, "Scénář")) or None,
        "Kresba (ComicsDB)": ", ".join(values_after(lines, "Kresba")) or None,
        "Nakladatel (ComicsDB)": ("CREW" if crew else None) or next(iter(values_after(lines, "Nakladatel")), None),
        "Rok (ComicsDB)": year,
        "ISBN": isbn,
        "Odkaz": url,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("vstup", nargs="?")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--report")
    args = ap.parse_args()
    text = open(args.vstup, encoding="utf-8").read() if args.vstup else sys.stdin.read()

    entries = URL_RE.findall(text) + [m for m in ISBN_RE.findall(re.sub(URL_RE, " ", text))]
    wb = openpyxl.load_workbook(SRC)
    ws = wb["Katalog"]
    hdr = {c.value: c.column for c in ws[1] if c.value}
    last = max(r for r in range(1, ws.max_row + 1) if ws.cell(r, hdr["Název (ComicsDB)"]).value)
    report = []

    for entry in entries:
        url = entry
        if not entry.startswith("http"):
            url = find_comicsdb_by_isbn(entry)
            if not url:
                report.append(f"- ❌ ISBN **{entry}**: na ComicsDB jsem ho nenašel. Pošlete prosím odkaz.")
                continue
        try:
            raw = page_text(url)
        except Exception as e:
            report.append(f"- ❌ {url}: stránku nejde načíst ({e})")
            continue
        rec = parse_page(url, raw)
        if args.dry_run:
            print(rec)
            lines = page_lines(raw)
            i = next((n for n, l in enumerate(lines) if l.startswith("CdbID") or "Počet stran" in l), 0)
            print("   ŘÁDKY:", " | ".join(lines[max(0, i - 60):i + 40]))
            continue

        # Už v katalogu? Pak jen zvýšit počet výtisků.
        dup = None
        for r in range(2, last + 1):
            same_link = str(ws.cell(r, hdr["Odkaz"]).value or "").rstrip("/") == url.rstrip("/")
            same_isbn = rec["ISBN"] and isbn_digits(ws.cell(r, hdr["ISBN"]).value) == isbn_digits(rec["ISBN"])
            if same_link or same_isbn:
                dup = r
                break
        if dup:
            cnt = int(ws.cell(dup, hdr["Počet výtisků"]).value or 1) + 1
            ws.cell(dup, hdr["Počet výtisků"], cnt)
            report.append(f"- ➕ **{ws.cell(dup, hdr['Název (ComicsDB)']).value}** už v katalogu byl, počet výtisků je teď {cnt}.")
            continue

        last += 1
        for col in range(1, ws.max_column + 1):
            ws.cell(last, col)._style = copy.copy(ws.cell(last - 1, col)._style)
        rec.update({"Stav": "přidáno", "Počet výtisků": 1})
        for k, v in rec.items():
            if k in hdr and v:
                ws.cell(last, hdr[k], v)
        report.append(f"- ✅ **{rec['Název (ComicsDB)']}** ({rec['Nakladatel (ComicsDB)'] or '?'}, {rec['Rok (ComicsDB)'] or '?'}) přidán: {url}")

    if not entries:
        report.append("- ❌ Nenašel jsem žádný odkaz na ComicsDB / obchod CREW ani ISBN.")
    if not args.dry_run:
        ws.auto_filter.ref = f"A1:{ws.cell(1, ws.max_column).column_letter}{last}"
        wb.save(SRC)
    out = "\n".join(report)
    print(out)
    if args.report:
        Path(args.report).write_text(out + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
