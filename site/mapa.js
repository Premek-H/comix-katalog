// Mapa světa: bubliny podle země původu autorů (země v data/autori.xlsx, pevnina svet.svg = Natural Earth 1:50m).
const SVG_NS = "http://www.w3.org/2000/svg";
const KONTINENTY = ["Evropa", "Severní Amerika", "Jižní Amerika", "Asie", "Afrika", "Oceánie"]; // pořadí = barvy --k1…--k6
const VYREZY = { svet: [0, 0, 1000, 392], evropa: [443, 58, 194, 76] };
const mapaStav = { role: "vse", velikost: "autori", vyrez: "svet", pohled: null, zeme: null };
const MAPA_SIRKA = [12, 1000], MAPA_POMER = 392 / 1000; // rozsah přiblížení (šířka výřezu v jednotkách mapy)
let pevnina = null;

const naMape = (z) => [(z.lon + 180) / 0.36, (84 - z.lat) / 0.36]; // stejná projekce jako svet.svg
const barva = (z) => `var(--k${KONTINENTY.indexOf(z.kontinent) + 1})`;
const pad = (n, tvary) => `${n} ${tvary[n === 1 ? 0 : n >= 2 && n <= 4 ? 1 : 2]}`;
const AUTORU = ["autor", "autoři", "autorů"], TITULU = ["titul", "tituly", "titulů"];

function el(tag, attrs = {}, ...deti) {
  const e = ["svg", "path", "circle", "text", "g"].includes(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => (k.startsWith("on") ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v)));
  e.append(...deti);
  return e;
}

// Kompilace: sborník podle počtu autorů (SBORNIK ve spoluprace.js), nebo titul s autorem, který má místo země „Kompilace více autorů“
const KOMPILACE = "Kompilace";
const bezPolohy = (jmeno) => data.autori[jmeno] && !data.zeme[data.autori[jmeno].zeme].kontinent;
const jeKompilace = (k) => SBORNIK(k) || [...k.scenariste, ...k.kreslici].some(bezPolohy);

function kompilace(role) {
  const tituly = data.komiksy.filter(jeKompilace).sort((a, b) => a.nazev.localeCompare(b.nazev, "cs", { numeric: true }));
  const autori = new Set(tituly.flatMap((k) => [...(role !== "kresba" ? k.scenariste : []), ...(role !== "scenar" ? k.kreslici : [])]));
  return { nazev: KOMPILACE, kompilace: true, tituly: new Set(tituly), autori };
}

// země → autoři (s počty titulů podle role) a počet různých titulů
function poZemich(role) {
  const autori = new Map(), zeme = new Map(), bez = new Set();
  data.komiksy.forEach((k) => {
    const zapis = (jmeno, r) => {
      if (role !== "vse" && role !== r) return;
      const info = data.autori[jmeno];
      if (!info) return bez.add(jmeno);
      const a = autori.get(jmeno) || autori.set(jmeno, { jmeno, ...info, scenar: 0, kresba: 0, tituly: new Set() }).get(jmeno);
      a[r]++; a.tituly.add(k.id);
      if (bezPolohy(jmeno)) return; // je v kolečku Kompilace
      const z = zeme.get(info.zeme) || zeme.set(info.zeme, { nazev: info.zeme, ...data.zeme[info.zeme], autori: new Set(), tituly: new Set() }).get(info.zeme);
      z.autori.add(a); z.tituly.add(k.id);
    };
    k.scenariste.forEach((j) => zapis(j, "scenar"));
    k.kreslici.forEach((j) => zapis(j, "kresba"));
  });
  const v = mapaStav.velikost, druhe = v === "autori" ? "tituly" : "autori";
  const seznam = [...zeme.values()].sort((a, b) => b[v].size - a[v].size || b[druhe].size - a[druhe].size || a.nazev.localeCompare(b.nazev, "cs"));
  const komp = kompilace(role);
  if (komp.tituly.size) seznam.push(komp); // v tabulce vždy na konci
  return { seznam, autoru: autori.size, bez: [...bez].sort((a, b) => a.localeCompare(b, "cs")) };
}

function prepinac(popis, klic, moznosti) {
  return el("div", { class: "prepinac", role: "group", "aria-label": popis }, ...moznosti.map(([hodnota, text]) =>
    el("button", {
      type: "button", "aria-pressed": mapaStav[klic] === hodnota && !(klic === "vyrez" && mapaStav.pohled), "data-volba": hodnota,
      onclick: () => { mapaStav[klic] = hodnota; if (klic === "vyrez") mapaStav.pohled = null; renderMapa(); prepisAdresu(); $(`#mapa [data-volba="${hodnota}"]`).focus(); },
    }, text)));
}

// vlastní výřez „x_y_šířka“ (kolečko a tažení myší), jinak Svět / Evropa
const platnyPohled = (p) => /^-?[\d.]+_-?[\d.]+_[\d.]+$/.test(p || "") && p.split("_").every((n) => Number.isFinite(+n)) && +p.split("_")[2] >= MAPA_SIRKA[0] && +p.split("_")[2] <= MAPA_SIRKA[1];
function mapaVyrez() {
  if (!mapaStav.pohled) return VYREZY[mapaStav.vyrez];
  const [x, y, w] = mapaStav.pohled.split("_").map(Number);
  return [x, y, w, w * MAPA_POMER];
}

function kresliMapu(seznam) {
  const zem = el("path", { d: pevnina, class: "pevnina" });
  const svg = el("svg", { role: "group", "aria-label": "Mapa světa s počty podle země původu autorů" }, zem);
  const tip = el("div", { class: "tip", hidden: "" });
  const vykresli = () => {
    tip.hidden = true;
    svg.setAttribute("viewBox", mapaVyrez().join(" "));
    svg.replaceChildren(zem, ...kresliBubliny(seznam, tip));
  };
  vykresli();
  ovladaniMapy(svg, vykresli);
  return el("div", { class: "mapa-ram" }, svg, tip);
}

// Kolečko přibližuje k místu pod kurzorem, tažení levým tlačítkem mapu posouvá.
function ovladaniMapy(svg, vykresli) {
  let ceka = false, zapis = 0, tah = null, tazeno = false;
  const nastav = (x, y, w) => {
    // střed výřezu zůstává na mapě, aby se neztratila z dohledu
    const h = w * MAPA_POMER, mez = (n, max) => Math.min(Math.max(n, 0), max);
    x = mez(x + w / 2, 1000) - w / 2; y = mez(y + h / 2, 392) - h / 2;
    mapaStav.pohled = [x, y, w].map((n) => +n.toFixed(2)).join("_");
    document.querySelectorAll("#mapa [data-volba=svet], #mapa [data-volba=evropa]").forEach((b) => b.setAttribute("aria-pressed", "false"));
    if (!ceka) { ceka = true; requestAnimationFrame(() => { ceka = false; vykresli(); }); }
    clearTimeout(zapis);
    zapis = setTimeout(() => svg.isConnected && tab === "mapa" && prepisAdresu(), 300);
  };
  svg.addEventListener("wheel", (e) => {
    const [x, y, w, h] = mapaVyrez(), posun = e.deltaY * [1, 33, 400][e.deltaMode];
    const nova = Math.min(Math.max(w * Math.exp(Math.min(Math.max(posun, -200), 200) * 0.002), MAPA_SIRKA[0]), MAPA_SIRKA[1]);
    if (nova === w && w === MAPA_SIRKA[1]) return; // celý svět už je vidět: kolečko dál posouvá stránku
    e.preventDefault();
    const r = svg.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    nastav(x + fx * (w - nova), y + fy * (h - nova * MAPA_POMER), nova);
  }, { passive: false });
  svg.addEventListener("pointerdown", (e) => {
    tazeno = false;
    if (e.button === 0 && e.pointerType !== "touch") tah = { id: e.pointerId, x: e.clientX, y: e.clientY, od: mapaVyrez() };
  });
  svg.addEventListener("pointermove", (e) => {
    if (!tah || e.pointerId !== tah.id) return;
    if (!(e.buttons & 1)) return konec();
    const dx = e.clientX - tah.x, dy = e.clientY - tah.y;
    if (!tazeno && Math.hypot(dx, dy) < 5) return; // drobné škubnutí je pořád kliknutí
    if (!tazeno) { tazeno = true; svg.setPointerCapture(tah.id); svg.classList.add("tazena"); }
    const px = tah.od[2] / svg.clientWidth;
    nastav(tah.od[0] - dx * px, tah.od[1] - dy * px, tah.od[2]);
  });
  const konec = () => { tah = null; svg.classList.remove("tazena"); };
  svg.addEventListener("pointerup", konec);
  svg.addEventListener("pointercancel", konec);
  svg.addEventListener("click", (e) => { if (tazeno) { e.stopPropagation(); tazeno = false; } }, true); // konec tažení nevybírá zemi
}

function kresliBubliny(seznam, tip) {
  const [vx, vy, vw, vh] = mapaVyrez();
  const sirka = $("#mapa").clientWidth || 1000, prvky = [];
  const px = vw / sirka; // jednotek mapy na 1 px, aby bubliny a písmo měly při každém výřezu stejnou velikost
  const max = Math.max(1, ...seznam.filter((z) => !z.kompilace).map((z) => z[mapaStav.velikost].size));
  const rMax = Math.min(52, Math.max(20, sirka * (0.036 + 0.014 * Math.min(1, Math.log(1000 / vw) / Math.log(1000 / VYREZY.evropa[2])))));
  const bubliny = seznam.map((z) => {
    const n = z[mapaStav.velikost].size, r = Math.max(4, rMax * Math.sqrt(n / max));
    const [x, y] = z.kompilace ? [vx + (r + 14) * px, vy + vh - (r + 24) * px] : naMape(z); // kompilace: levý dolní roh
    return { z, n, x, y, r };
  }).filter((b) => b.x >= vx && b.x <= vx + vw && b.y >= vy && b.y <= vy + vh);

  const popisky = [];
  bubliny.forEach((b) => { // od největší, menší tak zůstanou nahoře a jdou najet myší
    const { z } = b;
    const ukaz = () => {
      tip.replaceChildren(el("strong", {}, `${pad(z.autori.size, AUTORU)} · ${pad(z.tituly.size, TITULU)}`), el("div", {}, z.nazev));
      tip.hidden = false;
      const X = (b.x - vx) / px, Y = (b.y - vy) / px;
      tip.style.left = `${Math.min(Math.max(X, 80), sirka - 80)}px`;
      const nahore = Y - b.r > 60;
      tip.style.top = `${nahore ? Y - b.r - 8 : Y + b.r + 8}px`;
      tip.style.transform = `translate(-50%, ${nahore ? "-100%" : "0"})`;
    };
    const skryj = () => (tip.hidden = true);
    const vyber = () => { vyberZemi(z.nazev); $("#zeme-detail").scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    prvky.push(el("g", {
      class: "bublina" + (z.kompilace ? " kompilace" : "") + (mapaStav.zeme === z.nazev ? " vybrana" : ""), tabindex: 0, role: "button", style: `--b:${z.kompilace ? "var(--accent)" : barva(z)}`,
      "aria-label": `${z.nazev}: ${pad(z.autori.size, AUTORU)}, ${pad(z.tituly.size, TITULU)}`,
      onpointerenter: ukaz, onpointerleave: skryj, onfocus: ukaz, onblur: skryj, onclick: vyber,
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); vyber(); } },
    },
    el("circle", { cx: b.x, cy: b.y, r: Math.max(12, b.r) * px, class: "zasah" }),
    el("circle", { cx: b.x, cy: b.y, r: b.r * px, class: "kruh" })));
    // popisek jen tam, kde nezakryje jiný popisek ani cizí bublinu
    const w = z.nazev.length * 6.4 + 6, cx = b.x / px, cy = b.y / px;
    const mista = [[cx, cy], [cx, cy + b.r + 9], [cx, cy - b.r - 9], [cx + b.r + w / 2 + 2, cy], [cx - b.r - w / 2 - 2, cy]].slice(b.r * 2 > w ? 0 : 1);
    const misto = mista.find(([X, Y]) => {
      const box = [X - w / 2, Y - 8, X + w / 2, Y + 8];
      return box[0] > vx / px && box[2] < (vx + vw) / px && box[1] > vy / px && box[3] < (vy + vh) / px &&
        popisky.every((p) => box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]) &&
        bubliny.every((o) => o === b || Math.hypot(Math.max(box[0] - o.x / px, 0, o.x / px - box[2]), Math.max(box[1] - o.y / px, 0, o.y / px - box[3])) >= o.r) &&
        popisky.push(box);
    }) || (z.kompilace && [cx, cy]); // kompilace nemají barvu v legendě, popisek mají vždy
    if (misto) b.popisek = el("text", { x: misto[0] * px, y: misto[1] * px, "font-size": 12 * px, "stroke-width": 3 * px }, z.nazev);
  });
  return [...prvky, ...bubliny.flatMap((b) => b.popisek || [])];
}

function detailKompilaci(z) {
  const jmena = (popis, seznam, select) => el("div", {}, el("span", { class: "role" }, `${popis}: `), ...seznam.flatMap((j, i) => [i ? ", " : "",
    el("button", { type: "button", class: "odkaz", title: "Zobrazit v katalogu", onclick: () => ukazVKatalogu({ [select]: j }) }, j)]));
  return [
    el("h2", {}, `${z.nazev}: ${pad(z.tituly.size, TITULU)}, ${pad(z.autori.size, AUTORU)}`),
    el("p", { class: "meta" }, "Autoři s určenou zemí jsou započítaní i u své země. Kliknutím na titul nebo jméno se otevře katalog."),
    el("div", { class: "posuv kompilace-seznam", tabindex: 0, role: "region", "aria-label": "Seznam kompilací" }, ...[...z.tituly].map((k) => el("article", {},
      el("h3", {}, el("button", { type: "button", class: "odkaz", title: "Zobrazit v katalogu", onclick: () => ukazVKatalogu({ "#hledat": k.nazev }) }, k.nazev), k.rok ? ` (${k.rok})` : ""),
      jmena("Scénář", k.scenariste, "#scenarista"), jmena("Kresba", k.kreslici, "#kreslir")))),
  ];
}

function detailZeme(z) {
  const autori = [...z.autori].sort((a, b) => b.tituly.size - a.tituly.size || a.jmeno.localeCompare(b.jmeno, "cs"));
  const odkaz = (a, pocet, select) => pocet ? el("button", { type: "button", class: "odkaz", title: "Zobrazit v katalogu", onclick: () => ukazVKatalogu({ [select]: a.jmeno }) }, String(pocet)) : "–";
  return [
    el("h2", {}, `${z.nazev}: ${pad(z.autori.size, AUTORU)}, ${pad(z.tituly.size, TITULU)}`),
    el("p", { class: "meta" }, "Kliknutím na počet se otevře katalog s tituly daného autora."),
    el("div", { class: "posuv", tabindex: 0, role: "region", "aria-label": "Tabulka autorů" }, el("table", { class: "tabulka" }, el("tr", {}, el("th", {}, "Autor"), el("th", { class: "num" }, "Scénář"), el("th", { class: "num" }, "Kresba")),
      ...autori.map((a) => el("tr", {},
        el("td", {}, a.jmeno, a.odhad ? el("span", { class: "odhad", title: "Země je odhad, opravit jde v data/autori.xlsx" }, " země odhadem") : ""),
        el("td", { class: "num" }, odkaz(a, a.scenar, "#scenarista")), el("td", { class: "num" }, odkaz(a, a.kresba, "#kreslir")))))),
  ];
}

const vyberZemi = (nazev) => krok(() => { mapaStav.zeme = nazev; renderMapa(); });

async function renderMapa() {
  const box = $("#mapa");
  if (!pevnina) {
    try {
      const o = await fetch("svet.svg");
      if (!o.ok) throw new Error(`HTTP ${o.status}`);
      pevnina = new DOMParser().parseFromString(await o.text(), "image/svg+xml").querySelector("path").getAttribute("d");
    } catch (e) {
      return box.replaceChildren(el("p", { class: "prazdne" }, `Mapu se nepodařilo načíst: ${e.message}`));
    }
    if (tab !== "mapa") return;
  }
  const { seznam, autoru, bez } = poZemich(mapaStav.role);
  const vybrana = seznam.find((z) => z.nazev === mapaStav.zeme) || seznam[0];
  mapaStav.zeme = vybrana?.nazev ?? null;
  const posunZemi = $("#mapa .posuv")?.scrollTop ?? 0;
  const pouzite = KONTINENTY.filter((k) => seznam.some((z) => z.kontinent === k));
  box.replaceChildren(
    el("div", { class: "mapa-volby" },
      prepinac("Role autora", "role", [["vse", "Všichni autoři"], ["scenar", "Autoři scénáře"], ["kresba", "Autoři kresby"]]),
      prepinac("Velikost bublin", "velikost", [["autori", "Podle počtu autorů"], ["tituly", "Podle počtu titulů"]]),
      prepinac("Výřez mapy", "vyrez", [["svet", "Svět"], ["evropa", "Evropa"]])),
    el("p", { class: "meta" }, `${pad(autoru, AUTORU)} ze ${seznam.filter((z) => z.kontinent).length} zemí. Kliknutím na bublinu vypíšete autory z dané země. Kolečkem myši mapu přiblížíte nebo oddálíte, tažením ji posunete.`),
    kresliMapu(seznam),
    el("div", { class: "legenda" }, ...pouzite.map((k) => el("span", {}, el("i", { style: `background:var(--k${KONTINENTY.indexOf(k) + 1})` }), k))),
    el("div", { class: "mapa-tabulky" },
      el("section", {}, el("h2", {}, "Země podle počtu " + (mapaStav.velikost === "autori" ? "autorů" : "titulů")),
        el("div", { class: "posuv", tabindex: 0, role: "region", "aria-label": "Tabulka zemí" }, el("table", { class: "tabulka" }, el("tr", {}, el("th", {}, "Země"), el("th", { class: "num" }, "Autorů"), el("th", { class: "num" }, "Titulů")),
          ...seznam.map((z) => el("tr", { class: z === vybrana ? "vybrana" : "" },
            el("td", {}, el("button", { type: "button", class: "odkaz", onclick: () => vyberZemi(z.nazev) }, z.nazev)),
            el("td", { class: "num" }, String(z.autori.size)), el("td", { class: "num" }, String(z.tituly.size))))))),
      el("section", { id: "zeme-detail" }, ...(!vybrana ? [] : vybrana.kompilace ? detailKompilaci(vybrana) : detailZeme(vybrana)))),
    bez.length ? el("p", { class: "meta" }, `Bez určené země (${bez.length}): ${bez.join(", ")}`) : "",
    spolupraceBox());
  $("#mapa .posuv").scrollTop = posunZemi;
}

let sirkaMapy = 0;
window.addEventListener("resize", () => {
  const w = $("#mapa").clientWidth;
  if (tab === "mapa" && w !== sirkaMapy) { sirkaMapy = w; renderMapa(); }
});
