#!/usr/bin/env python3
"""Hard-code each campus's 3D world into the repo from OpenStreetMap.

One small file per campus: campus/public/data/worlds/<id>.json
Coordinates are whole decimetres east and north of the world's centre.

    python3 campus/scripts/build_worlds.py nigeria-latest.osm.pbf              every campus
    python3 campus/scripts/build_worlds.py nigeria-latest.osm.pbf Q1782980     only these

Needs osmium-tool, and Geofabrik's Nigeria extract:
https://download.geofabrik.de/africa/nigeria-latest.osm.pbf

Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json
import math
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
WORLDS = DATA / "worlds"
BOX = 0.045            # degrees read around a campus's listed point
SEARCH_M = 3000        # how far from the listed point the campus may be mapped
RADIUS_M = (500, 1700)  # smallest and largest world
MAX_BUILDINGS = 4000
ROADS = {"trunk": 9, "primary": 9, "secondary": 8, "tertiary": 7, "unclassified": 6,
         "residential": 6, "living_street": 5, "service": 4, "track": 3,
         "pedestrian": 4, "footway": 2, "path": 1.5, "steps": 2, "cycleway": 2}
STOP = {"university", "of", "the", "federal", "state", "and", "nigeria", "technology",
        "science", "college", "education", "agriculture"}


INSTITUTIONS = {
    "exam": ["JAMB", "Jamb", "Joint Admission", "CBT", "Computer Based Test", "Computer-Based Test", "WAEC",
             "West African Examination", "NECO", "National Examination", "NABTEB"],
    "hall": ["Convocation", "Graduation"],
    "agency": ["Universities Commission", "NUC ", "Board for Technical Education", "NBTE", "Colleges of Education",
               "Ministry of Education", "Universal Basic Education", "UBEC", "SUBEB", "TETFUND", "TETFund", "Tetfund",
               "Tertiary Education Trust", "Teachers Registration", "NYSC", "Youth Service"],
    "loan": ["NELFUND", "Nelfund", "Education Loan", "Student Loan"],
    "scholarship": ["Scholarship", "PTDF", "Petroleum Technology Development"],
    "startup": ["NITDA", "Information Technology Development", "Corporate Affairs Commission", "SMEDAN",
                "Small and Medium", "Bank of Industry", "Bank Of Industry", "Innovation Hub", "Creation Hub",
                "CcHub", "CCHub", "Tech Hub", "Incubat", "Securities and Exchange", "Entrepreneurship"],
}
# Names the words above also catch that are something else.
NOT_INSTITUTION = re.compile(r"\b(street|road|close|avenue|crescent|estate|lodge|junction|bus stop|filling|pharmacy|"
                             r"quarters|hostel|camp|necom|\\w+ department|faculty|department|restaurant|hotel|church|mosque|supermarket|neco (?!office)\w+ (store|shop))\b", re.I)


# Offices with a published address but no name on the map: pinned to their street.
BY_STREET = [("Nigerian Education Loan Fund (NELFUND)", "loan", "Monrovia Street", (7.3, 8.9, 7.6, 9.2))]


def run(*command):
    subprocess.run([str(part) for part in command], check=True)


def institutions(source, folder):
    """Exam centres, agencies, funders and halls, by the name they carry on the map."""
    patterns = [f"nwr/name=*{word}*" for group in INSTITUTIONS.values() for word in group]
    run("osmium", "tags-filter", source, *patterns, *[f"w/name={b[2]}" for b in BY_STREET], "-o", folder / "named.osm.pbf")
    seen, out = set(), []
    found = features(folder / "named.osm.pbf")
    for office, group, street, (west, south, east, north) in BY_STREET:
        points = [p for tags, kind, lines in found if kind == "line" and tags.get("name") == street
                  for line in lines for p in line if west < p[0] < east and south < p[1] < north]
        if points and not any(office.split("(")[-1][:-1].lower() in tags.get("name", "").lower() for tags, _, _ in found):
            lon, lat = points[len(points) // 2]
            out.append([office, group, round(lon, 5), round(lat, 5), False])
    for tags, kind, lines in found:
        name = tags.get("name", "").strip()
        group = next((g for g, group_words in INSTITUTIONS.items() if any(w in name + " " for w in group_words)), None)
        if not group or kind == "line" or NOT_INSTITUTION.search(name) or tags.get("highway") or tags.get("place"):
            continue
        west, south, east, north = box_of(lines)
        lon, lat = (west + east) / 2, (south + north) / 2
        key = (re.sub(r"\W+", "", name.lower())[:14], round(lon, 2), round(lat, 2))
        if key in seen:
            continue
        seen.add(key)
        out.append([name[:80], group, round(lon, 5), round(lat, 5), kind == "area"])
    out.sort()
    return out


def cut(source, campuses, folder):
    """Keep only the ground around the campuses, then cut each one from that."""
    boxes = [[c["lon"] - BOX, c["lat"] - BOX, c["lon"] + BOX, c["lat"] + BOX] for c in campuses]
    # Neighbouring campuses overlap, and overlapping polygons cancel out, so the
    # ground is laid as separate strips of a grid.
    step, cells = 0.015, set()
    for w, south, e, n in boxes:
        for row in range(math.floor(south / step), math.ceil(n / step)):
            cells |= {(row, column) for column in range(math.floor(w / step), math.ceil(e / step))}
    strips = []
    for row, column in sorted(cells):
        if strips and strips[-1][0] == row and strips[-1][2] == column:
            strips[-1][2] += 1
        else:
            strips.append([row, column, column + 1])
    rings = [[[[round(x * step, 6), round(y * step, 6)] for x, y in
               ((c0, r), (c1, r), (c1, r + 1), (c0, r + 1), (c0, r))]] for r, c0, c1 in strips]
    area = folder / "all.geojson"
    area.write_text(json.dumps({"type": "Feature", "properties": {},
                                "geometry": {"type": "MultiPolygon", "coordinates": rings}}))
    small = folder / "small.osm.pbf"
    run("osmium", "extract", "--strategy", "smart", "-p", area, source, "-o", small)
    for i in range(0, len(campuses), 12):
        config = folder / "extracts.json"
        config.write_text(json.dumps({"directory": str(folder), "extracts": [
            {"output": f"{c['id']}.osm.pbf", "bbox": box}
            for c, box in list(zip(campuses, boxes))[i:i + 12]]}))
        run("osmium", "extract", "--strategy", "complete_ways", "-c", config, small)


def features(path):
    """[tags, kind, lines]: a point, an open line, or outer rings."""
    text = subprocess.run(["osmium", "export", "-f", "geojsonseq", "-x", "print_record_separator=false",
                           str(path)], check=True, capture_output=True, text=True).stdout
    out = []
    for row in text.splitlines():
        feature = json.loads(row)
        shape, points = feature["geometry"]["type"], feature["geometry"]["coordinates"]
        if shape == "Point":
            out.append((feature["properties"], "point", [[points]]))
        elif shape == "LineString":
            out.append((feature["properties"], "line", [points]))
        elif shape == "Polygon":
            out.append((feature["properties"], "area", [points[0]]))
        elif shape == "MultiPolygon":
            out.append((feature["properties"], "area", [p[0] for p in points]))
    return out


def box_of(lines):
    xs = [p[0] for line in lines for p in line]
    ys = [p[1] for line in lines for p in line]
    return min(xs), min(ys), max(xs), max(ys)


def words(text):
    return {w for w in re.findall(r"[a-z]+", text.lower()) if w not in STOP and len(w) > 2}


GROUNDS = ("landuse", "amenity", "boundary", "leisure", "barrier", "site")


def find_campus(campus, found):
    """The campus's own mapped outline: by Wikidata id, by name, or the
    unnamed university ground that the listed point stands in."""
    best, score = None, 0
    want = words(campus["name"])
    k = math.cos(math.radians(campus["lat"])) * 111320
    for tags, kind, lines in found:
        if kind != "area" or "building" in tags or tags.get("place") or tags.get("boundary") == "administrative":
            continue
        teaches = (tags.get("amenity") in ("university", "college")
                   or tags.get("landuse") in ("education", "institutional", "university"))
        name = " ".join(tags.get(t, "") for t in ("name", "alt_name", "official_name", "short_name", "operator"))
        if not teaches and not (re.search(r"universit|campus|polytechnic|college", name, re.I)
                                and any(t in tags for t in GROUNDS)):
            continue
        west, south, east, north = box_of(lines)
        dx = max(west - campus["lon"], 0, campus["lon"] - east) * k
        dy = max(south - campus["lat"], 0, campus["lat"] - north) * 111320
        side = math.sqrt((north - south) * 111320 * (east - west) * k)
        if math.hypot(dx, dy) > SEARCH_M or side < 120:
            continue
        same = tags.get("wikidata") == campus["id"]
        abbreviation = campus["short"] and campus["short"].lower() in re.findall(r"[\w-]+", name.lower())
        overlap = len(want & words(name)) / len(want) if want else 0
        holds = teaches and side > 250 and within(campus["lon"], campus["lat"], lines) and (not name.strip() or overlap)
        if not (same or abbreviation or overlap >= 0.6 or holds):
            continue
        points = (10 if same else 0) + overlap * 5 + min(side / 400, 5) + (1 if teaches else 0)
        if points > score:
            best, score = lines, points
    return best


def hull(points):
    points = sorted(set(points))
    def half(sequence):
        out = []
        for p in sequence:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) <= (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]):
                out.pop()
            out.append(p)
        return out[:-1]
    return half(points) + half(points[::-1])


def estimate_campus(campus, found):
    """Where only a point is mapped: the ground around the buildings and places
    that say they are the university's, else the blocks nearest the point."""
    k = math.cos(math.radians(campus["lat"])) * 111320
    lon0, lat0 = campus["lon"], campus["lat"]
    # The university's own marker is better placed than the listed point.
    want = words(campus["name"])
    for tags, kind, lines in found:
        if tags.get("amenity") == "university" and kind == "point" and want and len(want & words(tags.get("name", ""))) / len(want) >= 0.6:
            lon0, lat0 = lines[0][0]
    marks = []
    for tags, kind, lines in found:
        if kind == "line":
            continue
        west, south, east, north = box_of(lines)
        x, y = ((west + east) / 2 - lon0) * k, ((south + north) / 2 - lat0) * 111320
        if math.hypot(x, y) > 1100:
            continue
        text = f"{tags.get('name', '')} {tags.get('building', '')} {tags.get('amenity', '')}"
        if re.search(r"facult|depart|dept|lecture|auditorium|senate|hostel|librar|university|laborator|convocation|dormitor", text, re.I):
            for ox, oy in ((-70, -70), (70, -70), (70, 70), (-70, 70)):
                marks.append((round(x + ox), round(y + oy)))
    if len(marks) >= 16:
        ring = hull(marks)
    else:
        ring = [(math.cos(i * math.pi / 8) * 330, math.sin(i * math.pi / 8) * 330) for i in range(16)]
    ring = [[lon0 + x / k, lat0 + y / 111320] for x, y in ring]
    return [ring + ring[:1]]


def metres(tags):
    text = re.match(r"\d+(\.\d+)?", tags.get("height", ""))
    if text:
        return max(2.5, min(float(text[0]), 90))
    levels = re.match(r"\d+", tags.get("building:levels", ""))
    return max(1, min(int(levels[0]), 28)) * 3.3 if levels else None


CODES = [
    ("worship", r"chapel|church|mosque|religious|cathedral"),
    ("hostel", r"hostel|dormitor|hall of residence|\bhall [a-z0-9]{1,3}\b|student"),
    ("library", r"librar"),
    ("theatre", r"theatre|auditorium|convocation|multipurpose|lecture|arena|event"),
    ("health", r"clinic|hospital|medical cent|health cent"),
    ("admin", r"senate|admin|registry|bursary|secretariat|vice.?chancellor|council|office|bank|gate"),
    ("staff", r"residential|house|detached|quarters|apartments|bungalow|guest"),
    ("sport", r"stadium|gym|sport|pavilion"),
    ("academic", r"facult|department|dept|school|college|laborator|\blab\b|institute|workshop|studio|centre|center|university|academic"),
]


def code_of(tags):
    """What a building is, from its name and then its tags; blank when unknown."""
    for text in (tags.get("name", ""), f"{tags.get('amenity', '')} {tags.get('building', '')}"):
        for code, pattern in CODES:
            if re.search(pattern, text, re.I):
                return code
    return ""


def within(lon, lat, rings):
    hit = False
    for ring in rings:
        j = len(ring) - 1
        for i, (xi, yi) in enumerate(ring):
            xj, yj = ring[j]
            if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                hit = not hit
            j = i
    return hit


def build(campus, found):
    known = find_campus(campus, found)
    outline = known or estimate_campus(campus, found)
    lat0, lon0, radius = campus["lat"], campus["lon"], RADIUS_M[0]
    k = math.cos(math.radians(lat0)) * 111320
    if outline:
        west, south, east, north = box_of(outline)
        lat0, lon0 = (south + north) / 2, (west + east) / 2
        half = max((north - south) * 111320, (east - west) * k) / 2
        radius = max(RADIUS_M[0], min(half, RADIUS_M[1]))
        if half > RADIUS_M[1]:
            # A large campus is mostly bush: centre its world on its buildings.
            centres = [lines[0][0] for tags, kind, lines in found if kind == "area" and "building" in tags
                       and west < lines[0][0][0] < east and south < lines[0][0][1] < north]
            if centres:
                def near(point):
                    return sum(math.hypot((q[0] - point[0]) * k, (q[1] - point[1]) * 111320) < 600 for q in centres)
                lon0, lat0 = max(centres[:: max(1, len(centres) // 400)], key=near)

    def flat(points):
        out = []
        for lon, lat in points:
            point = [round((lon - lon0) * k * 10), round((lat - lat0) * 1113200)]
            if out[-2:] != point:
                out += point
        return out

    def reach(line):
        return min(math.hypot(line[i], line[i + 1]) for i in range(0, len(line), 2)) / 10

    world = {"id": campus["id"], "lat": round(lat0, 6), "lon": round(lon0, 6), "radius": int(radius),
             "mapped": bool(known), "outline": [flat(ring) for ring in outline], "buildings": [], "roads": [], "areas": [], "trees": [], "places": [], "gates": []}
    for tags, kind, lines in found:
        for points in lines:
            line = flat(points)
            if reach(line) > radius:
                continue
            if kind == "point":
                if tags.get("natural") == "tree":
                    world["trees"] += line
                elif tags.get("barrier") in ("gate", "lift_gate", "toll_booth", "entrance") or re.search(r"\bgate\b", tags.get("name", ""), re.I) and not tags.get("shop"):
                    world["gates"].append([tags.get("name", "")[:60], *line])
                elif tags.get("name") and (tags.get("amenity") or tags.get("shop")):
                    world["places"].append([tags["name"][:90], tags.get("amenity") or "shop", *line])
            elif kind == "line":
                if tags.get("highway") in ROADS and len(line) >= 4:
                    world["roads"].append([ROADS[tags["highway"]], tags.get("name", "")[:40], line])
                elif tags.get("waterway") == "river" and len(line) >= 4:
                    world["areas"].append(["river", tags.get("name", "")[:90], line])
            elif tags.get("building", "no") != "no":
                # Only the university's own buildings: inside its boundary, or
                # where none is mapped, those that say what they are.
                code = code_of(tags)
                if not within(*points[0], outline) or not known and code == "staff":
                    continue
                if line[:2] == line[-2:]:
                    line = line[:-2]
                if len(line) >= 6:
                    height = metres(tags)
                    world["buildings"].append([tags.get("name", "")[:90], round(height * 10) if height else 0, line, code])
            else:
                natural, landuse, leisure = tags.get("natural"), tags.get("landuse"), tags.get("leisure")
                surface = ("water" if natural == "water" or leisure == "swimming_pool"
                           else "wood" if natural in ("wood", "scrub") or landuse == "forest"
                           else "pitch" if leisure in ("pitch", "stadium", "track")
                           else "grass" if natural == "grassland" or landuse in ("grass", "recreation_ground")
                           or leisure in ("park", "garden") else None)
                if surface and len(line) >= 6:
                    world["areas"].append([surface, tags.get("name", "")[:90], line])
                elif tags.get("name") and tags.get("amenity") not in (None, "university", "college", "parking"):
                    n = len(line) // 2
                    world["places"].append([tags["name"][:90], tags["amenity"], sum(line[::2]) // n, sum(line[1::2]) // n])
    world["buildings"].sort(key=lambda b: (not b[0], reach(b[2])))
    del world["buildings"][MAX_BUILDINGS:]
    world["trees"] = world["trees"][:1600]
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
    return [len(world["buildings"]), round(metres / 1000, 1), pitches, *kinds.values(), int(world["mapped"])]


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    directory = json.loads((DATA / "campuses.json").read_text(encoding="utf-8"))
    campuses = [dict(zip(directory["fields"], row)) for row in directory["rows"]]
    wanted = set(sys.argv[2:])
    campuses = [c for c in campuses if not wanted or c["id"] in wanted]
    WORLDS.mkdir(parents=True, exist_ok=True)
    started = time.time()
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        cut(sys.argv[1], campuses, folder)
        if not wanted:
            rows = institutions(sys.argv[1], folder)
            (DATA / "institutions.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            for group in INSTITUTIONS:
                print(group, sum(r[1] == group for r in rows))
        for campus in campuses:
            world = build(campus, features(folder / f"{campus['id']}.osm.pbf"))
            path = WORLDS / f"{campus['id']}.json"
            path.write_text(json.dumps(world, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            print(f"{campus['name']}: {len(world['buildings'])} buildings, {len(world['roads'])} roads, "
                  f"{path.stat().st_size / 1024:.0f} KB, outline {'yes' if world['mapped'] else 'no'}", flush=True)
    summaries = {p.stem: summary(json.loads(p.read_text(encoding="utf-8"))) for p in sorted(WORLDS.glob("Q*.json"))}
    (DATA / "worlds.json").write_text(json.dumps(summaries, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(summaries)} worlds in the repo, {time.time() - started:.0f} s")


if __name__ == "__main__":
    main()
