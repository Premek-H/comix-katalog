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

function kompSvg(k, sirka) {
  const autori = kompAutori(k), RADEK = 25;
  const vyska = autori.length * RADEK + 16, stred = vyska / 2, x1 = 14, x2 = Math.max(sirka - 190, sirka * .35), xs = (x1 + x2) / 2;
  const svg = svgEl("svg", { width: sirka, height: vyska, viewBox: `0 0 ${sirka} ${vyska}`, role: "group", "aria-label": `Autoři knihy ${k.nazev}` });
  autori.forEach(({ jmeno, role }, i) => {
    const y = 8 + RADEK * (i + .5), popis = KOMP_ROLE.find(([r]) => r === role)[1];
    const otevri = () => ukazVKatalogu({ [role === "kresli" ? "#kreslir" : "#scenarista"]: jmeno });
    const g = svgEl("g", { class: `komp-autor ${role}`, tabindex: 0, role: "button", "aria-label": `${jmeno}, ${popis}` },
      svgEl("title", {}, `${jmeno}: ${popis}. Kliknutím se otevřou tituly autora.`),
      svgEl("path", { d: `M${x1},${stred}C${xs},${stred} ${xs},${y} ${x2 - 6},${y}` }),
      svgEl("rect", { x: x2 - 10, y: y - RADEK / 2, width: sirka - x2 + 10, height: RADEK }),
      svgEl("circle", { cx: x2, cy: y, r: 4 }),
      svgEl("text", { x: x2 + 12, y }, jmeno.replace(/ \(.*\)$/, "")));
    g.addEventListener("click", otevri);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); otevri(); } });
    svg.append(g);
  });
  svg.append(svgEl("circle", { class: "koren", cx: x1, cy: stred, r: 7 }));
  return svg;
}

// Graf přidá, jen když je v katalogu vybraný jediný titul a ten je kompilace.
function kompGraf(list) {
  const k = list.length === 1 && jeKompilace(list[0]) ? list[0] : null;
  $("#mrizka").classList.toggle("s-grafem", !!k);
  if (!k) return;
  const ram = el("div", { class: "komp-ram" });
  $("#mrizka").append(el("section", { class: "komp" },
    el("h2", {}, "Kdo knihu napsal a nakreslil"),
    el("div", { class: "komp-legenda" }, ...KOMP_ROLE.map(([r, popis]) => el("span", {}, el("i", { class: r }), popis))),
    ram));
  const kresli = () => ram.replaceChildren(kompSvg(k, ram.clientWidth));
  kresli();
  let sirka = ram.clientWidth;
  new ResizeObserver(() => { if (ram.clientWidth && ram.clientWidth !== sirka) { sirka = ram.clientWidth; kresli(); } }).observe(ram);
}
