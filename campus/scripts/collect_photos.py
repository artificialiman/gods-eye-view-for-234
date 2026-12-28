#!/usr/bin/env python3
"""Hard-code real, openly licensed photos of each campus into the repo.

Source: Wikimedia Commons, by the campus's own category and main picture, then
by photos taken within 700 m of its centre. Only CC0, public domain, CC BY and
CC BY-SA files are kept, each with its author, licence and page.

    pip install pillow
    python3 campus/scripts/collect_photos.py            every campus
    python3 campus/scripts/collect_photos.py Q1169487   only these

Writes campus/public/data/media/<id>-<n>.jpg and photos.json. Look at new photos
after a run: photo_choices.json lists files to skip and those that show the main gate.
"""
import datetime
import html
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = DATA / "media"
EACH = 4
CHOICES = json.loads((Path(__file__).resolve().parent / "photo_choices.json").read_text(encoding="utf-8"))
WIDTH = 720
AGENT = {"User-Agent": "OpenPhotoCollector/1.0 (weekly static build; python-urllib)"}
FREE = re.compile(r"^(cc0|public domain|pd\b|cc by(-sa)? \d)", re.I)
NOT_A_VIEW = re.compile(r"logo|crest|seal|coat of arms|\bmap\b|portrait|signature|certificate|poster|flyer|"
                        r"screenshot|prof(essor)?\b|\bdr\b|\bvc\b|chancellor|edit-?a-?thon|workshop|wiki|meeting|training", re.I)


def ask(host, **query):
    url = f"https://{host}/w/api.php?" + urllib.parse.urlencode({"format": "json", "formatversion": 2, "maxlag": 5, **query})
    return json.loads(read(url))


def read(url):
    for wait in (3, 10, 30, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as response:
                time.sleep(0.25)
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503) or not wait:
                raise
            time.sleep(max(wait, int(error.headers.get("Retry-After") or 0)))
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def text(value):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", value or "")).split())


def claims(ids):
    out = {}
    for i in range(0, len(ids), 50):
        for key, entity in ask("www.wikidata.org", action="wbgetentities", ids="|".join(ids[i:i + 50]), props="claims")["entities"].items():
            def values(name):
                return [c["mainsnak"]["datavalue"]["value"] for c in entity.get("claims", {}).get(name, []) if "datavalue" in c["mainsnak"]]
            out[key] = values("P18"), values("P373")
    return out


def candidates(pictures, categories, lat, lon):
    """Titles in order of how surely they show the campus."""
    titles = [f"File:{p}" for p in pictures]
    for name in categories[:1]:
        found = ask("commons.wikimedia.org", action="query", list="categorymembers", cmtitle=f"Category:{name}",
                    cmtype="file", cmlimit=60)
        titles += [row["title"] for row in found.get("query", {}).get("categorymembers", [])]
    near = ask("commons.wikimedia.org", action="query", list="geosearch", gsnamespace=6, gsradius=700, gslimit=40,
               gscoord=f"{lat}|{lon}")
    titles += [row["title"] for row in near.get("query", {}).get("geosearch", [])]
    return [t for t in dict.fromkeys(titles) if re.search(r"\.jpe?g$", t, re.I) and not NOT_A_VIEW.search(t)]


def details(titles):
    out = {}
    for i in range(0, len(titles), 40):
        pages = ask("commons.wikimedia.org", action="query", titles="|".join(titles[i:i + 40]), prop="imageinfo",
                    iiprop="url|size|extmetadata", iiurlwidth=960).get("query", {}).get("pages", [])
        out |= {p["title"]: p["imageinfo"][0] for p in pages if p.get("imageinfo")}
    return out


def file_of(page):
    return page.split("File:")[-1]


def main():
    directory = json.loads((DATA / "campuses.json").read_text(encoding="utf-8"))
    campuses = [dict(zip(directory["fields"], row)) for row in directory["rows"]]
    wanted = set(sys.argv[1:])
    index = OUT / "photos.json"
    rows = json.loads(index.read_text(encoding="utf-8"))["rows"] if index.exists() else {}
    OUT.mkdir(parents=True, exist_ok=True)
    known = claims([c["id"] for c in campuses])
    for campus in campuses:
        key = campus["id"]
        if wanted and key not in wanted:
            continue
        titles = candidates(*known.get(key, ([], [])), campus["lat"], campus["lon"])[:60]
        about, kept, makers = details(titles), [], {}
        for title in titles:
            info = about.get(title)
            meta = info and info["extmetadata"]
            licence = text(meta.get("LicenseShortName", {}).get("value")) if meta else ""
            maker = text(meta.get("Artist", {}).get("value"))[:80] if meta else ""
            if not info or not FREE.match(licence) or not maker or info["width"] < 700 or not 0.55 < info["width"] / info["height"] < 2.6:
                continue
            # A walk by one photographer gives many near copies: two each at most.
            if file_of(info["descriptionurl"]) in CHOICES["skip"] or makers.get(maker, 0) >= 2:
                continue
            picture = ImageOps.exif_transpose(Image.open(io.BytesIO(read(info["thumburl"])))).convert("RGB")
            picture.thumbnail((WIDTH, WIDTH))
            name = f"{key}-{len(kept) + 1}.jpg"
            picture.save(OUT / name, quality=68, progressive=True)
            makers[maker] = makers.get(maker, 0) + 1
            kept.append({"file": name, "w": picture.width, "h": picture.height,
                         "title": re.sub(r"\.jpe?g$", "", title[5:], flags=re.I).replace("_", " ")[:90],
                         "by": maker, "licence": licence, "terms": meta.get("LicenseUrl", {}).get("value", ""), "page": info["descriptionurl"],
                         **({"gate": True} if file_of(info["descriptionurl"]) in CHOICES["gate"] else {})})
            if len(kept) == EACH:
                break
        for old in OUT.glob(f"{key}-*.jpg"):
            if old.name not in {row["file"] for row in kept}:
                old.unlink()
        rows.pop(key, None)
        if kept:
            rows[key] = kept
        print(f"{campus['name']}: {len(kept)}", flush=True)
    index.write_text('{"checked": "%s", "rows": {\n%s\n}}\n' % (datetime.date.today(), ",\n".join(
        f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sorted(rows.items()))), encoding="utf-8")
    print(len(rows), "campuses,", sum(map(len, rows.values())), "photos,", sum(p.stat().st_size for p in OUT.glob("*.jpg")) // 1024, "KB")


if __name__ == "__main__":
    main()
