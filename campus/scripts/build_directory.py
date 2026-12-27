#!/usr/bin/env python3
"""Hard-code the campus directory and the Nigeria map into the repo.

Reads  campus/scripts/campuses.csv and the bundled Natural Earth states.
Writes campus/public/data/campuses.json and campus/public/data/nigeria.json.
A campus outside Nigeria, or a duplicate, stops the build.
"""
import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "public" / "data"
NE = HERE.parents[1] / "src/data/local_data/natural_earth/states_provinces.json"

HEX = 1.45  # hex radius, tens of km
# Natural Earth spelling -> the state's own.
RENAME = {"Nassarawa": "Nasarawa", "Federal Capital Territory": "FCT Abuja"}


def rings(feature):
    """Natural Earth pack: millidegree deltas -> [[lon, lat], ...] outer rings."""
    for polygon in feature["polygons"]:
        x = y = 0
        ring = []
        flat = polygon[0]
        for i in range(0, len(flat), 2):
            x += flat[i]
            y += flat[i + 1]
            ring.append((x / 1000, y / 1000))
        yield ring


def inside(lon, lat, ring):
    hit = False
    j = len(ring) - 1
    for i, (xi, yi) in enumerate(ring):
        xj, yj = ring[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit


def project(lon, lat):
    """Kilometres / 10 east and north of 8 E, 9.1 N."""
    return (lon - 8) * 10.99, (lat - 9.1) * 11.057


def hexes(states, elevation):
    """Nigeria on a pointy-top hex grid: [column, row, state index, metres]."""
    out = []
    for row in range(-40, 41):
        for column in range(-40, 41):
            x = HEX * 3 ** 0.5 * (column + (row & 1) / 2)
            y = HEX * 1.5 * row
            lon, lat = x / 10.99 + 8, y / 11.057 + 9.1
            if not (2.4 < lon < 15 and 4 < lat < 14.1):
                continue
            state = next((i for i, (_, rs) in enumerate(states)
                          if any(inside(lon, lat, r) for r in rs)), None)
            if state is not None:
                out.append([column, row, state, elevation(lon, lat)])
    return out


def terrain():
    """Mean elevation from the open Terrarium tiles; zero where offline."""
    try:
        import io
        import math
        import urllib.request
        from PIL import Image
        tiles = {}

        def at(lon, lat):
            n = 2 ** 7
            tx = (lon + 180) / 360 * n
            ty = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
            key = int(tx), int(ty)
            if key not in tiles:
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/{key[0]}/{key[1]}.png"
                with urllib.request.urlopen(url, timeout=30) as response:
                    tiles[key] = Image.open(io.BytesIO(response.read())).convert("RGB")
            r, g, b = tiles[key].getpixel((int(tx % 1 * 256), int(ty % 1 * 256)))
            return max(0, round(r * 256 + g + b / 256 - 32768))

        at(8, 9)
        return at
    except Exception as error:
        print(f"no elevation: {error}")
        return None


def main():
    features = json.loads(NE.read_text())["features"]
    states = [(RENAME.get(f["name"], f["name"]), list(rings(f))) for f in features if f.get("iso2") == "NG"]
    if len(states) != 37:
        sys.exit(f"expected 36 states and the FCT, found {len(states)}")

    campuses, seen = [], set()
    with open(HERE / "campuses.csv", newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="|"):
            lon, lat = float(row["lon"]), float(row["lat"])
            state = row["state"] or next((n for n, rs in states if any(inside(lon, lat, r) for r in rs)), None)
            if state is None:
                sys.exit(f"{row['name']}: {lon}, {lat} is outside Nigeria")
            if row["qid"] in seen:
                sys.exit(f"duplicate {row['qid']}")
            seen.add(row["qid"])
            campuses.append([row["qid"], row["name"], row["short"], row["owner"],
                             state, lon, lat, 1 if row["approx"] else 0])
    campuses.sort(key=lambda c: c[1])

    OUT.mkdir(parents=True, exist_ok=True)
    fields = ["id", "name", "short", "owner", "state", "lon", "lat", "approx"]
    write(OUT / "campuses.json", {"fields": fields, "rows": campuses})
    at = terrain()
    old = OUT / "nigeria.json"
    if at is None and old.exists() and any(h[3] for h in json.loads(old.read_text()).get("hexes", [])):
        print("kept nigeria.json, which has elevation")
    else:
        rivers = json.loads((HERE / "rivers.json").read_text())
        write(old, {"size": HEX, "states": [n for n, _ in states],
                    "hexes": hexes(states, at or (lambda lon, lat: 0)), "rivers": rivers})
    if "--list" in sys.argv:
        for c in campuses:
            print(c[4], "|", c[1])


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
