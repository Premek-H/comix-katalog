const REPO = "Premek-H/comix-katalog";
const $ = (s) => document.querySelector(s);
const ISBN_RE = /(?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dXx]/g;

function pridejRadek(text) {
  const v = $("#vstup");
  const radky = v.value.split("\n").map((r) => r.trim()).filter(Boolean);
  if (!radky.includes(text)) radky.push(text);
  v.value = radky.join("\n") + "\n";
}

async function precistKod(file) {
  $("#nahled").src = URL.createObjectURL(file);
  $("#nahled").hidden = false;
  if (!("BarcodeDetector" in window)) {
    $("#stav").textContent = "Tento prohlížeč neumí číst čárové kódy z fotky (umí to Chrome a Edge, hlavně na Androidu). Opište prosím ISBN nebo vložte odkaz.";
    return;
  }
  try {
    const det = new BarcodeDetector({ formats: ["ean_13", "ean_8"] });
    const kody = await det.detect(await createImageBitmap(file));
    const isbn = kody.map((k) => k.rawValue).find((v) => /^97[89]\d{10}$/.test(v));
    if (isbn) {
      pridejRadek(isbn);
      $("#stav").textContent = `Načteno ISBN ${isbn}.`;
    } else {
      $("#stav").textContent = "Na fotce jsem nenašel čárový kód s ISBN. Z obálky samotné komiks spolehlivě nepoznám, vložte prosím odkaz nebo ISBN.";
    }
  } catch (e) {
    $("#stav").textContent = "Čárový kód se nepodařilo přečíst: " + e.message;
  }
}

const zona = $("#zona");
zona.addEventListener("click", () => $("#soubor").click());
zona.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") $("#soubor").click(); });
$("#soubor").addEventListener("change", (e) => e.target.files[0] && precistKod(e.target.files[0]));
["dragenter", "dragover"].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add("nad"); }));
["dragleave", "drop"].forEach((t) => zona.addEventListener(t, () => zona.classList.remove("nad")));
zona.addEventListener("drop", (e) => {
  e.preventDefault();
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
  if (file) return precistKod(file);
  const text = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
  if (text) {
    text.split(/\s+/).filter(Boolean).forEach(pridejRadek);
    $("#stav").textContent = "Odkaz vložen.";
  }
});
document.addEventListener("paste", (e) => {
  const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
  if (file) precistKod(file);
});

$("#odeslat").addEventListener("click", () => {
  const radky = $("#vstup").value.split("\n").map((r) => r.trim()).filter(Boolean);
  const platne = radky.filter((r) => /^https?:\/\/(www\.)?(comicsdb\.cz\/comics\/|obchod\.crew\.cz\/detail\/)/.test(r) || r.match(ISBN_RE));
  if (!platne.length) {
    $("#stav").textContent = "Vložte aspoň jeden odkaz na ComicsDB / obchod CREW nebo ISBN.";
    return;
  }
  const title = platne.length === 1 ? "Přidat komiks" : `Přidat komiksy (${platne.length})`;
  const url = `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(platne.join("\n"))}`;
  window.open(url, "_blank", "noopener");
  $("#stav").textContent = "Na GitHubu klikněte na „Create“. Výsledek uvidíte v odpovědi na GitHubu a za pár minut v katalogu.";
});
