# Comix katalog

Evidence mé sbírky komiksů: veřejný katalog s obálkami, odkazy na ComicsDB, vyhledáváním, seznamem na prodej a PDF exportem.

## Data

Hlavní zdroj dat je **[`data/katalog.xlsx`](data/katalog.xlsx)**. Upravuje ho pouze majitel; web a PDF se z něj generují automaticky.

| Sloupec | Význam |
|---|---|
| Stav | `ověřeno` / `doplněno z CREW` |
| Rozdíly | v čem se původní záznam lišil od ComicsDB |
| Název, Scénář, Kresba, Nakladatel, Rok, ISBN | údaje z ComicsDB |
| Odkaz | stránka komiksu na comicsdb.cz |
| Obálka | URL obrázku obálky |
| **Počet výtisků** | kolik kusů vlastním (výchozí 1; 2 a víc = nabídka k prodeji) |
| **Cena (Kč)** | původní cena (z ComicsDB / CREW) |
| **Poznámka** | cokoli dalšího (stav výtisku, podpis…) |
| **Série** | název série (předvyplněno z názvu, lze opravit) |
| **Žánr** | jeden nebo více žánrů oddělených čárkou |
| **Stran** | počet stran |
| **Tržní cena (Kč)** | tržní cena podle ComicsDB (Aukro), pokud je uvedena |

### Jak upravit data

1. Stáhněte `data/katalog.xlsx`, upravte v Excelu (nové řádky přidávejte na konec, záhlaví neměňte).
2. Na GitHubu otevřete složku `data` → **Add file → Upload files** a nahrajte soubor se stejným názvem.

## Web

Web se sestaví automaticky po každé změně v `main` (GitHub Actions → `scripts/build.py` převede Excel na `site/data.json`) a běží na **https://premek-h.github.io/comix-katalog/**.

- **Chybějící čísla** se odhadují z názvů (`Série #3`, `Série 3: …`) u sérií, kde je aspoň 2 díly.
- **Na prodej** ukazuje komiksy s `Počet výtisků` 2 a víc.
- **Navrhnout opravu** otevře u komiksu předvyplněné hlášení (GitHub Issue). Návrhy schvaluje a do Excelu zapisuje jen majitel.

- **Hodnota sbírky**: součet tržních cen (kde nejsou, původních). Ikonou oka v horní liště jde skrýt celková hodnota.
- Akce **Doplnit údaje z webu** (Actions) doplní prázdné buňky Žánr, Cena (Kč), Stran a Tržní cena (Kč) z ComicsDB nebo obchodu CREW. Když obchod CREW žánr neuvádí, hledá se komiks na ComicsDB podle ISBN, a nakonec se převezme žánr z jiného svazku stejného příběhu (např. „Raven 3“ od „Raven 1-2“).

Lokální náhled: `pip install openpyxl && python scripts/build.py && python -m http.server -d site`

## Plán

1. ✅ Repozitář a data
2. ✅ Veřejný web (GitHub Pages): obálky, filtry, chybějící čísla, „Na prodej“, „Navrhnout opravu“
3. ✅ Okno „Přidat komiks“ (`site/pridat.html`): odkaz na ComicsDB / obchod CREW, ISBN nebo fotka čárového kódu → issue „Přidat komiks“ → workflow `pridat.yml` zapíše řádek do Excelu, doplní údaje z webu a issue zavře (jen majitel repozitáře)
4. ✅ PDF katalog: `scripts/build_pdf.py` vytvoří při každém nasazení `katalog.pdf` (vše) a `na-prodej.pdf` (kusy navíc) s obálkami
