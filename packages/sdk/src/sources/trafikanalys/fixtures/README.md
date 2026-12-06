# Trafikanalys fixtures

Recorded from `https://api.trafa.se/api` on 2026-12-06 (Europe/Stockholm),
with `lang=sv`. Source: Trafikanalys; free to reuse with attribution.

- `products.json`: `/structure` (no query), reduced from 90 products to 5.
- `structure.json`: `/structure?query=t10011`, reduced: only two products,
  only the variables `ar`, `drivm` and the four measures, at most four
  values or sub-items each.
- `data-measures.json`: `/data?query=t10011|itrfslut|nyregunder|ar:2023,2024`, unmodified.
- `data-dimension.json`: `/data?query=t10011|itrfslut|ar:2024|drivm:101,102`, unmodified.
- `data-error.json`: `/data?query=t10011|itrfslut|ar:2024|xxx`, unmodified (HTTP 200 with `Errors`).
- `data-no-selection.json`: `/data?query=t10011`, unmodified (no columns, no rows).

Not recorded: an unknown filter value, such as `ar:1900`, makes the API answer
HTTP 500 with a .NET stack trace. The tests use a synthetic 500 for that case.
