"""Pozná komiks z fotky obálky.

Postup:
1. Čárový kód na fotce (ISBN) → hledání na ComicsDB podle ISBN.
2. Jinak OCR (tesseract, čeština + angličtina): největší nápisy na obálce (název, autor)
   se použijí jako dotazy do vyhledávání na ComicsDB.
3. Obálky nalezených komiksů se porovnají s fotkou (shoda obrazových bodů ORB + homografie).
   Komiks se přidá, jen když se obálka shoduje jednoznačně; jinak se v odpovědi vypíšou
   nejpodobnější kandidáti.

Použití samostatně (pro ladění): python scripts/cover_lookup.py fotka.jpg [--debug]
"""
import argparse
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_details import UA, page_text  # noqa: E402

MIN_INLIERS = 25  # kolik shodných bodů musí mít obálka, aby to byla jistá shoda
MAX_CANDIDATES = 30  # kolik komiksů z výsledků hledání nejvýš porovnat (šetrně k ComicsDB)
STOPWORDS = {"the", "and", "of", "a", "an", "vol", "volume", "kniha", "díl", "dil", "comics", "comic", "crew",
             "komiks", "nakladatelství", "presents", "edition", "vydání", "kapitola", "book"}

DEBUG = False


def log(*a):
    if DEBUG:
        print("  [obálka]", *a)


def download(url, token=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    if token:  # jen pro GitHub, ne pro úložiště, kam GitHub přesměruje
        req.add_unredirected_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def load_image(data):
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("soubor není obrázek")
    return img


def shrink(img, max_side):
    h, w = img.shape[:2]
    s = max_side / max(h, w)
    return cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else img


# ---------- 1. čárový kód ----------

def barcode_isbn(img):
    try:
        from pyzbar import pyzbar
    except ImportError:
        return None
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    for variant in (gray, shrink(gray, 1600), cv2.rotate(gray, cv2.ROTATE_90_CLOCKWISE)):
        for code in pyzbar.decode(variant):
            val = code.data.decode("ascii", "ignore")
            if re.fullmatch(r"97[89]\d{10}", val):
                return val
    return None


# ---------- 2. OCR ----------

def ocr_queries(img):
    """Nápisy z obálky seřazené podle velikosti písma (největší = nejspíš název)."""
    import pytesseract

    gray = cv2.cvtColor(shrink(img, 1800), cv2.COLOR_BGR2GRAY)
    lines = {}
    for variant in (gray, 255 - gray):
        variant = cv2.threshold(variant, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        d = pytesseract.image_to_data(variant, lang="ces+eng", config="--psm 11", output_type=pytesseract.Output.DICT)
        rows = {}
        for i, word in enumerate(d["text"]):
            word = word.strip()
            if not word or float(d["conf"][i]) < 55:
                continue
            word = re.sub(r"[^\w'&-]", "", word)
            if len(word) < 2 or word.isdigit() and len(word) < 3:
                continue
            key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
            rows.setdefault(key, []).append((d["left"][i], word, d["height"][i]))
        for words in rows.values():
            words.sort()
            text = " ".join(w for _, w, _ in words)
            height = max(h for _, _, h in words)
            if sum(len(w) for _, w, _ in words if w.lower() not in STOPWORDS) >= 3:
                lines[text] = max(height, lines.get(text, 0))
    ordered = sorted(lines, key=lambda t: -lines[t])
    log("OCR:", [(t, lines[t]) for t in ordered[:8]])
    queries = []
    for t in ordered[:5]:
        queries.append(t)
        words = [w for w in t.split() if w.lower() not in STOPWORDS and len(w) >= 3]
        if len(words) > 2:  # u dlouhého řádku zkusit i jen nejdelší slova
            queries.append(" ".join(sorted(words, key=len, reverse=True)[:2]))
    if len(ordered) >= 2:  # název + autor bývají dva největší nápisy
        queries.append(f"{ordered[0]} {ordered[1]}")
    return list(dict.fromkeys(q for q in queries if len(q) >= 3 and not re.fullmatch(r"[\d\s-]+", q)))


class ComicsDB:
    def __init__(self):
        import http.cookiejar
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.opener.addheaders = [("User-Agent", UA)]
        self.form = None

    def search(self, query):
        """Odkazy na komiksy z fulltextového hledání ComicsDB (stejný formulář jako hledání podle ISBN)."""
        if self.form is None:
            home = self.opener.open("https://comicsdb.cz/", timeout=30).read().decode("utf-8", "replace")
            form = re.search(r'(?is)<form[^>]+name="fullsearch".*?</form>', home)
            form = form.group(0) if form else ""
            action = re.search(r'action="([^"]*)"', form)
            csrf = re.search(r'name="csrf"\s+value="([^"]+)"', form)
            self.form = (urllib.parse.urljoin("https://comicsdb.cz/", action.group(1) if action else "/vyhledavani/"),
                         csrf.group(1) if csrf else "")
        url, csrf = self.form
        data = urllib.parse.urlencode({"csrf": csrf, "fullsearch": query}).encode()
        res = self.opener.open(urllib.request.Request(url, data=data), timeout=30).read().decode("utf-8", "replace")
        links = re.findall(r'href="((?:https://comicsdb\.cz)?/comics/\d+/[^"#?/]+)/?"', res)
        return [urllib.parse.urljoin("https://comicsdb.cz/", l) for l in dict.fromkeys(links)]


def cover_url(raw):
    m = re.search(r"(?:https://comicsdb\.cz)?/pics/\d+/b_[^\"'\s>]+", raw)
    if not m:
        return None
    return m.group(0) if m.group(0).startswith("http") else "https://comicsdb.cz" + m.group(0)


def page_title(raw):
    m = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]+)"', raw) or re.search(r"(?is)<h1[^>]*>(.*?)</h1>", raw)
    return re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip() if m else None


# ---------- 3. porovnání obálek ----------

class Matcher:
    def __init__(self, photo):
        self.orb = cv2.ORB_create(nfeatures=2000)
        self.bf = cv2.BFMatcher(cv2.NORM_HAMMING)
        self.kp, self.des = self._features(photo, 1000)

    def _features(self, img, side):
        gray = cv2.cvtColor(shrink(img, side), cv2.COLOR_BGR2GRAY)
        gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
        return self.orb.detectAndCompute(gray, None)

    def score(self, cover):
        """Počet bodů obálky, které po perspektivní transformaci sedí na fotku."""
        kp, des = self._features(cover, 700)
        if des is None or self.des is None or len(kp) < 10:
            return 0
        pairs = self.bf.knnMatch(des, self.des, k=2)
        good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
        if len(good) < 8:
            return len(good) // 2
        src = np.float32([kp[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
        dst = np.float32([self.kp[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
        _, mask = cv2.findHomography(src, dst, cv2.RANSAC, 8.0)
        return int(mask.sum()) if mask is not None else 0


def identify(img, find_by_isbn):
    """Vrátí (url, popis) při jisté shodě, jinak (None, popis s kandidáty)."""
    isbn = barcode_isbn(img)
    if isbn:
        log("čárový kód", isbn)
        url = find_by_isbn(isbn)
        if url:
            return url, f"podle čárového kódu (ISBN {isbn})"

    try:
        queries = ocr_queries(img)
    except Exception as e:
        return None, f"text na obálce nejde přečíst ({e})"
    if not queries:
        return None, "na obálce jsem nepřečetl žádný text"

    db = ComicsDB()
    links = []
    for q in queries:
        try:
            found = db.search(q)
        except Exception as e:
            log("hledání selhalo", q, e)
            continue
        log(f"hledání „{q}“: {len(found)}")
        links += [l for l in found[:15] if l not in links]
        time.sleep(0.5)
        if len(links) >= MAX_CANDIDATES:
            break
    if not links:
        return None, "na ComicsDB jsem podle textu z obálky („" + "“, „".join(queries[:3]) + "“) nic nenašel"

    matcher = Matcher(img)
    scored = []
    for link in links[:MAX_CANDIDATES]:
        try:
            raw = page_text(link)
            c = cover_url(raw)
            s = matcher.score(load_image(download(c))) if c else 0
        except Exception as e:
            log("kandidát selhal", link, e)
            continue
        scored.append((s, link, page_title(raw) or link))
        log(s, link)
        time.sleep(0.5)
    scored.sort(reverse=True)
    if scored and scored[0][0] >= MIN_INLIERS and (len(scored) == 1 or scored[0][0] >= 1.5 * scored[1][0]):
        return scored[0][1], f"podle obálky (shoda {scored[0][0]} bodů)"
    tips = "; ".join(f"[{t}]({l})" for s, l, t in scored[:3])
    return None, f"obálku jsem jednoznačně nepoznal. Nejpodobnější: {tips}" if tips else "obálku jsem nepoznal"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("foto")
    ap.add_argument("--debug", action="store_true")
    ap.add_argument("--jen-ocr", action="store_true", help="jen vypsat čárový kód a dotazy z OCR, nic nehledat")
    a = ap.parse_args()
    DEBUG = a.debug or a.jen_ocr
    image = load_image(Path(a.foto).read_bytes())
    if a.jen_ocr:
        print("čárový kód:", barcode_isbn(image))
        print("dotazy:", ocr_queries(image))
    else:
        from add_comic import find_comicsdb_by_isbn
        print(identify(image, find_comicsdb_by_isbn))
