"""Převede data/katalog.xlsx na site/data.json pro web katalogu."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "katalog.xlsx"
AUTORI = ROOT / "data" / "autori.xlsx"
ZEME = ROOT / "data" / "zeme.json"
DALSI = ROOT / "data" / "dalsi-dily.json"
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


def split_authors(text):
    """„A, B (x, y)“ → ["A", "B (x, y)"]; čárky v závorkách nedělí."""
    return [a.strip() for a in re.split(r",(?![^()]*\))", text or "") if a.strip()]


def load_authors():
    """data/autori.xlsx → {jméno: {zeme, odhad}}, přezdívky {varianta: jméno} a popisky, které nejsou osoby."""
    ws = openpyxl.load_workbook(AUTORI, read_only=True, data_only=True).worksheets[0]
    lands = json.loads(ZEME.read_text(encoding="utf-8"))
    info, alias, not_people = {}, {}, set()
    for row in ws.iter_rows(min_row=2, values_only=True):
        name, land, sure, same = [str(v).strip() if v is not None else "" for v in (tuple(row) + (None,) * 4)[:4]]
        if not name:
            continue
        if same:
            alias[name] = same
        elif land == "není osoba":
            not_people.add(name)
        elif land and land not in lands:
            print(f"Pozor: {AUTORI.name}: neznámá země „{land}“ u autora {name}")
        elif land:
            info[name] = {"zeme": land, "odhad": sure == "odhad"}
    return info, alias, not_people, lands


def main():
    authors, alias, not_people, lands = load_authors()

    def people(text):
        return list(dict.fromkeys(alias.get(a, a) for a in split_authors(text) if a not in not_people))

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
        # serie_ruc a cislo_ruc zůstávají i v data.json: okno „Upravit“ na webu mění přímo buňky Excelu
        rec["cislo"] = rec["cisla"][0] if rec["cisla"] else None
        rec["zanry"] = [z.strip() for z in re.split(r"[,;/]", rec.pop("zanr", "")) if z.strip()]
        rec["scenariste"] = people(rec.get("scenar"))
        rec["kreslici"] = people(rec.get("kresba"))
        items.append(rec)

    by_series = defaultdict(set)
    for it in items:
        if it["serie"] and it["cisla"]:
            by_series[it["serie"]].update(it["cisla"])
    # další vydané díly dohledané na internetu; díl, který už mám, se sám vynechá
    known = json.loads(DALSI.read_text(encoding="utf-8"))
    missing_issues = []
    for serie, nums in sorted(by_series.items()):
        parts = {d["cislo"]: d for d in known.get(serie, []) if d["cislo"] not in nums}
        # jeden díl nestačí k odhadu, co chybí
        gaps = set(range(1, max(nums) + 1)) - nums if len(nums) > 1 else set()
        if gaps or parts:
            missing_issues.append({"serie": serie, "mam": sorted(nums), "chybi": sorted(gaps | parts.keys()),
                                   "dily": [parts[c] for c in sorted(parts)]})

    used = {a for it in items for a in it["scenariste"] + it["kreslici"]}
    unknown = sorted(used - authors.keys())
    if unknown:
        print(f"Bez země v {AUTORI.name} ({len(unknown)}): {', '.join(unknown)}")
    used_lands = {authors[a]["zeme"] for a in used if a in authors}
    out = {
        "komiksy": items,
        "chybejici": missing_issues,
        "autori": {a: authors[a] for a in sorted(used) if a in authors},
        "zeme": {n: lands[n] for n in sorted(used_lands)},
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    priced = sum(1 for it in items if it["cena"] or it["trzni"])
    print(f"{len(items)} komiksů, {len(missing_issues)} sérií s mezerami, {priced} s cenou -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
