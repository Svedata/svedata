# Livsmedelsverket fixtures

Recorded from `https://dataportal.livsmedelsverket.se/livsmedel/api/v1` on
2026-12-06 (Europe/Stockholm). Licence: CC BY 4.0, source Livsmedelsverket.

- `catalog.json`: `GET /livsmedel?offset=0&limit=3000&sprak=1`, reduced to 26
  real entries. `_meta` counts were adjusted to match, `_links` removed.
- `food-702.json`, `food-2124.json`: `GET /livsmedel/{nummer}?sprak=1`
  (an analysed and a calculated food), unmodified.
- `nutrients-702.json`: `GET /livsmedel/702/naringsvarden?sprak=1`, reduced
  from 60 to 9 entries, each entry unmodified.
