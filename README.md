# Longwatch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/forkproven/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [“Build the best token launch radar”](https://make.fun/bounty/token-radar-01).

Longwatch Radar ranks the snapshot's pre-token protocols by a value model **fitted on the snapshot itself** — not by hand-set multiples — and nets every farm plan against fitted launch odds, ending each plan in a Farm / Thin / Skip verdict with a break-even capital. It accounts for all 758 protocols in named lanes: 195 ranked (every one of the 40 watchlist names among them), 6 name-linked to a token that already trades, 141 set aside with a stated reason, 128 already trading with a cap on record (the calibration set), and 288 trading with no cap on record.

The valuation (model `longwatch-2`, in `lib/model.ts`) is derived from the snapshot's own numbers, never from a list of names:

- **A fitted size curve.** Ridge least squares of ln market cap on ln TVL over the 128 traded protocols: `ln cap = 6.96 + 0.52 × ln TVL`. Value grows with the square root of size, so a flat multiple is wrong by orders of magnitude at the two ends of the board.
- **Term discipline.** Every further candidate — size squared, seven-day growth, age with no token, category premiums, and a placebo drawn from a hash of the slug — is admitted only if it improves **both** leave-one-out and walk-forward (oldest half fits, youngest half is tested) RMSLE. On this snapshot all five are refused, and the dashboard's Validation tab prints the refusals next to the scores.
- **Launch odds and expected value.** A separate logistic fit over all 758 protocols of whether a token is on record (age with no token + the shrunk category listing rate; ln TVL was tried and refused), graded ten-fold (AUC 0.731) and Platt-calibrated. EV = implied value × odds.
- **Calibrated ranges.** Each value carries the P10–P90 band of the model's leave-one-out residuals; 81% of traded protocols' real caps land inside their own band.
- **Held-out score.** Against the flat-median-multiple baseline, the fitted model wins ×1.10 on leave-one-out RMSLE, ×1.10 walk-forward, ×1.13 on mean absolute error and ×1.33 on median absolute error — printed on the cover strip, not buried.

A protocol counts as already trading when the snapshot records a gecko id or a symbol for it (its market cap may still be missing). Wrappers and conduits (bridges, liquid staking, CEX entries), exchange house products, wrapped or staked products and versioned re-releases are set aside with a reason; deployments whose name already trades under a parent protocol are name-linked. Set-aside rules fire first, and watchlist members are always ranked.

The dashboard (`dashboard/`, 31 KB of source — small enough to be read whole) is a dark radar page: an integrity strip restating the countable claims (758 accounted, 195 ranked, 40/40 watchlist, the held-out multiples, range coverage, verdict counts), a sortable, filterable board (text, category, chain, verdict, watchlist-only), a detail view per protocol with the model's equation for that row and its eight-step farm plan, a Validation tab with the ablation tables and a fitted-versus-actual scatter, a Live tokens tab with the calibration set, a lanes tab filing all 758, and an open Method page. The four screenshots in `screenshots/` show the board, one protocol's detail, the watchlist-only filter, and the validation panel.

Run it the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only, no network) reads the snapshot, writes `board.json` and `data.js`, copies `dashboard/` and `screenshots/`, and writes `dossier.json` last. Two runs on the same snapshot are byte-identical.

License: MIT.
