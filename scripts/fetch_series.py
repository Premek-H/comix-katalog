"""Zjistí z ComicsDB, které díly sérií v katalogu vyšly, a uloží je do data/serie.json.

Pro každou sérii vezme jeden komiks s odkazem na comicsdb.cz, najde na jeho stránce odkaz
na sérii (/serie/<id>/…) a ze stránky série přečte všechny díly. scripts/build.py pak z toho
spočítá chybějící čísla včetně dílů, které vyšly po posledním vlastněném.

Spouští se na GitHub Actions (workflow „Zjistit díly sérií“), po scripts/build.py.
Použití: python scripts/fetch_series.py [--serie NÁZEV] [--debug]
"""
import argparse
import html
import json
import re
import time
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path

from build import parse_series

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data.json"
OUT = ROOT / "data" / "serie.json"
BASE = "https://comicsdb.cz"
UA = "comix-katalog/1.0 (osobni katalog sbirky; github.com/Premek-H/comix-katalog)"

SERIE_LINK = re.compile(r'href="((?:https?://(?:www\.)?comicsdb\.cz)?/serie/\d+/[^"#?]*)"')
COMIC_LINK = re.compile(r'(?is)<a\b[^>]*href="((?:https?://(?:www\.)?comicsdb\.cz)?/comics/(\d+)/[^"#?]*)"[^>]*>(.*?)</a>')


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read().decode("utf-8", "replace")
    time.sleep(1)  # šetrně k ComicsDB
    return raw


def absolute(url):
    return url if url.startswith("http") else BASE + url


def key(s):
    s = unicodedata.normalize("NFD", s or "")
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c)).lower()).strip()


def series_volumes(raw, serie):
    """Díly ze stránky série: {číslo: {"nazev", "odkaz"}}. Bere jen odkazy, jejichž název patří k sérii."""
    vols = {}
    for href, _id, inner in COMIC_LINK.findall(raw):
        title = html.unescape(re.sub(r"<[^>]+>", " ", inner))
        title = re.sub(r"\s+", " ", title).strip()
        if not title:
            continue  # odkaz na obálce (obrázek)
        name, nums = parse_series(title)
        if not nums or key(name) != key(serie):
            continue  # jiný komiks (postranní panel, novinky…)
        for n in nums:
            vols.setdefault(n, {"nazev": title, "odkaz": absolute(href)})
    return vols


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--serie", help="zpracovat jen tuto sérii")
    ap.add_argument("--debug", action="store_true")
    args = ap.parse_args()

    items = json.loads(DATA.read_text(encoding="utf-8"))["komiksy"]
    cache = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    links = defaultdict(list)
    for k in items:
        if k.get("serie") and "comicsdb.cz/comics/" in (k.get("odkaz") or ""):
            links[k["serie"]].append(k["odkaz"])

    ok = errors = 0
    for serie, urls in sorted(links.items()):
        if args.serie and serie != args.serie:
            continue
        rec = cache.get(serie, {})
        try:
            url = rec.get("url")
            if not url:
                for comic in urls[:3]:
                    m = SERIE_LINK.search(fetch(comic))
                    if m:
                        url = absolute(m.group(1))
                        break
            if not url:
                print(f"BEZ SÉRIE  {serie}")
                cache[serie] = {"url": None, "dily": {}}
                continue
            raw = fetch(url)
            vols = series_volumes(raw, serie)
            if args.debug:
                print(f"--- {serie}: {url}")
                for href, _id, inner in COMIC_LINK.findall(raw)[:40]:
                    print("    ", href, "|", re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", inner)).strip()[:70])
            if not vols and rec.get("dily"):
                print(f"PRÁZDNÉ    {serie}: ponechávám dřívější údaje")
                continue
            cache[serie] = {"url": url, "dily": {str(n): v for n, v in sorted(vols.items())}}
            ok += 1
            print(f"OK         {serie}: {len(vols)} dílů ({url})")
        except Exception as e:  # síť, 404…
            errors += 1
            print(f"CHYBA      {serie}: {e}")

    OUT.write_text(json.dumps(cache, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"\nSérie: {ok} načteno, {errors} chyb -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
