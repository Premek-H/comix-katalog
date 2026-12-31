// Úpravy katalogu přímo z webu, jen pro majitele: okna „Požadavek“ a „Upravit“.
// Požadavek se pošle jako GitHub issue, zapíše ho workflow pridat.yml (volný text vyřizuje Claude).
// Klíč GitHubu je uložený jen v tomto prohlížeči; bez něj se tlačítka vůbec nezobrazí.
const REPO = "Premek-H/comix-katalog";
const KLIC_ULOZISTE = "comix-klic", API = `https://api.github.com/repos/${REPO}`;
const NOVY_KLIC = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
  name: "Comix katalog", description: "Úpravy katalogu z webu", target_name: REPO.split("/")[0], expires_in: "366", issues: "write" });
const FOTO_MAX = 46000; // bajtů; issue smí mít 65 536 znaků a base64 obrázek o třetinu zvětší

let klic = null;
try { klic = localStorage.getItem(KLIC_ULOZISTE); } catch { /* úložiště je vypnuté */ }
const jeMajitel = () => !!klic;

async function github(cesta, moznosti = {}, sKlicem = klic) {
  const o = await fetch(cesta.startsWith("https:") ? cesta : API + cesta, { cache: "no-store", ...moznosti,
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${sKlicem}` } }).catch(() => { throw new Error("GitHub není dostupný, zkontrolujte připojení."); });
  if (o.ok) return o.json();
  if (o.status === 401) throw new Error("Klíč neplatí nebo mu vypršela platnost. Vložte nový v patičce přes „Pro majitele“.");
  if (o.status === 403 || o.status === 404) throw new Error("Klíč nemá oprávnění zapisovat požadavky (Issues: Read and write) do repozitáře comix-katalog.");
  throw new Error(`GitHub odpověděl chybou ${o.status}.`);
}

// --- Okno ---
let okno = null;
function otevriOkno(nadpis, popis, ...obsah) {
  okno?.close();
  const d = el("dialog", { class: "okno", "aria-labelledby": "okno-nadpis" },
    el("button", { type: "button", class: "okno-zavrit", "aria-label": "Zavřít", onclick: () => d.close() }, "×"),
    el("h2", { id: "okno-nadpis" }, nadpis), el("p", { class: "meta" }, popis), ...obsah,
    el("p", { class: "okno-stav", role: "status" }));
  d.addEventListener("close", () => { d.remove(); if (okno === d) okno = null; });
  document.body.append(d);
  d.showModal();
  okno = d;
  return d;
}
const oknoStav = (d, text, chyba = false) => {
  const p = d.querySelector(".okno-stav");
  p.textContent = text;
  p.classList.toggle("chyba", chyba);
};

// --- Klíč ---
function oknoMajitel() {
  const pole = el("input", { type: "password", autocomplete: "off", placeholder: "github_pat_…", "aria-label": "Klíč GitHubu" });
  const uloz = el("button", { type: "button", class: "hlavni" }, "Uložit klíč");
  const odhlasit = el("button", { type: "button", class: "vedlejsi", onclick: () => { localStorage.removeItem(KLIC_ULOZISTE); klic = null; nastavMajitele(); d.close(); } }, "Odebrat klíč z prohlížeče");
  const d = otevriOkno("Pro majitele katalogu", "Úpravy z webu zapíná klíč GitHubu. Je zdarma a uloží se jen v tomto prohlížeči.",
    el("ol", {},
      el("li", {}, "Otevřete ", el("a", { href: NOVY_KLIC, target: "_blank", rel: "noopener" }, "nový klíč na GitHubu"), ", název, platnost a oprávnění jsou předvyplněné."),
      el("li", {}, "U ", el("b", {}, "Repository access"), " zvolte ", el("b", {}, "Only select repositories"), " a vyberte ", el("b", {}, "comix-katalog"), "."),
      el("li", {}, "V části ", el("b", {}, "Permissions"), " má být jen ", el("b", {}, "Issues: Read and write"), " (a povinné Metadata)."),
      el("li", {}, "Dole klikněte na ", el("b", {}, "Generate token"), ", klíč zkopírujte a vložte sem.")),
    pole, el("div", { class: "okno-patka" }, uloz, ...(jeMajitel() ? [odhlasit] : [])));
  uloz.addEventListener("click", async () => {
    const novy = pole.value.trim();
    if (!novy) return oknoStav(d, "Nejdřív vložte klíč.", true);
    uloz.disabled = true;
    try {
      const kdo = await github("https://api.github.com/user", {}, novy);
      if (kdo.login.toLowerCase() !== REPO.split("/")[0].toLowerCase()) throw new Error(`Klíč patří účtu ${kdo.login}, katalog ale upravuje jen ${REPO.split("/")[0]}.`);
      localStorage.setItem(KLIC_ULOZISTE, novy);
      klic = novy;
      nastavMajitele();
      d.close();
      oknoPozadavek();
    } catch (e) {
      oknoStav(d, e.message, true);
      uloz.disabled = false;
    }
  });
}

function nastavMajitele() {
  $("#pozadavek").hidden = !jeMajitel();
  if (data.komiksy.length) render();
}

// --- Odeslání a sledování ---
const POZADAVEK = /<!-- (?:pridat-komiks|katalog:\w+) -->/;
const posli = (title, body) => github("/issues", { method: "POST", body: JSON.stringify({ title: title.slice(0, 120), body }) });
const pauza = (ms) => new Promise((ok) => setTimeout(ok, ms));
const prostyText = (md) => md.replace(/\*\*/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*- /gm, "").trim();

// Počká, až workflow požadavek zapíše. Vrací { ok, text } s výsledkem.
async function vysledek(cislo) {
  for (let i = 0; i < 100; i++) {
    await pauza(i < 30 ? 4000 : 10000);
    const issue = await github(`/issues/${cislo}`).catch(() => null); // výpadek spojení: zkusí to znovu
    if (issue?.state !== "closed") continue;
    const odpovedi = await github(`/issues/${cislo}/comments`);
    return { ok: issue.state_reason === "completed", text: prostyText(odpovedi.at(-1)?.body || "Hotovo.") };
  }
  return { ok: false, text: "Zápis trvá déle než obvykle. Výsledek najdete v okně Požadavek." };
}

// Po zápisu se web sestaví znovu; jakmile jsou nová data venku, vymění se i na otevřené stránce.
let cekaNaData = false;
async function pockejNaData() {
  if (cekaNaData) return;
  cekaNaData = true;
  const puvodni = JSON.stringify(data.komiksy);
  for (let i = 0; i < 30; i++) {
    await pauza(12000);
    try {
      const nova = await (await fetch(`data.json?t=${Date.now()}`, { cache: "no-store" })).json();
      if (JSON.stringify(nova.komiksy) === puvodni) continue;
      data = nova;
      render();
      break;
    } catch { /* zkusí to znovu */ }
  }
  cekaNaData = false;
}

// --- Fotka obálky ---
async function zmensiFotku(soubor) {
  const bmp = await createImageBitmap(soubor);
  for (let strana = 1400; strana >= 500; strana -= 150) {
    const m = Math.min(1, strana / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * m);
    c.height = Math.round(bmp.height * m);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    for (const [typ, kvalita] of [["image/webp", 0.72], ["image/webp", 0.55], ["image/jpeg", 0.6]]) {
      const blob = await new Promise((ok) => c.toBlob(ok, typ, kvalita));
      if (blob?.type === typ && blob.size <= FOTO_MAX) {
        return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      }
    }
  }
  throw new Error("Fotku se nepovedlo dostatečně zmenšit.");
}

// --- Okno „Požadavek“ ---
const ODKAZ_KNIHY = /^https?:\/\/(www\.)?(comicsdb\.cz\/comics\/\d+|obchod\.crew\.cz\/detail\/)\S*$/i;
const ISBN_RADEK = /^(?:ISBN[:\s]*)?((?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dX])$/i;

// Řádek jen s odkazem nebo ISBN = přidat knihu, všechno ostatní je požadavek vlastními slovy.
function rozdel(text) {
  const knihy = [], slova = [];
  text.split("\n").map((r) => r.trim()).filter(Boolean).forEach((r) => {
    const isbn = r.match(ISBN_RADEK);
    if (ODKAZ_KNIHY.test(r)) knihy.push(r);
    else if (isbn) knihy.push(isbn[1]);
    else slova.push(r);
  });
  return { knihy: [...new Set(knihy)], slova };
}

const KNIH = ["knihu", "knihy", "knih"];
const popisKnihy = (k) => `**Kniha:** ${k.nazev}\n**Řádek v Excelu:** ${k.id}\n**Odkaz:** ${k.odkaz || "–"}`;
const textPozadavku = (slova, k, dovetek = "") => posli(`Požadavek: ${k ? `${k.nazev}: ` : ""}${slova.split("\n")[0]}`,
  `${k ? `${popisKnihy(k)}\n\n` : ""}${slova}${dovetek}\n\n<!-- katalog:text -->`);

function oknoPozadavek(kniha = null) {
  const vstup = el("textarea", { rows: 5, "aria-label": "Požadavek", placeholder: kniha ? "Např. tato kniha je paperback, dohledej správné vydání" : "https://comicsdb.cz/comics/…\n978-80-…\nnebo napište, co změnit" });
  const soubor = el("input", { type: "file", accept: "image/*", multiple: "", hidden: "" });
  const nahledy = el("div", { class: "okno-fotky" }), napoveda = el("p", { class: "meta" }), historie = el("div", { class: "okno-historie" });
  const provest = el("button", { type: "button", class: "hlavni" }, "Provést");
  let fotky = [];
  const d = otevriOkno(kniha ? `Požadavek: ${kniha.nazev}` : "Požadavek",
    kniha ? "Napište, co s knihou udělat. Můžete přidat odkaz i fotku (Ctrl+V)." : "Vložte odkaz, ISBN nebo fotku obálky (Ctrl+V), nebo napište, co změnit.",
    vstup, nahledy, napoveda, el("div", { class: "okno-patka" }, provest, el("button", { type: "button", class: "vedlejsi", onclick: () => soubor.click() }, "Přidat fotku"), soubor), historie);

  const obnov = () => {
    const { knihy, slova } = rozdel(vstup.value), n = kniha ? 0 : knihy.length + fotky.length;
    napoveda.textContent = [n && `Hned přidám ${pad(n, KNIH)}.`, (kniha ? vstup.value.trim() || fotky.length : slova.length) && "Požadavek vlastními slovy vyřídí Claude."].filter(Boolean).join(" ");
    nahledy.replaceChildren(...fotky.map((f) => el("button", { type: "button", title: "Odebrat fotku", "aria-label": "Odebrat fotku", onclick: () => { fotky = fotky.filter((x) => x !== f); obnov(); } }, el("img", { src: f, alt: "" }))));
  };
  const pridejFotky = async (soubory) => {
    for (const s of [...soubory].filter((x) => x.type.startsWith("image/"))) {
      try { const f = await zmensiFotku(s); fotky = kniha ? [f] : [...fotky, f]; } catch (e) { oknoStav(d, e.message || "Fotku nejde načíst.", true); }
    }
    obnov();
  };
  vstup.addEventListener("input", obnov);
  soubor.addEventListener("change", () => { pridejFotky(soubor.files); });
  d.addEventListener("paste", (e) => { if (e.clipboardData.files.length) { e.preventDefault(); pridejFotky(e.clipboardData.files); } });
  d.addEventListener("dragover", (e) => e.preventDefault());
  d.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) { e.preventDefault(); pridejFotky(e.dataTransfer.files); } });

  provest.addEventListener("click", async () => {
    const { knihy, slova } = rozdel(vstup.value), foto = (f) => `<!-- foto:${f} -->`;
    if (!vstup.value.trim() && !fotky.length) return oknoStav(d, "Nejdřív něco vložte nebo napište.", true);
    provest.disabled = true;
    oknoStav(d, "Odesílám…");
    try {
      const cekat = [];
      if (kniha) {
        await textPozadavku(vstup.value.trim() || "Viz fotka.", kniha, fotky.length ? `\n\n${foto(fotky[0])}` : "");
        vstup.value = ""; fotky = [];
      } else {
        // co se odešle, to se z okna hned odebere, aby se po chybě neposlalo dvakrát
        if (slova.length) {
          await textPozadavku(slova.join("\n"), null, knihy.length ? `\n\nZároveň se přidává:\n${knihy.join("\n")}` : "");
          vstup.value = knihy.join("\n");
        }
        if (knihy.length) {
          cekat.push(await posli(knihy.length === 1 ? "Přidat komiks" : `Přidat komiksy (${knihy.length})`, `${knihy.join("\n")}\n\n<!-- pridat-komiks -->`));
          vstup.value = "";
        }
        while (fotky.length) {
          cekat.push(await posli("Přidat komiks z fotky", `Fotka obálky z webu.\n\n${foto(fotky[0])}\n<!-- pridat-komiks -->`));
          fotky.shift();
        }
      }
      ukazHistorii(historie);
      if (!cekat.length) oknoStav(d, "Odesláno, vyřídí Claude.");
      else {
        oknoStav(d, "Zapisuji do katalogu, trvá to asi minutu. Okno můžete zavřít.");
        Promise.all(cekat.map((i) => vysledek(i.number))).then((v) => {
          oknoStav(d, v.map((x) => x.text).join("\n") + (v.some((x) => x.ok) ? "\nKatalog se do pár minut aktualizuje sám." : ""), v.some((x) => !x.ok));
          ukazHistorii(historie);
          pockejNaData();
        }).catch((e) => oknoStav(d, e.message, true));
      }
    } catch (e) {
      oknoStav(d, e.message, true);
    }
    provest.disabled = false;
    obnov();
  });
  ukazHistorii(historie);
  vstup.focus();
}

async function ukazHistorii(box) {
  const issues = await github(`/issues?state=all&per_page=30&creator=${REPO.split("/")[0]}`).catch(() => []);
  const moje = issues.filter((i) => !i.pull_request && POZADAVEK.test(i.body || "")).slice(0, 6);
  box.replaceChildren(...(moje.length ? [el("h3", {}, "Poslední požadavky")] : []), ...moje.map((i) => {
    const [znak, stav] = i.state === "open" ? ["⏳", i.body.includes("katalog:text") ? "vyřídí Claude" : "zapisuje se"] : i.state_reason === "completed" ? ["✓", "hotovo"] : ["✕", "nepovedlo se"];
    return el("a", { href: safeUrl(i.html_url), target: "_blank", rel: "noopener", title: "Podrobnosti na GitHubu" },
      el("span", {}, znak), el("span", { class: "nazev" }, i.title), el("span", { class: "meta" }, stav));
  }));
}

// --- Okno „Upravit“ --- [sloupec v Excelu, popisek, šířka z 6, hodnota]
const POLE_KNIHY = [
  ["Název (ComicsDB)", "Název", 6, (k) => k.nazev],
  ["Scénář (ComicsDB)", "Scénář", 3, (k) => k.scenar], ["Kresba (ComicsDB)", "Kresba", 3, (k) => k.kresba],
  ["Nakladatel (ComicsDB)", "Nakladatel", 3, (k) => k.nakladatel], ["ISBN", "ISBN", 3, (k) => k.isbn],
  ["Rok (ComicsDB)", "Rok", 2, (k) => k.rok], ["Cena (Kč)", "Původní cena (Kč)", 2, (k) => k.cena], ["Tržní cena (Kč)", "Tržní cena (Kč)", 2, (k) => k.trzni],
  ["Série", "Série", 2, (k) => k.serie_ruc], ["Číslo", "Číslo dílu", 2, (k) => k.cislo_ruc], ["Počet výtisků", "Počet výtisků", 2, (k) => k.pocet],
  ["Žánr", "Žánr", 4, (k) => k.zanry.join(", ")], ["Stran", "Stran", 2, (k) => k.stran],
  ["Odkaz", "Odkaz", 3, (k) => k.odkaz], ["Obálka", "Adresa obálky", 3, (k) => k.obalka],
  ["Poznámka", "Poznámka", 6, (k) => k.poznamka],
];

function oknoUpravit(k) {
  const pole = POLE_KNIHY.map(([sloupec, popis, sirka, hodnota]) => {
    const z = String(hodnota(k) ?? ""), vstup = el("input", { value: z, autocomplete: "off" });
    vstup.addEventListener("input", () => { obal.classList.toggle("zmena", vstup.value.trim() !== z); potvrdit(false); oknoStav(d, ""); });
    const obal = el("label", { style: `grid-column:span ${sirka}` }, popis, vstup);
    return { sloupec, z, vstup, obal };
  });
  const uloz = el("button", { type: "submit", class: "hlavni" }, "Uložit"), smazat = el("button", { type: "button", class: "vedlejsi smazat" }, "Smazat z katalogu");
  const potvrdit = (ano) => { smazat.dataset.jiste = ano ? "1" : ""; smazat.textContent = ano ? "Opravdu smazat?" : "Smazat z katalogu"; };
  const formular = el("form", {}, el("div", { class: "okno-pole" }, ...pole.map((p) => p.obal)),
    el("div", { class: "okno-patka" }, uloz, el("button", { type: "button", class: "vedlejsi", onclick: () => d.close() }, "Zrušit"), smazat));
  const d = otevriOkno(`Upravit: ${k.nazev}`, "Změňte údaje a uložte. Změněná pole se zvýrazní.", formular);

  const odesli = async (pozadavek, title, popis) => {
    [uloz, smazat].forEach((b) => (b.disabled = true));
    oknoStav(d, "Zapisuji do katalogu, trvá to asi minutu. Okno můžete zavřít.");
    let v;
    try {
      const kniha = { radek: k.id, nazev: k.nazev, odkaz: k.odkaz };
      const issue = await posli(title, `${popis}\n\n\`\`\`json\n${JSON.stringify({ ...pozadavek, kniha })}\n\`\`\`\n<!-- katalog:uprava -->`);
      v = await vysledek(issue.number);
      if (v.ok) pockejNaData();
      oknoStav(d, v.text + (v.ok ? "\nKatalog se do pár minut aktualizuje sám." : ""), !v.ok);
    } catch (e) {
      oknoStav(d, e.message, true);
    }
    if (!v?.ok) [uloz, smazat].forEach((b) => (b.disabled = false)); // po úspěchu už formulář ukazuje staré hodnoty
  };
  formular.addEventListener("submit", (e) => {
    e.preventDefault();
    const zmeny = Object.fromEntries(pole.filter((p) => p.vstup.value.trim() !== p.z).map((p) => [p.sloupec, { z: p.z, na: p.vstup.value.trim() }]));
    if (!Object.keys(zmeny).length) return oknoStav(d, "Nic jste nezměnili.", true);
    odesli({ akce: "uprava", zmeny }, `Upravit: ${k.nazev}`, popisKnihy(k));
  });
  smazat.addEventListener("click", () => {
    if (!smazat.dataset.jiste) return potvrdit(true);
    potvrdit(false);
    odesli({ akce: "smazani" }, `Smazat: ${k.nazev}`, popisKnihy(k));
  });
}

const akceKarty = (k) => !jeMajitel() ? "" : `<div class="akce"><button type="button" data-akce="pozadavek" data-id="${k.id}">Požadavek</button><button type="button" data-akce="upravit" data-id="${k.id}">Upravit</button></div>`;

function pripravUpravy() {
  $("#mrizka").addEventListener("click", (e) => {
    const b = e.target.closest("[data-akce]"), k = b && data.komiksy.find((x) => x.id === Number(b.dataset.id));
    if (k) (b.dataset.akce === "upravit" ? oknoUpravit : oknoPozadavek)(k);
  });
  $("#pozadavek").addEventListener("click", () => oknoPozadavek());
  $("#majitel").addEventListener("click", oknoMajitel);
  $("#pozadavek").hidden = !jeMajitel();
}
