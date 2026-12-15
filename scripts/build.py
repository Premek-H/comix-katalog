"""Převede data/katalog.xlsx na site/data.json pro web katalogu."""
import base64
import json
import os
import re
import sys
from collections import defaultdict
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "katalog.xlsx"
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
    "Žánr": "zanr",
}

# "Alisik #01: Podzim", "Modrá CREW 12: …", "Druuna 3 (paperback)", "Tintinova dobrodružství, svazek 1"
SERIES_RE = re.compile(r"^(?P<serie>.+?)\s*(?:#\s*|,\s*svazek\s+)?(?P<cislo>\d{1,3})(?=\s*$|\s*[:(–-]\D|\s*[:(])")


def parse_series(title):
    m = SERIES_RE.match(title)
    if not m:
        return None, None
    return m.group("serie").strip(" ,:–-"), int(m.group("cislo"))


def to_int(value, default):
    try:
        return int(float(str(value).replace(",", ".").replace(" ", "")))
    except (TypeError, ValueError):
        return default


def encrypt_prices(prices, password):
    """Zašifruje ceny heslem (AES-GCM, klíč z PBKDF2), aby je na webu viděl jen majitel."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

    salt, iv, iterations = os.urandom(16), os.urandom(12), 250_000
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations).derive(password.encode())
    ct = AESGCM(key).encrypt(iv, json.dumps(prices).encode(), None)
    b64 = lambda b: base64.b64encode(b).decode()
    return {"salt": b64(salt), "iv": b64(iv), "iter": iterations, "data": b64(ct)}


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
        rec["cena"] = to_int(rec.get("cena"), None) if rec.get("cena") else None
        rec["serie"], rec["cislo"] = parse_series(rec["nazev"])
        if rec.pop("serie_ruc", ""):
            rec["serie"] = str(row[index["serie_ruc"]]).strip()
        rec["zanry"] = [z.strip() for z in re.split(r"[,;/]", rec.pop("zanr", "")) if z.strip()]
        rec["autori"] = sorted({a.strip() for a in re.split(r",(?![^()]*\))", f"{rec.get('scenar', '')},{rec.get('kresba', '')}") if a.strip()})
        items.append(rec)

    by_series = defaultdict(set)
    for it in items:
        if it["serie"] and it["cislo"] is not None:
            by_series[it["serie"]].add(it["cislo"])
    missing_issues = []
    for serie, nums in sorted(by_series.items()):
        if len(nums) < 2:
            continue  # jeden díl nestačí k odhadu, co chybí
        gaps = sorted(set(range(1, max(nums) + 1)) - nums)
        if gaps:
            missing_issues.append({"serie": serie, "mam": sorted(nums), "chybi": gaps})

    # Ceny nikdy nejdou na web čitelně: jen zašifrované heslem z proměnné CENY_HESLO.
    prices = {str(it["id"]): it.pop("cena") for it in items}
    prices = {k: v for k, v in prices.items() if v is not None}
    out = {"komiksy": items, "chybejici": missing_issues}
    password = os.environ.get("CENY_HESLO", "")
    if password and prices:
        out["ceny"] = encrypt_prices(prices, password)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"{len(items)} komiksů, {len(missing_issues)} sérií s mezerami, "
          f"ceny: {len(prices) if 'ceny' in out else 'nezveřejněny (chybí CENY_HESLO nebo ceny)'} -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
