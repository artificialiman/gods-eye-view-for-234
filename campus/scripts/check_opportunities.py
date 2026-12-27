"""Check the listings in campus/public/data/bienvenue; fail with a list of what to fix.

Every listing needs a real organiser, an https link and a source. The list goes
stale by itself, so it also fails when it was last checked over 30 days ago or
fewer than three listings are still open. Run weekly by GitHub, which emails
the owner when it fails.
"""
import datetime
import json
import pathlib
import sys

DATA = pathlib.Path(__file__).resolve().parent.parent / "public" / "data"
KINDS = {"placement", "scholarship", "graduate", "loan", "funding", "training"}


def problems(today):
    books = [(name, json.loads((DATA / "bienvenue" / name).read_text(encoding="utf-8"))) for name in ("opportunities.json", "diplomax.json")]
    campuses = json.loads((DATA / "campuses.json").read_text(encoding="utf-8"))
    at = campuses["fields"].index("state")
    states = {row[at] for row in campuses["rows"]}
    seen, live = set(), 0
    for row in (row for _, book in books for row in book["rows"]):
        name = row.get("id", "a listing with no id")
        for field in ("id", "kind", "title", "by", "who", "url", "source"):
            if not row.get(field):
                yield f"{name}: {field} is missing"
        if name in seen:
            yield f"{name}: id is used twice"
        seen.add(name)
        if row.get("kind") not in KINDS:
            yield f"{name}: kind must be one of {', '.join(sorted(KINDS))}"
        for field in ("url", "source"):
            if not str(row.get(field, "")).startswith("https://"):
                yield f"{name}: {field} must start with https://"
        for state in row.get("states", []):
            if state not in states:
                yield f"{name}: no campus is in a state called {state}"
        opens, closes = (row.get(k) and datetime.date.fromisoformat(row[k]) for k in ("opens", "closes"))
        if opens and closes and closes < opens:
            yield f"{name}: closes before it opens"
        live += not closes or closes >= today
    for name, book in books:
        age = (today - datetime.date.fromisoformat(book["checked"])).days
        if age > 30:
            yield f"{name}: last checked {age} days ago; check each source and update \"checked\""
    if live < 3:
        yield f"only {live} listings are still open"


if __name__ == "__main__":
    found = list(problems(datetime.date.today()))
    print("\n".join(found) or "All listings are in order.")
    sys.exit(bool(found))
