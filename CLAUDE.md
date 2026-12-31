# Fishing picks

A phone-first web page that ranks which fish is likely to bite, where and when, around Cedar Rapids, Iowa. It has pick cards for the next 7 days, hourly score graphs for the next 48 hours (overall and per water), and a trip log.

## Commands

Node 22 or later. There is nothing to install and no build step or linter.

    npm test                                        # all tests
    node --test tests/hourly.test.js                # one file
    python3 -m http.server 8000 --bind 127.0.0.1    # then open http://localhost:8000
    node scripts/fetch-dnr.mjs                      # overwrites data/dnr.json from the live DNR site

## Going live

- **Merging to `main` deploys the public site** (GitHub Pages, `deploy.yml`). Leave merging to the owner unless they ask for it.
- The deploy copies only `index.html`, `style.css`, `js/` and `data/`. A new top-level file or folder must be added to `deploy.yml`.
- A daily job commits `data/dnr.json` straight to `main`, so fetch before you branch. Don't edit that file by hand.

## Where things are

| File | What it does |
|---|---|
| `js/data.js` | Tables: species, waters, lures. Tune fish and waters here |
| `js/score.js` | The 0-100 score, the Go and Maybe limits, parts of the day |
| `js/water.js` | Water temperature estimates, sensor choice, river flow |
| `js/checks.js` | Ice, wind, lightning, river and ramp rules |
| `js/picks.js` | `buildPicks` combines the above; `groupPicks` makes the cards |
| `js/hourly.js` | 48-hour scores: `buildPicks` with one-hour windows, then weather factors |
| `js/chart.js` | Draws the graphs as SVG |
| `js/sources.js` | Loads Open-Meteo, USGS and `data/dnr.json` in the browser |
| `js/trips.js` | Trip log in `localStorage` |
| `js/format.js`, `js/app.js` | Wording; page drawing and events |
| `scripts/fetch-dnr.mjs` | Reads the Iowa DNR report pages |

Keep logic in the modules that tests can import. `app.js` touches the DOM as soon as it loads and has no tests.

`docs/superpowers/specs/2026-12-24-fishing-picks-design.md` is the source of truth for behavior; **(D)** marks the owner's decisions, so don't change those without asking.

When a rule or number changes, update the code, its tests, the spec, and the explanations in `README.md` and "How this works" in `index.html`.

## Rules to keep

- No dependencies, framework or build step.
- Never say or imply that ice is safe. Ice picks are never Go.
- Missing or doubtful data must not remove a warning or make a pick look safer. Label anything estimated, old or missing.
- Say the score is a ranking, not a percent chance. Keep "judgment" labels on numbers that aren't from research.
- Times are epoch milliseconds and water temperatures are °C. Convert only for display, and always show `America/Chicago` time.
- Insert outside text, such as DNR comments, as text, never as HTML.
- Use words as well as color, and check phone width in light and dark.
- The repository is public: no personal details in code, fixtures or commits.

## Easy to get wrong

- **Cards and graphs score differently.** Graphs multiply the pick score by wind, feels-like and rain or snow factors (`weatherFactors`). Cards don't, so a card can say 44 while the graph shows 36 for the same hours. This has already confused the owner.
- **Go needs more than 65 points.** It also needs a Good or Excellent DNR report for that fish at that water, 14 days old or less. Without one, cards and graphs both say "Good", which was the owner's choice. Trips logged before that change on December 25, 2026 may say Maybe with 65 or more, because that's what the page said then.
- **Graphs follow the fish and access filters but ignore "When".** Otherwise "Weekends" would blank them most of the week.
- **Null is not 0 in the graphs.** Null means no forecast or no match, and draws a gap. A blocked hour (lightning, high river, ice) scores 0 with a reason. An hour missing gusts or feels-like keeps its score but is `unsure`: shown with a "?", and never named the best hour.
- **Hourly gusts, rain and storms are stamped at the end of the hour they cover**, so the hour starting at 4 PM uses the 5 PM entry.
- **All waters share one Cedar Rapids forecast point**, so local wind and storms don't show up.
- **Location rows are ordered by the best hour ahead, not by the score now,** which is the owner's choice. Pinned waters come first.
- **Water temperature has two estimates.** The one shown was tuned to past readings (see "Water temperature" in the spec). Ice checks also count a slower, plain one (`coldTau`), so tuning can't make them less careful. Keep it that way.
- **Light drives the daily shape**, so dawn and dusk usually win and midday is usually low. In cold water most scores are Stay home. Neither is a bug.
- **Crappie, walleye and bass peak in cooler water than growth studies suggest.** Their curves were fitted to old Iowa DNR ratings (see "Temperature" in the spec), so don't move them back to match growth.
- **Water codes are saved in people's trip logs**, so don't rename them. A new water that has DNR reports also needs its county in `scripts/fetch-dnr.mjs`.

## Checking a change

Tests use made-up weather and saved samples in `tests/fixtures/`, never the network. For page changes, look at the real page too.

Cloud sessions may not be able to reach `api.open-meteo.com` or `api.waterdata.usgs.gov`. Without weather the page shows no picks or graphs, so fake those responses in the browser (Playwright's `page.route`) and say that the check used made-up weather. As of December 24, 2026, the hourly graphs hadn't been checked against a real forecast.
