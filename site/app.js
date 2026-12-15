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
  let list = data.komiksy.filter((k) =>
    (tab !== "prodej" || k.pocet > 1) &&
    (!nak || k.nakladatel === nak) &&
    (!rok || k.rok === rok) &&
    (!q || norm([k.nazev, k.scenar, k.kresba, k.nakladatel, k.isbn, k.poznamka].join(" ")).includes(q))
  );
  const by = $("#razeni").value;
  const coll = new Intl.Collator("cs", { numeric: true });
  list.sort((a, b) =>
    by === "rok" ? (b.rok || "").localeCompare(a.rok || "") || coll.compare(a.nazev, b.nazev)
    : by === "nakladatel" ? coll.compare(a.nakladatel, b.nakladatel) || coll.compare(a.nazev, b.nazev)
    : coll.compare(a.nazev, b.nazev));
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
  [...$("#rok").options].slice(1).reverse().forEach((o) => $("#rok").add(o));
  ["#hledat", "#nakladatel", "#rok", "#razeni"].forEach((s) => $(s).addEventListener("input", render));
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    tab = b.dataset.tab;
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("active", x === b));
    render();
  }));
  render();
}
init().catch((e) => { $("#mrizka").innerHTML = `<p class="prazdne">Nepodařilo se načíst katalog: ${esc(e.message)}</p>`; });
