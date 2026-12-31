const REPO = "Premek-H/comix-katalog";
const $ = (s) => document.querySelector(s);
let data = { komiksy: [], chybejici: [] };
let tab = "katalog";

const norm = (s) => (s || "").toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const esc = (s) => (s ?? "").toString().replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");
const KC = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 0 });
const OKO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OKO_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-7-11-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
const hodnotaOf = (k) => k.trzni ?? k.cena; // tržní cena, jinak původní
const kc = (n) => KC.format(n);

function nastavOko() {
  const skryta = localStorage.getItem("comix-hodnota-skryta") === "1";
  document.body.classList.toggle("hodnota-skryta", skryta);
  $("#oko").innerHTML = skryta ? OKO_X : OKO;
  $("#oko").title = skryta ? "Zobrazit celkovou hodnotu sbírky" : "Skrýt celkovou hodnotu sbírky";
}

function renderHodnota() {
  const list = data.komiksy;
  const ocenene = list.filter((k) => hodnotaOf(k) != null);
  const sum = (arr, f) => arr.reduce((n, k) => n + f(k), 0);
  const hodnota = sum(ocenene, (k) => hodnotaOf(k) * k.pocet);
  const puvodni = sum(list.filter((k) => k.cena != null), (k) => k.cena * k.pocet);
  const prodej = sum(ocenene.filter((k) => k.pocet > 1), (k) => hodnotaOf(k) * (k.pocet - 1));
  const stran = sum(list, (k) => (k.stran || 0) * k.pocet);
  const podle = {};
  ocenene.forEach((k) => {
    const p = (podle[k.nakladatel || "—"] ||= { n: 0, sum: 0 });
    p.n += k.pocet; p.sum += hodnotaOf(k) * k.pocet;
  });
  const nak = Object.entries(podle).sort((a, b) => b[1].sum - a[1].sum);
  const top = [...ocenene].sort((a, b) => hodnotaOf(b) - hodnotaOf(a)).slice(0, 15);
  $("#hodnota").innerHTML = `
    <div class="souhrn">
      <div class="dlazdice"><div class="popis">Hodnota sbírky (tržní, jinak původní cena)</div><div class="cislo celkem">${kc(hodnota)}</div></div>
      <div class="dlazdice"><div class="popis">Původní ceny celkem</div><div class="cislo celkem">${kc(puvodni)}</div></div>
      <div class="dlazdice"><div class="popis">Hodnota kusů na prodej</div><div class="cislo">${kc(prodej)}</div></div>
      <div class="dlazdice"><div class="popis">Oceněno · stran celkem</div><div class="cislo">${ocenene.length} / ${list.length} · ${stran.toLocaleString("cs-CZ")}</div></div>
    </div>
    ${ocenene.length ? `
    <h2>Podle nakladatele</h2>
    <table class="tabulka"><tr><th>Nakladatel</th><th class="num">Výtisků</th><th class="num">Hodnota</th></tr>
      ${nak.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${v.n}</td><td class="num">${kc(v.sum)}</td></tr>`).join("")}
    </table>
    <h2>Nejcennější kusy</h2>
    <table class="tabulka"><tr><th>Název</th><th>Nakladatel</th><th class="num">Ks</th><th class="num">Původní cena</th><th class="num">Tržní cena</th></tr>
      ${top.map((k) => `<tr><td><a href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">${esc(k.nazev)}</a></td><td>${esc(k.nakladatel)}</td><td class="num">${k.pocet}</td><td class="num">${k.cena != null ? kc(k.cena) : "–"}</td><td class="num">${k.trzni != null ? kc(k.trzni) : "–"}</td></tr>`).join("")}
    </table>` : `<p class="prazdne">Zatím žádné ceny.</p>`}`;
}

function opravaUrl(k) {
  const title = `Oprava: ${k.nazev}`;
  const body = [
    `**Komiks:** ${k.nazev}`,
    `**Řádek v Excelu:** ${k.id}`,
    `**ComicsDB:** ${k.odkaz}`,
    "",
    "**Co je špatně a jak to má být správně:**",
    "",
  ].join("\n");
  return `https://github.com/${REPO}/issues/new?labels=oprava&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

function detail(k) {
  const casti = [];
  if (k.cena != null) casti.push(`<span class="cena">${kc(k.cena)}</span>`);
  if (k.trzni != null) casti.push(`tržní ${kc(k.trzni)}`);
  if (k.stran) casti.push(`${k.stran} stran`);
  return casti.length ? `<div class="meta">${casti.join(" · ")}</div>` : "";
}

function karta(k) {
  const autori = k.scenar && k.scenar === k.kresba
    ? [["Scénář i kresba", k.scenar]]
    : [["Scénář", k.scenar], ["Kresba", k.kresba]].filter(([, jmena]) => jmena);
  const navic = k.pocet > 1 ? `<span class="stitek">${k.pocet}× – na prodej</span>` : "";
  return `<article class="karta">
    <a class="obalka" href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">
      <img src="${esc(safeUrl(k.obalka))}" alt="Obálka: ${esc(k.nazev)}" loading="lazy" referrerpolicy="no-referrer">
    </a>
    <div class="info">
      ${navic}
      <h2><a href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">${esc(k.nazev)}</a></h2>
      <div class="meta">${esc(k.nakladatel)}${k.rok ? " · " + esc(k.rok) : ""}</div>
      ${k.serie ? `<div class="meta">Série: ${esc(k.serie)}${k.cisla.length ? " #" + k.cisla.join(", ") : ""}</div>` : ""}
      ${k.zanry.length ? `<div class="zanry">${k.zanry.map((z) => `<span>${esc(z)}</span>`).join("")}</div>` : ""}
      ${autori.map(([role, jmena]) => `<div class="autori" title="${esc(jmena)}"><span class="role">${role}:</span> ${esc(jmena)}</div>`).join("")}
      ${k.poznamka ? `<div class="meta">${esc(k.poznamka)}</div>` : ""}
      ${detail(k)}
      <a class="oprava" href="${opravaUrl(k)}" target="_blank" rel="noopener">Navrhnout opravu</a>
    </div>
  </article>`;
}

function filtrovane() {
  const q = norm($("#hledat").value).trim();
  const nak = $("#nakladatel").value;
  const rok = $("#rok").value;
  const serie = $("#serie").value;
  const zanr = $("#zanr").value;
  const scenarista = $("#scenarista").value;
  const kreslir = $("#kreslir").value;
  let list = data.komiksy.filter((k) =>
    (tab !== "prodej" || k.pocet > 1) &&
    (!nak || k.nakladatel === nak) &&
    (!rok || k.rok === rok) &&
    (!serie || k.serie === serie) &&
    (!zanr || k.zanry.includes(zanr)) &&
    (!scenarista || k.scenariste.includes(scenarista)) &&
    (!kreslir || k.kreslici.includes(kreslir)) &&
    (!q || norm([k.nazev, k.scenar, k.kresba, k.nakladatel, k.isbn, k.poznamka, k.serie, ...k.zanry].join(" ")).includes(q))
  );
  const by = $("#razeni").value;
  const coll = new Intl.Collator("cs", { numeric: true });
  const last = (v) => (v ? v : "\uffff"); // prázdné hodnoty na konec
  const name = (a, b) => coll.compare(a.nazev, b.nazev);
  list.sort((a, b) =>
    by === "rok" ? (b.rok || "").localeCompare(a.rok || "") || name(a, b)
    : by === "nakladatel" ? coll.compare(a.nakladatel, b.nakladatel) || name(a, b)
    : by === "serie" ? coll.compare(last(a.serie), last(b.serie)) || (a.cislo ?? 0) - (b.cislo ?? 0) || name(a, b)
    : by === "zanr" ? coll.compare(last(a.zanry[0]), last(b.zanry[0])) || name(a, b)
    : by === "cena" ? (hodnotaOf(b) ?? -1) - (hodnotaOf(a) ?? -1) || name(a, b)
    : by === "stran" ? (b.stran ?? -1) - (a.stran ?? -1) || name(a, b)
    : by === "scenarista" ? coll.compare(last(a.scenariste[0]), last(b.scenariste[0])) || name(a, b)
    : by === "kreslir" ? coll.compare(last(a.kreslici[0]), last(b.kreslici[0])) || name(a, b)
    : name(a, b));
  return list;
}

function render() {
  const chybi = tab === "chybi";
  const hodnota = tab === "hodnota";
  const mapa = tab === "mapa";
  $("#mrizka").hidden = chybi || hodnota || mapa;
  $("#chybi").hidden = !chybi;
  $("#hodnota").hidden = !hodnota;
  $("#mapa").hidden = !mapa;
  $("#filtry").style.display = chybi || hodnota || mapa ? "none" : "";
  if (mapa) return renderMapa();
  if (hodnota) return renderHodnota();
  if (chybi) {
    $("#chybi").innerHTML = data.chybejici.length
      ? `<p class="meta">Mezery v číslování sérií, kde mám aspoň dva díly (podle názvů v katalogu).</p>` +
        data.chybejici.map((s) => `<div class="serie"><h3>${esc(s.serie)}</h3>
          Chybí: <span class="chybi">${s.chybi.join(", ")}</span><br>
          <span class="meta">Mám: ${s.mam.join(", ")}</span></div>`).join("")
      : `<p class="prazdne">Žádná chybějící čísla.</p>`;
    return;
  }
  const list = filtrovane();
  const kusu = list.reduce((n, k) => n + k.pocet, 0);
  $("#pocet").innerHTML = tab === "prodej"
    ? `${list.length} titulů navíc (${list.reduce((n, k) => n + k.pocet - 1, 0)} ks k prodeji) · <a href="na-prodej.pdf" target="_blank">PDF na prodej</a>`
    : `${list.length} titulů · ${kusu} výtisků`;
  $("#mrizka").innerHTML = list.length ? list.map(karta).join("")
    : `<p class="prazdne">${tab === "prodej" ? "Zatím nic na prodej. V Excelu nastavte „Počet výtisků“ na 2 a víc." : "Nic nenalezeno."}</p>`;
  kompGraf(list);
}

function fillSelect(sel, values) {
  const coll = new Intl.Collator("cs", { numeric: true });
  [...new Set(values.filter(Boolean))].sort(coll.compare).forEach((v) => sel.add(new Option(v, v)));
}

const RAZENI_VYCHOZI = "rok"; // úvodní stránka: nejnovější komiksy první
const FILTRY = ["#hledat", "#nakladatel", "#serie", "#zanr", "#scenarista", "#kreslir", "#rok"];
const zrusFiltry = () => FILTRY.forEach((s) => ($(s).value = ""));

function prepni(kam) {
  tab = kam;
  document.querySelectorAll("nav button[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === kam));
  return render();
}

// --- Historie prohlížeče: záložka, filtry a výběr na mapě jsou v adrese za #, takže fungují tlačítka Zpět a Vpřed. ---
const MAPA_VYCHOZI = { ...mapaStav };

function adresa() {
  const p = new URLSearchParams();
  if (tab !== "katalog") p.set("zalozka", tab);
  if (tab === "mapa") {
    Object.entries(mapaStav).forEach(([k, v]) => v !== MAPA_VYCHOZI[k] && p.set(k, v));
    if (SPOL.stav.min !== 2) p.set("min", SPOL.stav.min);
    if (SPOL.stav.autor) p.set("autor", SPOL.stav.autor);
  } else {
    FILTRY.forEach((s) => $(s).value && p.set(s.slice(1), $(s).value));
    if ($("#razeni").value !== RAZENI_VYCHOZI) p.set("razeni", $("#razeni").value);
  }
  return p.size ? `#${p}` : location.pathname + location.search;
}

const posuvy = () => ({ y: window.scrollY, tabulky: [...document.querySelectorAll("#mapa .posuv")].map((t) => t.scrollTop) });
// drobná změna (psaní do hledání, přepínače mapy): jen přepíše aktuální adresu
const prepisAdresu = () => history.replaceState(null, "", adresa());

// krok, ke kterému se jde vrátit tlačítkem Zpět
function krok(zmena) {
  history.replaceState(posuvy(), "", adresa());
  zmena();
  const a = adresa();
  if (a !== (location.hash || location.pathname + location.search)) history.pushState(null, "", a);
}

async function obnovZAdresy(posuv) {
  const p = new URLSearchParams(location.hash.slice(1));
  const platna = (hodnota, moznosti, jinak) => (moznosti.includes(hodnota) ? hodnota : jinak);
  FILTRY.forEach((s) => ($(s).value = p.get(s.slice(1)) || ""));
  FILTRY.slice(1).forEach((s) => { if ($(s).selectedIndex < 0) $(s).value = ""; });
  $("#razeni").value = p.get("razeni") || RAZENI_VYCHOZI;
  if ($("#razeni").selectedIndex < 0) $("#razeni").value = RAZENI_VYCHOZI;
  mapaStav.role = platna(p.get("role"), ["scenar", "kresba"], MAPA_VYCHOZI.role);
  mapaStav.velikost = platna(p.get("velikost"), ["tituly"], MAPA_VYCHOZI.velikost);
  mapaStav.vyrez = platna(p.get("vyrez"), ["evropa"], MAPA_VYCHOZI.vyrez);
  mapaStav.pohled = platnyPohled(p.get("pohled")) ? p.get("pohled") : null;
  mapaStav.zeme = p.get("zeme");
  SPOL.stav.min = Number(platna(p.get("min"), ["1", "3"], "2"));
  SPOL.stav.autor = p.get("autor");
  if (SPOL.box) spolVykresli();
  await prepni(platna(p.get("zalozka"), ["prodej", "chybi", "mapa", "hodnota"], "katalog"));
  document.querySelectorAll("#mapa .posuv").forEach((t, i) => (t.scrollTop = posuv?.tabulky?.[i] ?? 0));
  window.scrollTo(0, posuv?.y ?? 0);
}

// z mapy: katalog vyfiltrovaný na autora scénáře a/nebo kresby, např. { "#scenarista": "Hergé" }
function ukazVKatalogu(filtry) {
  krok(() => {
    zrusFiltry();
    Object.entries(filtry).forEach(([select, jmeno]) => ($(select).value = jmeno));
    prepni("katalog");
    window.scrollTo(0, 0);
  });
}

async function init() {
  data = await (await fetch("data.json", { cache: "no-cache" })).json();
  fillSelect($("#nakladatel"), data.komiksy.map((k) => k.nakladatel));
  fillSelect($("#rok"), data.komiksy.map((k) => k.rok));
  fillSelect($("#serie"), data.komiksy.map((k) => k.serie));
  fillSelect($("#scenarista"), data.komiksy.flatMap((k) => k.scenariste));
  fillSelect($("#kreslir"), data.komiksy.flatMap((k) => k.kreslici));
  const zanry = data.komiksy.flatMap((k) => k.zanry);
  fillSelect($("#zanr"), zanry);
  $("#zanr").hidden = !zanry.length;
  if (!zanry.length) $("#razeni").querySelector('[value="zanr"]').remove();
  [...$("#rok").options].slice(1).reverse().forEach((o) => $("#rok").add(o));
  $("#hledat").addEventListener("input", () => { render(); prepisAdresu(); });
  [...FILTRY.slice(1), "#razeni"].forEach((s) => $(s).addEventListener("input", () => krok(render)));
  $("#zrusit").addEventListener("click", () => krok(() => { zrusFiltry(); render(); }));
  $("h1 a").addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // otevření v nové kartě
    e.preventDefault();
    history.replaceState(posuvy(), "");
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    obnovZAdresy();
  });
  $("#oko").addEventListener("click", () => {
    localStorage.setItem("comix-hodnota-skryta", document.body.classList.contains("hodnota-skryta") ? "0" : "1");
    nastavOko();
  });
  document.querySelectorAll("nav button[data-tab]").forEach((b) => b.addEventListener("click", () => krok(() => prepni(b.dataset.tab))));
  nastavOko();
  history.scrollRestoration = "manual";
  window.addEventListener("popstate", (e) => obnovZAdresy(e.state));
  await obnovZAdresy(history.state);
}
init().catch((e) => { $("#mrizka").innerHTML = `<p class="prazdne">Nepodařilo se načíst katalog: ${esc(e.message)}</p>`; });
