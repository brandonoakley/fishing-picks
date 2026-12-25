# Fishing picks

A small web page that ranks where and when to fish around Cedar Rapids, Iowa, over the next 7 days.

## Run it

You need Node 22 or later. There is nothing to install.

    npm test                        # run the tests
    python3 -m http.server 8000     # then open http://localhost:8000

## Where the data comes from

- Fishing reports, ice and ramp conditions: [Iowa DNR](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=57), collected once a day into `data/dnr.json`.
- River flow and water temperature: [USGS](https://api.waterdata.usgs.gov/).
- Weather and sun times: [Open-Meteo](https://open-meteo.com/).

This project is not affiliated with or endorsed by the Iowa DNR, USGS or Open-Meteo.

## How scores work

Each water, fish and time of day gets a score from 0 to 100, based on water temperature, light, how plentiful the fish is there and, on rivers, recent changes in flow. A recent DNR report pulls the score toward its rating, less as it ages.

65 or more is **Go**, 45 to 64 is **Maybe**, and under 45 is **Stay home**. The score is a ranking, not a percent chance of catching anything. Some of the numbers behind it are judgment, especially for cold water. The details are in the [design spec](docs/superpowers/specs/2026-12-24-fishing-picks-design.md#how-the-score-works).

**This app can't tell whether ice is safe.** Check it yourself before you step on it.
