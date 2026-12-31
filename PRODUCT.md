# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The project's owner comes first: an angler near Cedar Rapids, Iowa, who has made too many trips where nothing was biting. Friends and family they send the link to come second, and should understand the page without help.

They open the page on a phone, sometimes outdoors in sunlight. The first question to answer is "is it good right now?", with the next better hour if it isn't. Planning the week, with where and when to go, comes second.

## Product Purpose

Answers: which fish is likely to be feeding, where, and in which hours, over the next week? It ranks fish, waters and times, and says so when nothing is worth the drive.

Success: after 10 or more logged picks, Go picks produce fish clearly more often than the owner's trips did before.

## Positioning

Combines published fish science, weather, river conditions and local Iowa DNR reports into one ranking for 15 nearby waters. A pick can't be called Go without a recent Good or Excellent DNR report for that fish at that water. It shows what is estimated, old, missing or a judgment.

## Operating Context

- Checked before a trip: the score by hour for the next 48 hours, overall and for each water, then picks for the next 7 days.
- Filtered by fish, shore or boat, and when the person can go. The graphs ignore the "When" filter.
- After a trip, one tap logs "Caught fish" or "Nothing" against what the page said.
- Weather and river data load live. DNR reports are collected once a day.

## Capabilities and Constraints

- Scores walleye, channel catfish, largemouth bass, crappie, bluegill, and northern pike on the Wapsipinicon only. Other fish in DNR reports are listed without a score.
- **Go** needs 65 or more plus a Good or Excellent DNR report, 14 days old or less. **Good** is any other score of 65 or more. **Maybe** is 45 to 64. **Stay home** is under 45.
- The score is a ranking, never a percent chance.
- Go is rare on purpose. In cold water most scores are Stay home.
- Never say or imply that ice is safe. Ice picks are never Go.
- Missing or doubtful data never removes a warning or makes a pick look safer.
- Graph scores include weather factors and card scores don't, so the two can differ for the same hours.
- Plain HTML, CSS and JavaScript, with no dependencies, framework or build step. Hosted on GitHub Pages from a public repository.
- Trips stay on the person's device.
- Not in this version: alerts, accounts, sharing and detailed water safety.

## Brand Commitments

- Name: Fishing Picks.
- Voice: plain and honest about uncertainty. It never promises a bite.
- Not affiliated with or endorsed by the Iowa DNR, USGS or Open-Meteo.

## Evidence on Hand

- Sources and limits: "How this works" in `index.html`, and `docs/superpowers/specs/2026-12-24-fishing-picks-design.md`.
- Live DNR reports: `data/dnr.json`.
- Page screenshots, made with made-up weather: in the pull requests that changed the page.
- No testimonials, catch-rate results or proof yet that picks improve trips. Don't invent any.

## Product Principles

1. Answer "is it good right now?" first, then the week ahead, then why.
2. Say no when the answer is no. Never force a winner.
3. Show doubt openly: label what is estimated, old, missing or a judgment.
4. Caution wins on safety, above all on ice.
5. Learn from logged trips, including the ones with no fish.

## Accessibility & Inclusion

- Readable outdoors in sunlight, in light and dark, at phone width.
- Large text and buttons that are easy to tap.
- Words as well as color. Fish line colors are checked for color blindness.
