# Fishing picks

A small web page that ranks where and when to fish around Cedar Rapids, Iowa, over the next 7 days.

## Run it

You need Node 22 or later. There is nothing to install.

    npm test                                         # run the tests
    python3 -m http.server 8000 --bind 127.0.0.1     # then open http://localhost:8000

## Where the data comes from

- Fishing reports, [district notes](https://programs.iowadnr.gov/lakemanagement/FishingReport), ice and ramp conditions: Iowa DNR, for [Linn](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=57), [Johnson](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=52), [Jones](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=53), [Delaware](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=28), [Cedar](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=16), [Iowa](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=48) and [Benton](https://programs.iowadnr.gov/lakemanagement/FishingReport?County=6) counties, collected once a day into `data/dnr.json`.
- River flow, and water temperature on the Cedar and Turkey rivers: [USGS](https://api.waterdata.usgs.gov/).
- Weather and sun times: [Open-Meteo](https://open-meteo.com/). Most water temperatures are estimated from its air temperatures.

This project is not affiliated with or endorsed by the Iowa DNR, USGS or Open-Meteo.

## How scores work

Each water, fish and time of day gets a score from 0 to 100, based on water temperature, light, how plentiful the fish is there and, on rivers, recent changes in flow. A recent DNR report pulls the score toward its rating, less as it ages, but a Good or Excellent one never lowers it.

The top of the page says what the score is right now, for which fish and where, and when it gets better. The graph below shows the best score for each of the next 48 hours. It takes the same score, then takes points off for wind, cold, heat, rain and snow. Those amounts are judgment. An hour with no wind forecast is marked with a ? and never called the best. Each water has its own graph below it. The Fish and From menus change the graphs and the picks; When changes only the picks.

**Go** needs a score of 65 or more and a Good or Excellent DNR report for that fish at that water, 14 days old or less. Any other score of 65 or more is **Good**, 45 to 64 is **Maybe**, and under 45 is **Stay home**.

Go will be rare. Weather alone can't separate one summer day from the next, so a high score isn't enough by itself, and lakes without DNR reports can't be Go.

The score is a ranking, not a percent chance of catching anything. Some of the numbers behind it are judgment, especially for cold water. The best water temperatures for crappie, walleye and bass were fitted to Iowa DNR ratings of local waters from 2016 to 2025, which are staff opinions, not measured catches. Northern pike is scored only on the Wapsipinicon River and always marked low confidence, because its numbers come from general studies that haven't been checked against local reports. The details are in the [design spec](docs/superpowers/specs/2026-12-24-fishing-picks-design.md#how-the-score-works).

**This app can't tell whether ice is safe.** Check it yourself before you step on it. Ice fishing picks are never marked Go. They need a DNR ice report of "Fishable" under 14 days old, and water estimated at 39°F or colder every day since that report.
