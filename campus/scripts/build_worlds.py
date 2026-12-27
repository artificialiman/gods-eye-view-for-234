#!/usr/bin/env python3
"""Hard-code each campus's 3D world into the repo from OpenStreetMap.

One small file per campus: campus/public/data/worlds/<id>.json
Coordinates are whole decimetres east and north of the world's centre.

    python3 campus/scripts/build_worlds.py              only campuses with no file yet
    python3 campus/scripts/build_worlds.py --all        rebuild every campus
    python3 campus/scripts/build_worlds.py --batch      at most 15 missing campuses, then stop
    python3 campus/scripts/build_worlds.py Q1782980     rebuild one campus

Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json
import math
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
WORLDS = DATA / "worlds"
SERVERS = ["https://overpass-api.de/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
AGENT = "cooperate-campus-ng/0.1 (https://github.com/artificialiman/gods-eye-view-for-234)"
SEARCH_M = 3000        # how far from the listed point the campus may be mapped
RADIUS_M = (450, 900)  # smallest and largest world
MAX_BUILDINGS = 1500
ROADS = {"trunk": 9, "primary": 9, "secondary": 8, "tertiary": 7, "unclassified": 6,
         "residential": 6, "living_street": 5, "service": 4, "track": 3,
         "pedestrian": 4, "footway": 2, "path": 1.5, "steps": 2, "cycleway": 2}
STOP = {"university", "of", "the", "federal", "state", "and", "nigeria", "technology",
        "science", "college", "education", "agriculture"}


def overpass(query):
    body = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(6):
        request = urllib.request.Request(SERVERS[attempt % len(SERVERS)], body, {"User-Agent": AGENT})
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                result = json.load(response)
            if "error" in str(result.get("remark", "")):
                raise ValueError(result["remark"])
            return result["elements"]
        except (urllib.error.URLError, TimeoutError, ValueError, ConnectionError) as error:
            print(f"  retry {attempt + 1}: {error}", flush=True)
            time.sleep(10 * (attempt + 1))
    raise RuntimeError("Overpass did not answer")


def words(text):
    return {w for w in re.findall(r"[a-z]+", text.lower()) if w not in STOP and len(w) > 2}


def outlines(element):
    if element["type"] == "way" and element.get("geometry"):
        return [element["geometry"]]
    return [m["geometry"] for m in element.get("members", [])
            if m.get("role") != "inner" and m.get("geometry")]


def find_campus(campus):
    """The campus's own mapped outline: by Wikidata id, else by its name."""
    lat, lon = campus["lat"], campus["lon"]
    found = overpass(f'[out:json][timeout:60];nwr(around:{SEARCH_M},{lat},{lon})'
                     '["amenity"~"^(university|college)$"];out tags geom 200;')
    best, score = None, 0
    want = words(campus["name"])
    for element in found:
        tags, bounds = element.get("tags", {}), element.get("bounds")
        if not bounds:
            continue
        name = " ".join(tags.get(k, "") for k in ("name", "alt_name", "official_name", "short_name"))
        same = tags.get("wikidata") == campus["id"]
        abbreviation = campus["short"] and campus["short"].lower() in name.lower().split()
        overlap = len(want & words(name)) / len(want) if want else 0
        if not (same or abbreviation or overlap >= 0.6):
            continue
        height = (bounds["maxlat"] - bounds["minlat"]) * 111320
        width = (bounds["maxlon"] - bounds["minlon"]) * 111320 * math.cos(math.radians(lat))
        points = (10 if same else 0) + overlap * 5 + min(math.sqrt(width * height) / 400, 5)
        if points > score:
            best, score = element, points
    return best


def metres(tags):
    text = re.match(r"\d+(\.\d+)?", tags.get("height", ""))
    if text:
        return max(2.5, min(float(text[0]), 90))
    levels = re.match(r"\d+", tags.get("building:levels", ""))
    return max(1, min(int(levels[0]), 28)) * 3.3 if levels else None


def build(campus):
    outline = find_campus(campus)
    lat0, lon0, radius = campus["lat"], campus["lon"], RADIUS_M[0]
    if outline:
        b = outline["bounds"]
        lat0, lon0 = (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2
        half = max((b["maxlat"] - b["minlat"]), (b["maxlon"] - b["minlon"])) * 111320 / 2
        radius = max(RADIUS_M[0], min(half, RADIUS_M[1]))
    k = math.cos(math.radians(lat0)) * 111320

    # A large campus is mostly bush: centre its world on where the buildings are.
    if outline and half > RADIUS_M[1]:
        b = outline["bounds"]
        box = f'{b["minlat"]},{b["minlon"]},{b["maxlat"]},{b["maxlon"]}'
        centres = [(c["center"]["lat"], c["center"]["lon"]) for c in overpass(
            f'[out:json][timeout:90];way["building"]({box});out center 6000;') if c.get("center")]
        if centres:
            def near(point):
                return sum(math.hypot((q[0] - point[0]) * 111320, (q[1] - point[1]) * k) < 600 for q in centres)
            lat0, lon0 = max(centres[:: max(1, len(centres) // 250)], key=near)
            k = math.cos(math.radians(lat0)) * 111320

    def line(geometry):
        out = []
        for p in geometry:
            point = [round((p["lon"] - lon0) * k * 10), round((p["lat"] - lat0) * 1113200)]
            if out[-2:] != point:
                out += point
        return out

    def reach(flat):
        return min(math.hypot(flat[i], flat[i + 1]) for i in range(0, len(flat), 2))

    around = f"(around:{int(radius)},{lat0},{lon0})"
    elements = overpass(
        "[out:json][timeout:120];("
        f'way["building"]{around};relation["building"]{around};way["highway"]{around};'
        f'way["natural"~"^(water|wood|scrub|grassland)$"]{around};way["landuse"~"^(grass|forest|recreation_ground)$"]{around};'
        f'way["leisure"~"^(pitch|park|garden|stadium|track|swimming_pool)$"]{around};way["waterway"="river"]{around};'
        f'node["natural"="tree"]{around};node["amenity"]["name"]{around};node["shop"]["name"]{around};'
        ");out tags geom;")

    world = {"id": campus["id"], "lat": round(lat0, 6), "lon": round(lon0, 6), "radius": int(radius),
             "mapped": bool(outline), "built": time.strftime("%Y-%m-%d"),
             "buildings": [], "roads": [], "areas": [], "trees": [], "places": []}
    for element in elements:
        tags = element.get("tags", {})
        if element["type"] == "node":
            point = line([element])
            if tags.get("natural") == "tree":
                world["trees"] += point
            else:
                world["places"].append([tags["name"][:60], tags.get("amenity") or "shop", *point])
        elif "building" in tags:
            for geometry in outlines(element):
                flat = line(geometry)
                if flat[:2] == flat[-2:]:
                    flat = flat[:-2]
                if len(flat) >= 6:
                    height = metres(tags)
                    world["buildings"].append([tags.get("name", "")[:60], round(height * 10) if height else 0, flat])
        elif element["type"] == "way" and tags.get("highway") in ROADS and element.get("geometry"):
            world["roads"].append([ROADS[tags["highway"]], tags.get("name", "")[:40], line(element["geometry"])])
        elif element["type"] == "way" and element.get("geometry"):
            kind = ("water" if tags.get("natural") == "water" or tags.get("leisure") == "swimming_pool"
                    else "wood" if tags.get("natural") in ("wood", "scrub") or tags.get("landuse") == "forest"
                    else "pitch" if tags.get("leisure") in ("pitch", "stadium", "track")
                    else "river" if tags.get("waterway") else "grass")
            flat = line(element["geometry"])
            if len(flat) >= 6:
                world["areas"].append([kind, tags.get("name", "")[:60], flat])
    world["buildings"].sort(key=lambda b: (not b[0], reach(b[2])))
    del world["buildings"][MAX_BUILDINGS:]
    world["trees"] = world["trees"][:1600]
    if outline:
        world["outline"] = [line(g) for g in outlines(outline)]
    return world


KINDS = [
    ("learn", r"facult|department|dept|lecture|library|laborator|\blab\b|school|institute|theatre|auditorium|college|centre|center|classroom|academic"),
    ("live", r"hostel|\bhall\b|residen|quarters|lodge|dormitor"),
    ("eat", r"restaurant|fast_food|cafe|canteen|cafeteria|food_court|buka|\bbar\b"),
    ("worship", r"place_of_worship|chapel|church|mosque|parish"),
    ("health", r"clinic|hospital|pharmacy|medical|health|doctors"),
    ("money", r"bank|\batm\b"),
]


def summary(world):
    """What the campus panel shows: buildings, path km, sports grounds, named places by kind."""
    kinds = dict.fromkeys([k for k, _ in KINDS], 0)
    for text in [b[0] for b in world["buildings"] if b[0]] + [f"{p[0]} {p[1]}" for p in world["places"]]:
        kind = next((k for k, pattern in KINDS if re.search(pattern, text, re.I)), None)
        if kind:
            kinds[kind] += 1
    metres = 0
    for _, _, flat in world["roads"]:
        metres += sum(math.hypot(flat[i + 2] - flat[i], flat[i + 3] - flat[i + 1]) for i in range(0, len(flat) - 2, 2)) / 10
    pitches = sum(a[0] == "pitch" for a in world["areas"])
    return [len(world["buildings"]), round(metres / 1000, 1), pitches, *kinds.values()]


def main():
    directory = json.loads((DATA / "campuses.json").read_text(encoding="utf-8"))
    campuses = [dict(zip(directory["fields"], row)) for row in directory["rows"]]
    WORLDS.mkdir(parents=True, exist_ok=True)
    named = {a for a in sys.argv[1:] if not a.startswith("--")}
    index_path = DATA / "worlds.json"
    failed, done = [], 0
    for campus in campuses:
        path = WORLDS / f"{campus['id']}.json"
        if named and campus["id"] not in named:
            continue
        if not named and "--all" not in sys.argv and path.exists():
            continue
        if "--batch" in sys.argv and done >= 15:
            break
        done += 1
        try:
            world = build(campus)
        except Exception as error:  # one campus must not stop the rest
            failed.append(campus["name"])
            print(f"FAILED {campus['name']}: {error}", flush=True)
            continue
        path.write_text(json.dumps(world, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"{campus['name']}: {len(world['buildings'])} buildings, {len(world['roads'])} roads, "
              f"{path.stat().st_size / 1024:.0f} KB, outline {'yes' if world['mapped'] else 'no'}", flush=True)
        time.sleep(3)
    counts = {p.stem: summary(json.loads(p.read_text(encoding="utf-8"))) for p in sorted(WORLDS.glob("Q*.json"))}
    index_path.write_text(json.dumps(counts, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(counts)} worlds in the repo; {len(failed)} failed")


if __name__ == "__main__":
    main()
