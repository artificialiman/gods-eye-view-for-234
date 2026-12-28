# Cooperate Campus NG

Nigerian university campuses in 3D. The front page is the campus world; the map of Nigeria is for choosing a campus, for **Map** (reset), and for special access.

## Facts

| Item | Value |
|---|---|
| Campuses listed | 159 (federal, state, private) |
| Data store | JSON files in `public/data`; no database |
| Building, road and place data | OpenStreetMap, Nigeria extract from Geofabrik |
| Buildings shown | Only those inside the university's boundary |
| Sun position | Hour in Lagos (WAT, UTC+1) |
| Direct link | `#campus=futa&at=x,y,yaw` |
| Hour override | `?hour=20` |
| Layers | 3D (default), Timeline, Camera |
| Signup | Course of study, kept on the device |
| Speed test | `public/probe.bin`, 100 KB, on opening, every 10 minutes, on a network change, or when pressed |
| Speed bands | Slow under 1 Mbps, fair under 5, good from 5 |
| Bienvenue | `src/bienvenue/`; listings in `public/data/bienvenue/opportunities.json` |
| Diplomax calls | `python3 campus/scripts/collect_diplomax.py <calls.json>` writes `public/data/bienvenue/diplomax.json` |
| What waits at each main gate | `public/data/bienvenue/welcome.json`: past questions and alumni magazine by campus id |
| Media wall | `public/data/media/`: `lectures.json` by hand; `photos.json` and photos by `scripts/collect_photos.py` (run the Campus photos workflow) |
| Hidden finds, competition results | `public/data/bienvenue/finds.json`; `campuses` limits a find to some schools, `licence` names who allowed footage |
| Rules | `handoff/INVARIANTS.md` |

## Run

```
cd campus
npm install
npm run dev
```

`npm run build` writes `dist/`, which any static host serves. Set `VITE_GLOBE_URL` at build time to show **Special access**, the link to the live globe in the repository root.

## Rebuild the data

The **Campus worlds** GitHub Action does this on every change to `campus/scripts`, or on demand, and commits the result.

```
python3 campus/scripts/build_directory.py
python3 campus/scripts/build_worlds.py nigeria-latest.osm.pbf
```

- `scripts/campuses.csv`: the campus list. Add a row to add a campus.
- `public/data/worlds/<id>.json`: one campus.
- `public/data/institutions.json`: exam centres, agencies, funders, scholarship and loan offices, convocation grounds.
- `src/structure.js`: faculty, department, hall and shared-space hierarchy, built from mapped names.

## Estimated, not mapped

- Building height where OpenStreetMap has none.
- Campus boundary where only a point is mapped; the campus card says so.
- Trees beyond those mapped, street lights, wall and roof colours, and hall interiors.

## Credits

Map data © OpenStreetMap contributors, ODbL 1.0. Campus list from Wikidata (CC0). State boundaries and rivers from Natural Earth (public domain). Elevation from the Terrain Tiles open dataset. The hex map, banners and place cards follow ideas in Andrej Karpathy's usaciv (MIT).
