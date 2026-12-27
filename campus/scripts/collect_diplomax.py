"""Bring Diplomax's scholarship calendar into Bienvenue as a file in this repo.

    python3 campus/scripts/collect_diplomax.py ../diplomax/content/calls.json

The argument is a file or an https address. Diplomax stays the one place where
these calls are edited; never edit public/data/bienvenue/diplomax.json by hand.
Stops, and writes nothing, if a call has no sponsor below.
"""
import datetime
import json
import pathlib
import sys
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "data" / "bienvenue" / "diplomax.json"

# Who pays for each scheme.
SPONSORS = {
    "kaust-fellowship": "King Abdullah University of Science and Technology",
    "gates-cambridge": "Gates Cambridge Trust",
    "france-excellence-eiffel": "French Ministry for Europe and Foreign Affairs",
    "nthu-international-student-scholarship": "National Tsing Hua University",
    "queen-elizabeth-commonwealth-scholarships-qecs": "Association of Commonwealth Universities",
    "stipendium-hungaricum": "Government of Hungary",
    "agbami-medical-engineering-professionals-scholar": "Agbami partners, led by Chevron's Star Deep Water",
    "erasmus-mundus-joint-masters": "European Union",
    "maastricht-nl-high-potential": "Maastricht University",
    "kaist-international-student-scholarship": "KAIST",
    "chinese-government-scholarship-csc": "Government of China",
    "chinese-government-scholarship-university-type-b": "Government of China",
    "t-rkiye-scholarships-t-rkiye-burslar": "Government of Türkiye",
    "si-scholarship-for-global-professionals": "Swedish Institute",
    "joint-japan-world-bank-graduate-scholarship-jj-w": "Government of Japan and the World Bank",
    "ptdf-overseas-postgraduate-scholarship": "Petroleum Technology Development Fund",
    "axel-adler-scholarship-gothenburg": "University of Gothenburg",
    "mandela-rhodes-scholarship": "Mandela Rhodes Foundation",
    "rotary-peace-fellowship": "The Rotary Foundation",
    "royal-holloway-prof-mike-walker-obe-scholarship": "Royal Holloway, University of London",
    "mtn-foundation-scholarships-sts-blind-students-m": "MTN Foundation",
    "unsw-commencing-international-awards": "UNSW Sydney",
    "rhodes-scholarship-west-africa": "Rhodes Trust",
}
# Already in opportunities.json, with more detail for students in Nigeria.
OURS = {"nlng-undergraduate-scholarship-scheme-ugss", "tony-elumelu-foundation-entrepreneurship-program"}
LEVELS = {"ug": "Undergraduate", "pg": "Master's", "phd": "PhD", "fel": "Fellowship", "ent": "Entrepreneurs"}


def read(place):
    if place.startswith("https://"):
        with urllib.request.urlopen(place, timeout=30) as response:
            return json.load(response)
    return json.loads(pathlib.Path(place).read_text(encoding="utf-8"))


def long_day(day):
    date = datetime.date.fromisoformat(day)
    return f"{date.day} {date:%B %Y}"


def row(call):
    about = [f"{call['r']}." if call.get("r") else "", ", ".join(LEVELS[level] for level in call["l"]) + "."]
    first = call.get("f", {})
    if first.get("k") == "admission":
        about.append(f"Apply for admission first, by about {long_day(first['d'])}.")
    if call.get("k") == "nominate":
        about.append("The university abroad nominates you, so contact it well before this date.")
    return {
        "id": f"diplomax-{call['id']}",
        "kind": "scholarship" if "ug" in call["l"] else "graduate",
        "title": call["n"],
        "by": SPONSORS[call["id"]],
        "who": " ".join(part for part in about if part),
        "closes": call["d"],
        **({"expected": True} if call["p"] == "e" else {}),
        "states": [],
        "url": call["u"],
        "source": call["u"],
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    book = read(sys.argv[1])
    calls = [call for call in book["calls"] if call["id"] not in OURS]
    unknown = [call["id"] for call in calls if call["id"] not in SPONSORS]
    if unknown:
        sys.exit("Add a sponsor to SPONSORS for: " + ", ".join(unknown))
    rows = [row(call) for call in calls]
    text = ",\n".join("    " + json.dumps(each, ensure_ascii=False) for each in rows)
    OUT.write_text(f'{{\n  "checked": "{book["checked"]}",\n  "rows": [\n{text}\n  ]\n}}\n', encoding="utf-8")
    print(f"{len(rows)} calls written to {OUT.name}")


if __name__ == "__main__":
    main()
