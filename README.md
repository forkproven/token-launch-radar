# Longwatch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [“Build the best token launch radar”](https://make.fun/bounty/token-radar-01).

Longwatch Radar ranks the snapshot's pre-token protocols by a value model **fitted on the snapshot itself**, gives every row a calibrated launch probability and a value range, and prices every farm plan line by line — gas per chain, the bridge in and back out, slippage, and the weekly cadence summed over the whole hold — before netting the odds against the plan's own cost in a Farm / Thin / Skip verdict. It accounts for all 758 protocols in named lanes: 203 ranked (every one of the 40 watchlist names among them), 139 set aside with a stated reason, 128 already trading with a cap on record (the calibration set), and 288 trading with no cap on record.

The valuation (model `longwatch-3`, in `lib/model.ts`) is derived from the snapshot's own numbers, never from a list of names:

- **A fitted size curve.** Least squares of ln market cap on ln TVL over the 128 traded protocols with a cap on record: `ln cap = 6.9646 + 0.5223 × ln TVL`. Value grows with roughly the square root of size, so a flat multiple is wrong by orders of magnitude at the two ends of the board.
- **Held against the flat baseline.** One median multiple (0.2227× TVL) for everyone loses to the curve on every held-out measure: leave-one-out RMSLE ×1.08, walk-forward ×1.13 (oldest half fits, youngest half is tested), mean relative error ×1.65, median relative error ×1.03 — printed on the board's cover strip and in the Validation tab, next to a fitted-versus-actual scatter.
- **Term discipline.** Size squared, seven-day growth, age inside the value fit and per-category premia were all tested in the predecessor model's ablation, on leave-one-out and walk-forward alike, and all were refused. They stay refused: growth is shown on the board as information and is not priced.
- **Launch odds.** A logistic fit over all 758 protocols of whether a token is on record, on age and the category's tokenization rate, Platt-calibrated on out-of-fold scores from a two-fold cross-fit (out-of-fold AUC 0.767).
- **Calibrated ranges.** Each value carries the central 80% band of the fit's residual spread; 83.6% of traded protocols' real caps land inside their own band.
- **Verdicts that net odds against cost.** Farm requires odds of at least 0.78 **and** a whole plan costing at most 30% of the capital it risks; Thin requires 0.70 and at most 75%. On this snapshot: 4 Farm, 23 Thin, 176 Skip.

What is new in `longwatch-3` is the farm plan's costing. The second model's plans netted their steps into one figure; this model's plans are priced from a stated per-chain cost profile — the gas of one ordinary action on the protocol's main chain, the bridge in from Ethereum (the bridge's fee plus the Ethereum gas of the bridge transaction itself, the way back priced the same), and slippage from a stated rule (a 5 bp spread plus linear impact on an assumed active depth of 0.5% of TVL). Each of the eight steps names its own cost and time, and the last step states the plan's running total: the whole plan's cost on its capital, chain by chain. An Ethereum plan and the same plan on Base now differ the way they should — in the open, where a farmer can check them.

A protocol counts as already trading when the snapshot records a gecko id or a symbol for it (its market cap may still be missing). Wrappers and conduits (bridges, canonical bridges, liquid staking and restaking, restaked BTC, CEX entries) and versioned re-releases are set aside with a reason; watchlist members are always ranked.

The dashboard (`dashboard/`, about 31 KB of source — small enough to be read whole) is a dark radar page: an integrity strip restating the countable claims (758 accounted, 203 ranked, 40/40 watchlist, the held-out multiples, range coverage, verdict counts), a sortable, filterable board (text, category, chain, verdict, watchlist-only, minimum TVL), a detail view per protocol with the model's equation for that row, its range band, its costing table and its eight-step farm plan, a Validation tab with the fit equations, the baseline comparison, the scatter and the lane accounting, and a Live tokens tab with the calibration set at the market's own values. The four screenshots in `screenshots/` show the board, one protocol's detail, the watchlist-only filter, and the validation panel.

Run it the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only, no network) reads the snapshot, writes `board.json` and `data.js`, copies `dashboard/` and `screenshots/`, and writes `dossier.json` last. Two runs on the same snapshot are byte-identical.

License: MIT.
