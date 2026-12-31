"""Upraví nebo smaže knihu v data/katalog.xlsx podle požadavku z okna „Upravit“ na webu.

Vstup: text issue s blokem ```json … ```:
  {"akce": "uprava" | "smazani", "kniha": {"radek": 59, "nazev": "…", "odkaz": "…"},
   "zmeny": {"Cena (Kč)": {"z": "2474", "na": "530"}}}
Když je požadavek chybný, Excel se nezmění a důvod je ve výsledku.

Použití: python scripts/edit_comic.py vstup.txt --report vysledek.md
"""
import argparse
import json
import re
from pathlib import Path

import openpyxl

SRC = Path(__file__).resolve().parent.parent / "data" / "katalog.xlsx"
NAZEV = "Název (ComicsDB)"
CISLA = {"Počet výtisků": 1, "Cena (Kč)": 0, "Tržní cena (Kč)": 0, "Stran": 0}  # sloupec: nejmenší hodnota
ODKAZY = {"Odkaz", "Obálka"}
POLE = [NAZEV, "Scénář (ComicsDB)", "Kresba (ComicsDB)", "Nakladatel (ComicsDB)", "Rok (ComicsDB)", "ISBN", "Odkaz",
        "Obálka", "Počet výtisků", "Cena (Kč)", "Tržní cena (Kč)", "Stran", "Série", "Číslo", "Žánr", "Poznámka"]


class Chyba(Exception):
    pass


def text(value):
    return "" if value is None else str(value).strip()


def najdi_radek(ws, hdr, kniha):
    """Řádek podle názvu a odkazu; číslo řádku jen rozhoduje mezi shodnými (po smazání knih se posouvá)."""
    shodne = [r for r in range(2, ws.max_row + 1)
              if text(ws.cell(r, hdr[NAZEV]).value) == text(kniha.get("nazev"))
              and text(ws.cell(r, hdr["Odkaz"]).value) == text(kniha.get("odkaz"))]
    if kniha.get("radek") in shodne:
        return kniha["radek"]
    if len(shodne) == 1:
        return shodne[0]
    raise Chyba("kniha se v katalogu mezitím změnila, obnovte stránku a zkuste to znovu" if not shodne
                else "v katalogu je víc stejných knih, obnovte stránku a zkuste to znovu")


def hodnota(sloupec, novy):
    """Text z formuláře → hodnota buňky."""
    novy = re.sub(r"\s+", " ", text(novy))
    if sloupec in CISLA:
        if not novy and sloupec != "Počet výtisků":
            return None
        cislo = re.sub(r"\s|Kč", "", novy)
        if not re.fullmatch(r"\d{1,7}", cislo) or int(cislo) < CISLA[sloupec]:
            raise Chyba(f"{sloupec}: „{novy}“ není celé číslo od {CISLA[sloupec]}")
        return int(cislo)
    if sloupec == NAZEV and not novy:
        raise Chyba("název nesmí být prázdný")
    if sloupec == "Rok (ComicsDB)" and novy and not re.fullmatch(r"(19|20)\d{2}", novy):
        raise Chyba(f"rok „{novy}“ není platný")
    if sloupec in ODKAZY and novy and not re.fullmatch(r"https?://\S+", novy):
        raise Chyba(f"{sloupec}: „{novy}“ není webová adresa")
    return novy or None


def zapis(cell, value):
    cell.value = value
    if isinstance(value, str):
        cell.data_type = "s"  # text začínající „=“ není vzorec


def uprav(ws, hdr, r, zmeny):
    neznama = [s for s in zmeny if s not in POLE]
    if neznama or not zmeny:
        raise Chyba(f"neznámé pole: {', '.join(neznama)}" if neznama else "nic se nezměnilo")
    nove = {}
    for sloupec, z in zmeny.items():
        ted = text(ws.cell(r, hdr[sloupec]).value)
        nova = hodnota(sloupec, z.get("na"))
        if ted not in (text(z.get("z")), text(nova)):
            raise Chyba(f"{sloupec} je mezitím „{ted}“, obnovte stránku a zkuste to znovu")
        nove[sloupec] = (ted, nova)
    radky = []
    for sloupec, (ted, nova) in nove.items():  # zapisuje se, až když jsou v pořádku všechna pole
        cell = ws.cell(r, hdr[sloupec])
        if sloupec == "Odkaz" and cell.hyperlink:
            cell.hyperlink = nova
        zapis(cell, nova)
        radky.append(f"  - {sloupec.replace(' (ComicsDB)', '')}: {ted or 'prázdné'} → {text(nova) or 'prázdné'}")
    return radky


def smaz(ws, r):
    ws.delete_rows(r)
    for row in ws.iter_rows(min_row=r):  # openpyxl po smazání řádku nechá odkazy na starých adresách
        for cell in row:
            if cell.hyperlink:
                cell.hyperlink.ref = cell.coordinate
    ws.auto_filter.ref = f"A1:{ws.cell(1, ws.max_column).column_letter}{ws.max_row}"


def proved(ws, pozadavek):
    hdr = {c.value: c.column for c in ws[1] if c.value}
    kniha = pozadavek["kniha"]
    r = najdi_radek(ws, hdr, kniha)
    if pozadavek["akce"] == "smazani":
        smaz(ws, r)
        return f"- 🗑️ **{kniha['nazev']}** smazána z katalogu."
    if pozadavek["akce"] != "uprava":
        raise Chyba("neznámá akce")
    radky = uprav(ws, hdr, r, pozadavek["zmeny"])
    return "\n".join([f"- ✅ **{text(ws.cell(r, hdr[NAZEV]).value)}** upravena:", *radky])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("vstup")
    ap.add_argument("--report")
    args = ap.parse_args()
    try:
        blok = re.search(r"```json\s*\n(.*?)\n```", Path(args.vstup).read_text(encoding="utf-8").replace("\r", ""), re.S)
        if not blok:
            raise Chyba("požadavek nemá čitelná data")
        wb = openpyxl.load_workbook(SRC)
        out = proved(wb["Katalog"], json.loads(blok.group(1)))
        wb.save(SRC)
    except Chyba as e:
        out = f"- ❌ Nic jsem nezapsal: {e}."
    except (KeyError, TypeError, AttributeError, ValueError) as e:
        out = f"- ❌ Nic jsem nezapsal: požadavek je poškozený ({type(e).__name__})."
    print(out)
    if args.report:
        Path(args.report).write_text(out + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
