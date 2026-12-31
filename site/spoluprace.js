// Kruhový graf (hierarchical edge bundling): kdo komu psal scénář. Hierarchie střed → kontinent → země → autor.
// Autor, který si titul napsal i nakreslil, má vně kruhu smyčku; čím delší, tím víc takových titulů.
const SPOL = { R: 300, SMYCKA: 30, POPISEK: 150, NAPETI: 0.85, stav: { min: 2, autor: null }, box: null };
const SBORNIK = (k) => k.scenariste.length > 1 && k.kreslici.length > 1 && k.scenariste.length * k.kreslici.length > 12;
const SPOL_TITULU = ["společný titul", "společné tituly", "společných titulů"];
const VLASTNICH = ["autorský titul", "autorské tituly", "autorských titulů"];

const svgEl = (tag, attrs = {}, ...deti) => {
  const e = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  e.append(...deti);
  return e;
};
const polar = (uhel, r) => [r * Math.sin(uhel), -r * Math.cos(uhel)];
const f1 = (n) => n.toFixed(1);

function spolData(min) {
  const dvojice = new Map(), vlastni = new Map(), vynechane = [];
  data.komiksy.forEach((k) => {
    if (SBORNIK(k)) return vynechane.push(k.nazev);
    k.scenariste.forEach((s) => k.kreslici.forEach((a) => {
      if (s === a) return vlastni.set(s, (vlastni.get(s) || 0) + 1);
      const klic = JSON.stringify([s, a]);
      const d = dvojice.get(klic) || dvojice.set(klic, { s, a, n: 0 }).get(klic);
      d.n++;
    }));
  });
  const hrany = [...dvojice.values()].filter((d) => d.n >= min).sort((x, y) => y.n - x.n || x.s.localeCompare(y.s, "cs"));
  const autorske = [...vlastni].filter(([, n]) => n >= min).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "cs"));
  const lide = new Map();
  const clovek = (j) => lide.get(j) || lide.set(j, { jmeno: j, pise: false, kresli: false, vlastni: 0, zeme: data.autori[j]?.zeme || "Neurčená země" }).get(j);
  hrany.forEach((h) => { clovek(h.s).pise = true; clovek(h.a).kresli = true; });
  autorske.forEach(([j, n]) => { const c = clovek(j); c.pise = c.kresli = true; c.vlastni = n; });
  return { hrany, autorske, lide, vynechane };
}

// rozmístí autory po kruhu; každá země začíná mezerou pro svůj název
function spolRozmisti(lide) {
  const poradi = (z) => { const i = KONTINENTY.indexOf(data.zeme[z]?.kontinent); return i < 0 ? 99 : i; };
  const zeme = new Map();
  [...lide.values()].forEach((c) => (zeme.get(c.zeme) || zeme.set(c.zeme, []).get(c.zeme)).push(c));
  const skupiny = [...zeme].sort(([a, x], [b, y]) => poradi(a) - poradi(b) || y.length - x.length || a.localeCompare(b, "cs"));
  const NADPIS = lide.size > 160 ? 3.4 : 1.9; // místo pro název země v násobcích rozteče autorů
  const krok = (2 * Math.PI) / (lide.size + skupiny.length * NADPIS);
  const stred = (uhly) => (Math.min(...uhly) + Math.max(...uhly)) / 2;
  const kontinenty = new Map();
  let u = 0;
  const nadpisy = skupiny.map(([nazev, clenove]) => {
    const nadpis = { nazev, uhel: u + krok * (NADPIS - 0.9) };
    u += krok * NADPIS;
    clenove.sort((a, b) => a.jmeno.localeCompare(b.jmeno, "cs")).forEach((c) => { c.uhel = u; u += krok; });
    const uzel = { uhel: stred(clenove.map((c) => c.uhel)), kontinent: poradi(nazev) };
    clenove.forEach((c) => (c.uzel = uzel));
    kontinenty.set(uzel.kontinent, [...(kontinenty.get(uzel.kontinent) || []), ...clenove.map((c) => c.uhel)]);
    return nadpis;
  });
  kontinenty.forEach((uhly, k) => kontinenty.set(k, stred(uhly)));
  return { nadpisy, kontinenty, roztec: krok * SPOL.R };
}

// cesta stromem mezi dvěma autory, narovnaná o (1 − napětí) a vyhlazená B-splinem
function spolCesta(a, b, kontinenty) {
  const { R, NAPETI } = SPOL;
  const nahoru = (c) => [polar(c.uhel, R), polar(c.uzel.uhel, R * 0.62), polar(kontinenty.get(c.uzel.kontinent), R * 0.3)];
  const A = nahoru(a), B = nahoru(b).reverse();
  const body = a.uzel === b.uzel ? [A[0], A[1], B[2]]
    : a.uzel.kontinent === b.uzel.kontinent ? [...A, ...B.slice(1)]
    : [...A, [0, 0], ...B];
  const n = body.length - 1;
  const p = body.map(([x, y], i) => [0, 1].map((o) => NAPETI * [x, y][o] + (1 - NAPETI) * (body[0][o] + (i / n) * (body[n][o] - body[0][o]))));
  const q = [p[0], p[0], ...p, p[n], p[n]];
  const mix = (i, w) => [0, 1].map((o) => f1(w.reduce((s, v, j) => s + v * q[i + j][o], 0))).join(" ");
  let d = `M${mix(0, [1 / 6, 4 / 6, 1 / 6])}`;
  for (let i = 0; i + 3 < q.length; i++) d += `C${mix(i, [0, 2 / 3, 1 / 3])} ${mix(i, [0, 1 / 3, 2 / 3])} ${mix(i, [0, 1 / 6, 4 / 6, 1 / 6])}`;
  return d;
}

function spolGraf({ hrany, lide }) {
  const { R, SMYCKA, POPISEK } = SPOL, W = R + SMYCKA + POPISEK;
  const { nadpisy, kontinenty, roztec } = spolRozmisti(lide);
  const sPopisky = roztec >= 10;
  const maxVlastni = Math.max(1, ...[...lide.values()].map((c) => c.vlastni));
  const defs = svgEl("defs"), gHrany = svgEl("g"), gLide = svgEl("g");
  const svg = svgEl("svg", { viewBox: `${-W} ${-W} ${2 * W} ${2 * W}`, role: "group", "aria-label": "Spolupráce autorů scénáře a autorů kresby" }, defs, gHrany, gLide);
  const text = (uhel, r, obsah, trida) => {
    const vlevo = uhel > Math.PI, st = (uhel * 180) / Math.PI - 90;
    return svgEl("text", { class: trida, transform: `rotate(${f1(st)}) translate(${r} 0)${vlevo ? " rotate(180)" : ""}`, "text-anchor": vlevo ? "end" : "start" }, obsah);
  };
  nadpisy.forEach((z) => gLide.append(text(z.uhel, sPopisky ? R + 8 : R + SMYCKA + 6, z.nazev, "zeme")));

  const cary = hrany.map((h, i) => {
    const a = lide.get(h.s), b = lide.get(h.a), [x1, y1] = polar(a.uhel, R), [x2, y2] = polar(b.uhel, R);
    defs.append(svgEl("linearGradient", { id: `sg${i}`, gradientUnits: "userSpaceOnUse", x1: f1(x1), y1: f1(y1), x2: f1(x2), y2: f1(y2) },
      svgEl("stop", { offset: "15%", class: "g-pise" }), svgEl("stop", { offset: "85%", class: "g-kresli" })));
    const el = svgEl("path", { d: spolCesta(a, b, kontinenty), class: "hrana", stroke: `url(#sg${i})`, "stroke-width": f1(1 + Math.min(h.n, 11) * 0.45) });
    gHrany.append(el);
    return { ...h, el };
  });

  const znacky = new Map();
  lide.forEach((c) => {
    const st = f1((c.uhel * 180) / Math.PI), g = svgEl("g", { class: "autor", tabindex: 0, role: "button" });
    const role = c.vlastni && !hrany.some((h) => h.s === c.jmeno || h.a === c.jmeno) ? "píše i kreslí" : c.pise && c.kresli ? "píše i kreslí" : c.pise ? "scénář" : "kresba";
    g.setAttribute("aria-label", `${c.jmeno}, ${c.zeme}, ${role}${c.vlastni ? `, ${pad(c.vlastni, VLASTNICH)}` : ""}`);
    const tvar = svgEl("g", { transform: `rotate(${st}) translate(0 ${-R})` });
    if (c.vlastni) {
      const l = 12 + (SMYCKA - 14) * Math.sqrt(c.vlastni / maxVlastni), s = Math.min(7, Math.max(3, roztec * 0.7));
      tvar.append(svgEl("path", { class: "smycka", d: `M0 0C${-s} ${-l * 0.5} ${-s} ${-l * 1.15} 0 ${-l * 1.15}C${s} ${-l * 1.15} ${s} ${-l * 0.5} 0 0Z` }));
    }
    const r = Math.min(4, Math.max(2, roztec * 0.36));
    if (c.pise && c.kresli) tvar.append(svgEl("path", { class: "b-pise", d: `M0 ${-r}A${r} ${r} 0 0 0 0 ${r}Z` }), svgEl("path", { class: "b-kresli", d: `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Z` }));
    else tvar.append(svgEl("circle", { r, class: c.pise ? "b-pise" : "b-kresli" }));
    const zasah = Math.max(roztec, 5);
    tvar.append(svgEl("rect", { class: "zasah", x: f1(-zasah / 2), y: sPopisky ? -SMYCKA - POPISEK : -SMYCKA - 8, width: f1(zasah), height: sPopisky ? SMYCKA + POPISEK + 14 : SMYCKA + 22 }));
    const kratke = c.jmeno.length > 24 ? c.jmeno.replace(/\s*\(.*\)/, "") : c.jmeno;
    g.append(tvar, text(c.uhel, R + SMYCKA + 6, kratke, "jmeno" + (sPopisky ? "" : " skryte")));
    gLide.append(g);
    znacky.set(c.jmeno, g);
  });

  const zvyrazni = (jmeno) => {
    svg.classList.toggle("vyber", !!jmeno);
    const spolu = new Set([jmeno]);
    cary.forEach((h) => {
      const jeho = h.s === jmeno || h.a === jmeno;
      h.el.classList.toggle("on", jeho);
      if (jeho) { spolu.add(h.s).add(h.a); }
    });
    znacky.forEach((g, j) => { g.classList.toggle("on", !!jmeno && spolu.has(j)); g.classList.toggle("hlavni", j === jmeno); });
  };
  znacky.forEach((g, j) => {
    const vyber = () => { SPOL.stav.autor = SPOL.stav.autor === j ? null : j; zvyrazni(SPOL.stav.autor); spolDetail(); prepisAdresu(); };
    g.addEventListener("pointerenter", () => zvyrazni(j));
    g.addEventListener("pointerleave", () => zvyrazni(SPOL.stav.autor));
    g.addEventListener("focus", () => zvyrazni(j));
    g.addEventListener("blur", () => zvyrazni(SPOL.stav.autor));
    g.addEventListener("click", vyber);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); vyber(); } });
  });
  zvyrazni(SPOL.stav.autor);
  return { svg, sPopisky };
}

// tabulka dvojic: všech, nebo jen vybraného autora
function spolDetail() {
  const { hrany, autorske } = SPOL.data, { autor } = SPOL.stav;
  const jen = (j) => !autor || j === autor;
  const radky = [...hrany.filter((h) => jen(h.s) || jen(h.a)), ...autorske.filter(([j]) => jen(j)).map(([j, n]) => ({ s: j, a: j, n }))].sort((x, y) => y.n - x.n);
  SPOL.box.querySelector(".spol-detail").replaceChildren(
    el("h2", {}, autor ? `Spolupráce: ${autor}` : "Všechny dvojice v grafu"),
    autor ? el("button", { type: "button", class: "odkaz", onclick: () => { SPOL.stav.autor = null; spolVykresli(); prepisAdresu(); } }, "Zrušit výběr autora") : "",
    el("div", { class: "posuv", tabindex: 0, role: "region", "aria-label": "Tabulka dvojic" }, el("table", { class: "tabulka" },
      el("tr", {}, el("th", {}, "Scénář"), el("th", {}, "Kresba"), el("th", { class: "num" }, "Titulů")),
      ...radky.map((h) => el("tr", {}, el("td", {}, h.s), el("td", {}, h.s === h.a ? el("span", { class: "tyz" }, "tentýž autor") : h.a),
        el("td", { class: "num" }, el("button", { type: "button", class: "odkaz", title: "Zobrazit v katalogu", onclick: () => ukazDvojici(h.s, h.a) }, String(h.n))))))));
}

function ukazDvojici(s, a) {
  ukazVKatalogu({ "#scenarista": s, "#kreslir": a });
}

function spolVykresli() {
  SPOL.data = spolData(SPOL.stav.min);
  if (SPOL.stav.autor && !SPOL.data.lide.has(SPOL.stav.autor)) SPOL.stav.autor = null;
  const { hrany, autorske, lide, vynechane } = SPOL.data;
  const { svg, sPopisky } = spolGraf(SPOL.data);
  const volba = (n, t) => el("button", { type: "button", "aria-pressed": SPOL.stav.min === n, "data-min": n, onclick: () => { SPOL.stav.min = n; spolVykresli(); prepisAdresu(); SPOL.box.querySelector(`[data-min="${n}"]`).focus(); } }, t);
  const ram = el("div", { class: "spol-ram" }, svg);
  SPOL.box.replaceChildren(
    el("h2", {}, "Kdo s kým tvoří: autoři scénáře a autoři kresby"),
    el("div", { class: "mapa-volby" }, el("div", { class: "prepinac", role: "group", "aria-label": "Nejmenší počet společných titulů" },
      volba(1, "Všechny dvojice"), volba(2, "2 a více titulů"), volba(3, "3 a více titulů"))),
    el("p", { class: "meta" }, `${pad(lide.size, AUTORU)}, ${hrany.length} dvojic, ${autorske.length} autorů píše i kreslí tentýž titul. Najetím na autora se zvýrazní jeho spolupráce, kliknutím se vypíše tabulka.${sPopisky ? "" : " Jména se ukážou po najetí."}`),
    ram,
    el("div", { class: "legenda" },
      el("span", {}, el("i", { class: "b-pise" }), "píše scénář"), el("span", {}, el("i", { class: "b-kresli" }), "kreslí"),
      el("span", {}, el("i", { class: "cara" }), "společný titul (od scénáře ke kresbě, silnější = víc titulů)"),
      el("span", {}, el("i", { class: "lupinek" }), "tentýž autor scénáře i kresby (delší = víc titulů)")),
    el("div", { class: "spol-detail" }),
    vynechane.length ? el("details", { class: "meta" }, el("summary", {}, `Nezapočítané sborníky (${vynechane.length})`),
      `U sborníků s mnoha autory není známo, kdo s kým tvořil: ${vynechane.join(", ")}.`) : "");
  spolDetail();
  spolNaStred();
}

// na mobilu je graf širší než obrazovka, začíná se uprostřed
const spolNaStred = () => requestAnimationFrame(() => {
  const ram = SPOL.box.querySelector(".spol-ram");
  ram.scrollLeft = (ram.scrollWidth - ram.clientWidth) / 2;
});

function spolupraceBox() {
  if (!SPOL.box) {
    SPOL.box = el("section", { id: "spoluprace" });
    spolVykresli();
  }
  spolNaStred();
  return SPOL.box;
}
