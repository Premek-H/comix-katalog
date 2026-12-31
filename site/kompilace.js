// Graf u vybrané kompilace: z knihy vede čára ke každému autorovi, barva ukazuje jeho roli.
// Autory jednotlivých příběhů data neobsahují, proto čáry vedou od celé knihy.
const KOMP_ROLE = [["pise", "scénář"], ["tyz", "scénář i kresba (stejná osoba)"], ["kresli", "kresba"]];

function kompAutori(k) {
  const kresli = new Set(k.kreslici), pise = new Set(k.scenariste);
  return [
    ...k.scenariste.filter((j) => !kresli.has(j)).map((jmeno) => ({ jmeno, role: "pise" })),
    ...k.scenariste.filter((j) => kresli.has(j)).map((jmeno) => ({ jmeno, role: "tyz" })),
    ...k.kreslici.filter((j) => !pise.has(j)).map((jmeno) => ({ jmeno, role: "kresli" })),
  ];
}

// Ostatní tituly autora v katalogu, nejnovější první; role říká, co na nich dělal.
const kompDalsi = (k, jmeno) => data.komiksy
  .filter((t) => t !== k && (t.scenariste.includes(jmeno) || t.kreslici.includes(jmeno)))
  .sort((a, b) => (b.rok || "").localeCompare(a.rok || "") || a.nazev.localeCompare(b.nazev, "cs", { numeric: true }))
  .map((t) => ({ t, role: !t.kreslici.includes(jmeno) ? "pise" : t.scenariste.includes(jmeno) ? "tyz" : "kresli" }));

// rozbalený autor; pamatuje se, aby zůstal otevřený i po návratu tlačítkem Zpět
const kompOtevreny = { kniha: null, jmeno: null };
const kompPopis = (role) => KOMP_ROLE.find(([r]) => r === role)[1];

function kompTlacitko(attrs, akce, ...deti) {
  const g = svgEl("g", { tabindex: 0, role: "button", ...attrs }, ...deti);
  g.addEventListener("click", akce);
  g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); akce(); } });
  return g;
}

// zkrátí text, který by přesáhl okraj grafu
function kompZkrat(text, max) {
  const cely = text.textContent;
  for (let n = cely.length - 1; n > 0 && text.getComputedTextLength() > max; n--) text.textContent = `${cely.slice(0, n).trimEnd()}…`;
}

function kompKresli(ram, k) {
  const sirka = ram.clientWidth, RADEK = 25, stitky = [];
  const x1 = 14, x2 = Math.max(sirka - (sirka > 640 ? 340 : 215), sirka * .27), xs = (x1 + x2) / 2;
  const autori = kompAutori(k).map((a) => ({ ...a, dalsi: kompDalsi(k, a.jmeno), otevreny: kompOtevreny.kniha === k && kompOtevreny.jmeno === a.jmeno }));
  const radku = autori.reduce((n, a) => n + 1 + (a.otevreny ? a.dalsi.length : 0), 0);
  const vyska = radku * RADEK + 16, stred = vyska / 2;
  const svg = svgEl("svg", { width: sirka, height: vyska, viewBox: `0 0 ${sirka} ${vyska}`, role: "group", "aria-label": `Autoři knihy ${k.nazev}` });
  let radek = 0;
  const dalsiY = () => 8 + RADEK * (radek++ + .5);
  const zasah = (x, y) => svgEl("rect", { x, y: y - RADEK / 2, width: sirka - x, height: RADEK });
  autori.forEach(({ jmeno, role, dalsi, otevreny }) => {
    const y = dalsiY(), pocet = dalsi.length;
    const text = svgEl("text", { x: x2 + 12, y }, jmeno.replace(/ \(.*\)$/, ""));
    const obsah = [
      svgEl("title", {}, `${jmeno}: ${kompPopis(role)}.${pocet ? ` Další tituly v katalogu: ${pocet}.` : ""}`),
      svgEl("path", { d: `M${x1},${stred}C${xs},${stred} ${xs},${y} ${x2 - 6},${y}` }),
      zasah(x2 - 10, y), svgEl("circle", { cx: x2, cy: y, r: 4 }), text];
    const trida = `komp-autor ${role}`;
    if (!pocet) return svg.append(svgEl("g", { class: trida }, ...obsah));
    const g = kompTlacitko({ class: `${trida} vic`, "data-jmeno": jmeno, "aria-expanded": otevreny, "aria-label": `${jmeno}, ${kompPopis(role)}, další tituly: ${pocet}` }, () => {
      Object.assign(kompOtevreny, { kniha: k, jmeno: otevreny ? null : jmeno });
      kompKresli(ram, k);
      [...ram.querySelectorAll(".vic")].find((a) => a.dataset.jmeno === jmeno).focus({ preventScroll: true });
    }, ...obsah);
    svg.append(g);
    stitky.push({ g, text, y, znak: otevreny ? "−" : `+${pocet}` });
    if (otevreny) dalsi.forEach(({ t, role: r }) => {
      const ty = dalsiY(), nazev = svgEl("text", { x: x2 + 38, y: ty }, `${t.nazev}${t.rok ? ` (${t.rok})` : ""}`);
      svg.append(kompTlacitko({ class: `komp-titul ${r}`, role: "link", "aria-label": `${t.nazev}, ${kompPopis(r)}` }, () => ukazVKatalogu({ "#hledat": t.nazev }),
        svgEl("title", {}, `${t.nazev}: ${kompPopis(r)}. Kliknutím se titul otevře v katalogu.`),
        svgEl("path", { d: `M${x2},${y + 5}V${ty}H${x2 + 24}` }), zasah(x2 + 18, ty), svgEl("circle", { cx: x2 + 27, cy: ty, r: 3 }), nazev));
      stitky.push({ text: nazev });
    });
  });
  svg.append(svgEl("circle", { class: "koren", cx: x1, cy: stred, r: 7 }));
  ram.replaceChildren(svg);
  // štítky s počtem a zkrácení názvů: šířka textu je známá až po vložení do stránky
  stitky.forEach(({ g, text, y, znak }) => {
    if (!g) return kompZkrat(text, sirka - x2 - 40);
    const w = 14 + 7 * znak.length, x = x2 + 20 + text.getComputedTextLength();
    g.append(svgEl("rect", { class: "stitek-vic", x, y: y - 9, width: w, height: 18, rx: 9 }), svgEl("text", { class: "pocet-vic", x: x + w / 2, y }, znak));
  });
}

// Graf přidá, jen když je v katalogu vybraný jediný titul a ten je kompilace.
function kompGraf(list) {
  const k = list.length === 1 && jeKompilace(list[0]) ? list[0] : null;
  $("#mrizka").classList.toggle("s-grafem", !!k);
  if (!k) return;
  const ram = el("div", { class: "komp-ram" });
  const vic = kompAutori(k).some((a) => kompDalsi(k, a.jmeno).length);
  $("#mrizka").append(el("section", { class: "komp" },
    el("h2", {}, "Kdo knihu napsal a nakreslil"),
    el("div", { class: "komp-legenda" }, ...KOMP_ROLE.map(([r, popis]) => el("span", {}, el("i", { class: r }), popis))),
    ...(vic ? [el("p", { class: "komp-rada" }, "Číslo u jména ukazuje, kolik dalších titulů autora máte v katalogu. Kliknutím se rozbalí jejich odkazy.")] : []),
    ram));
  kompKresli(ram, k);
  let sirka = ram.clientWidth;
  new ResizeObserver(() => { if (ram.clientWidth && ram.clientWidth !== sirka) { sirka = ram.clientWidth; kompKresli(ram, k); } }).observe(ram);
}
