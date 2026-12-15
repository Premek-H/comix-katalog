const REPO = "Premek-H/comix-katalog";
const $ = (s) => document.querySelector(s);
let data = { komiksy: [], chybejici: [] };
let tab = "katalog";
let ceny = null; // {id: cena} po odemčení heslem
const KC = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 0 });
const OKO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OKO_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-7-11-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
const cenaOf = (k) => (ceny ? ceny[String(k.id)] : undefined);
const kc = (n) => `<span class="cena-hodnota">${KC.format(n)}</span>`;

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function odsifruj(enc, heslo) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(heslo), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(enc.salt), iterations: enc.iter, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, key, b64(enc.data));
  return JSON.parse(new TextDecoder().decode(pt));
}

function nastavOko() {
  const skryte = localStorage.getItem("comix-ceny-skryte") === "1";
  document.body.classList.toggle("ceny-skryte", skryte);
  $("#oko").innerHTML = skryte ? OKO_X : OKO;
  $("#oko").title = skryte ? "Zobrazit ceny" : "Skrýt ceny";
}

function odemceno(c) {
  ceny = c;
  $("#tab-hodnota").hidden = false;
  $("#oko").hidden = false;
  $("#zamek").textContent = "🔓";
  $("#zamek").title = "Zamknout ceny";
  $("#heslo-form").hidden = true;
  nastavOko();
  render();
}

function zamkni() {
  ceny = null;
  localStorage.removeItem("comix-heslo");
  $("#tab-hodnota").hidden = true;
  $("#oko").hidden = true;
  $("#zamek").textContent = "🔒";
  $("#zamek").title = "Ceny (jen pro majitele)";
  if (tab === "hodnota") document.querySelector('nav [data-tab="katalog"]').click();
  render();
}

async function zkusHeslo(heslo, tise) {
  if (!data.ceny) { if (!tise) $("#heslo-chyba").textContent = "Ceny zatím nejsou nastavené."; return; }
  try {
    const c = await odsifruj(data.ceny, heslo);
    localStorage.setItem("comix-heslo", heslo);
    odemceno(c);
  } catch {
    if (!tise) $("#heslo-chyba").textContent = "Špatné heslo.";
    else localStorage.removeItem("comix-heslo");
  }
}

function renderHodnota() {
  const list = data.komiksy;
  const ocenene = list.filter((k) => cenaOf(k) != null);
  const celkem = ocenene.reduce((n, k) => n + cenaOf(k) * k.pocet, 0);
  const prodej = ocenene.filter((k) => k.pocet > 1).reduce((n, k) => n + cenaOf(k) * (k.pocet - 1), 0);
  const prumer = ocenene.length ? celkem / ocenene.reduce((n, k) => n + k.pocet, 0) : 0;
  const podle = {};
  ocenene.forEach((k) => {
    const p = (podle[k.nakladatel || "—"] ||= { n: 0, sum: 0 });
    p.n += k.pocet; p.sum += cenaOf(k) * k.pocet;
  });
  const nak = Object.entries(podle).sort((a, b) => b[1].sum - a[1].sum);
  const top = [...ocenene].sort((a, b) => cenaOf(b) - cenaOf(a)).slice(0, 15);
  $("#hodnota").innerHTML = `
    <div class="souhrn">
      <div class="dlazdice"><div class="popis">Hodnota sbírky</div><div class="cislo">${kc(celkem)}</div></div>
      <div class="dlazdice"><div class="popis">Oceněno</div><div class="cislo">${ocenene.length} / ${list.length}</div></div>
      <div class="dlazdice"><div class="popis">Průměr na výtisk</div><div class="cislo">${kc(prumer)}</div></div>
      <div class="dlazdice"><div class="popis">Hodnota kusů na prodej</div><div class="cislo">${kc(prodej)}</div></div>
    </div>
    ${ocenene.length ? `
    <h2>Podle nakladatele</h2>
    <table class="tabulka"><tr><th>Nakladatel</th><th class="num">Výtisků</th><th class="num">Hodnota</th></tr>
      ${nak.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${v.n}</td><td class="num">${kc(v.sum)}</td></tr>`).join("")}
    </table>
    <h2>Nejcennější kusy</h2>
    <table class="tabulka"><tr><th>Název</th><th>Nakladatel</th><th class="num">Ks</th><th class="num">Cena</th></tr>
      ${top.map((k) => `<tr><td><a href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">${esc(k.nazev)}</a></td><td>${esc(k.nakladatel)}</td><td class="num">${k.pocet}</td><td class="num">${kc(cenaOf(k))}</td></tr>`).join("")}
    </table>` : `<p class="prazdne">Zatím žádné ceny. Doplňte je v Excelu do sloupce „Cena (Kč)“.</p>`}`;
}

const norm = (s) => (s || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esc = (s) => (s ?? "").toString().replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");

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

function karta(k) {
  const autori = [...new Set([k.scenar, k.kresba].filter(Boolean))].join(" / ");
  const navic = k.pocet > 1 ? `<span class="stitek">${k.pocet}× – na prodej</span>` : "";
  return `<article class="karta">
    <a class="obalka" href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">
      <img src="${esc(safeUrl(k.obalka))}" alt="Obálka: ${esc(k.nazev)}" loading="lazy" referrerpolicy="no-referrer">
    </a>
    <div class="info">
      ${navic}
      <h2><a href="${esc(safeUrl(k.odkaz))}" target="_blank" rel="noopener">${esc(k.nazev)}</a></h2>
      <div class="meta">${esc(k.nakladatel)}${k.rok ? " · " + esc(k.rok) : ""}</div>
      ${k.serie ? `<div class="meta">Série: ${esc(k.serie)}${k.cislo != null ? " #" + k.cislo : ""}</div>` : ""}
      ${k.zanry.length ? `<div class="zanry">${k.zanry.map((z) => `<span>${esc(z)}</span>`).join("")}</div>` : ""}
      <div class="autori" title="${esc(autori)}">${esc(autori)}</div>
      ${k.poznamka ? `<div class="meta">${esc(k.poznamka)}</div>` : ""}
      ${cenaOf(k) != null ? `<div class="cena">${kc(cenaOf(k))}</div>` : ""}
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
  const autor = $("#autor").value;
  let list = data.komiksy.filter((k) =>
    (tab !== "prodej" || k.pocet > 1) &&
    (!nak || k.nakladatel === nak) &&
    (!rok || k.rok === rok) &&
    (!serie || k.serie === serie) &&
    (!zanr || k.zanry.includes(zanr)) &&
    (!autor || k.autori.includes(autor)) &&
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
    : by === "autor" ? coll.compare(last(a.autori[0]), last(b.autori[0])) || name(a, b)
    : name(a, b));
  return list;
}

function render() {
  const chybi = tab === "chybi";
  const hodnota = tab === "hodnota" && ceny;
  $("#mrizka").hidden = chybi || hodnota;
  $("#chybi").hidden = !chybi;
  $("#hodnota").hidden = !hodnota;
  $("#filtry").style.display = chybi || hodnota ? "none" : "";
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
  $("#pocet").textContent = tab === "prodej"
    ? `${list.length} titulů navíc (${list.reduce((n, k) => n + k.pocet - 1, 0)} ks k prodeji)`
    : `${list.length} titulů · ${kusu} výtisků`;
  $("#mrizka").innerHTML = list.length ? list.map(karta).join("")
    : `<p class="prazdne">${tab === "prodej" ? "Zatím nic na prodej. V Excelu nastavte „Počet výtisků“ na 2 a víc." : "Nic nenalezeno."}</p>`;
}

function fillSelect(sel, values) {
  const coll = new Intl.Collator("cs", { numeric: true });
  [...new Set(values.filter(Boolean))].sort(coll.compare).forEach((v) => sel.add(new Option(v, v)));
}

async function init() {
  data = await (await fetch("data.json", { cache: "no-cache" })).json();
  fillSelect($("#nakladatel"), data.komiksy.map((k) => k.nakladatel));
  fillSelect($("#rok"), data.komiksy.map((k) => k.rok));
  fillSelect($("#serie"), data.komiksy.map((k) => k.serie));
  fillSelect($("#autor"), data.komiksy.flatMap((k) => k.autori));
  const zanry = data.komiksy.flatMap((k) => k.zanry);
  fillSelect($("#zanr"), zanry);
  $("#zanr").hidden = !zanry.length;
  if (!zanry.length) $("#razeni").querySelector('[value="zanr"]').remove();
  [...$("#rok").options].slice(1).reverse().forEach((o) => $("#rok").add(o));
  const filtry = ["#hledat", "#nakladatel", "#serie", "#zanr", "#autor", "#rok"];
  [...filtry, "#razeni"].forEach((s) => $(s).addEventListener("input", render));
  $("#zrusit").addEventListener("click", () => { filtry.forEach((s) => ($(s).value = "")); render(); });
  $("#zamek").addEventListener("click", () => {
    if (ceny) return zamkni();
    $("#heslo-form").hidden = !$("#heslo-form").hidden;
    if (!$("#heslo-form").hidden) $("#heslo").focus();
  });
  $("#heslo-form").addEventListener("submit", (e) => { e.preventDefault(); $("#heslo-chyba").textContent = ""; zkusHeslo($("#heslo").value); });
  $("#oko").addEventListener("click", () => {
    localStorage.setItem("comix-ceny-skryte", document.body.classList.contains("ceny-skryte") ? "0" : "1");
    nastavOko();
  });
  document.querySelectorAll("nav button[data-tab]").forEach((b) => b.addEventListener("click", () => {
    tab = b.dataset.tab;
    document.querySelectorAll("nav button[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
    render();
  }));
  render();
  const ulozene = localStorage.getItem("comix-heslo");
  if (ulozene) zkusHeslo(ulozene, true);
}
init().catch((e) => { $("#mrizka").innerHTML = `<p class="prazdne">Nepodařilo se načíst katalog: ${esc(e.message)}</p>`; });
