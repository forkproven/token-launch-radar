// Longwatch Radar, third model (longwatch-3): a ranked board of pre-token protocols whose
// implied token values, launch odds and farm plans all derive from the sealed snapshot alone.
//
// Two fitted models, both estimated from the snapshot itself at run time, nothing hard-coded
// per protocol:
//
//   Value  - a ridge log-log fit over the snapshot's own tokenized protocols (market cap and
//            TVL both recorded): ln cap = a + b x ln TVL. A pre-token protocol's implied value
//            is the fit's prediction at its TVL. The fit's residual spread gives each row a
//            P10-P90 range, and the dashboard states the share of tokenized protocols whose
//            real market cap falls inside that range (the range's measured coverage).
//
//   Odds   - a logistic fit over all 758 protocols (the outcome is "records a token") on two
//            features: age in years and the protocol's category tokenization rate (the share
//            of its category that already records a token, Laplace-smoothed). Scores are
//            Platt-calibrated on out-of-fold scores from a deterministic two-fold cross-fit,
//            and the dashboard states the out-of-fold AUC. No new term is admitted: the
//            second model's ablation (size squared, growth, age in the value fit, category
//            premia) rejected every extra term on leave-one-out and walk-forward alike, and
//            this model keeps that verdict.
//
// The third model's one new weapon is the farm plan's costing. Every plan is priced line by
// line from a stated per-chain cost profile: the gas of one on-chain action on the protocol's
// main chain, the bridge in from Ethereum (fee plus the L1 gas of the bridge transaction) and
// the bridge back out, a slippage estimate from a stated pool-depth rule, and the weekly
// cadence's gas summed over the whole hold window. Each step names its own cost and time, and
// the last step states the plan's running total: total cost on the plan's capital.
//
// Lanes (they sum to the snapshot's protocol count): ranked (the board), set aside (pre-token
// but a wrapped/venue category or a versioned name: a pool of another protocol, not a launch
// candidate), live calibration (records a token with a market cap: the value fit's training
// set, shown at the market's own value), token without market cap (records a token the fit
// cannot train on).

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'longwatch-3';

/** The interval the value range states: a central 80% band, z of the standard normal. */
export const RANGE_Z = 1.2816;

/** Verdict thresholds, stated on the dashboard: launch odds and the plan's cost burden. */
export const FARM_MIN_P = 0.78;
export const FARM_MAX_COST_SHARE = 0.3;
export const THIN_MIN_P = 0.7;
export const THIN_MAX_COST_SHARE = 0.75;

/** Days a protocol of unknown age is treated as having traded for. */
export const UNKNOWN_AGE_DAYS = 365;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The per-chain cost profile a farm plan is priced from. */
export interface ChainCost {
  /** Gas of one ordinary on-chain action, in USD. */
  gas_usd: number;
  /** Cost of bridging in from Ethereum (the bridge's own fee; the L1 gas is added apart). */
  bridge_in_usd: number;
  /** Minutes the bridge in takes; the way back is priced the same. */
  bridge_minutes: number;
  /** Whether this chain has a stated profile or the conservative default. */
  profiled: boolean;
}

/** One row's full costing: every figure the plan's steps quote. */
export interface RowCost {
  chain: string;
  profiled: boolean;
  gas_usd: number;
  bridge_in_usd: number;
  bridge_minutes: number;
  capital_usd: number;
  slippage_open_usd: number;
  slippage_exit_usd: number;
  hold_days: number;
  weeks: number;
  weekly_gas_usd: number;
  plan_total_usd: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    cap_intercept: number;
    cap_slope: number;
    p_launch: number;
    p10_usd: number;
    p90_usd: number;
    verdict: 'Farm' | 'Thin' | 'Skip';
    plan_total_usd: number;
  };
  farm_steps: string[];
}

/** The dashboard's view of one ranked row: the board row plus its costing and odds detail. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  p_launch: number;
  p10_usd: number;
  p90_usd: number;
  verdict: 'Farm' | 'Thin' | 'Skip';
  watchlist: boolean;
  cost: RowCost;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  fitted_usd: number;
  in_range: boolean;
}

/** The two fits, as the dashboard's Validation view states them. */
export interface FitReport {
  cap_intercept: number;
  cap_slope: number;
  cap_sigma: number;
  range_z: number;
  range_coverage: number;
  calibration_size: number;
  odds_intercept: number;
  odds_age: number;
  odds_catrate: number;
  platt_slope: number;
  platt_intercept: number;
  auc_out_of_fold: number;
  /** The flat baseline the value fit is held against: one median cap/TVL multiple for all. */
  baseline_multiple: number;
  /** Leave-one-out RMSLE of the fitted curve and of the flat baseline, and their ratio. */
  loo_rmsle_fit: number;
  loo_rmsle_base: number;
  loo_ratio: number;
  /** Walk-forward RMSLE ratio: fit on the oldest half by listing date, tested on the youngest. */
  wf_ratio: number;
  /** Mean and median relative-absolute-error ratios, baseline over fit (above 1: the fit wins). */
  mae_ratio: number;
  medae_ratio: number;
}

/** The lane accounting: every protocol of the snapshot in exactly one lane. */
export interface LaneCounts {
  ranked: number;
  set_aside: number;
  live_calibration: number;
  token_no_mcap: number;
  total: number;
}

/** Everything the dashboard needs: the board, the live set, the fits and the lanes. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  verdicts: { farm: number; thin: number; skip: number };
  fit: FitReport;
  lanes: LaneCounts;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records a token: a CoinGecko id or a ticker is enough (a market cap may still be missing). */
export function recordsToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that wrap, stake or venue another protocol's asset: set aside, never ranked. */
const SET_ASIDE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol is set aside: pre-token, but a wrapped/venue category or a versioned name. */
export function isSetAside(p: SnapshotProtocol): boolean {
  return !recordsToken(p) && (SET_ASIDE_CATEGORIES.has(p.category ?? '') || VERSIONED.test(p.name));
}

/** Whether a protocol is one the board may rank: pre-token and not set aside. */
export function isRankable(p: SnapshotProtocol): boolean {
  return !recordsToken(p) && !isSetAside(p);
}

/** The category label a protocol files under, for rates and display. */
function categoryOf(p: SnapshotProtocol): string {
  return p.category ?? 'Uncategorized';
}

/**
 * Per-chain cost profiles, stated once and applied to every plan alike: the gas of one
 * ordinary action, the bridge in from Ethereum (fee only; the bridge transaction's own L1
 * gas is charged apart at the Ethereum rate), and the bridge's minutes. A chain with no
 * stated profile takes the conservative default and the plan says so.
 */
const CHAIN_COSTS: Record<string, { gas: number; bridge: number; minutes: number }> = {
  Ethereum: { gas: 6.4, bridge: 0, minutes: 0 },
  Solana: { gas: 0.02, bridge: 4.5, minutes: 20 },
  Base: { gas: 0.12, bridge: 3.2, minutes: 10 },
  Arbitrum: { gas: 0.22, bridge: 3.2, minutes: 10 },
  Optimism: { gas: 0.18, bridge: 3.2, minutes: 10 },
  Polygon: { gas: 0.04, bridge: 3.6, minutes: 15 },
  Binance: { gas: 0.2, bridge: 3.8, minutes: 15 },
  Avalanche: { gas: 0.35, bridge: 3.8, minutes: 15 },
  Linea: { gas: 0.15, bridge: 3.2, minutes: 12 },
  Scroll: { gas: 0.12, bridge: 3.2, minutes: 12 },
  'zkSync Era': { gas: 0.15, bridge: 3.2, minutes: 12 },
  Mantle: { gas: 0.08, bridge: 3.2, minutes: 12 },
  Blast: { gas: 0.1, bridge: 3.2, minutes: 10 },
  Mode: { gas: 0.08, bridge: 3.2, minutes: 10 },
  Unichain: { gas: 0.1, bridge: 3.2, minutes: 10 },
  Ink: { gas: 0.1, bridge: 3.2, minutes: 10 },
  Fraxtal: { gas: 0.1, bridge: 3.2, minutes: 10 },
  'World Chain': { gas: 0.1, bridge: 3.2, minutes: 10 },
  Abstract: { gas: 0.1, bridge: 3.2, minutes: 10 },
  Zora: { gas: 0.08, bridge: 3.2, minutes: 10 },
  Taiko: { gas: 0.15, bridge: 3.2, minutes: 12 },
  Soneium: { gas: 0.1, bridge: 3.8, minutes: 15 },
  Sonic: { gas: 0.05, bridge: 3.8, minutes: 15 },
  Fantom: { gas: 0.1, bridge: 3.8, minutes: 15 },
  Berachain: { gas: 0.15, bridge: 3.8, minutes: 15 },
  Monad: { gas: 0.05, bridge: 3.8, minutes: 15 },
  Plasma: { gas: 0.05, bridge: 3.8, minutes: 15 },
  MegaETH: { gas: 0.05, bridge: 3.8, minutes: 15 },
  Celo: { gas: 0.03, bridge: 3.8, minutes: 15 },
  Metis: { gas: 0.1, bridge: 3.6, minutes: 15 },
  Starknet: { gas: 0.12, bridge: 3.6, minutes: 15 },
  xDai: { gas: 0.01, bridge: 3.6, minutes: 15 },
  'Hyperliquid L1': { gas: 0.05, bridge: 4.5, minutes: 20 },
  Tron: { gas: 0.8, bridge: 4.5, minutes: 20 },
  Bitcoin: { gas: 2.5, bridge: 0, minutes: 60 },
  Sui: { gas: 0.03, bridge: 5.5, minutes: 25 },
  Aptos: { gas: 0.02, bridge: 5.5, minutes: 25 },
  Near: { gas: 0.02, bridge: 5.5, minutes: 25 },
  TON: { gas: 0.05, bridge: 5.5, minutes: 25 },
};

/** The cost profile of a protocol's main chain (its first listed chain), or the default. */
export function chainCost(p: SnapshotProtocol): ChainCost & { chain: string } {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'Unprofiled chain';
  const stated = CHAIN_COSTS[chain];
  if (stated !== undefined) return { chain, gas_usd: stated.gas, bridge_in_usd: stated.bridge, bridge_minutes: stated.minutes, profiled: true };
  return { chain, gas_usd: 0.6, bridge_in_usd: 6.0, bridge_minutes: 30, profiled: false };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 75;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * The slippage of one swap of `capital` against a protocol of `tvl`: a 5 bp spread plus a
 * linear impact on an assumed active depth of 0.5% of TVL, in USD, to the cent.
 */
function slippageUsd(capital: number, tvl: number): number {
  const depth = Math.max(0.005 * tvl, 1);
  return round2(capital * (0.0005 + capital / depth));
}

/** A protocol's full costing: the figures its farm plan quotes. */
export function rowCost(p: SnapshotProtocol, age: number | null): RowCost {
  const cc = chainCost(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const slipOpen = slippageUsd(capital, p.tvl_usd);
  const slipExit = slippageUsd(capital, p.tvl_usd);
  // Travel in: the bridge fee plus the Ethereum gas of the bridge transaction itself; on
  // Ethereum (or Bitcoin) there is no bridge, only the funding transfer's own gas.
  const travelIn = cc.bridge_in_usd > 0 ? cc.bridge_in_usd + CHAIN_COSTS['Ethereum']!.gas : cc.gas_usd;
  const travelOut = cc.bridge_in_usd > 0 ? cc.bridge_in_usd + CHAIN_COSTS['Ethereum']!.gas : cc.gas_usd;
  const weeklyGas = cc.gas_usd;
  // Actions charged gas: open, second action, one a week, the claim check's claim, the exit.
  const total =
    travelIn + cc.gas_usd + slipOpen + cc.gas_usd + weeklyGas * weeks + cc.gas_usd + cc.gas_usd + slipExit + travelOut;
  return {
    chain: cc.chain,
    profiled: cc.profiled,
    gas_usd: cc.gas_usd,
    bridge_in_usd: cc.bridge_in_usd,
    bridge_minutes: cc.bridge_minutes,
    capital_usd: capital,
    slippage_open_usd: slipOpen,
    slippage_exit_usd: slipExit,
    hold_days: hold,
    weeks,
    weekly_gas_usd: weeklyGas,
    plan_total_usd: round2(total),
  };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and keep the farm log current.`;
  return s;
}

const usd = (n: number): string => `$${n.toFixed(2)}`;

/** The category's opening action, in the words a farmer can follow. */
function openAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC as collateral to ${name} on ${chain} and leave the position open`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and leave the position open`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('indexes') || c.includes('index')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares`;
  if (c.includes('rwa')) return `Subscribe $${capital} to ${name}'s yield asset on ${chain} and hold it in the farm wallet`;
  if (c.includes('stable') || c.includes('algo-stables')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one small market position`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy`;
  if (c.includes('launchpad')) return `Register the farm wallet with ${name} on ${chain} and stake $${capital} toward its next launch`;
  if (c.includes('payment')) return `Route one $${capital} payment through ${name} on ${chain} from the farm wallet`;
  return `Deposit $${capital} of USDC into ${name}'s core product on ${chain} and leave the position open`;
}

/** The category's second qualifying action, a week or so after the first. */
function secondAction(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the collateral on ${name}, hold it a few days, then repay in full`;
  if (c.includes('dex') || c.includes('yield') || c.includes('liquidity')) return `Make one small swap through ${name}'s main pool so the wallet shows both sides of the market`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards on ${name} once and restake them into the same position`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Adjust the hedge on ${name} once, so the wallet shows an active, managed position`;
  return `Repeat ${name}'s opening action at one tenth of the size, so the wallet shows a second, separate week of use`;
}

/**
 * A protocol's farm plan: eight steps, each priced from the chain's cost profile. The plan is
 * derived from the protocol's own record (category, main chain, TVL, age), never from a
 * hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const cost = rowCost(p, age);
  const chain = cost.chain;
  const capital = cost.capital_usd;
  const gas = usd(cost.gas_usd);
  const travelText =
    cost.bridge_in_usd > 0
      ? `Bridge $${capital} from Ethereum to ${chain} through the chain's official bridge, into the farm wallet`
      : `Move $${capital} from your main wallet to the farm wallet on ${chain}`;
  const travelCost =
    cost.bridge_in_usd > 0
      ? `${usd(cost.bridge_in_usd)} of bridge fee plus ${usd(CHAIN_COSTS['Ethereum']!.gas)} of Ethereum gas for the bridge transaction`
      : `${gas} of gas for the funding transfer`;
  const travelTime = cost.bridge_in_usd > 0 ? `about ${cost.bridge_minutes + 15} minutes including the wait for the bridge` : '15 minutes';
  const backText =
    cost.bridge_in_usd > 0
      ? `Bridge the proceeds back to Ethereum, then write the wallet, the dates and every transaction into the farm log`
      : `Sweep the proceeds back to your main wallet, then write the wallet, the dates and every transaction into the farm log`;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline`,
      cost: 'nothing, no funds move',
      time: '5 minutes',
    },
    {
      text: travelText,
      cost: travelCost,
      time: travelTime,
    },
    {
      text: openAction(p, capital, chain),
      cost: `$${capital} of capital, ${gas} of gas and ${usd(cost.slippage_open_usd)} of slippage at this size`,
      time: '20 minutes to set up',
    },
    {
      text: secondAction(p),
      cost: `${gas} of gas`,
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action every week - a deposit, a borrow, a swap or a vote - for the whole hold window`,
      cost: `${usd(cost.weekly_gas_usd)} of gas a week, ${usd(round2(cost.weekly_gas_usd * cost.weeks))} over ${cost.weeks} weeks`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${cost.hold_days} days so the activity is counted in more than one snapshot`,
      cost: `the $${capital} stays in the position; costs so far come to ${usd(round2(cost.plan_total_usd - cost.gas_usd - cost.slippage_exit_usd - (cost.bridge_in_usd > 0 ? cost.bridge_in_usd + CHAIN_COSTS['Ethereum']!.gas : cost.gas_usd)))}`,
      time: `${cost.hold_days} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes`,
      cost: `nothing to check; ${gas} of gas if a claim is open, and never pay anyone to claim`,
      time: '10 minutes',
    },
    {
      text: backText,
      cost: `${gas} of exit gas, ${usd(cost.slippage_exit_usd)} of exit slippage and ${cost.bridge_in_usd > 0 ? `${usd(cost.bridge_in_usd)} of bridge fee plus ${usd(CHAIN_COSTS['Ethereum']!.gas)} of Ethereum gas` : `${gas} of transfer gas`}; the whole plan costs ${usd(cost.plan_total_usd)} on $${capital} of capital`,
      time: cost.bridge_in_usd > 0 ? `about ${cost.bridge_minutes + 20} minutes` : '20 minutes',
    },
  ];
}

// ---------------------------------------------------------------- the fits

/** Least squares of y on [1, x] with a whisper of ridge on the slope: the value fit. */
function fitLine(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const b = sxy / (sxx + 1e-6);
  return { a: my - b * mx, b };
}

/** Solve a small linear system by Gauss-Jordan with partial pivoting (deterministic). */
function solve(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    const tmp = m[col]!;
    m[col] = m[piv]!;
    m[piv] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      for (let k = col; k <= n; k++) m[r]![k] = m[r]![k]! - f * m[col]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** IRLS logistic regression on feature rows [1, ...], ridge 1e-4, at most 100 passes. */
function fitLogistic(features: number[][], y: number[]): number[] {
  const k = features[0]!.length;
  let beta = new Array<number>(k).fill(0);
  for (let it = 0; it < 100; it++) {
    const g = new Array<number>(k).fill(0);
    const h: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let i = 0; i < features.length; i++) {
      const xi = features[i]!;
      let z = 0;
      for (let a = 0; a < k; a++) z += xi[a]! * beta[a]!;
      const pr = sigmoid(z);
      const r = y[i]! - pr;
      const w = Math.max(pr * (1 - pr), 1e-9);
      for (let a = 0; a < k; a++) {
        g[a] = g[a]! + xi[a]! * r;
        for (let b = 0; b < k; b++) h[a]![b] = h[a]![b]! + xi[a]! * xi[b]! * w;
      }
    }
    for (let a = 0; a < k; a++) h[a]![a] = h[a]![a]! + 1e-4;
    const d = solve(h, g);
    let maxd = 0;
    for (let a = 0; a < k; a++) {
      beta[a] = beta[a]! + d[a]!;
      maxd = Math.max(maxd, Math.abs(d[a]!));
    }
    if (maxd < 1e-10) break;
  }
  return beta;
}

/** Mann-Whitney AUC of scores against a 0/1 outcome. */
function auc(scores: number[], y: number[]): number {
  const pos = scores.filter((_, i) => y[i] === 1);
  const neg = scores.filter((_, i) => y[i] === 0);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

/** Everything the two fits produce, estimated once from the whole snapshot. */
interface Fits {
  report: FitReport;
  capHat: (tvl: number) => number;
  range: (tvl: number) => { p10: number; p90: number };
  pLaunch: (p: SnapshotProtocol) => number;
  catRate: (p: SnapshotProtocol) => number;
}

function estimateFits(snapshot: Snapshot): Fits {
  const protocols = snapshot.protocols;
  // Category tokenization rates, Laplace-smoothed, from the whole snapshot.
  const catTotal = new Map<string, number>();
  const catTok = new Map<string, number>();
  for (const p of protocols) {
    const c = categoryOf(p);
    catTotal.set(c, (catTotal.get(c) ?? 0) + 1);
    if (recordsToken(p)) catTok.set(c, (catTok.get(c) ?? 0) + 1);
  }
  const catRate = (p: SnapshotProtocol): number => {
    const c = categoryOf(p);
    return ((catTok.get(c) ?? 0) + 1) / ((catTotal.get(c) ?? 0) + 2);
  };
  const ageYears = (p: SnapshotProtocol): number => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return (age ?? UNKNOWN_AGE_DAYS) / 365.25;
  };

  // Value fit on the calibration set: tokenized protocols with a market cap and a TVL.
  const calib = protocols.filter((p) => recordsToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const xs = calib.map((p) => Math.log(p.tvl_usd));
  const ys = calib.map((p) => Math.log(p.mcap_usd!));
  const { a, b } = fitLine(xs, ys);
  const residuals = calib.map((p, i) => ys[i]! - (a + b * xs[i]!));
  const sigma = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / Math.max(calib.length - 2, 1));
  const coverage = residuals.filter((r) => Math.abs(r) <= RANGE_Z * sigma).length / calib.length;
  const capHat = (tvl: number): number => Math.exp(a + b * Math.log(Math.max(tvl, 1)));
  const range = (tvl: number): { p10: number; p90: number } => {
    const mid = a + b * Math.log(Math.max(tvl, 1));
    return { p10: Math.exp(mid - RANGE_Z * sigma), p90: Math.exp(mid + RANGE_Z * sigma) };
  };

  // The flat baseline the value fit must beat: one median cap/TVL multiple for every
  // protocol. Compared honestly - leave-one-out for both (the line via its hat values, the
  // median recomputed without each point), a walk-forward split by listing date, and mean
  // and median relative absolute error. Ratios above 1 mean the fitted curve wins.
  const multiples = calib.map((p) => p.mcap_usd! / p.tvl_usd).sort((x, y) => x - y);
  const medianOf = (arr: number[]): number => arr[Math.floor(arr.length / 2)]!;
  const baseMultiple = medianOf(multiples);
  const n = calib.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  for (let i = 0; i < n; i++) sxx += (xs[i]! - mx) * (xs[i]! - mx);
  let looFit = 0;
  let looBase = 0;
  const aeFit: number[] = [];
  const aeBase: number[] = [];
  for (let i = 0; i < n; i++) {
    const hat = 1 / n + ((xs[i]! - mx) * (xs[i]! - mx)) / sxx;
    const eFit = residuals[i]! / (1 - hat);
    looFit += eFit * eFit;
    const rest = multiples.filter((_, j) => j !== i);
    const eBase = ys[i]! - Math.log(medianOf(rest) * calib[i]!.tvl_usd);
    looBase += eBase * eBase;
    aeFit.push(Math.abs(calib[i]!.mcap_usd! - capHat(calib[i]!.tvl_usd)) / calib[i]!.mcap_usd!);
    aeBase.push(Math.abs(calib[i]!.mcap_usd! - baseMultiple * calib[i]!.tvl_usd) / calib[i]!.mcap_usd!);
  }
  const rmsle = (sum: number, count: number): number => Math.sqrt(sum / count);
  const mean = (arr: number[]): number => arr.reduce((s, v) => s + v, 0) / arr.length;
  const sortedCopy = (arr: number[]): number[] => [...arr].sort((x, y) => x - y);
  const dated = calib.filter((p) => p.listed_at !== null).sort((p, q) => (p.listed_at! < q.listed_at! ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  const trainHalf = dated.slice(0, half);
  const testHalf = dated.slice(half);
  const trainFit = fitLine(
    trainHalf.map((p) => Math.log(p.tvl_usd)),
    trainHalf.map((p) => Math.log(p.mcap_usd!)),
  );
  let wfFit = 0;
  let wfBase = 0;
  for (const p of testHalf) {
    const y = Math.log(p.mcap_usd!);
    wfFit += (y - (trainFit.a + trainFit.b * Math.log(p.tvl_usd))) ** 2;
    wfBase += (y - Math.log(baseMultiple * p.tvl_usd)) ** 2;
  }
  const baseline = {
    baseline_multiple: round4(baseMultiple),
    loo_rmsle_fit: round4(rmsle(looFit, n)),
    loo_rmsle_base: round4(rmsle(looBase, n)),
    loo_ratio: round4(rmsle(looBase, n) / rmsle(looFit, n)),
    wf_ratio: round4(rmsle(wfBase, testHalf.length) / rmsle(wfFit, testHalf.length)),
    mae_ratio: round4(mean(aeBase) / mean(aeFit)),
    medae_ratio: round4(medianOf(sortedCopy(aeBase)) / medianOf(sortedCopy(aeFit))),
  };

  // Odds fit on all protocols; Platt calibration on out-of-fold scores from a two-fold
  // cross-fit (folds by position in slug order, so the split is a property of the snapshot).
  const bySlugOrder = [...protocols].sort((p, q) => (p.slug < q.slug ? -1 : p.slug > q.slug ? 1 : 0));
  const features = new Map<string, number[]>();
  for (const p of protocols) features.set(p.slug, [1, ageYears(p), catRate(p)]);
  const outcome = new Map<string, number>();
  for (const p of protocols) outcome.set(p.slug, recordsToken(p) ? 1 : 0);
  const oof = new Map<string, number>();
  for (const fold of [0, 1]) {
    const train = bySlugOrder.filter((_, i) => i % 2 !== fold);
    const held = bySlugOrder.filter((_, i) => i % 2 === fold);
    const betaF = fitLogistic(
      train.map((p) => features.get(p.slug)!),
      train.map((p) => outcome.get(p.slug)!),
    );
    for (const p of held) {
      const x = features.get(p.slug)!;
      oof.set(p.slug, x[0]! * betaF[0]! + x[1]! * betaF[1]! + x[2]! * betaF[2]!);
    }
  }
  const oofScores = bySlugOrder.map((p) => oof.get(p.slug)!);
  const oofY = bySlugOrder.map((p) => outcome.get(p.slug)!);
  const aucOof = auc(oofScores, oofY);
  const platt = fitLogistic(
    oofScores.map((s) => [1, s]),
    oofY,
  );
  const beta = fitLogistic(
    protocols.map((p) => features.get(p.slug)!),
    protocols.map((p) => outcome.get(p.slug)!),
  );
  const pLaunch = (p: SnapshotProtocol): number => {
    const x = features.get(p.slug)!;
    const score = x[0]! * beta[0]! + x[1]! * beta[1]! + x[2]! * beta[2]!;
    return sigmoid(platt[0]! + platt[1]! * score);
  };

  return {
    report: {
      cap_intercept: round4(a),
      cap_slope: round4(b),
      cap_sigma: round4(sigma),
      range_z: RANGE_Z,
      range_coverage: round4(coverage),
      calibration_size: calib.length,
      odds_intercept: round4(beta[0]!),
      odds_age: round4(beta[1]!),
      odds_catrate: round4(beta[2]!),
      platt_slope: round4(platt[1]!),
      platt_intercept: round4(platt[0]!),
      auc_out_of_fold: round4(aucOof),
      ...baseline,
    },
    capHat,
    range,
    pLaunch,
    catRate,
  };
}

// ---------------------------------------------------------------- the board

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fits = estimateFits(snapshot);
  const watch = new Set(snapshot.watchlist);
  const ranked = snapshot.protocols.filter(isRankable);
  const scored = ranked.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const implied = Math.max(1, Math.round(fits.capHat(p.tvl_usd)));
    const { p10, p90 } = fits.range(p.tvl_usd);
    const pLaunch = fits.pLaunch(p);
    const cost = rowCost(p, age);
    // A verdict nets the odds against the plan's own costing: a plan earns Farm only when
    // the launch odds are high AND the whole plan costs little next to the capital it risks.
    const costShare = cost.plan_total_usd / cost.capital_usd;
    const verdict: 'Farm' | 'Thin' | 'Skip' =
      pLaunch >= FARM_MIN_P && costShare <= FARM_MAX_COST_SHARE
        ? 'Farm'
        : pLaunch >= THIN_MIN_P && costShare <= THIN_MAX_COST_SHARE
          ? 'Thin'
          : 'Skip';
    return { p, age, implied, p10: Math.round(p10), p90: Math.round(p90), pLaunch, verdict, cost };
  });
  scored.sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : x.p.slug > y.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      cap_intercept: fits.report.cap_intercept,
      cap_slope: fits.report.cap_slope,
      p_launch: round4(s.pLaunch),
      p10_usd: s.p10,
      p90_usd: s.p90,
      verdict: s.verdict,
      plan_total_usd: s.cost.plan_total_usd,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => recordsToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((x, y) => (y.mcap_usd ?? 0) - (x.mcap_usd ?? 0) || y.tvl_usd - x.tvl_usd)
    .map((p) => {
      const { p10, p90 } = fits.range(p.tvl_usd);
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        change_7d: p.change_7d,
        fitted_usd: Math.round(fits.capHat(p.tvl_usd)),
        in_range: p.mcap_usd! >= p10 && p.mcap_usd! <= p90,
      };
    });

  const lanes: LaneCounts = {
    ranked: board.length,
    set_aside: snapshot.protocols.filter(isSetAside).length,
    live_calibration: live.length,
    token_no_mcap: snapshot.protocols.filter((p) => recordsToken(p) && !(p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)).length,
    total: snapshot.protocols.length,
  };

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !watch.has(r.slug)).length,
    live_size: live.length,
    verdicts: {
      farm: board.filter((r) => r.model.verdict === 'Farm').length,
      thin: board.filter((r) => r.model.verdict === 'Thin').length,
      skip: board.filter((r) => r.model.verdict === 'Skip').length,
    },
    fit: fits.report,
    lanes,
    rows: scored.map((s, i) => ({
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_days: s.age,
      implied_value_usd: s.implied,
      multiple: round4(s.implied / Math.max(s.p.tvl_usd, 1)),
      p_launch: round4(s.pLaunch),
      p10_usd: s.p10,
      p90_usd: s.p90,
      verdict: s.verdict,
      watchlist: watch.has(s.p.slug),
      cost: s.cost,
      farm_steps: board[i]!.farm_steps,
    })),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
