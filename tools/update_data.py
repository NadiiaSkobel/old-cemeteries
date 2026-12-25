# -*- coding: utf-8 -*-
"""
Оновлення даних порталу «Старі цвинтарі» з iNaturalist та GBIF.
Запуск (PyCharm або термінал):   python tools/update_data.py
Потрібен Python 3.8+; для мініатюр:  pip install pillow

Що робить: полігони місця -> спостереження проєкту -> родини й назви таксонів
-> GBIF у межах цвинтарів (без дублів iNaturalist) -> зведення назв видів
-> прив'язка кожного запису до найближчого цвинтаря -> data/data.js і data/thumbs.jpg
"""
import csv, io, json, math, re, time, urllib.parse, urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path

# ---------- Налаштування ----------
PROJECT = "old-cemeteries-of-the-right-bank-of-dnipro-grass-steppe-distirct"
PLACE_ID = 208418          # місце iNaturalist «Old cemeteries of southern Ukraine»
UKRAINE_ID = 8860          # для українських назв і статусу «чужорідний»
MAX_DIST_M = 200           # точки далі за це від контуру вважаємо чужими
GBIF = "https://api.gbif.org/v1/"
GBIF_INAT = "50c9509d-22c7-4a22-a47d-8c48425ef4a7"    # iNaturalist усередині GBIF: пропускаємо, бо беремо напряму
FLORA = {"de0b1cd2-142e-4a22-961f-a2edc36a2ed9", "4f5a8595-6bda-4a3b-9d07-c0cdc38ffdef", "c6ebbe9e-d151-475d-be35-d645d2ddb540"}  # набори про цвинтарі
DNA = {"341e5878-1075-40ac-bc52-b0fd7f693cb7", "c03d4cf1-b067-44d2-a5bc-5f147d804188"}    # ДНК ґрунтових грибів
MAX_UNC_M = 100            # для решти наборів GBIF: гірша точність не береться
# Помилки довготи в наборі bfuu93 (Шестірня): 18.29 і 3.29 замість 33.29
FIX_LON = {"OCUA11x": 33.290879, "OCUA11NW": 33.290757}
# Виправлення назв і синоніми, яких iNaturalist не розпізнає сам: назва GBIF -> назва iNaturalist
SYN = {"Salvia revoluta": "Salvia revelata", "Koeleria pyramidata": "Koeleria macrantha", "Sinapis arvensis": "Mutarda arvensis", "Centaurea adpressa": "Centaurea scabiosa adpressa", "Ficaria calthifolia": "Ficaria verna calthifolia"}
TOOLS = Path(__file__).resolve().parent
DATA = TOOLS.parent / "data"
API = "https://api.inaturalist.org/v1/"
UA = {"User-Agent": "old-cemeteries-portal/1.0 (iNaturalist: nadiiaskobel)"}


def get(url, raw=False):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                b = r.read()
            return b if raw else json.loads(b)
        except Exception as e:
            err = e
            time.sleep(3 * (attempt + 1))
    raise err


# ---------- 1. Полігони ----------
def polygons():
    """Точні контури: покладіть KML місця як tools/cemeteries.kml.
    Без нього беремо контури з API (спрощені до 4-5 вершин)."""
    kml = TOOLS / "cemeteries.kml"
    if kml.exists():
        txt = kml.read_text(encoding="utf-8")
        out = []
        for ob in re.findall(r"<outerBoundaryIs>.*?<coordinates>(.*?)</coordinates>", txt, re.S):
            out.append([[float(v) for v in p.split(",")[:2]] for p in ob.split()])
        print("Контури з KML:", len(out))
        return out
    g = get(API + f"places/{PLACE_ID}")["results"][0]["geometry_geojson"]
    polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    print("Контури з API:", len(polys))
    return [p[0] for p in polys]


def to_m(lon, lat, lat0=46.7):
    return lon * 111320 * math.cos(math.radians(lat0)), lat * 111200


def dist_to_ring(lon, lat, ring):
    """Відстань у метрах до контуру; 0, якщо точка всередині."""
    x, y = to_m(lon, lat)
    pts = [to_m(*p) for p in ring]
    inside, best = False, 1e12
    for (a, b), (c, d) in zip(pts, pts[1:] + pts[:1]):
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
            inside = not inside
        L = (c - a) ** 2 + (d - b) ** 2
        t = 0 if L == 0 else max(0, min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / L))
        best = min(best, math.hypot(x - a - t * (c - a), y - b - t * (d - b)))
    return 0 if inside else best


def area_ha(ring):
    pts = [to_m(*p) for p in ring]
    return abs(sum(a * d - c * b for (a, b), (c, d) in zip(pts, pts[1:] + pts[:1]))) / 2e4


def centre(ring):
    r = ring[:-1] if ring[0] == ring[-1] else ring
    return sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)


# ---------- 2. Спостереження ----------
def observations():
    out, last = [], 0
    while True:
        d = get(API + f"observations?project_id={PROJECT}&per_page=200&order_by=id&order=asc&id_above={last}")
        if not d["results"]:
            return out
        out += d["results"]
        last = out[-1]["id"]
        print("  спостережень:", len(out))
        time.sleep(1.1)          # ліміт iNaturalist: ~60 запитів на хвилину


def taxa(ids):
    out = {}
    ids = sorted(ids)
    for i in range(0, len(ids), 30):
        u = API + "taxa/" + ",".join(map(str, ids[i:i + 30])) + f"?locale=uk&preferred_place_id={UKRAINE_ID}"
        for t in get(u)["results"]:
            out[t["id"]] = t
        time.sleep(1.1)
    return out


def gbif(cem):
    """Усі записи GBIF у прямокутниках навколо цвинтарів, крім iNaturalist."""
    out = {}

    def pages(q):
        off = 0
        while True:
            d = get(GBIF + "occurrence/search?limit=300&offset=%d&%s" % (off, q))
            for o in d["results"]:
                if o["datasetKey"] != GBIF_INAT and o.get("occurrenceStatus") != "ABSENT":
                    out[o["key"]] = o
            off += 300
            if d["endOfRecords"]:
                return

    for c in cem:
        xs, ys = [p[0] for p in c["ring"]], [p[1] for p in c["ring"]]
        a, b, d, e = min(xs) - .0033, min(ys) - .0023, max(xs) + .0033, max(ys) + .0023
        w = f"POLYGON(({a:.5f} {b:.5f},{d:.5f} {b:.5f},{d:.5f} {e:.5f},{a:.5f} {e:.5f},{a:.5f} {b:.5f}))"
        pages("geometry=" + urllib.parse.quote(w))
    for ev, lon in FIX_LON.items():
        pages("datasetKey=c6ebbe9e-d151-475d-be35-d645d2ddb540&eventId=" + ev)
    for o in out.values():
        if o["datasetKey"] in FLORA and o.get("eventID") in FIX_LON:
            o["decimalLongitude"] = FIX_LON[o["eventID"]]
    print("GBIF, записів навколо цвинтарів:", len(out))
    return list(out.values())


def inat_names(names):
    """Назва GBIF -> таксон iNaturalist (з урахуванням синонімів). Результат кешується."""
    f = TOOLS / "names_cache.json"
    cache = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    todo = [n for n in names if n not in cache]
    print("Нових назв для звірки з iNaturalist:", len(todo))
    for n in todo:
        r = get(API + "taxa?per_page=10&is_active=true&q=" + urllib.parse.quote(SYN.get(n, n)))["results"]
        hit = [t["id"] for t in r if t["rank"] in ("species", "hybrid", "subspecies", "variety") and SYN.get(n, n) in (t["name"], t.get("matched_term"), t["name"].replace("× ", ""))]
        cache[n] = hit[0] if hit else 0
        time.sleep(.8)
    f.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    return cache


GROUPS = {"Plantae": "Рослини", "Fungi": "Гриби й лишайники"}


def main():
    DATA.mkdir(exist_ok=True)
    rings = polygons()
    names = list(csv.DictReader(open(TOOLS / "cemeteries.csv", encoding="utf-8-sig")))
    redbook = {l.strip() for l in open(TOOLS / "redbook.txt", encoding="utf-8") if l.strip() and l[0] != "#"}

    status = list(csv.DictReader(open(TOOLS / "species_status.csv", encoding="utf-8-sig")))
    split = {x["name"] for x in status if x["split"] == "1"}      # назви, які GBIF зливає з видом іншого статусу
    info = {x["id"]: x for x in csv.DictReader(open(TOOLS / "cemeteries_info.csv", encoding="utf-8-sig"))}

    # виправлені контури (OpenStreetMap); якщо є cemeteries.kml, він головний
    fix, fx = {}, TOOLS / "cemeteries_osm.geojson"
    if fx.exists() and not (TOOLS / "cemeteries.kml").exists():
        fix = {f["properties"]["id"]: f["geometry"]["coordinates"][0] for f in json.loads(fx.read_text(encoding="utf-8"))["features"]}

    cem = []
    for r in rings:
        lon, lat = centre(r)
        n = min(names, key=lambda k: math.hypot(*[a - b for a, b in zip(to_m(lon, lat), to_m(float(k["lon"]), float(k["lat"])))]))
        near = math.hypot(*[a - b for a, b in zip(to_m(lon, lat), to_m(float(n["lon"]), float(n["lat"])))]) < 400
        if near and n["id"] in fix:
            r = fix[n["id"]]
            lon, lat = (min(p[0] for p in r) + max(p[0] for p in r)) / 2, (min(p[1] for p in r) + max(p[1] for p in r)) / 2
        cem.append(dict(id=n["id"] if near else f"N{len(cem) + 1}", name=n["name"] if near else "Без назви",
                        oblast=n["oblast"] if near else "", ha=round(area_ha(r), 2),
                        lon=round(lon, 5), lat=round(lat, 5), ring=[[round(x, 6), round(y, 6)] for x, y in r],
                        i={k: v for k, v in info.get(n["id"], {}).items() if near and v != "" and k not in ("id", "name", "species", "protected")}))

    obs = observations()
    tx = taxa({o["taxon"]["id"] for o in obs if o.get("taxon")})

    T, tidx, users, uidx = [], {}, [], {}
    sp_names = {}

    def taxon(o):
        t = tx.get((o.get("taxon") or {}).get("id"))
        if not t:
            return -1
        if t["id"] in tidx:
            return tidx[t["id"]]
        fam = next((a["name"] for a in t.get("ancestors") or [] if a["rank"] == "family"), t["name"] if t["rank"] == "family" else "")
        # вид, до якого належить таксон (підвиди зводимо до виду)
        sp = t["name"] if t["rank"] in ("species", "hybrid") else next((a["name"] for a in t.get("ancestors") or [] if a["rank"] == "species"), "")
        ic = t.get("iconic_taxon_name") or ""
        em = t.get("establishment_means") or {}
        tidx[t["id"]] = len(T)
        T.append(dict(id=t["id"], n=t["name"], uk=t.get("preferred_common_name") or "", r=t["rank"], f=fam, sp=sp,
                      g=GROUPS.get(ic, "Тварини"), rb=int(t["name"] in redbook or sp in redbook),
                      al=int(em.get("establishment_means") == "introduced"), th=-1, tc=""))
        return tidx[t["id"]]

    rows, skipped, thumbs = [], 0, {}
    for o in obs:
        if not o.get("geojson"):
            skipped += 1
            continue
        lon, lat = o["geojson"]["coordinates"]
        d = [dist_to_ring(lon, lat, c["ring"]) for c in cem]
        c = d.index(min(d))
        if d[c] > MAX_DIST_M:
            skipped += 1
            continue
        u = o["user"]["login"]
        if u not in uidx:
            uidx[u] = len(users)
            users.append([u, o["user"].get("name") or u])
        ti = taxon(o)
        ph = (o.get("photos") or [None])[0]
        pic, lic = "", ""
        if ph and ph.get("license_code") and "inaturalist-open-data" in ph["url"]:
            m = re.search(r"photos/(\d+)/\w+\.(\w+)", ph["url"])
            pic, lic = m.group(1) + "." + m.group(2), ph["license_code"]
            q = (o["quality_grade"] == "research", o.get("faves_count") or 0)
            if ti >= 0 and (ti not in thumbs or q > thumbs[ti][0]):
                thumbs[ti] = (q, pic, users[uidx[u]][1] + ", " + lic.upper().replace("CC-", "CC "))
        rows.append([o["id"], ti, round(lat, 5), round(lon, 5), o.get("observed_on") or "", uidx[u], c,
                     {"research": 0, "needs_id": 1}.get(o["quality_grade"], 2), int(bool(o.get("captive"))),
                     o.get("license_code") or "", pic, lic, o.get("positional_accuracy") or 0, 0, 0, ""])

    # ---------- GBIF ----------
    keep = []
    for o in gbif(cem):
        lon, lat = o["decimalLongitude"], o["decimalLatitude"]
        d = [dist_to_ring(lon, lat, c["ring"]) for c in cem]
        c, k = d.index(min(d)), o["datasetKey"]
        unc = o.get("coordinateUncertaintyInMeters") or 0
        named = re.search(r"cemeter|цвинтар|кладовищ", o.get("locality") or "", re.I)
        if d[c] <= 250 if k in FLORA else d[c] <= 50 and (named or 0 < unc <= MAX_UNC_M or not unc and (o.get("year") or 0) >= 2000):
            keep.append((o, c))
    ids = inat_names(sorted({o["species"] for o, _ in keep if o.get("species") and o["datasetKey"] not in DNA}))
    more = {i for i in ids.values() if i} - set(tx)
    tx.update(taxa(more))
    sets, sidx, seen, ntax = [], {}, set(), {}
    for o, c in keep:
        k = o["datasetKey"]
        if k not in sidx:
            m = get(GBIF + "dataset/" + k)
            sidx[k] = len(sets) + 1
            sets.append(dict(t=m["title"].strip(), doi=m.get("doi") or "", cite=re.sub(r"\s*accessed via.*", "", m["citation"]["text"]),
                             k="flora" if k in FLORA else "dna" if k in DNA else "oth", n=0,
                             lic=re.sub(r".*/licenses/([\w-]+)/([\d.]+).*", r"CC-\1", m.get("license") or "").upper()))
        sp = o.get("species") or ""
        own = o.get("canonicalName") or re.sub(r"\s+[(A-Z].*", "", o.get("scientificName") or "") or "Не визначено"
        if own in split:
            sp = own
        dup = (k, o.get("eventID"), lat := o["decimalLatitude"], o.get("eventDate"), sp or own)
        if k in DNA and dup in seen:        # різні OTU того самого таксона в пробі рахуємо один раз
            continue
        seen.add(dup)
        t = tx.get(ids.get(sp)) if k not in DNA and own not in split else None
        if t:
            ti = taxon(dict(taxon=dict(id=t["id"])))
            if sp in redbook:
                T[ti]["rb"] = 1
        else:
            ti = ntax.get(sp or own)
            if ti is None:
                ti = ntax[sp or own] = next((i for i, x in enumerate(T) if x["n"] == (sp or own)), len(T))
                if ti == len(T):
                    T.append(dict(id=0, n=sp or own, uk="", r="species" if sp else (o.get("taxonRank") or "").lower(), f=o.get("family") or "", sp=sp,
                                  g=GROUPS.get(o.get("kingdom"), "Тварини" if o.get("kingdom") == "Animalia" else "Інші"), rb=int(sp in redbook), al=0, th=-1, tc=""))
        who = (o.get("recordedBy") or "").replace("|", ", ")
        if who not in uidx:
            uidx[who] = len(users)
            users.append(["", who])
        day = "/".join(x[:10] for x in (o.get("eventDate") or "").split("/"))
        sets[sidx[k] - 1]["n"] += 1
        q = o.get("organismQuantity") if "scale" in (o.get("organismQuantityType") or "") else None
        rows.append([o["key"], ti, round(lat, 5), round(o["decimalLongitude"], 5), day, uidx[who], c, 3, 0,
                     re.sub(r".*/(?:licenses|publicdomain)/([\w-]+)/.*", r"cc-\1", o.get("license") or ""), "", "",
                     int(o.get("coordinateUncertaintyInMeters") or 0), sidx[k], f"{q:g}" if q else "", o.get("eventID") or ""])
    for ti, x in enumerate(T):              # фото виду з iNaturalist, якщо на цвинтарях його не сфотографовано
        ph = (tx.get(x["id"]) or {}).get("default_photo") or {}
        m = re.search(r"inaturalist-open-data.*photos/(\d+)/\w+\.(\w+)", ph.get("square_url") or "")
        if ti not in thumbs and m and ph.get("license_code"):
            thumbs[ti] = (0, m.group(1) + "." + m.group(2), (ph.get("attribution_name") or "iNaturalist") + ", " + ph["license_code"].upper().replace("CC-", "CC "))

    # ---------- Статуси видів із tools/species_status.csv ----------
    by = defaultdict(list)
    for x in status:
        for y in [x["name"]] if x["split"] == "1" else x["portal"].split("|"):
            by[y].append(x)
    for x in T:
        v = by.get(x["sp"], [])
        any1 = lambda k: int(any(y[k] == "1" for y in v))
        x["rb"] = int(x["rb"] or any1("rb"))
        x["be"] = any1("bern")
        x["rg"] = "".join(c for c, k in zip("ДХМО", ("dnipro", "kherson", "mykolaiv", "odesa")) if any1(k))
        x["iv"] = max([int(y["inv"]) for y in v] or [0], key=lambda n: (n > 0, -n))      # 1 важливіше за 2
        x["tr"], x["hs"] = any1("tr"), any1("hs")
        if v:
            x["al"] = any1("alien")
            x["ar"] = v[0]["arrival"]
            x["sy"] = ", ".join(y["name"] for y in v if y["name"] != x["sp"])
            if x["r"] == "species":
                x["uk"] = v[0]["uk"] or x["uk"]

    # ---------- 3. Мініатюри в одному файлі (спрайт 24 колонки x 75 px) ----------
    try:
        from PIL import Image
        order = sorted(thumbs)
        sheet = Image.new("RGB", (24 * 75, 75 * math.ceil(len(order) / 24)), "#d9d4c7")
        for k, ti in enumerate(order):
            _, pic, credit = thumbs[ti]
            pid, ext = pic.split(".")
            try:
                im = Image.open(io.BytesIO(get(f"https://inaturalist-open-data.s3.amazonaws.com/photos/{pid}/square.{ext}", raw=True)))
                sheet.paste(im.convert("RGB").resize((75, 75)), (k % 24 * 75, k // 24 * 75))
                T[ti]["th"], T[ti]["tc"] = k, credit
            except Exception as e:
                print("  без мініатюри:", T[ti]["n"], e)
        sheet.save(DATA / "thumbs.jpg", quality=80)
    except ImportError:
        print("Pillow не встановлено: портал працюватиме без мініатюр")

    meta = dict(updated=date.today().isoformat(), project=PROJECT, place=PLACE_ID, total=len(obs), skipped=skipped)
    line = lambda a: "[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in a) + "\n]"
    (DATA / "data.js").write_text(
        "window.PORTAL={\nmeta:" + json.dumps(meta) + ",\nsets:" + line(sets) + ",\nusers:" + line(users) + ",\ncem:" + line(cem) + ",\ntaxa:" + line(T) +
        ",\n// id, таксон, lat, lon, дата, автор, цвинтар, якість, культ., ліцензія, фото, ліцензія фото, точність (м), джерело (0 = iNaturalist, далі sets), рясність, подія\nobs:" + line(rows) + "\n};\n",
        encoding="utf-8")
    sp = {T[r[1]]["sp"] for r in rows if r[1] >= 0 and not (r[13] and sets[r[13] - 1]["k"] == "dna")} - {""}
    for x in sets:
        print("  ", x["n"], x["k"], x["t"][:90])
    idx = TOOLS.parent / "index.html"       # новий номер версії, щоб браузери не показували старі дані
    idx.write_text(re.sub(r"\?v=\d+", "?v=" + time.strftime("%Y%m%d%H%M"), idx.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"Готово: {len(rows)} спостережень, {len(sp)} видів без ДНК-даних, {len(cem)} цвинтарів, пропущено {skipped}")


if __name__ == "__main__":
    main()
