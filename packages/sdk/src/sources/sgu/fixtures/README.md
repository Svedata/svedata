# SGU fixtures

Recorded from `https://api.sgu.se/oppnadata/grundvattennivaer-observerade/ogc/features/v1`
on 2026-12-06 (Europe/Stockholm). Licence: CC0 1.0.

- `stations.json`: `collections/stationer/items?f=json&limit=3&filter=lanskod='05'`, unmodified.
- `levels.json`: `collections/nivaer/items?f=json&limit=1000&filter=platsbeteckning='1000_2' AND obsdatum>='2015-01-01' AND obsdatum<='2015-12-31'`, unmodified. The server does not sort, so the order here is the order it returned.
- `levels-empty.json`: the same query for a station id that does not exist, unmodified.
