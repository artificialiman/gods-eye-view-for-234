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


def simplify(points, tolerance):
    """Douglas-Peucker on an open line."""
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    dx, dy = bx - ax, by - ay
    length = (dx * dx + dy * dy) ** 0.5
    far, index = 0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        d = (abs(dy * (px - ax) - dx * (py - ay)) / length if length
             else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5)
        if d > far:
            far, index = d, i
    if far <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[: index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def simplify_ring(ring, tolerance):
    middle = len(ring) // 2
    return simplify(ring[: middle + 1], tolerance)[:-1] + simplify(ring[middle:], tolerance)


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
    write(OUT / "nigeria.json", {"states": [
        [name, [[[round(x, 3), round(y, 3)] for x, y in simplify_ring(r, 0.02)] for r in rs if len(r) > 12]]
        for name, rs in states]})
    if "--list" in sys.argv:
        for c in campuses:
            print(c[4], "|", c[1])


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
