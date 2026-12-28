# Invariants

Order of work: antifailure, then antisweat, then antitheft.

- **Antifailure:** it keeps working when a part fails. Source: `iman-doctrine/antifail/BUILD-DOCTRINE.md`, section 2.
- **Antisweat:** ready for the largest scale an all-free, zero-cost architecture allows.
- **Antitheft:** booby traps in place in case a service provider is breached. They detect and alert; they never attack.

## Antifailure: it keeps working when a part fails

| # | Rule | Status |
|---|---|---|
| 1 | Campus data is files in this repo, never a database call | Done |
| 2 | No connection: the app and every campus already opened still open (`public/sw.js`) | Done |
| 3 | No 3D: Timeline and Camera still work | Done |
| 4 | Camera refused: a photo can be chosen instead | Done |
| 5 | Database or sign-in down: 3D, places and opportunities still work | Not started: no database yet |

## Antisweat: the largest scale that costs nothing

| # | Rule | Status |
|---|---|---|
| 6 | No paid tier of any service | Done |
| 7 | Files are served as files; no server code runs for them | Done |
| 8 | A visit costs about 350 KB the first time; built files are then read from the device | Done |
| 9 | Photos stay on the device; they would fill the free 1 GB of storage at about 3,000 photos of 300 KB | Done |

Free limits, checked 27 December 2026:

| Service | Limit | Reached at |
|---|---|---|
| Vercel Hobby | 1,000,000 requests a month | About 90,000 visits, at 11 requests each: the first limit to be reached |
| Vercel Hobby | 100 GB of transfer a month | About 285,000 first visits |
| Vercel Hobby | Personal or non-commercial use only | The first naira earned: move to the fallback host before that |
| Supabase Free | 50,000 monthly users, 500 MB database, 5 GB egress; pauses after 1 week without use | Not in use yet |
| Cloudflare static assets | Requests free and unlimited | The named fallback host for `dist/` |

## Signup and layers

| # | Rule | Status |
|---|---|---|
| 10 | Signup asks for Google and course of study, nothing else | Partial: course only. Google is written but switched off; steps in `supabase/README.md` |
| 11 | Campus comes from the map; faculty comes from the course (`homeOf`), or stays blank if the map does not name it | Done |
| 12 | A returning student goes straight to their own university, at its main gate | Done |
| 13 | 3D is the default layer; the student can open on Timeline or Camera | Done |
| 14 | Proof of being a student is asked for only at 5 friends (owner to confirm the number) | Not started: no friends yet |

## Antitheft: what a breach would find

| # | Rule | Status |
|---|---|---|
| 15 | The host holds no student data; answers and snapshots stay on the device | Done |
| 16 | Snapshots are re-drawn before keeping, which removes GPS and other photo metadata | Done |
| 17 | The student chooses the place on a snapshot; the browser is told to refuse live location (`vercel.json`) | Done |
| 18 | The page may load code only from its own address | Done |
| 19 | Tripwires go in with the first table, before the first real account | Not started: no database yet |
| 20 | This repository is public: never write here what or where a tripwire is | Standing rule |

## Bienvenue: opportunities and services

| # | Rule | Status |
|---|---|---|
| 21 | The name Bienvenue stays; it will become its own app | Standing rule |
| 22 | `src/bienvenue/` and `public/data/bienvenue/` import nothing from the rest of the campus app | Done |
| 23 | Every listing is real, with a link to the organiser and a source | Done: `scripts/check_opportunities.py`, weekly |
| 24 | Closed listings leave the list by themselves; a student's record of them stays | Done |
| 25 | Services come from the map; none is invented or paid for | Done |
| 26 | No money is taken or held | Standing rule until protected payment is agreed |

## Arrival and the walk

| # | Rule | Status |
|---|---|---|
| 27 | Everyone arrives at the school's main gate, where a past question, a brochure and the alumni magazine wait | Partial: every mapped school has the gate and the official brochure; 8 have past questions; no magazine found yet; 47 also show a real photo of the gate; 7 have their own gate in 3D (`src/gates.js`) |
| 28 | Nobody walks without a next stop: marks on the road lead to own faculty, halls with finds, then the sports ground | Done |
| 29 | Finds are real and sourced; the same school hides them in the same halls on every device | Done |
| 30 | Competition footage is shown only with its owner's licence; results are facts and carry a source | Done: no licence yet, so no footage |
| 31 | The app says where it is not exact: estimated gates, generic building fronts | Done; 7 gates are modelled from photos, sizes judged by eye; the rest and all fronts need photos |

## Media

| # | Rule | Status |
|---|---|---|
| 32 | The third layer opens on a wall of real media; adding a snap is one option on it | Done |
| 33 | Its main use is recording classes for late and far away students | Done on the student's own phone: record, replay, send the file. Live audio and shared playback need a relay and are not built |
| 34 | A class is recorded only when the student confirms the lecturer allows it | Done |
| 35 | Sound is saved every 5 seconds, so a dead battery loses seconds, not the class | Done |
| 36 | Photos of campuses are openly licensed and always show author, licence and page; each is looked at before it goes live | Done: 176 photos, 88 campuses |
