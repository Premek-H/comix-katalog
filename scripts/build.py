"""Převede data/katalog.xlsx na site/data.json pro web katalogu."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "katalog.xlsx"
SERIE = ROOT / "data" / "serie.json"  # díly sérií podle ComicsDB (scripts/fetch_series.py)
OUT = ROOT / "site" / "data.json"

COLUMNS = {
    "Stav": "stav",
    "Název (ComicsDB)": "nazev",
    "Scénář (ComicsDB)": "scenar",
    "Kresba (ComicsDB)": "kresba",
    "Nakladatel (ComicsDB)": "nakladatel",
    "Rok (ComicsDB)": "rok",
    "ISBN": "isbn",
    "Odkaz": "odkaz",
    "Obálka": "obalka",
    "Počet výtisků": "pocet",
    "Cena (Kč)": "cena",
    "Poznámka": "poznamka",
    "Série": "serie_ruc",
    "Číslo": "cislo_ruc",
    "Žánr": "zanr",
    "Stran": "stran",
    "Tržní cena (Kč)": "trzni",
}

# "Alisik #01: Podzim", "Modrá CREW 12: …", "Druuna 3 (paperback)", "Tintinova dobrodružství, svazek 1"
NUMS = r"(?<!\d)\d{1,3}(?!\d)(?:\s*(?:,|\ba\b|-|–)\s*\d{1,3}(?!\d))*"
# "Alisik #01: Podzim", "Aristophania #1, 2", "Modrá CREW 12: …", "Druuna 3 (paperback)", "Tintinova dobrodružství, svazek 1"
SERIES_RE = re.compile(rf"^(?P<serie>.+?)\s*(?:#\s*|,\s*svazek\s+)?(?P<cisla>{NUMS})(?=\s*$|\s*[:(–-]\D|\s*[:(])")


def parse_numbers(text):
    """„1, 2“ → [1, 2]; „1-3“ → [1, 2, 3]; „5 a 6“ → [5, 6]."""
    out = []
    for part in re.split(r"\s*(?:,|\ba\b)\s*", str(text).strip()):
        m = re.fullmatch(r"(\d{1,3})\s*[-–]\s*(\d{1,3})", part)
        if m and int(m.group(1)) <= int(m.group(2)):
            out += range(int(m.group(1)), int(m.group(2)) + 1)
        elif part.isdigit():
            out.append(int(part))
    return out


def parse_series(title):
    m = SERIES_RE.match(title)
    if not m:
        return None, []
    return m.group("serie").strip(" ,:–-"), parse_numbers(m.group("cisla"))


def to_int(value, default):
    try:
        return int(float(str(value).replace(",", ".").replace(" ", "")))
    except (TypeError, ValueError):
        return default


def chybejici(items):
    """Chybějící čísla po sériích: mezery v mém číslování a díly, které podle ComicsDB vyšly a nemám.

    Série, kde mám aspoň dvě čísla nebo první díl, jsou „sbírané“ (sbiram=True);
    u ostatních (jeden díl ze středu série) se chybějící díly jen informativně vypíšou zvlášť.
    """
    known = json.loads(SERIE.read_text(encoding="utf-8")) if SERIE.exists() else {}
    by_series = defaultdict(set)
    for it in items:
        if it["serie"] and it["cisla"]:
            by_series[it["serie"]].update(it["cisla"])
    out = []
    for serie, nums in sorted(by_series.items()):
        info = known.get(serie) or {}
        dily = {int(n): v for n, v in (info.get("dily") or {}).items()}
        last = max(nums)
        missing = (set(range(1, last + 1)) | set(dily)) - nums
        if not missing:
            continue
        out.append({
            "serie": serie,
            "mam": sorted(nums),
            "chybi": [{"cislo": n, "nazev": dily.get(n, {}).get("nazev"), "odkaz": dily.get(n, {}).get("odkaz"),
                       "dalsi": n > last} for n in sorted(missing)],
            "vyslo": len(dily) or None,
            "odkaz": info.get("url"),
            "sbiram": len(nums) >= 2 or bool(nums & {0, 1}),
        })
    return out


def main():
    ws = openpyxl.load_workbook(SRC, read_only=True, data_only=True).worksheets[0]
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip() if h else "" for h in next(rows)]
    index = {COLUMNS[h]: i for i, h in enumerate(header) if h in COLUMNS}
    missing = [k for k in ("nazev", "odkaz", "obalka") if k not in index]
    if missing:
        sys.exit(f"V Excelu chybí sloupce: {missing}")

    items = []
    for n, row in enumerate(rows, start=2):
        rec = {k: (row[i] if i < len(row) else None) for k, i in index.items()}
        if not rec.get("nazev"):
            continue
        rec = {k: (str(v).strip() if v is not None else "") for k, v in rec.items()}
        rec["id"] = n
        rec["pocet"] = to_int(rec.get("pocet"), 1)
        for k in ("cena", "trzni", "stran"):
            rec[k] = to_int(rec.get(k), None) if rec.get(k) else None
        rec["serie"], rec["cisla"] = parse_series(rec["nazev"])
        if rec.get("serie_ruc"):
            rec["serie"] = rec["serie_ruc"]
        if rec.get("cislo_ruc"):
            rec["cisla"] = parse_numbers(rec["cislo_ruc"])
        rec.pop("serie_ruc", None)
        rec.pop("cislo_ruc", None)
        rec["cislo"] = rec["cisla"][0] if rec["cisla"] else None
        rec["zanry"] = [z.strip() for z in re.split(r"[,;/]", rec.pop("zanr", "")) if z.strip()]
        rec["autori"] = sorted({a.strip() for a in re.split(r",(?![^()]*\))", f"{rec.get('scenar', '')},{rec.get('kresba', '')}") if a.strip()})
        items.append(rec)

    missing_issues = chybejici(items)
    out = {"komiksy": items, "chybejici": missing_issues}

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    priced = sum(1 for it in items if it["cena"] or it["trzni"])
    print(f"{len(items)} komiksů, {len(missing_issues)} sérií s chybějícími čísly, {priced} s cenou -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
