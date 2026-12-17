const REPO = "Premek-H/comix-katalog";
const $ = (s) => document.querySelector(s);
const ISBN_RE = /(?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dXx]/g;

function pridejRadek(text) {
  const v = $("#vstup");
  const radky = v.value.split("\n").map((r) => r.trim()).filter(Boolean);
  if (!radky.includes(text)) radky.push(text);
  v.value = radky.join("\n") + "\n";
}

// Fotka obálky bez čárového kódu: pošle se do GitHub issue a komiks pozná workflow
// (text na obálce + porovnání s obálkami na ComicsDB).
let fotka = null;
let fotkaPng = null;

function pouzitObalku(file, duvod) {
  fotka = file;
  fotkaPng = zmensitNaPng(file);
  $("#stav").textContent = `${duvod ? duvod + " " : ""}Komiks poznám podle obálky: klikněte na „Přidat do katalogu“ a na GitHubu fotku vložte do textu (Ctrl+V), nebo ji tam přetáhněte.`;
}

// Zmenšená fotka jako PNG do schránky, aby na GitHubu stačilo Ctrl+V (max. 1600 px, limit příloh je 10 MB).
function zmensitNaPng(file) {
  return createImageBitmap(file).then((bmp) => {
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob(ok, "image/png"));
  });
}

// Volá se hned v kliknutí a před otevřením GitHubu (bez await předem), jinak to prohlížeč nepovolí.
function fotkuDoSchranky() {
  if (!navigator.clipboard?.write || !window.ClipboardItem || !fotkaPng) return Promise.resolve(false);
  return navigator.clipboard.write([new ClipboardItem({ "image/png": fotkaPng })]).then(() => true, () => false);
}

async function precistKod(file) {
  $("#nahled").src = URL.createObjectURL(file);
  $("#nahled").hidden = false;
  fotka = fotkaPng = null;
  if (!("BarcodeDetector" in window)) {
    pouzitObalku(file, "");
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
      pouzitObalku(file, "Na fotce není čárový kód s ISBN.");
    }
  } catch (e) {
    pouzitObalku(file, "");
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

$("#odeslat").addEventListener("click", async () => {
  const radky = $("#vstup").value.split("\n").map((r) => r.trim()).filter(Boolean);
  const platne = radky.filter((r) => /^https?:\/\/(www\.)?(comicsdb\.cz\/comics\/|obchod\.crew\.cz\/detail\/)/.test(r) || r.match(ISBN_RE));
  if (!platne.length && !fotka) {
    $("#stav").textContent = "Vložte aspoň jeden odkaz na ComicsDB / obchod CREW, ISBN, nebo fotku obálky.";
    return;
  }
  const pocet = platne.length + (fotka ? 1 : 0);
  const title = pocet === 1 ? "Přidat komiks" : `Přidat komiksy (${pocet})`;
  let body = platne.join("\n");
  let doSchranky = Promise.resolve(false);
  if (fotka) {
    body += (body ? "\n" : "") + "<!-- Sem vložte fotku obálky (Ctrl+V), nebo ji sem přetáhněte. Víc fotek = víc komiksů. -->\n";
    try { doSchranky = fotkuDoSchranky(); } catch (e) { /* bez schránky */ }
  }
  // Značka, podle které workflow pozná požadavek, i když se název issue přepíše (např. na název komiksu).
  body += (body.endsWith("\n") || !body ? "" : "\n") + "<!-- pridat-komiks -->";
  const url = `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  window.open(url, "_blank", "noopener");
  const schranka = await doSchranky;
  $("#stav").textContent = !fotka
    ? "Na GitHubu klikněte na „Create“. Výsledek uvidíte v odpovědi na GitHubu a za pár minut v katalogu."
    : schranka
      ? "Fotka je ve schránce: na GitHubu klikněte do textu, dejte Ctrl+V, počkejte na nahrání a klikněte na „Create“."
      : "Na GitHubu přetáhněte fotku do textu (nebo klikněte na „Paste, drop, or click to add files“), počkejte na nahrání a klikněte na „Create“.";
});
