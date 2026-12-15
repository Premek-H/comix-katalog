const REPO = "Premek-H/comix-katalog";
const $ = (s) => document.querySelector(s);
let data = { komiksy: [], chybejici: [] };
let tab = "katalog";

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
  $("#mrizka").hidden = chybi;
  $("#chybi").hidden = !chybi;
  $("#filtry").style.display = chybi ? "none" : "";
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
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    tab = b.dataset.tab;
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("active", x === b));
    render();
  }));
  render();
}
init().catch((e) => { $("#mrizka").innerHTML = `<p class="prazdne">Nepodařilo se načíst katalog: ${esc(e.message)}</p>`; });
