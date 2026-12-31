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

### Autoři a země

Záložka Chybějící čísla ukazuje mezery v číslování a další vydané díly ze souboru **[`data/dalsi-dily.json`](data/dalsi-dily.json)**. Díl, který přidáte do katalogu, ze seznamu sám zmizí.

Mapa autorů bere země z **[`data/autori.xlsx`](data/autori.xlsx)** (list „Autoři“):

| Sloupec | Význam |
|---|---|
| Autor | jméno přesně jako ve sloupci Scénář / Kresba v katalogu |
| **Země** | země, se kterou je autor spojen (výběr ze seznamu); `není osoba` = popisek z ComicsDB, který se na webu mezi autory neukáže |
| Jistota | `ověřeno (ComicsDB)` = shodné se zemí na stránce autora na ComicsDB, `odhad` se na webu označí, `neznámá` = zemi se nepodařilo určit |
| Stejná osoba jako | jiný zápis téhož autora se započítá k uvedenému jménu |

Nové autory stačí připsat na konec. Koho v souboru nemáte, toho web vypíše pod mapou jako „Bez určené země“. Komu zemi určit nejde, protože je jen v díle mnoha autorů, má místo země `Kompilace více autorů`: jeho tituly se ukážou v kolečku Kompilace v levém rohu mapy. Tam patří i sborníky, které mají víc scénáristů i kreslířů a přes 12 možných dvojic. Novou zemi s polohou bubliny lze přidat v `data/zeme.json`.

### Jak upravit data

1. Stáhněte `data/katalog.xlsx`, upravte v Excelu (nové řádky přidávejte na konec, záhlaví neměňte).
2. Na GitHubu otevřete složku `data` → **Add file → Upload files** a nahrajte soubor se stejným názvem.

## Web

Web se sestaví automaticky po každé změně v `main` (GitHub Actions → `scripts/build.py` převede Excel na `site/data.json`) a běží na **https://premek-h.github.io/comix-katalog/**.

- **Chybějící čísla** se odhadují z názvů (`Série #3`, `Série 3: …`) u sérií, kde je aspoň 2 díly.
- **Na prodej** ukazuje komiksy s `Počet výtisků` 2 a víc.
- **Požadavek** a **Upravit** (jen majitel s klíčem GitHubu, viz níže): tlačítka u každé knihy, „+ Požadavek“ je i v horní liště. Návštěvníci je nevidí a cizí požadavky na GitHubu se samy zavřou.

- **Autor scénáře / autor kresby**: samostatné filtry i řazení.
- **Mapa autorů**: bubliny podle země autorů, velikost podle počtu autorů nebo titulů, výřez Svět / Evropa. Kolečko myši mapu přibližuje a oddaluje, tažení levým tlačítkem ji posouvá, tlačítka Svět / Evropa vrátí výchozí pohled. Obrys pevniny `site/svet.svg` je z Natural Earth (volné dílo).

- **Kdo s kým tvoří** (pod mapou): kruhový graf spojuje autory scénáře s autory kresby. Kdo si titul napsal i nakreslil, má vně kruhu smyčku. Sborníky, kde není jasné, kdo s kým tvořil (víc scénáristů i kreslířů, přes 12 možných dvojic), se nepočítají.
- **Graf u kompilace** (v katalogu, když je vybraná jediná kniha a je to kompilace): vedle karty vedou čáry od knihy k autorům, modrá ke scénáristovi, oranžová ke kreslíři, zelená k tomu, kdo je obojí. Číslo u jména říká, kolik dalších titulů autora je v katalogu, a kliknutím se v grafu rozbalí jejich odkazy.

- **Hodnota sbírky**: součet tržních cen (kde nejsou, původních). Ikonou oka v horní liště jde skrýt celková hodnota.
- **Světlé / tmavé zobrazení**: tlačítko s měsícem nebo sluncem v horní liště. Volba se pamatuje v daném prohlížeči; bez ní se web řídí nastavením zařízení.
- Akce **Doplnit údaje z webu** (Actions) doplní prázdné buňky Žánr, Cena (Kč), Stran a Tržní cena (Kč) z ComicsDB nebo obchodu CREW.

Lokální náhled: `pip install openpyxl && python scripts/build.py && python -m http.server -d site`

## Plán

1. ✅ Repozitář a data
2. ✅ Veřejný web (GitHub Pages): obálky, filtry, chybějící čísla, „Na prodej“
3. ✅ Okna „Požadavek“ a „Upravit“ (`site/upravy.js`): web pošle požadavek jako GitHub issue, workflow `pridat.yml` ho zapíše do Excelu, odpoví a issue zavře
   - **Odkaz na ComicsDB / obchod CREW, ISBN nebo fotka obálky** → `scripts/add_comic.py` přidá řádek a `scripts/fetch_details.py` doplní údaje. Fotka se pošle zmenšená přímo v textu issue a pozná ji `scripts/cover_lookup.py`: čárový kód (ISBN), jinak text na obálce (OCR tesseract) → hledání na ComicsDB → porovnání obálek. Když shoda není jednoznačná, odpověď vypíše nejpodobnější kandidáty. Ladění: `python scripts/cover_lookup.py fotka.jpg --debug`.
   - **Změna polí nebo smazání knihy** → `scripts/edit_comic.py`.
   - **Požadavek vlastními slovy** (značka `<!-- katalog:text -->`) zůstane otevřený, vyřizuje ho Claude.
   - **Klíč**: fine-grained personal access token jen pro tento repozitář s oprávněním Issues: Read and write. Vloží se na webu v patičce přes „Pro majitele“ a uloží se jen v daném prohlížeči.
4. ✅ PDF katalog: `scripts/build_pdf.py` vytvoří při každém nasazení `katalog.pdf` (vše) a `na-prodej.pdf` (kusy navíc) s obálkami
