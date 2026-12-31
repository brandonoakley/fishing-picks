# Cedar Rapids fishing picks: design

Date: 2026-12-24. Status: approved 2026-12-24, including public hosting on GitHub. Updated the same day after a run through a year of real weather: what Go means **(D)**, the ice rules and the cards.

**(D)** marks what the owner decided. Everything else is a proposal they can change.

## Why

The owner makes too many wasted trips, and they were wasted because nothing was biting **(D)**. The app answers: *which fish is likely to be feeding, where, and in which hours, over the next week?*

It should improve the odds. It cannot promise a bite, and must never read as if it does.

## Goals

1. Rank where and when to go. This is the main job **(D)**.
2. Recommend whatever is most likely biting, with an optional species filter **(D)**.
3. Give a lure with each pick, as a secondary detail **(D)**.
4. Base picks on published fish science, weather and river conditions **(D)**.
5. Let Iowa DNR fishing reports adjust the scores **(D)**.
6. Say "nothing's worth the drive" when that's true.
7. Record trips, so the owner can see whether the picks work.

**Success:** after 10 or more logged picks, Go picks produce fish clearly more often than the owner's trips did before. Go will be rare, so Good and Maybe picks are tallied too.

## Not in this version

- Alerts **(D)**.
- Accounts, sharing, or multiple users.
- Detailed water safety; checks stay basic **(D)**.
- Scores that retune themselves from the trip log.
- Fishing regulations beyond a link to the DNR's rules.
- Moon and barometric pressure (see "The science").

## What would make it a failure

- Always naming a winner, even on a bad day.
- Hiding that a number is estimated, old or missing.
- Suggesting that ice is safe.
- Breaking silently when a data source changes.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Phone web page plus a daily helper: chosen (D)** | Can use DNR reports in the scores, and Go depends on them. One extra part to maintain. |
| Phone web page only | Simplest, but can't read DNR reports, so it could never say Go, and might rank a fish local anglers report as slow first. |
| iPhone app | Could send alerts, but is the most work, is iPhone-only, and generally needs a paid Apple developer account. |

## What the owner sees

One page, designed for a phone, readable outdoors in sunlight. Example only; the numbers are made up:

```
 FISHING PICKS            Cedar Rapids
 [Any fish v] [Either v]
 --------------------------------------
 GO      Lake Macbride - Crappie
         Sat, 6:10-9:10 pm        81
         Water about 68F (estimated)
         DNR report 3 days ago: Good
         + Water in crappie's best range
         + Dusk is a feeding peak
         + Strong numbers here
         Other times: Sun dusk (79)
         DNR tip (Jul 15): "Try the brush
         piles at dusk."
         Try: small jig and minnow under
         a bobber, near brush piles
         Confidence: medium
         [Caught fish]  [Nothing]
 --------------------------------------
 MAYBE   Cedar River - Channel catfish
         Fri, 9:10 pm-midnight    58
         No recent DNR report for this fish.
 --------------------------------------
 More picks (6)      My trips (4)

 Weather 10 min ago | Rivers 20 min ago
 DNR reports: collected today
```

- **Best picks first:** Go first, then by score, then the earlier one. At most five full cards, one per water and species, and only for a Go, Good or Maybe. "More picks" lists the rest as one-line rows, 10 at a time, that open to the full card.
- **The time on each card:** that group's best-scoring window, or the soonest if several tie (the owner's choice, December 24, 2026). "Other times" lists up to two others within 5 points of the best, soonest first, never a Stay home. Cards are ordered by that best window. Windows with less than an hour left are left out. Times are shown to the nearest quarter hour.
- **Warnings** come right under the label on a card.
- **No Go, but something is Good or Maybe:** "No Go picks this week," then "Here are the best Good picks" or "Here are the best Maybes." If only the filters hide the Go picks: "No Go picks with these filters," with a button to clear them.
- **Nothing scores 45 or more:** the page leads with "Nothing's worth the drive this week," then shows one card, the best of a poor set, labeled as such. The others are under "More picks."
- **Labels:** see "What Go means." The score is a ranking, not a percent chance, and the page says so. A Good pick says why it isn't Go:
  - No report: "Conditions look good, but there's no recent Good report from the DNR."
  - A report that isn't good or recent enough: "Conditions look good, but the DNR reports aren't good or recent enough for a Go."
  - An ice pick that would otherwise be Go: "Ice fishing is never marked Go, because the app can't tell if ice is safe."
- **DNR rating:** every card shows it on its own line, or "No recent DNR report for this fish."
- **Reasons:** each pick shows the three things besides the report that moved its score most, good or bad.
- **Access:** "Shore only" when the ramp is closed or not recommended, and "Boat only" for water with a boat and no shore access. Ice picks show neither.
- **Filters:** species, shore or boat, and when you can go (any day, weekends, or evenings and weekends). The page remembers the choices.
- Labels use words as well as color. Text is large, and buttons are easy to tap.

## Hourly graph

Added December 24, 2026. The owner asked for an hourly score over the next 48 hours, drawn as a line graph, red for stay home to green for fish **(D)**. The rest of this section is a proposal.

- **Top of the page:** the score now with its fish, water and warnings, then whether a later hour is at least 5 points better, and for what and where. If nothing reaches 45, it says fishing looks poor, in plain words rather than by naming the labels. Nothing sits above it but the title: the setup questions and "How did it go?" are under "My trips," with one line at the top when picks are waiting to be logged.
- **Layout:** the fish scores for the chosen hour sit just above the graph and that hour's details just below, so a tap changes what's next to it. The 45 and 65 limits are named beside the graph, and the best and chosen hours always show their number.
- **Each hour's score** is the best water and fish for that hour, following the fish and access filters but not "When." It uses the pick score, with light blended over the 2 hours around each boundary, then multiplied by the weather factors below. Cards don't use the weather factors, so an hour can score lower than its card; the detail under the graph shows both parts.
- **Its title says it covers all waters (D)**, or the ones that fit the From menu, and names the fish if one is chosen. The detail card says "Best pick now" for the current hour, "Best pick" for others, and lists up to three picks with the same score, with their warnings.
- **One line per fish (D)**, with a legend that gives each fish's score at the chosen hour. The numbers on the graph are the best fish's. On the overall graph a fish's line is its best water for that hour. Each line has an outline in the page's background color, because some of the colors fall under 3:1 contrast against the light bands. Line colors were checked against each other for color blindness and avoid the red, amber and green of the background bands. The small location graphs still show only the best score, colored red to green.
- **Colors and labels:** the background is red under 45 (Stay home), amber from 45 (Maybe), green from 65. Green says "Go" only when the pick meets the Go rule, otherwise "Good." A Go wins a tie. When a higher score is only Good, the top line and the detail also name the best Go for that hour, as backed by a DNR report.
- **Weather that doesn't change the rounded score** is neither counted nor listed.
- **Blocked hours** (lightning, very high rivers, ice) score 0 with the reason. Hours with a missing forecast are gaps.
- **Missing gusts or feels-like** take nothing off, so the score may be too high. That hour gets a gray stripe and a "?", the detail says the real score may be lower, and it's never named as the best hour or used to order the waters.
- **By location (D):** each water has its own graph under the overall one, scored the same way from its own best fish. Waters are ordered by their best hour, after any the person has pinned, which are saved on the phone. Five show at first, or every pinned one if that's more. Each has a small graph that opens to the full one; the small graph is left out when every hour is Stay home. Waters with no hour to fish are listed with the reason.
- Hours aren't saved for the trip log.

| Weather | Points (value, then factor), straight line between |
|---|---|
| Gusts, mph | 15: 1, 25: .85, 35: .60, 45: .30 |
| Feels like, °F | -10: .40, 10: .70, 32: .90, 50: 1, 88: 1, 100: .75 |
| Rain or snow | light .92, moderate .80, heavy or freezing .60 |

**These factors are judgment.** They describe comfort for the person fishing, not whether fish bite.

## Waters

All are roughly within 45 minutes of Cedar Rapids, except the two at Delhi and Iowa Lake, which are a little farther. Species come from the DNR's page for each water. Abundance is how common the fish is there: strong 1.0, moderate 0.85, low or unknown 0.65.

| Water (DNR code) | Scored species and abundance | Access | DNR reports |
|---|---|---|---|
| Lake Macbride (MAC52) | crappie 0.85, walleye 0.85, largemouth 0.85, bluegill 0.65, catfish 0.65 | shore, boat | yes |
| Pleasant Creek Lake (PLC57) | walleye 1.0, largemouth 1.0, bluegill 0.85, crappie 0.85, catfish 0.85 | shore, boat | yes |
| Coralville Reservoir (COR52) | catfish 1.0, largemouth 0.85, crappie 0.65, bluegill 0.65, walleye 0.65 | boat | yes |
| Cedar River, La Porte City to Cedar Rapids (RCR57) | catfish 0.85, walleye 0.85, largemouth 0.65, bluegill 0.65 | shore | yes |
| Cedar River, Cedar Rapids to Moscow (RCR16) | catfish 0.85, walleye 0.85, largemouth 0.65, crappie 0.65, bluegill 0.65 | shore | yes |
| Iowa River below Coralville Dam (RIR52) | walleye 0.85, catfish 0.65 | shore | yes |
| Wapsipinicon River, Troy Mills to Oxford Junction (RWR53) | walleye 1.0, catfish 0.85, northern pike 0.85, largemouth 0.65, crappie 0.65, bluegill 0.65 | shore | yes |
| Maquoketa River below Delhi Dam (RMR28) | walleye 1.0, catfish 1.0 | shore | yes |
| Iowa Lake, Iowa County (IOW48) | bluegill 0.85, crappie 0.85, largemouth 0.85, catfish 0.85 | shore, boat | yes |
| Hannen Lake (HAN06) | bluegill 0.85, largemouth 0.85, crappie 0.65, catfish 0.65 | shore, boat | yes |
| Central Park Lake (CEN53) | bluegill 0.85, largemouth 0.85, crappie 0.65, catfish 0.65 | shore, boat | yes |
| Kent Park Lake (KEP52) | bluegill 0.85, crappie 0.85, largemouth 0.85, catfish 0.65 | shore, boat | no |
| Prairie Park Fishery (PPF57) | bluegill 0.85, crappie 0.85, largemouth 0.85, catfish 0.65, walleye 0.65 | shore, boat | no |
| Lake Delhi (DEL28) | crappie 1.0, largemouth 0.85, bluegill 0.85, catfish 0.65, walleye 0.65 | shore, boat | no |
| Rodgers Park Lake (ROG06) | crappie, bluegill, largemouth, catfish: all 0.65 | shore, boat | no |
| Terry Trueblood Lake (SAL52) | crappie, bluegill, largemouth, catfish, walleye: all 0.65 | shore, boat | no |
| Cedar Lake (CEL57) | catfish, largemouth, bluegill, crappie: all 0.65 | shore | no |
| Seminole Valley Park Lakes (SVP57) | crappie, bluegill, largemouth, catfish: all 0.65 | shore | no |
| Mount Vernon Quarry (MVQ57) | bluegill, largemouth, catfish: all 0.65 | shore | no |

Abundance is a judgment from DNR summaries. The Macbride, Pleasant Creek and Coralville summaries are from September 2026; Lake Delhi's is from December 2025; Kent Park, Prairie Park, Iowa Lake and Hannen Lake are from 2019. Waters with no summary use 0.65. River abundance is the weakest: the DNR's river pages have only short summaries, from 2016 (Cedar, Wapsipinicon), 2019 (Iowa) and December 2025 (Maquoketa, and the Cedar below Cedar Rapids).

Six values were nudged on December 30, 2026, because that fish was rated better or worse there than at the other waters, at similar water temperatures, in 35 DNR weekly reports from 2016 to 2025. Up: Wapsipinicon walleye (8 ratings), Iowa Lake catfish (15), and Central Park bluegill and largemouth (7 each). Down: Macbride walleye (35) and crappie (33), even though the DNR's summary calls both strong there. The counts are small, and staff at different waters may not rate alike.

**Northern pike (D)** was added on December 30, 2026, on the Wapsipinicon only and always at low confidence. The DNR calls the pike there "impressive" (a 2016 summary) and lists stockings from 2016 to 2022, but the 456 old ratings were collected only for the other five fish, so its curve hasn't been checked against anything local. That's also why its abundance is 0.85, not 1. Pike elsewhere are still listed without a score.

**Other fish.** When a DNR report mentions a species the app doesn't score, such as wiper, white bass or musky, the water shows "DNR also reports: wiper, Fair." These don't get a score because we have no feeding data good enough to support one.

**District notes (D)** were added on December 30, 2026. DNR staff write a short note about each district, and two cover these waters: Macbride (the Cedar, Iowa and Wapsipinicon rivers and most lakes here) and Manchester (the Maquoketa River and Lake Delhi). The page shows each one under 14 days old, with its date and who wrote it. They're too general to count toward a score, a Go or an ice check. A note that mentions ice is followed by "The app can't tell if ice is safe. Check it yourself." Staff names and phone numbers are left out.

The Wapsipinicon was added on December 24, 2026. Its DNR reports are on the Jones County page. Smallmouth bass and northern pike are two of its best fish, but they aren't scored. The stretch above Troy Mills is left out.

The Maquoketa River below Delhi Dam and Lake Delhi were added the same day. The river's DNR reports are on the Delaware County page and cover the whole river above Monticello. All bass are catch and release for about 4.5 miles below the dam, so its cards say so. Smallmouth bass are a main draw there but aren't scored.

The Cedar River from Cedar Rapids to Moscow, Iowa Lake, Hannen Lake and Central Park Lake were added on December 25, 2026, because the owner asked for more places **(D)**. The page calls the two Cedar stretches "Cedar River above Cedar Rapids" and "Cedar River below Cedar Rapids." Both use the same gauge and sensors, which are all at or above Cedar Rapids, so they're a rougher guide downstream. The three lakes only get DNR reports in some weeks, so they'll often have none. All four share the Cedar Rapids forecast, like every other water.

## How the score works

Every combination of water, species and time window over the next 7 days gets a score from 0 to 100:

```
science = 100 x temperature x light x abundance x river adjustment   (max 100)
score   = science x (1 - w)  +  report x light x w
w       = 0.5 x (1 - report age in days / 21), never below 0
```

With no DNR report for that water and species, `w` is 0 and the science score stands alone. A Good or Excellent report never lowers a score: if the blend comes out lower, the science score stands.

### What Go means

**(D)** Go needs a good report:

- **Go:** a score of 65 or more, and the newest usable DNR rating for that fish at that water is Good or Excellent and 14 days old or less today.
- **Good:** any other score of 65 or more, on the cards and the graphs alike **(D)**, December 25, 2026. Before that, cards said Maybe.
- **Maybe:** 45 to 64.
- **Stay home:** under 45.
- **Ice picks are never Go,** whatever the score and report.

By score alone, and with the temperature curves used until December 30, 2026, a year of real weather gave a Go every day from April 8 to November 22, with about 42 a day in July. Weather can't separate one summer day from the next, but local reports can. So Go will be rare, and the eight lakes without DNR reports can't be Go.

### Temperature

Straight-line interpolation between these points (water in °C, then factor):

| Species | Points |
|---|---|
| Walleye | 0: .30, 7: .55, 12: .80, 16: 1, 21: 1, 25: .65, 29: .20 |
| Channel catfish | 0: .05, 4.4: .15, 10: .30, 18: .60, 21: .80, 26: 1, 29: 1, 33.5: .10 |
| Largemouth bass | 0: .15, 10: .35, 13: .70, 18: 1, 24: 1, 27: .80, 30: .60, 36: 0 |
| Crappie, black and white | 0: .40, 7: .55, 12: .80, 16: 1, 20: 1, 24: .75, 28: .45, 30: .30 |
| Bluegill | 0: .35, 10: .50, 20: .85, 24: 1, 27: 1, 30: .50, 35: 0 |
| Northern pike | 0: .35, 6: .50, 10: .70, 15: 1, 21: 1, 25: .55, 29.4: .10 |

Northern pike's curve is a judgment. Growth is best at 19-21°C and 29.4°C is lethal, but the best range starts at 15°C, because the DNR says pike are more active in cool water, and because the other cool-water fish here rated best a little below their growth peak.

The catfish and bluegill ranges come from growth studies. **Crappie, walleye and bass were changed on December 30, 2026,** because fish aren't always caught best where they grow best. Their curves were drawn by hand to fit 456 ratings in 35 Iowa DNR weekly reports from 2016 to 2025, for waters in the app.

The check took pairs of ratings from different reports where one was better, and asked how often the temperature factor picked the better one. A coin flip gets 50%.

| Species | Old curve | New curve |
|---|---|---|
| Crappie | 61% | 74% |
| Walleye | 66% | 72% |
| Largemouth bass | 49% | 74% |

The new curves were drawn after seeing those ratings, so expect less on new ones. The ratings are staff opinions, not measured catches, and 314 of the 456 use an estimated water temperature: another water's reading that week, or a typical one for the date. Season and temperature move together, so part of the effect may be spawning.

**The cold-water values are still judgment.** Studies measure growth, which stops in cold water, but walleye, crappie and bluegill are still caught through the ice. Walleye is lowest of those three near freezing because Wisconsin ice anglers caught them at about a third of the open-water rate, against a little over half for bluegill and crappie.

### Light

| Species | Dawn | Day | Dusk | Night |
|---|---|---|---|---|
| Walleye | .72 | .55 | 1 | .85 |
| Channel catfish | .70 | .50 | .90 | 1 |
| Largemouth bass | 1 | .75 | 1 | .60 |
| Crappie | .80 | .70 | 1 | .85 |
| Bluegill | 1 | .80 | .85 | .40 |
| Northern pike | 1 | .75 | 1 | .40 |

- **Dawn** is 1 hour before sunrise to 2 hours after. **Dusk** is 2 hours before sunset to 1 hour after. **Day** is between them. **Night** is the end of dusk to midnight.
- **Clouds** raise the Day value for walleye and bass by up to .15, in proportion to cloud cover.
- **Day is split in two** at midpoint, morning and afternoon, so one storm or cloudy spell doesn't decide the whole day.
- Windows already over, or with less than an hour left, are not shown as picks. They move to "How did it go?" (see Trip log).

### River adjustment

Applies to the rivers only, using the change in flow over the last 24 hours:

- Catfish: x1.1 when flow is up 5-25%, x0.9 when it's down more than 5%.
- Every species: x0.7 when flow is up more than 25%.

It applies to windows in the next 48 hours, because we have no flow forecast.

### DNR reports

Ratings become: Excellent 95, Good 80, Fair 55, Slow 25. "Status Unsure," a rating we don't recognize, or a rating with no date doesn't affect the score. Black and white crappie share one score, using the newer report; if they have the same date, the average, which counts toward Go when it's at least Good's 80.

### Confidence

Starts at high and drops one step for each of these, to a minimum of low:

- Water temperature is estimated, not measured.
- There's no DNR report for that species and water within 21 days.
- The window is more than 3 days away.

Northern pike is always low, and the page says why wherever a pike pick is shown in full.

## Water temperature

- **Cedar River, both stretches:** use the USGS sensor at Palo (05464420). The one at Vinton (05464315) was the backup until December 30, 2026. It read 3°C warmer than Palo in November and 6°C warmer in December, so now only a cold reading from it counts, and only for ice.
- **Everything else:** estimate from past air temperature with a running average: `water = water + (that day's average air - water) / days`, starting 60 days back, with a floor of 0.5°C. Use 4 days for rivers and 7 for lakes.
- **River correction:** when a river has no reading of its own to use, correct today's estimate by how far off the river estimate is at two guide sensors: Palo, and the Turkey River at Garber (05412500, about 55 miles north). With both, use their average. With one, use half of it. Later days carry on from there. It's still shown as estimated.
- **Iowa River below Coralville Dam:** estimate it like a lake (7 days and the summer warm-up below), because the water comes out of Coralville Lake. Correct it by half of Palo's gap only; the Turkey River didn't help there.
- **Lakes in summer:** add up to 2°C to the air temperature first, rising from nothing on May 1 to 2°C on June 1, and falling from August 31 to nothing on October 1.
- **Coming days:** run the same average forward with the forecast. For the Cedar, start it from today's sensor reading.
- **DNR reading:** if a DNR report from the last 7 days gives a water temperature, start from that instead, unless it's more than 4°C from the estimate for its date.
- **Reject a sensor reading** if it's older than 6 hours, is blank or below -5°C (such as the "no data" value -999999), or is more than 4°C from the estimate. A reading from -5 to 0°C counts as 0, because sensors in icy water can read slightly low.
- **Missing air temperature:** a day with no air temperature and no reading of its own gets no picks: "Forecast is missing."

**The ice checks also count a slower, plain estimate:** 7 days for rivers and most lakes, 14 for the deeper ones (Macbride, Pleasant Creek, Prairie Park, Iowa Lake, Hannen), with no summer warm-up or river correction. That was the only estimate until December 30, 2026. Keeping it means the changes above can add an ice warning but not remove one.

**Tested on past readings, December 30, 2026.** Each number is how far off the estimate typically was, in °C. All used Cedar Rapids air temperatures, as the app does, except the last row, which used each lake's own.

| Water | Before | Now |
|---|---|---|
| Cedar at Palo, 2020-2026, estimate only | 1.7 | 1.4 |
| Wapsipinicon near Central City, 2017-2022, 684 days | 1.9 | 1.1 |
| Iowa River at Iowa City, 2014-2017, 812 days | 2.9 | 1.6 |
| Cedar at Waverly, 2012-2026 | 1.4 | 0.8 |
| Maquoketa near Green Island, 2014-2018 | 2.0 | 1.1 |
| Turkey River, 2012-2026, corrected by Palo only | 1.7 | 1.1 |
| Old Mans Creek near Iowa City, 2012-2015 | 1.6 | 1.1 |
| North Fork Maquoketa near Fulton, 2012-2014 | 1.7 | 1.0 |
| Two small streams | 1.9 to 2.0 | 1.8 to 1.9 |
| Eight lakes in the app, 676 DNR samples since 2000 | 2.8 | 1.3 |
| Spirit Lake and West Okoboji, 2018-2023 | 1.2 to 1.6 | 1.0 to 1.2 |

- River rows after the first are days when Palo also had a reading. The 4 days and the summer warm-up were chosen on other lakes and earlier years. The river correction was chosen on these rivers, so expect a little less from it.
- The eight lakes are Macbride, Pleasant Creek, Coralville, Iowa Lake, Hannen, Central Park, Kent Park and Delhi, which has only 6 samples. Using 7 days instead of 14 for the deeper ones was chosen from these samples.
- DNR samples are taken by day, when the surface is warmest, so part of the old gap is that. In April and May the lake estimate still runs about 2.5°C cool.
- The Wapsipinicon and Iowa City readings are from University of Iowa sensors (IIHR—Hydroscience & Engineering, through IWQIS). Neither has reported a temperature since 2022, so they're for testing only. Treating the Iowa River like a lake was chosen after seeing its readings. It improved both halves of them, 2014-2015 and 2016-2017.
- At Iowa City two separate sensors agreed within 0.1°C, and nine DNR samples from Coralville Lake were 0.1 to 1.0°C cooler on the same days. The estimate there still runs about 1.3°C cool.
- On December 30, 2026, no University of Iowa sensor on the app's waters was reporting temperature. The other live USGS ones are too far, on the Mississippi or Des Moines, or don't act like a river here: Morgan Creek is a small stream, and one is a well.

## Basic checks

These warn or block; they don't change the score. A blocked window is skipped and that water's next best window is used. If all of a water's windows are blocked, it's listed under "Not recommended" with the reason.

| Check | What happens |
|---|---|
| River flow above its 10-year 90th percentile: 15,100 cfs on the Cedar at Cedar Rapids (used for both stretches), 6,100 cfs on the Iowa below the dam, 3,990 cfs on the Wapsipinicon near Anamosa, 608 cfs on the Maquoketa at Manchester | Blocked for the next 48 hours: "River is very high." Later days show "Very high now, check again before you go." |
| Flow up more than 25% in 24 hours | Warning: "Rising fast" |
| Thunderstorms forecast in any hour of the window | Blocked: "Lightning risk" |
| Gusts of 30 mph or more, up to the hour that ends the window | Warning; blocked for boat-only waters |
| Wind chill below 0°F | Warning |
| Gust or feels-like value missing for any hour | Warning: "Wind forecast is missing"; a missing gust blocks boat-only waters |
| River level known, but not its 24-hour change | Warning for the next 48 hours: "River trend unknown" |
| DNR says ramp is closed or not recommended | Treated as shore-only, except for ice picks, which don't need a ramp |

**Ice.** The DNR's ice condition always beats our estimate. Its date is the newest date anywhere in that water's entry; with no date, it counts as out of date. The limit is 4°C rather than something nearer freezing because the estimate can be several degrees off. Every ice decision, except "cold since the report" below, uses the coldest of the plain estimate, the temperature shown, and an estimate started from each colder sensor reading (under 6 hours old) or DNR reading (from the last 7 days). A cold reading counts here even when it's too far from the estimate to show, unless that estimate is above 12°C, where ice isn't plausible. So a warm reading can't switch off a warning, and a cold one can switch it on. A day with no air temperature and no reading doesn't count toward the 7 days below.

"Thawed" below means that value was above 4°C on each of the last 7 days, including today. A status that allows fishing counts as current only if it will be under 14 days old on the day of the window. One that forbids it, including "Fishable" on a river, counts its age from today.

"Cold since the report" means the water was at or below 4°C on every day from the report's date through the day of the window, going by the warmer of the plain estimate and the temperature shown. The coldest value is the cautious choice for warnings, but here it would let one cold reading keep ice picks going. A day with neither an air temperature nor a reading counts as warm. One warm day ends ice picks even if the water turns cold again, because new ice on thawed water is thin.

| Situation | Lakes | Rivers |
|---|---|---|
| DNR says "Fishable," current, cold since the report | Ice fishing picks only, with "The app can't tell if ice is safe. Check thickness yourself." | No picks |
| DNR says "Fishable," current, not cold since the report, and either not thawed or 4°C or lower that day | No picks: "The DNR reported ice, but the water may have warmed since." | Same |
| DNR says "Fishable," current, thawed, water above 4°C that day | Treated as no current status | Same |
| DNR says "Not Recommended," or an unknown status | No picks, whatever the estimate says | No picks |
| DNR says "None," current, water 4°C or lower | Open-water picks, with "Ice may be forming. Stay off it." | Same |
| No status, or an old "Fishable" or "None," water 4°C or lower | No picks | Picks, with "Ice is possible. Stay off it." |
| DNR says "None," current, water above 4°C | Normal | Normal |
| No current status, water above 4°C | No picks unless thawed | Normal |

This means the eight lakes without DNR reports drop out once their estimate falls to 4°C, usually from late fall until it has been above 4°C for a week in spring. That's deliberate: we'd be guessing about ice. The page says so.

## Lures

Chosen by species and water temperature. If a DNR comment for that water and species is under 21 days old, show it first, credited and dated, above the lure.

| Species | Below 10°C (50°F) | 10-20°C (50-68°F) | Above 20°C (68°F) |
|---|---|---|---|
| Walleye | Jig with a minnow, slow near bottom | Jig with a minnow or soft plastic | Nightcrawler rig, or a crankbait |
| Channel catfish | Cut bait in deep holes | Cut bait or dead minnows | Prepared bait or cut bait |
| Largemouth bass | Jerkbait with long pauses | Spinnerbait or jerkbait | Soft plastic worm; topwater at dawn and dusk |
| Crappie | Small jig with a minnow, slow | Small jig or minnow under a bobber, near brush | Small jig, deeper, around brush |
| Bluegill | Tiny jig with a waxworm | Small jig or worm under a bobber | Worm under a bobber, or a small surface fly |
| Northern pike | Large minnow under a bobber | Flashy spoon or spinner | Flashy spoon along weed edges, in the cooler hours |

These are common practice, not research, except that walleye bait comes first because 66% of live-bait trips caught walleye in the Escanaba Lake study, against 39% with artificial bait only. The builder should check them against the DNR's species pages.

## Trip log

- **The page saves each pick it shows as a full card, including ones opened from "More picks"**, with its score and label at the time, so results are judged against what it really said. Unlogged ones are dropped after 14 days.
- **"How did it go?"** sits under "My trips" when a saved pick's window has ended, until 3 days after it started, and the top of the page links to it. One tap on "Caught fish" or "Nothing" logs it. "Didn't go" clears it without counting it, and isn't included when trips are copied. All three can be undone. Picks not logged are ignored, not counted as failures.
- **"Add a trip"** records trips that weren't picks: date, water, species, result.
- **Starting point:** "My trips" asks, once and optionally, "Of your last 10 trips, about how many caught fish?" It's a rough memory, but it's the only comparison we have.
- **"My trips"** lists them with a tally, such as "Go picks: caught fish on 2 of 3. Good picks: 3 of 6. Maybe picks: 4 of 9. Before the app: about 3 of 10." A part with no trips is left out. It adds: "This counts picks you logged, so one outing can count more than once." With neither, it says "No Go, Good or Maybe picks logged yet," or how many trips are logged if there are others.
- **Storage:** trips stay only on the phone, and phones can clear website data. The page suggests adding it to the home screen before the first trip is logged. "Copy my trips" exports them as text, and "Restore" reads that text back in.

## How it's built

These are builder-facing calls, made on the owner's behalf:

- **Page:** plain HTML, CSS and JavaScript, with no framework. It reads weather and rivers live each time it opens.
- **Weather:** Open-Meteo only, replacing the National Weather Service source discussed earlier. One request covers past and forecast temperature, cloud, wind, storms, sunrise and sunset, with no key. It's free for non-commercial use.
- **Rivers:** the new USGS service, `api.waterdata.usgs.gov`. The older `waterservices.usgs.gov` closes on February 22, 2027, so don't use it. Flow comes from 05464500 (Cedar), 05453520 (Iowa), 05421740 (Wapsipinicon) and 05416900 (Maquoketa at Manchester, upstream of Lake Delhi, the nearest live gauge). Palo returns more than one temperature series, and one is blank and out of date, so take the newest reading that has a value.
- **Daily helper:** a scheduled GitHub Actions job runs one script each morning. It requests the DNR's Linn, Johnson, Jones, Delaware, Cedar, Iowa and Benton county report pages, pulls out ratings, dates, comments, ice and ramp conditions, and saves one data file beside the page. An eighth request reads the district notes from the statewide page, `FishingReport` with no county.
- **Hosting:** GitHub Pages, which is free. Free hosting needs a public repository, so the page, code and collected DNR reports would all be public. Trips are never sent there, and nothing personal goes in the repository.

The DNR pages are `https://programs.iowadnr.gov/lakemanagement/FishingReport?County=57` (Linn), `County=52` (Johnson), `County=53` (Jones), `County=28` (Delaware), `County=16` (Cedar), `County=48` (Iowa) and `County=6` (Benton). Only Linn and Johnson can be counted on to have a report every week, so a week without any from the others doesn't fail the run. Each water is a heading linking to `LakeDetails/<code>` or, for rivers, `RiverStreamDetails/<code>`. Each species is a line such as "Black Crappie - Slow" followed by a comment that usually ends "Last updated on 12/22/2026".

**Test first:** whether the DNR site accepts requests from GitHub's servers. We've only tried it from the owner's computer. If it's refused, stop and come back to the owner; don't work around it.

**DNR permission.** We found no posted rule against collecting these reports, and no clear permission. The helper makes eight requests a day and the page credits and links to the DNR. The owner may want to email the DNR before relying on it.

### When something fails

| Problem | What the page does |
|---|---|
| DNR page changes or is down | Helper keeps the last good file and the job is marked failed. Old reports fade out by age. The page says "DNR reports: last collected [date]." |
| District notes missing | The rest is saved as usual, the job logs it, and the page leaves the notes out. |
| River data missing | Rivers use estimated temperature, no flow adjustment, and "River level unknown, check before you go." |
| Weather missing | No picks. Says to check the signal, with a retry button. |

## The science

| Finding | Source | Used for |
|---|---|---|
| Predicted walleye trip success was .47 at dusk, .34 at dawn, .26 by day. Darker days did better. Night wasn't covered. | [Escanaba Lake study, 2003-2015](https://doi.org/10.1371/journal.pone.0257882) | Walleye light, cloud |
| Pressure trend and rain were tested, and neither was highly weighted in any analysis. | Same study | Leaving out pressure |
| Moon position was linked to more successful trips, but not to a higher catch rate on successful ones. One northern Wisconsin lake. | Same study | Leaving out moon |
| Best growth: walleye 20-24°C, none below 12. | [Federal habitat report](https://www.arlis.org/docs/vol1/AK_Heritage/FWS/OBS/82/FWS-OBS-82-10-56.pdf) | Temperature |
| Best growth: catfish 26-29°C, poor below 21, none below 18. Adults move to feed at night. | [Federal habitat report](https://pubs.usgs.gov/publication/fwsobs82_10_2) | Temperature, light |
| Best growth: largemouth 24-30°C, very little below 15. | [Federal habitat report](https://www.usgs.gov/publications/habitat-suitability-index-models-largemouth-bass) | Temperature |
| Best growth: young black crappie 22-25°C, none below 11 or above 30. | [Federal habitat report](https://pubs.usgs.gov/publication/fwsobs82_10_6) | Temperature |
| Best growth: bluegill near 27°C, none below 10 or above 30. | [Federal habitat report](https://pubs.usgs.gov/publication/fwsobs82_10_8) | Temperature |
| Iowa DNR staff rated crappie and walleye best in water of about 60-69°F and bass at 60-77°F, and all three lower at 78°F and up. | Iowa DNR weekly reports, 2016-2025, such as [October 10, 2024](https://content.govdelivery.com/accounts/IACIO/bulletins/3b9dd00) | Temperature |
| Nets caught few black crappie in seven Minnesota lakes once spring water passed 20°C. | [Minnesota DNR, 2020](https://files.dnr.state.mn.us/publications/fisheries/investigational_reports/566.pdf) | Temperature |
| Wisconsin catch rates, ice against open water, in fish per hour: walleye .06 and .18, bluegill .62 and 1.12, black crappie .21 and .36. Read as an abstract only. | [Creel surveys, 1990-2020](https://www.sciencedirect.com/science/article/abs/pii/S0165783623000711) | Temperature |
| Bass feed much less below 50°F, feed actively in the shallows at 55-62°F, and avoid water above 80°F. | [Iowa DNR](https://iowadnr.gov/things-do/fishing/iowa-fish-species/largemouth-bass) | Temperature |
| Catfish feeding picks up above 40°F. Rising water helps, falling water hurts. | [Iowa DNR](https://iowadnr.gov/things-do/fishing/iowa-fish-species/channel-catfish) | Temperature, river |
| Catfish feed actively from sundown to about midnight at 50-94°F. | [Florida Museum](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/ictalurus-punctatus) | Light |
| Black crappie moved least by day, and more from evening to morning. Movement, not bites. Read as an abstract only. | [Brant Lake, South Dakota, 1991](https://scilit.com/publications/e2e09d7ecaf7561c908a123d6eb0faa1) | Light |
| Crappie feeding peaks in the evening. | [Wisconsin DNR](https://dnr.wisconsin.gov/sites/default/files/topic/Fishing/Species_crappie.pdf) | Light |
| Bluegill catch in nets was highest around dawn. Read as a search summary only. | [Shoup and others, 2004](https://agriculture.okstate.edu/departments-programs/natural-resource/research/natural-resource-labs/shoup-fisheries-management-and-fisheries-ecology-lab/site-file/documents/publications/shoup-et-al-2004.pdf) | Light |
| Best growth: northern pike 19-21°C. Lethal at 29.4°C. Swim most near 20°C, less below 6°C. Hunt at dawn and dusk, inactive at night in one Alberta lake, and feed by day in winter, which the app doesn't model. | [Fisheries and Oceans Canada, 2009](https://waves-vagues.dfo-mpo.gc.ca/Library/337844.pdf) | Temperature, light |
| Northern pike are more active in cool months and the cooler parts of summer days. They hit live bait and flashy spoons or spinners. | [Iowa DNR](https://www.iowadnr.gov/things-do/fishing/iowa-fish-species/northern-pike) | Temperature, lures |

**Weakest parts:** everything about northern pike, bass light values, all cold-water values, abundance, and the weight given to DNR reports, including the 14-day limit for Go. They're reasonable starting points, not findings. The page should link to a short "How this works" section that says so.

## Checks before it's called done

1. Score tests: each species at known temperatures and windows; the report blend at 0, 10 and 21 days old; a Good report never lowering a score; no result outside 0-100.
2. Season check for a moderate-abundance water with no report. At 25°C, catfish at night scores over 65 but is Good, not Go, and at midday is under 45. At 1°C, every species is Stay home. Over a year of real weather, there's no Go at all without reports or when every report is Slow.
3. Sensor rejection: a reading of 8.9°C against an estimate of 1°C is ignored.
4. DNR reader tests against saved copies of the county pages, including a water with no fish reports, a blank temperature and an unknown rating.
5. Each failure in "When something fails," simulated.
6. Every row of the ice table, for a lake and a river, including a status that turns 14 days old during the week, and a thaw followed by a refreeze.
7. A pick shown on Saturday can still be logged on Sunday with Saturday's score, and copied trips restore exactly.
8. A real look at the live page at phone size, in bright and dark settings.

## Left to the builder

File layout, visual style within the rules above, exact wording of reasons, the script's language, and the helper's run time.
