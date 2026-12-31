// Světlé / tmavé zobrazení. Načítá se v hlavičce, aby stránka při otevření neproblikla druhou barvou.
// Dokud si návštěvník nevybere tlačítkem, řídí se web nastavením zařízení.
(() => {
  const KLIC = "comix-vzhled", koren = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const ikona = (cesta) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cesta}</svg>`;
  const MESIC = ikona('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>');
  const SLUNCE = ikona('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
  let volba = null, tlacitko = null;
  try { volba = localStorage.getItem(KLIC); } catch { /* úložiště je vypnuté: volba platí jen do zavření stránky */ }

  function nastav() {
    const tmave = volba ? volba === "tmavy" : system.matches;
    koren.dataset.vzhled = tmave ? "tmavy" : "svetly";
    if (!tlacitko) return;
    tlacitko.innerHTML = tmave ? SLUNCE : MESIC;
    tlacitko.title = tmave ? "Přepnout na světlé zobrazení" : "Přepnout na tmavé zobrazení";
    tlacitko.setAttribute("aria-label", tlacitko.title);
  }

  nastav();
  system.addEventListener("change", nastav);
  document.addEventListener("DOMContentLoaded", () => {
    tlacitko = document.createElement("button");
    tlacitko.type = "button";
    tlacitko.id = "vzhled";
    tlacitko.className = "ikona";
    tlacitko.addEventListener("click", () => {
      volba = koren.dataset.vzhled === "tmavy" ? "svetly" : "tmavy";
      try { localStorage.setItem(KLIC, volba); } catch { /* viz výše */ }
      nastav();
    });
    document.querySelector("header nav").append(tlacitko);
    nastav();
  });
})();
