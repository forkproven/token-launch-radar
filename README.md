# Longwatch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [“Build the best token launch radar”](https://make.fun/bounty/token-radar-01).

Longwatch Radar ranks the snapshot's pre-token protocols by what each one's token would be worth if it launched on the record as it stands, and writes a seven-step farm plan for every row. It reads all 758 protocols, ranks 201 of them — every one of the 40 watchlist names among them — and sets the 128 protocols whose token already trades aside as the calibration set.

The valuation (model `longwatch-1`, in `lib/model.ts`) is derived from the snapshot's own numbers, never from a list of names:

- **Category multiple.** For each category, the median market-cap-over-TVL of the protocols in that category whose token already trades, clamped to 0.03–1.50. A category with fewer than three traded peers falls back to its family, then to the global median.
- **Growth factor.** The 7-day TVL change (a percentage), clamped to −40%…+60%, mapped to `1 + 0.6 × pct/100` with a floor of 0.55.
- **Maturity factor.** 0.70 on day one, rising to 1.20 at four years — time survived with no token is evidence.

A protocol counts as already tokenised when the snapshot records a gecko id or a symbol for it (its market cap may still be missing). Bridges, canonical bridges, liquid staking/restaking wrappers and exchange house products are not ranked: they are conduits of assets that already trade, not launches of their own.

The dashboard (`dashboard/`) is a dark radar page: a sortable, filterable board (text, category, chain, watchlist-only, minimum TVL), a detail view per protocol showing the valuation arithmetic and the farm plan, a Live tokens tab with the calibration set, and an open Method page. The three screenshots in `screenshots/` show the board, one protocol's detail, and the watchlist-only filter.

Run it the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only, no network) reads the snapshot, writes `board.json` and `data.js`, copies `dashboard/` and `screenshots/`, and writes `dossier.json` last. Two runs on the same snapshot are byte-identical.

License: MIT.
