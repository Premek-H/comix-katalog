"""Přidá komiksy do data/katalog.xlsx podle odkazu (ComicsDB / obchod CREW), ISBN nebo fotky obálky.

Vstup: text s odkazy, ISBN nebo obrázky vloženými do GitHub issue (jeden na řádek), ze souboru nebo stdin.
Fotky obálek rozpoznává scripts/cover_lookup.py (čárový kód, text na obálce, porovnání obálek).
Údaje, které tento skript nenajde (žánr, cena, stran, obálka), doplní potom scripts/fetch_details.py.

Použití: python scripts/add_comic.py vstup.txt [--dry-run] [--report vysledek.md]
"""
import argparse
import base64
import copy
import html
import re
import sys
import urllib.parse
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_details import SRC, UA, page_lines, page_text  # noqa: E402

IMG_RE = re.compile(r"https://(?:github\.com/user-attachments/assets/[0-9a-f-]+|"
                    r"(?:private-)?user-images\.githubusercontent\.com/[^\s)\"'>]+)")

# Fotka z okna „Požadavek“ na webu: zmenšený obrázek přímo v textu issue
FOTO_RE = re.compile(r"<!--\s*foto:(data:image/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+)\s*-->")

URL_RE = re.compile(r"https?://(?:www\.)?(?:comicsdb\.cz/comics/\d+[^\s)>\]]*|obchod\.crew\.cz/detail/[^\s)>\]]+)")
ISBN_RE = re.compile(r"\b(?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dXx]\b")
STOP = ("CdbID", "ISBN", "ISSN", "Nakladatel", "Vydáno", "Vydání", "Rok", "Formát", "Vazba", "Stran", "Počet stran",
        "Scénář", "Kresba", "Barvy", "Obálka", "Překlad", "Žánry", "Žánr", "Tisk", "Původní cena", "Tržní cena",
        "Série", "Edice", "Originál", "Jazyk", "Hodnocení", "Tagy", "Země", "Původní nakladatel", "Lettering",
        "Art", "Redakce", "Hmotnost", "Varianty", "Vydavatel", "Svět", "Pravidelná série", "Inkoust", "Tužka", "Námět")


DEBUG = "--dry-run" in sys.argv


def isbn_digits(s):
    return re.sub(r"[^0-9Xx]", "", str(s or "")).upper()


def values_after(lines, label, start=0):
    """Všechny hodnoty za popiskem až po další popisek (např. více autorů pod „Scénář“)."""
    for i, line in enumerate(lines):
        if i < start:
            continue
        m = re.fullmatch(rf"(?:{label})(?![^\W\d_])\s*:?\s*(.*)", line, re.I)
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
    """Najde komiks na ComicsDB podle ISBN přes vyhledávací formulář webu (POST s csrf a cookies)."""
    import http.cookiejar
    import urllib.request

    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    opener.addheaders = [("User-Agent", UA)]
    home = opener.open("https://comicsdb.cz/", timeout=30).read().decode("utf-8", "replace")
    form = re.search(r'(?is)<form[^>]+name="fullsearch".*?</form>', home)
    if not form:
        return None
    action = re.search(r'action="([^"]*)"', form.group(0))
    csrf = re.search(r'name="csrf"\s+value="([^"]+)"', form.group(0))
    url = urllib.parse.urljoin("https://comicsdb.cz/", action.group(1) if action else "/vyhledavani/")
    links = []
    for q in dict.fromkeys([isbn, isbn_digits(isbn)]):
        data = urllib.parse.urlencode({"csrf": csrf.group(1) if csrf else "", "fullsearch": q}).encode()
        res = opener.open(urllib.request.Request(url, data=data), timeout=30).read().decode("utf-8", "replace")
        links += re.findall(r'href="((?:https://comicsdb\.cz)?/comics/\d+/[^"#?/]+)/?"', res)
        if DEBUG:
            i = res.find(q)
            print("   VÝSLEDEK:", q, "nalezeno v odpovědi" if i >= 0 else "není v odpovědi",
                  re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", res[max(0, i - 400):i + 400]))[:500] if i >= 0 else "")
    links = list(dict.fromkeys(links))
    if DEBUG:
        print("   HLEDÁNÍ:", url, len(links), "odkazů", links[:8])
    for link in links[:80]:
        full = urllib.parse.urljoin("https://comicsdb.cz/", link)
        if isbn_digits(isbn) in isbn_digits(" ".join(values_after(page_lines(page_text(full)), "ISBN/ISSN|ISBN"))):
            return full
    return None


def identify_photo(img_url):
    """Stáhne fotku z issue a pozná komiks. Vrací (url nebo None, popis)."""
    import os

    import cover_lookup

    cover_lookup.DEBUG = DEBUG
    try:
        try:
            data = base64.b64decode(img_url.split(",", 1)[1]) if img_url.startswith("data:") else cover_lookup.download(img_url)
        except Exception:
            data = cover_lookup.download(img_url, os.environ.get("GH_TOKEN"))  # soukromé přílohy
        img = cover_lookup.load_image(data)
    except Exception as e:
        return None, f"nejde stáhnout ({e})"
    return cover_lookup.identify(img, find_comicsdb_by_isbn)


def parse_page(url, raw):
    lines = page_lines(raw)
    crew = "crew.cz" in url
    title = title_of(raw)
    publisher = year = None
    start = next((i for i, l in enumerate(lines) if l == title), 0)  # přeskočit menu webu
    if crew:
        publisher = next(iter(values_after(lines, "Vydavatel", start)), None) or "CREW"
    else:
        # Na ComicsDB je pod názvem: nakladatel | „1. vydání“ | „říjen 2024“
        for i, line in enumerate(lines):
            if line == title and i + 3 < len(lines) and re.fullmatch(r"\d+\.\s*vydání", lines[i + 2]):
                publisher = lines[i + 1]
                m = re.search(r"\b(?:19|20)\d{2}\b", lines[i + 3])
                year = m.group(0) if m else None
                break
        publisher = publisher or next(iter(values_after(lines, "Nakladatel", start)), None)
    return {
        "Název (ComicsDB)": title,
        "Scénář (ComicsDB)": ", ".join(dict.fromkeys(values_after(lines, "Scénář", start))) or None,
        "Kresba (ComicsDB)": ", ".join(dict.fromkeys(values_after(lines, "Kresba|Art", start))) or None,
        "Nakladatel (ComicsDB)": publisher,
        "Rok (ComicsDB)": year,
        "ISBN": next(iter(values_after(lines, "ISBN/ISSN|ISBN", start)), None),
        "Odkaz": url,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("vstup", nargs="?")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--report")
    args = ap.parse_args()
    text = open(args.vstup, encoding="utf-8").read() if args.vstup else sys.stdin.read()

    images = list(dict.fromkeys(FOTO_RE.findall(text) + IMG_RE.findall(text)))
    text = FOTO_RE.sub(" ", text)
    # Bez obrázků a odkazů (jinak by se za ISBN považovala čísla z popisku obrázku, např. alt="cover_image 1785157874").
    plain = re.sub(r"https?://\S+", " ", re.sub(r"(?s)<img\b.*?>|!\[[^\]]*\]\([^)]*\)|<!--.*?-->", " ", text))
    entries = URL_RE.findall(text) + ISBN_RE.findall(plain) + images
    wb = openpyxl.load_workbook(SRC)
    ws = wb["Katalog"]
    hdr = {c.value: c.column for c in ws[1] if c.value}
    last = max(r for r in range(1, ws.max_row + 1) if ws.cell(r, hdr["Název (ComicsDB)"]).value)
    report = []
    touched = set()  # řádky zpracované v tomto požadavku

    for entry in entries:
        url = entry
        if entry in images:
            url, how = identify_photo(entry)
            if not url:
                report.append(f"- ❌ Fotka {images.index(entry) + 1}: {how}. Pošlete prosím odkaz nebo ISBN.")
                continue
            report.append(f"- 📷 Fotka {images.index(entry) + 1} rozpoznána {how}: {url}")
        elif not entry.startswith("http"):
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
            print("   ŘÁDKY:", " | ".join(lines[max(0, i - 45):i + 6]))
            continue

        # Už v katalogu? Pak jen zvýšit počet výtisků.
        dup = None
        for r in range(2, last + 1):
            same_link = str(ws.cell(r, hdr["Odkaz"]).value or "").rstrip("/") == url.rstrip("/")
            # ISBN bez číslic (např. „-“) ani ISSN časopisu (stejné pro všechna čísla) se za shodu nepočítá.
            same_isbn = bool(isbn_digits(rec["ISBN"])) and "ISSN" not in str(rec["ISBN"]).upper() and isbn_digits(ws.cell(r, hdr["ISBN"]).value) == isbn_digits(rec["ISBN"])
            if same_link or same_isbn:
                dup = r
                break
        if dup and dup in touched and entry in images:
            report.append(f"- ↩️ Fotka {images.index(entry) + 1} je stejný komiks jako výš, nepřidávám ho podruhé.")
            continue
        if dup:
            touched.add(dup)
            cnt = int(ws.cell(dup, hdr["Počet výtisků"]).value or 1) + 1
            ws.cell(dup, hdr["Počet výtisků"], cnt)
            report.append(f"- ➕ **{ws.cell(dup, hdr['Název (ComicsDB)']).value}** už v katalogu byl, počet výtisků je teď {cnt}.")
            continue

        last += 1
        for col in range(1, ws.max_column + 1):
            ws.cell(last, col)._style = copy.copy(ws.cell(last - 1, col)._style)
        touched.add(last)
        rec.update({"Stav": "přidáno", "Počet výtisků": 1})
        for k, v in rec.items():
            if k in hdr and v:
                ws.cell(last, hdr[k], v)
        report.append(f"- ✅ **{rec['Název (ComicsDB)']}** ({rec['Nakladatel (ComicsDB)'] or '?'}, {rec['Rok (ComicsDB)'] or '?'}) přidán: {url}")

    if not entries:
        report.append("- ❌ Nenašel jsem žádný odkaz na ComicsDB / obchod CREW, ISBN ani fotku obálky.")
    if not args.dry_run:
        ws.auto_filter.ref = f"A1:{ws.cell(1, ws.max_column).column_letter}{last}"
        wb.save(SRC)
    out = "\n".join(report)
    print(out)
    if args.report:
        Path(args.report).write_text(out + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
