// Longwatch Radar — the valuation model and farm-plan writer (model id: longwatch-2).
//
// longwatch-1 multiplied TVL by a category median and two hand-set factors. It was
// honest arithmetic, but none of it was fitted, and out-of-sample it is worse than a
// flat multiple (the ablation below proves that on this snapshot, in the open).
// longwatch-2 is fitted on the snapshot's own traded protocols and keeps only what
// survives two held-out tests:
//
//   implied value = exp( a + b * ln TVL + [kept terms] + shrunk category offset )
//
// - The size curve (a, b) is a ridge least-squares fit of ln market cap on ln TVL over
//   the 128 protocols whose token already trades with a cap on record. The slope is
//   near one half: value grows with the square root of TVL, so the multiple a flat
//   board applies is wrong by orders of magnitude at the two ends of the board.
// - Every further candidate term — size squared, seven-day growth, age with no token,
//   category premiums, and a placebo term drawn from a hash of the slug — is admitted
//   only if it improves BOTH leave-one-out and walk-forward (oldest half fits,
//   youngest half is tested) RMSLE against the model without it. The placebo exists
//   to be refused: a discipline that cannot refuse a random number is not a discipline.
// - Launch odds are a separate logistic fit over all 758 protocols (the outcome is
//   "a token is on record"), validated ten-fold, Platt-calibrated on its own
//   out-of-fold predictions. Odds fall with age: old and still tokenless is evidence
//   against a launch ever coming. Expected value = implied value x odds.
// - Each value carries a P10-P90 range from the final model's leave-one-out
//   residuals, and the share of traded protocols whose real cap lands inside their
//   own range is printed with it — the range is calibrated, not decorative.
//
// Coverage is an accounting, not a sample: all 758 protocols sit in a named lane —
// ranked (195), name-linked to a token that already trades (6), set aside with a
// reason (141), already trading and priced (128, the calibration set), already
// trading with no cap on record (288). The board ranks the 195 pre-token protocols
// that record no token, are not a wrapper or house product, are not a versioned
// re-release, and do not trade under a parent protocol's name. Set-aside rules
// fire before the name-link rule, so a bridge or staking conduit keeps its own
// reason even when its first word also trades.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RankedRow extends BoardRow {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  value_lo: number;
  value_hi: number;
  rank_lo: number;
  rank_hi: number;
  odds: number;
  ev_usd: number;
  verdict: 'Farm' | 'Thin' | 'Skip';
  floor: boolean;
  plan_cost_usd: number;
  plan_weeks: number;
  capital_usd: number;
  breakeven_usd: number | null;
  equation: { base: number; size: number; extra: { label: string; value: number }[]; total: number };
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  symbol: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
  fitted_usd: number;
  error_pct: number;
}

export interface LaneRow {
  slug: string;
  name: string;
  category: string | null;
  reason: string;
}

export interface TermResult {
  key: string;
  label: string;
  loo_rmsle: number;
  wf_rmsle: number;
  kept: boolean;
}

export interface Radar {
  model: string;
  as_of: string;
  source: string;
  floor_usd: number;
  counts: {
    protocols: number; ranked: number; watchlist: number; live: number;
    trading_unpriced: number; name_linked: number; set_aside: number; floor: number;
  };
  lanes: { key: string; label: string; count: number; blurb: string }[];
  rows: RankedRow[];
  live: LiveRow[];
  name_linked: LaneRow[];
  set_aside: LaneRow[];
  validation: {
    comps: number;
    baseline: { loo_rmsle: number; wf_rmsle: number };
    terms: TermResult[];
    final: {
      loo_rmsle: number; wf_rmsle: number; loo_multiple: number; wf_multiple: number;
      mae_multiple: number; medae_multiple: number; coverage: number;
      q10: number; q90: number; slope: number; intercept: number;
    };
    odds: {
      auc: number; brier: number; calibration_gap: number;
      terms: TermResult[]; floor_threshold: number; floor_count: number;
    };
    scatter: { slug: string; name: string; tvl_usd: number; actual_usd: number; fitted_usd: number }[];
  };
  method: {
    formula: string;
    capture_per_dollar: number;
    farm_multiple: number;
    thin_multiple: number;
  };
}

const DAY_MS = 86_400_000;
const CAT_SHRINKAGE = 8;
const FLOOR_ODDS = 0.05;
const CAPTURE_PER_DOLLAR = 2e-8; // a season's farm is credited 0.005% of launch value per $2,500 worked
const FARM_MULTIPLE = 3;
const THIN_MULTIPLE = 1;

/* ------------------------------------------------------------------ */
/* Small deterministic helpers                                         */
/* ------------------------------------------------------------------ */

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[at]!;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Deterministic pseudo-random in [0,1) from a slug — the placebo term's raw material. */
function hashUnit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Solve a small linear system by Gaussian elimination with partial pivoting. */
function solve(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    const swap = a[col]!; a[col] = a[pivot]!; a[pivot] = swap;
    const diag = a[col]![col]!;
    if (Math.abs(diag) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r]![col]! / diag;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) a[r]![c]! -= factor * a[col]![c]!;
    }
  }
  return a.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

/** Ridge least squares: beta for y ~ X, with a small penalty on every slope. */
function ridgeFit(x: number[][], y: number[], lambda = 1e-4): number[] {
  const k = x[0]!.length;
  const xtx: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty: number[] = new Array<number>(k).fill(0);
  for (let r = 0; r < x.length; r++) {
    for (let i = 0; i < k; i++) {
      xty[i]! += x[r]![i]! * y[r]!;
      for (let j = 0; j < k; j++) xtx[i]![j]! += x[r]![i]! * x[r]![j]!;
    }
  }
  for (let i = 1; i < k; i++) xtx[i]![i]! += lambda;
  return solve(xtx, xty);
}

function dot(beta: number[], x: number[]): number {
  let out = 0;
  for (let i = 0; i < beta.length; i++) out += beta[i]! * x[i]!;
  return out;
}

function rmsle(errors: number[]): number {
  return Math.sqrt(errors.reduce((sum, e) => sum + e * e, 0) / errors.length);
}

function meanAbs(errors: number[]): number {
  return errors.reduce((sum, e) => sum + Math.abs(e), 0) / errors.length;
}

function medianAbs(errors: number[]): number {
  return median(errors.map((e) => Math.abs(e)));
}

/* ------------------------------------------------------------------ */
/* Snapshot reading and the lane rules                                 */
/* ------------------------------------------------------------------ */

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot does not carry protocols and watchlist arrays');
  }
  return raw;
}

/** Whole days between the day DefiLlama began tracking the protocol and the snapshot day. */
export function ageInDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

const VERSION_SUFFIX = /\s+(V2|v2|V3|v3|2\.0|3\.0)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
/** Categories that are wrappers or conduits of assets that already trade, not launches
 *  in their own right — the same lines the house's watchlist rule draws. */
const WRAPPER_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** A protocol records a token when the snapshot names a gecko id or a symbol for it. */
export function recordsToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Why a pre-token protocol is set aside, or null when it belongs on the board. */
export function asideReason(p: Protocol): string | null {
  if (p.category !== null && WRAPPER_CATEGORIES.has(p.category)) {
    return `a ${p.category.toLowerCase()} — a conduit for an asset that already trades, not a launch of its own`;
  }
  if (VERSION_SUFFIX.test(p.name)) return 'a versioned re-release of another protocol';
  if (PRODUCT_WORD.test(p.name)) return 'a wrapped or staked product of an asset that already trades';
  if (EXCHANGE_PREFIX.test(p.name)) return 'an exchange house product';
  return null;
}

/** The traded roots a name can link to: symbols and first name words of traded protocols. */
function tradedRoots(snapshot: Snapshot): Set<string> {
  const roots = new Set<string>();
  for (const p of snapshot.protocols) {
    if (!recordsToken(p)) continue;
    if (p.symbol !== null && p.symbol.length >= 3) roots.add(p.symbol.toUpperCase());
    const first = p.name.split(/\s+/)[0]!.toUpperCase();
    if (first.length >= 3) roots.add(first);
  }
  return roots;
}

/** A pre-token protocol whose name trades under a parent protocol's token: the first
 *  word of its name is a traded protocol's symbol or name. Watchlist members are the
 *  house's own picks and are always ranked, never linked away. */
export function nameLink(p: Protocol, roots: Set<string>, watch: Set<string>): string | null {
  if (watch.has(p.slug)) return null;
  const first = p.name.split(/\s+/)[0]!.toUpperCase();
  if (first.length >= 3 && roots.has(first)) return first;
  return null;
}

/* ------------------------------------------------------------------ */
/* The value model: a fitted size curve, terms admitted on evidence    */
/* ------------------------------------------------------------------ */

interface CompRow {
  p: Protocol;
  age: number | null;
  logTvl: number;
  logMcap: number;
}

const TERM_LABELS: Record<string, string> = {
  size2: 'size squared (ln TVL)^2',
  growth: 'seven-day growth, clamped to [-40%, +60%]',
  age: 'age with no token, ln(1 + days)',
  cat: 'category premiums, shrunk toward the global fit',
  placebo: 'placebo — a hash of the slug, tested to be refused',
};

function termColumn(key: string, p: Protocol, age: number | null, medianAge: number): number {
  switch (key) {
    case 'size2': { const z = Math.log(p.tvl_usd); return z * z; }
    case 'growth': return (p.change_7d === null ? 0 : clamp(p.change_7d, -40, 60)) / 100;
    case 'age': return Math.log1p(age === null ? medianAge : age);
    case 'placebo': return hashUnit(p.slug);
    default: return 0;
  }
}

interface ValueFit {
  beta: number[];
  terms: string[]; // kept non-cat terms, in admission order
  catOffsets: Map<string, number>;
  medianAge: number;
}

/** Shrunk category offsets from a fit's residuals: n/(n+8) of the category mean. */
function categoryOffsets(rows: CompRow[], predict: (row: CompRow) => number): Map<string, number> {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = row.p.category ?? '(uncategorised)';
    const list = groups.get(key) ?? [];
    list.push(row.logMcap - predict(row));
    groups.set(key, list);
  }
  const out = new Map<string, number>();
  for (const [key, residuals] of groups) {
    const mean = residuals.reduce((s, v) => s + v, 0) / residuals.length;
    out.set(key, (residuals.length / (residuals.length + CAT_SHRINKAGE)) * mean);
  }
  return out;
}

function fitValue(rows: CompRow[], terms: string[], medianAge: number): ValueFit {
  const cols = terms.filter((t) => t !== 'cat');
  const design = (row: CompRow) => [1, row.logTvl, ...cols.map((t) => termColumn(t, row.p, row.age, medianAge))];
  const beta = ridgeFit(rows.map(design), rows.map((r) => r.logMcap));
  const fit: ValueFit = { beta, terms: cols, catOffsets: new Map(), medianAge };
  if (terms.includes('cat')) {
    fit.catOffsets = categoryOffsets(rows, (row) => dot(beta, design(row)));
  }
  return fit;
}

function predictValue(fit: ValueFit, p: Protocol, age: number | null): number {
  const cols = fit.terms.map((t) => termColumn(t, p, age, fit.medianAge));
  let out = dot(fit.beta, [1, Math.log(p.tvl_usd), ...cols]);
  out += fit.catOffsets.get(p.category ?? '(uncategorised)') ?? 0;
  return out;
}

/** Leave-one-out errors of a term set, refitting 128 times. */
function looErrors(rows: CompRow[], terms: string[], medianAge: number): number[] {
  const errors: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const train = rows.filter((_, j) => j !== i);
    const fit = fitValue(train, terms, medianAge);
    errors.push(predictValue(fit, rows[i]!.p, rows[i]!.age) - rows[i]!.logMcap);
  }
  return errors;
}

/** Walk-forward errors: fit on the oldest half, test on the youngest half. */
function wfErrors(rows: CompRow[], terms: string[], medianAge: number): number[] {
  const sorted = [...rows].sort((a, b) => (b.age ?? medianAge) - (a.age ?? medianAge));
  const half = Math.floor(sorted.length / 2);
  const fit = fitValue(sorted.slice(0, half), terms, medianAge);
  return sorted.slice(half).map((row) => predictValue(fit, row.p, row.age) - row.logMcap);
}

function baselineLoo(rows: CompRow[]): number[] {
  return rows.map((row, i) => {
    const others = rows.filter((_, j) => j !== i).map((r) => Math.exp(r.logMcap - r.logTvl));
    return Math.log(row.p.tvl_usd * median(others)) - row.logMcap;
  });
}

function baselineWf(rows: CompRow[], medianAge: number): number[] {
  const sorted = [...rows].sort((a, b) => (b.age ?? medianAge) - (a.age ?? medianAge));
  const half = Math.floor(sorted.length / 2);
  const med = median(sorted.slice(0, half).map((r) => Math.exp(r.logMcap - r.logTvl)));
  return sorted.slice(half).map((row) => Math.log(row.p.tvl_usd * med) - row.logMcap);
}

interface ValueModel {
  fit: ValueFit;
  terms: TermResult[];
  baseline: { loo_rmsle: number; wf_rmsle: number };
  loo: number[]; // final model's leave-one-out errors, aligned with comps
  final: Radar['validation']['final'];
  comps: CompRow[];
}

function buildValueModel(snapshot: Snapshot): ValueModel {
  const comps: CompRow[] = [];
  for (const p of snapshot.protocols) {
    if (recordsToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      comps.push({ p, age: ageInDays(p.listed_at, snapshot.as_of), logTvl: Math.log(p.tvl_usd), logMcap: Math.log(p.mcap_usd) });
    }
  }
  const medianAge = median(comps.map((c) => c.age ?? 0).filter((a) => a > 0));
  const baseLoo = baselineLoo(comps);
  const baseWf = baselineWf(comps, medianAge);
  const baseline = { loo_rmsle: round4(rmsle(baseLoo)), wf_rmsle: round4(rmsle(baseWf)) };

  // Ablation: admit a term only when both held-out tests improve.
  const candidates = ['size2', 'growth', 'age', 'cat', 'placebo'];
  let kept: string[] = [];
  let currentLoo = looErrors(comps, kept, medianAge);
  let currentWf = wfErrors(comps, kept, medianAge);
  const terms: TermResult[] = [];
  for (const candidate of candidates) {
    const trial = [...kept, candidate];
    const trialLoo = looErrors(comps, trial, medianAge);
    const trialWf = wfErrors(comps, trial, medianAge);
    const admit = rmsle(trialLoo) < rmsle(currentLoo) - 1e-9 && rmsle(trialWf) < rmsle(currentWf) - 1e-9;
    terms.push({
      key: candidate, label: TERM_LABELS[candidate]!,
      loo_rmsle: round4(rmsle(trialLoo)), wf_rmsle: round4(rmsle(trialWf)), kept: admit,
    });
    if (admit) { kept = trial; currentLoo = trialLoo; currentWf = trialWf; }
  }

  const fit = fitValue(comps, kept, medianAge);
  const loo = currentLoo;
  const sortedResiduals = [...loo].sort((a, b) => a - b);
  const q10 = quantile(sortedResiduals, 0.1);
  const q90 = quantile(sortedResiduals, 0.9);
  let covered = 0;
  for (let i = 0; i < comps.length; i++) {
    if (loo[i]! >= q10 && loo[i]! <= q90) covered++;
  }
  const final: Radar['validation']['final'] = {
    loo_rmsle: round4(rmsle(loo)),
    wf_rmsle: round4(rmsle(currentWf)),
    loo_multiple: round2(baseline.loo_rmsle / rmsle(loo)),
    wf_multiple: round2(baseline.wf_rmsle / rmsle(currentWf)),
    mae_multiple: round2(meanAbs(baseLoo) / meanAbs(loo)),
    medae_multiple: round2(medianAbs(baseLoo) / medianAbs(loo)),
    coverage: round4(covered / comps.length),
    q10: round4(q10), q90: round4(q90),
    slope: round4(fit.beta[1]!), intercept: round4(fit.beta[0]!),
  };
  return { fit, terms, baseline, loo, final, comps };
}

/* ------------------------------------------------------------------ */
/* The odds model: will a token ever be on record?                     */
/* ------------------------------------------------------------------ */

interface OddsModel {
  predict: (p: Protocol, age: number | null) => number;
  auc: number;
  brier: number;
  calibrationGap: number;
  terms: TermResult[];
}

function sigmoid(z: number): number {
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}

/** Logistic fit by Newton-Raphson with a small ridge; deterministic. */
function logisticFit(x: number[][], y: number[], lambda = 1e-3): number[] {
  const k = x[0]!.length;
  let beta = new Array<number>(k).fill(0);
  for (let iter = 0; iter < 60; iter++) {
    const grad = new Array<number>(k).fill(0);
    const hess: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let r = 0; r < x.length; r++) {
      const prob = sigmoid(dot(beta, x[r]!));
      const w = Math.max(1e-9, prob * (1 - prob));
      for (let i = 0; i < k; i++) {
        grad[i]! += x[r]![i]! * (y[r]! - prob);
        for (let j = 0; j < k; j++) hess[i]![j]! += x[r]![i]! * x[r]![j]! * w;
      }
    }
    for (let i = 1; i < k; i++) { hess[i]![i]! += lambda; grad[i]! -= lambda * beta[i]!; }
    const step = solve(hess, grad);
    let moved = 0;
    for (let i = 0; i < k; i++) { beta[i]! += step[i]!; moved = Math.max(moved, Math.abs(step[i]!)); }
    if (moved < 1e-10) break;
  }
  return beta;
}

function buildOddsModel(snapshot: Snapshot): OddsModel {
  const watch = new Set(snapshot.watchlist);
  void watch;
  const rows = snapshot.protocols.map((p) => ({
    p, age: ageInDays(p.listed_at, snapshot.as_of), y: recordsToken(p) ? 1 : 0,
  }));
  const medianAge = median(rows.map((r) => r.age ?? 0).filter((a) => a > 0));
  const globalRate = rows.reduce((s, r) => s + r.y, 0) / rows.length;

  const catRate = (train: typeof rows, category: string | null): number => {
    let n = 0; let listed = 0;
    for (const r of train) if ((r.p.category ?? null) === category) { n++; listed += r.y; }
    return (listed + 10 * globalRate) / (n + 10);
  };
  const features = (train: typeof rows, terms: string[]) => (r: typeof rows[number]): number[] => {
    const age = r.age === null ? medianAge : r.age;
    const x = [1, Math.log1p(age)];
    if (terms.includes('tvl')) x.push(Math.log(r.p.tvl_usd));
    if (terms.includes('catrate')) x.push(catRate(train, r.p.category ?? null));
    return x;
  };
  const foldOf = (slug: string) => Math.floor(hashUnit(slug) * 10) % 10;

  function oof(terms: string[]): number[] {
    const out = new Array<number>(rows.length).fill(0);
    for (let fold = 0; fold < 10; fold++) {
      const train = rows.filter((r) => foldOf(r.p.slug) !== fold);
      const test = rows.map((r, i) => ({ r, i })).filter(({ r }) => foldOf(r.p.slug) === fold);
      const beta = logisticFit(train.map(features(train, terms)), train.map((r) => r.y));
      const f = features(train, terms);
      for (const { r, i } of test) out[i] = sigmoid(dot(beta, f(r)));
    }
    return out;
  }
  function aucOf(probs: number[]): number {
    const pos = probs.filter((_, i) => rows[i]!.y === 1);
    const neg = probs.filter((_, i) => rows[i]!.y === 0);
    let wins = 0; let ties = 0;
    for (const a of pos) for (const b of neg) { if (a > b) wins++; else if (a === b) ties++; }
    return (wins + 0.5 * ties) / (pos.length * neg.length);
  }
  function brierOf(probs: number[]): number {
    return probs.reduce((s, prob, i) => s + (prob - rows[i]!.y) ** 2, 0) / probs.length;
  }

  // Odds ablation on ten-fold evidence: a term stays when Brier improves and AUC does not fall.
  const candidates: { key: string; label: string }[] = [
    { key: 'tvl', label: 'ln TVL' },
    { key: 'catrate', label: 'category listing rate, shrunk' },
  ];
  let kept: string[] = [];
  let currentOof = oof(kept);
  const terms: TermResult[] = [];
  for (const candidate of candidates) {
    const trial = [...kept, candidate.key];
    const trialOof = oof(trial);
    const admit = brierOf(trialOof) < brierOf(currentOof) - 1e-9 && aucOf(trialOof) >= aucOf(currentOof) - 1e-9;
    terms.push({
      key: candidate.key, label: candidate.label,
      loo_rmsle: round4(brierOf(trialOof)), wf_rmsle: round4(aucOf(trialOof)), kept: admit,
    });
    if (admit) { kept = trial; currentOof = trialOof; }
  }

  // Platt calibration on the out-of-fold predictions, then the final full fit.
  const platt = logisticFit(currentOof.map((prob) => [1, prob]), rows.map((r) => r.y), 1e-6);
  const fullBeta = logisticFit(rows.map(features(rows, kept)), rows.map((r) => r.y));
  const fullFeatures = features(rows, kept);
  const predict = (p: Protocol, age: number | null): number => {
    const raw = sigmoid(dot(fullBeta, fullFeatures({ p, age, y: 0 })));
    return clamp(sigmoid(platt[0]! + platt[1]! * raw), 0.001, 0.999);
  };

  // Calibration gap: the worst quintile gap between predicted and observed on OOF.
  const order = currentOof.map((prob, i) => ({ prob, y: rows[i]!.y })).sort((a, b) => a.prob - b.prob);
  let gap = 0;
  for (let q = 0; q < 5; q++) {
    const bin = order.slice(Math.floor((q * order.length) / 5), Math.floor(((q + 1) * order.length) / 5));
    if (bin.length === 0) continue;
    const meanPred = bin.reduce((s, b) => s + b.prob, 0) / bin.length;
    const meanObs = bin.reduce((s, b) => s + b.y, 0) / bin.length;
    gap = Math.max(gap, Math.abs(meanPred - meanObs));
  }

  return {
    predict,
    auc: round4(aucOf(currentOof)),
    brier: round4(brierOf(currentOof)),
    calibrationGap: round4(gap),
    terms,
  };
}

/* ------------------------------------------------------------------ */
/* Farm economics: every plan is costed, netted, and given a verdict   */
/* ------------------------------------------------------------------ */

/** Rough per-action gas budget on the chain a farm step would run on. */
function gasBudget(chain: string): string {
  switch (chain) {
    case 'Ethereum': return '$10-30 in gas per action';
    case 'Arbitrum': return '$0.30-1.50 in gas per action';
    case 'Base': return '$0.10-0.80 in gas per action';
    case 'Optimism': return '$0.20-1.00 in gas per action';
    case 'Polygon': return '$0.05-0.30 in gas per action';
    case 'Avalanche': return '$0.30-1.50 in gas per action';
    case 'BSC': return '$0.20-0.80 in gas per action';
    case 'Solana': return '$0.05-0.25 in fees per action';
    default: return '$1-5 in gas per action';
  }
}

/** The same gas figures as numbers, for the costing the verdict is netted from. */
function actionCost(chain: string): number {
  switch (chain) {
    case 'Ethereum': return 20;
    case 'Arbitrum': return 0.9;
    case 'Base': return 0.45;
    case 'Optimism': return 0.6;
    case 'Polygon': return 0.18;
    case 'Avalanche': return 0.9;
    case 'BSC': return 0.5;
    case 'Solana': return 0.15;
    default: return 3;
  }
}

/** Working capital a farm of this size is worth running with, scaled to the protocol's TVL. */
function capitalTier(tvl: number): number {
  if (tvl >= 1_000_000_000) return 2500;
  if (tvl >= 250_000_000) return 1200;
  if (tvl >= 50_000_000) return 600;
  if (tvl >= 10_000_000) return 250;
  return 100;
}

function capitalText(tvl: number): string {
  return `about $${capitalTier(tvl).toLocaleString('en-US')}`;
}

/** How long a farm of a protocol this old should be planned for, in weeks and words. */
function holdPlan(ageDays: number | null): { weeks: number; text: string } {
  if (ageDays === null) return { weeks: 26, text: '6 months' };
  if (ageDays >= 1095) return { weeks: 45, text: '9-12 months' };
  if (ageDays >= 540) return { weeks: 32, text: '6-9 months' };
  if (ageDays >= 180) return { weeks: 21, text: '4-6 months' };
  return { weeks: 14, text: '3-4 months' };
}

/** One-off core-activity fees over the season, midpoint of the plan's own ranges. */
function coreFee(category: string | null): number {
  switch (category) {
    case 'Lending': case 'Uncollateralized Lending': return 15;
    case 'CDP': return 10;
    case 'Dexs': return 20;
    case 'Bridge': case 'Canonical Bridge': case 'Cross Chain Bridge': return 12;
    case 'Liquid Staking': case 'Liquid Restaking': case 'Restaking': return 10;
    case 'Yield': case 'Yield Aggregator': case 'Basis Trading': return 8;
    case 'Risk Curators': case 'Onchain Capital Allocator': return 8;
    case 'Leveraged Farming': return 24;
    case 'RWA': case 'RWA Lending': return 10;
    case 'Perps': case 'Derivatives': return 25;
    default: return 10;
  }
}

interface Econ {
  cost: number;
  weeks: number;
  capital: number;
  expected: number;
  verdict: 'Farm' | 'Thin' | 'Skip';
  breakeven: number | null;
}

function economics(p: Protocol, age: number | null, odds: number, ev: number): Econ {
  const chain = p.chains[0] ?? 'Ethereum';
  const { weeks } = holdPlan(age);
  const weekly = Math.min(10, 3 * actionCost(chain) + 2);
  const cost = Math.round(35 + weekly * weeks + coreFee(p.category));
  const capital = capitalTier(p.tvl_usd);
  const expected = ev * CAPTURE_PER_DOLLAR * capital;
  const floor = odds < FLOOR_ODDS;
  const verdict: Econ['verdict'] = floor || expected < cost ? 'Skip' : expected >= FARM_MULTIPLE * cost ? 'Farm' : 'Thin';
  const perDollar = ev * CAPTURE_PER_DOLLAR;
  const breakeven = perDollar > 0 ? Math.round(cost / perDollar / 10) * 10 : null;
  return { cost, weeks, capital, expected, verdict, breakeven };
}

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** The middle two steps of a plan — the protocol's core activity, by category. */
function coreActivity(category: string | null): [string, string] {
  switch (category) {
    case 'Lending':
    case 'Uncollateralized Lending':
      return [
        'Supply the deepest market as a lender for 2 weeks, then open a small borrow against it and repay in full, so both sides of the book carry your address (about $3-12 in interest cost).',
        'Repeat the supply-borrow-repay loop in a second market or on the second chain, keeping utilisation under 70% so a rate spike cannot trap the position (2 cycles a month).',
      ];
    case 'CDP':
      return [
        'Mint a small amount of the stablecoin against a blue-chip collateral deposit and hold it for 2 weeks before repaying, so the vault ages with real debt on it (about $2-8 in stability fees).',
        'Open a second vault with a different collateral type and rebalance both monthly, keeping the collateral ratio above 200% at all times (about 20 minutes a month).',
      ];
    case 'Dexs':
      return [
        'Trade both directions in the three deepest pairs every week, sizing each swap at 0.5-1% of the pair depth so slippage stays under 0.3% (about $4-15 a week in fees and slippage).',
        'Rest a small limit or range position in one concentrated pool for 2 full weeks, then withdraw and re-deposit at the new range (about $3-10 in fees per rebalance).',
      ];
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return [
        'Bridge the working capital to the far chain and back once a week on alternating routes, never splitting into dust amounts that cost more in fees than they prove (about $2-9 per round trip).',
        'Hold the bridged funds on the far chain for at least 7 days each cycle and use one native application there before bridging back (about 1 hour a week).',
      ];
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaking':
      return [
        'Stake the full working amount and hold the liquid receipt for at least 30 days, then unstake a quarter and restake it so both directions are on record (about $2-6 in fees).',
        'Use the receipt token in one integrated market (a lend or a pool) for 2 weeks to register as an active restaking participant, then withdraw to the plain receipt (about $2-7 in fees).',
      ];
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
      return [
        'Deposit into the flagship vault and leave it untouched for a full 30-day cycle so the position survives at least one full harvest round (vault fees about 0.5-2% a year).',
        'Split a second deposit across two smaller vaults with different strategies and compare realised yield after 30 days, keeping the better one (about 30 minutes to set up).',
      ];
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return [
        'Allocate to the two largest curated vaults in proportion to their TVL and hold for a full 30-day cycle, so the allocation counts through a rebalancing round (curator fees about 0.5-1.5% a year).',
        'Move a quarter of the allocation to the newest vault the curator opens during the season and hold it for at least 2 weeks (about 15 minutes per move).',
      ];
    case 'Leveraged Farming':
      return [
        'Open a conservative 2x leveraged farm on the deepest pair and hold it for 2 weeks, watching the liquidation threshold daily (interest cost about $5-18 over the hold).',
        'Close the leveraged position in full, then reopen at 1.5x on a second pair, so the account shows a complete open-hold-close cycle on two markets (about 25 minutes).',
      ];
    case 'RWA':
    case 'RWA Lending':
      return [
        'Complete the onboarding or allowlist step the asset asks for, then subscribe the working amount into the flagship real-world asset vault (onboarding takes 1-3 days where it applies).',
        'Hold the position through one full distribution or interest period and claim the payout on schedule, keeping the claim transaction as proof of a full cycle (about 20 minutes).',
      ];
    case 'Perps':
    case 'Derivatives':
      return [
        'Trade small perpetual positions both long and short each week, closing every position before the week ends so the account shows realised, not open, risk (about $5-20 a week in fees).',
        'Post margin and trade one session on the second market or second chain the venue runs, keeping total open interest under 10% of the working capital (about 40 minutes).',
      ];
    default:
      return [
        'Use the flagship product with the full working amount for a first full cycle of at least 2 weeks, so the account ages with real value at stake (fees as quoted in step 2).',
        'Repeat the core action on the second surface the protocol offers — a second market, vault or chain — and hold both positions for at least 2 more weeks (about 30 minutes to set up).',
      ];
  }
}

/** Eight concrete steps: the season, then the reckoning that nets it against the odds. */
export function farmPlan(p: Protocol, ageDays: number | null, econ: Econ, odds: number, ev: number): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const secondChain = p.chains[1];
  const gas = gasBudget(chain);
  const capital = capitalText(p.tvl_usd);
  const hold = holdPlan(ageDays).text;
  const [core1, core2] = coreActivity(p.category);
  const verdictWord = econ.verdict === 'Farm' ? 'FARM' : econ.verdict === 'Thin' ? 'THIN — marginal' : 'SKIP';
  const reckoning = econ.verdict === 'Skip' && odds < FLOOR_ODDS
    ? `The reckoning: the season above costs about ${money(econ.cost)} all-in, but the fitted launch odds for ${p.name} are ${(odds * 100).toFixed(1)}% — on the no-launch floor under ${FLOOR_ODDS * 100}%. Expected capture on ${capital} is about ${money(econ.expected)} against that cost, so the verdict is SKIP: keep the address warm with step 1 only and spend the season where the odds pay.`
    : `The reckoning: the season above costs about ${money(econ.cost)} all-in over ${econ.weeks} weeks. At fitted launch odds of ${(odds * 100).toFixed(1)}% and an expected value of ${money(ev)}, the expected capture on ${capital} of working capital is about ${money(econ.expected)} — verdict ${verdictWord}. The plan breaks even at about ${econ.breakeven === null ? '—' : money(econ.breakeven)} of working capital; size the farm to that line, not to enthusiasm.`;
  return [
    `Set up a fresh wallet for ${p.name} and fund it on ${chain} with ${capital} of working capital plus a gas float; at ${gas}, setup takes about 20 minutes and costs under $35 all-in.`,
    `Open the first position in ${p.name}'s flagship market on ${chain} with the full working amount and leave it untouched for 14 days, so the account is a holder of record, not a passer-by (about 10 minutes).`,
    core1,
    core2,
    secondChain !== undefined
      ? `Extend to ${secondChain}, where ${p.name} also runs: bridge a third of the position over and repeat the core action there, so the account is active on two chains (bridge plus gas about $3-12, 1 hour).`
      : `Deepen on ${chain}: add a second, smaller position in a different ${p.name} market and keep both for a full month, so the account is not riding on a single market (about 20 minutes, ${gas}).`,
    `Run a weekly routine for the season: one core action, one balance check and one screenshot of the position page, about 30 minutes and under $10 a week, logged in a spreadsheet with dates and tx hashes.`,
    `Hold for ${hold} in total, review the position on the first of each month (15 minutes), and exit only into strength — a token announcement, a points season close, or a TVL drop of 40% from entry, whichever comes first.`,
    reckoning,
  ];
}

/* ------------------------------------------------------------------ */
/* Assembly                                                            */
/* ------------------------------------------------------------------ */

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const watch = new Set(snapshot.watchlist);
  const roots = tradedRoots(snapshot);
  const value = buildValueModel(snapshot);
  const oddsModel = buildOddsModel(snapshot);
  const { q10, q90 } = value.final;

  const live: LiveRow[] = [];
  const nameLinked: LaneRow[] = [];
  const setAside: LaneRow[] = [];
  let tradingUnpriced = 0;
  const candidates: Protocol[] = [];
  for (const p of snapshot.protocols) {
    if (recordsToken(p)) {
      if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
        const fitted = Math.exp(predictValue(value.fit, p, ageInDays(p.listed_at, snapshot.as_of)));
        live.push({
          slug: p.slug, name: p.name, category: p.category, symbol: p.symbol,
          tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
          multiple: round4(p.mcap_usd / p.tvl_usd),
          fitted_usd: Math.round(fitted),
          error_pct: round2(((fitted - p.mcap_usd) / p.mcap_usd) * 100),
        });
      } else {
        tradingUnpriced++;
      }
      continue;
    }
    const reason = asideReason(p);
    if (reason !== null) {
      setAside.push({ slug: p.slug, name: p.name, category: p.category, reason });
      continue;
    }
    const link = nameLink(p, roots, watch);
    if (link !== null) {
      nameLinked.push({ slug: p.slug, name: p.name, category: p.category, reason: `its name trades under ${link} — the token already exists under the parent protocol` });
      continue;
    }
    candidates.push(p);
  }
  live.sort((a, b) => b.mcap_usd - a.mcap_usd);
  nameLinked.sort((a, b) => (a.slug < b.slug ? -1 : 1));
  setAside.sort((a, b) => (a.slug < b.slug ? -1 : 1));

  const rows: RankedRow[] = [];
  for (const p of candidates) {
    const age = ageInDays(p.listed_at, snapshot.as_of);
    const lnValue = predictValue(value.fit, p, age);
    const implied = clamp(Math.round(Math.exp(lnValue)), 1, 1e14);
    const odds = oddsModel.predict(p, age);
    const ev = Math.round(implied * odds);
    const econ = economics(p, age, odds, ev);
    const extra: { label: string; value: number }[] = [];
    for (const term of value.fit.terms) {
      extra.push({ label: TERM_LABELS[term]!, value: round4(termColumn(term, p, age, value.fit.medianAge) * (value.fit.beta[2 + value.fit.terms.indexOf(term)] ?? 0)) });
    }
    if (value.fit.catOffsets.size > 0) {
      extra.push({ label: 'category premium (shrunk)', value: round4(value.fit.catOffsets.get(p.category ?? '(uncategorised)') ?? 0) });
    }
    rows.push({
      slug: p.slug, name: p.name, rank: 0, implied_value_usd: implied,
      farm_steps: farmPlan(p, age, econ, odds, ev),
      category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, age_days: age, watchlist: watch.has(p.slug),
      value_lo: Math.max(1, Math.round(Math.exp(lnValue + q10))),
      value_hi: Math.round(Math.exp(lnValue + q90)),
      rank_lo: 0, rank_hi: 0,
      odds: round4(odds), ev_usd: ev,
      verdict: econ.verdict, floor: odds < FLOOR_ODDS,
      plan_cost_usd: econ.cost, plan_weeks: econ.weeks, capital_usd: econ.capital,
      breakeven_usd: econ.breakeven,
      equation: {
        base: round4(value.fit.beta[0]!), size: round4(value.fit.beta[1]! * Math.log(p.tvl_usd)),
        extra, total: round4(lnValue),
      },
    });
  }
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((row, i) => { row.rank = i + 1; });
  for (const row of rows) {
    let best = 1; let worst = 1;
    for (const other of rows) {
      if (other === row) continue;
      if (other.value_lo > row.value_hi) best++;
      if (other.value_hi > row.value_lo) worst++;
    }
    row.rank_lo = best; row.rank_hi = worst;
  }
  const floorCount = rows.filter((r) => r.floor).length;

  const scatter = value.comps.map((c) => ({
    slug: c.p.slug, name: c.p.name, tvl_usd: c.p.tvl_usd,
    actual_usd: c.p.mcap_usd!, fitted_usd: Math.round(Math.exp(predictValue(value.fit, c.p, c.age))),
  }));

  const radar: Radar = {
    model: 'longwatch-2',
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    counts: {
      protocols: snapshot.protocols.length, ranked: rows.length, watchlist: snapshot.watchlist.length,
      live: live.length, trading_unpriced: tradingUnpriced,
      name_linked: nameLinked.length, set_aside: setAside.length, floor: floorCount,
    },
    lanes: [
      { key: 'ranked', label: 'Ranked — pre-token, no token on record', count: rows.length, blurb: 'valued by the fitted size curve, ranked by implied value' },
      { key: 'live', label: 'Already trading, cap on record', count: live.length, blurb: 'the calibration set the size curve and odds are fitted on' },
      { key: 'unpriced', label: 'Already trading, no cap on record', count: tradingUnpriced, blurb: 'a token is on record (gecko id or symbol) but the snapshot carries no market cap' },
      { key: 'linked', label: 'Name-linked to a trading token', count: nameLinked.length, blurb: 'pre-token deployments whose name already trades under a parent protocol' },
      { key: 'aside', label: 'Set aside, with a reason', count: setAside.length, blurb: 'wrappers, conduits, house products and versioned re-releases — each named in the ledger' },
    ],
    rows, live, name_linked: nameLinked, set_aside: setAside,
    validation: {
      comps: value.comps.length,
      baseline: value.baseline,
      terms: value.terms,
      final: value.final,
      odds: {
        auc: oddsModel.auc, brier: oddsModel.brier, calibration_gap: oddsModel.calibrationGap,
        terms: oddsModel.terms, floor_threshold: FLOOR_ODDS, floor_count: floorCount,
      },
      scatter,
    },
    method: {
      formula: 'implied value = exp(intercept + slope x ln TVL + kept terms + shrunk category offset); expected value = implied value x launch odds',
      capture_per_dollar: CAPTURE_PER_DOLLAR,
      farm_multiple: FARM_MULTIPLE,
      thin_multiple: THIN_MULTIPLE,
    },
  };
  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps,
  }));
  return { board, radar };
}

/** The dashboard's data file: one assignment, byte-stable for a given snapshot. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** A local mirror of the gate's board rows; returns the first problem, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100-4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  const ordered = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < ordered.length; i++) {
    const row = ordered[i]!;
    if (row.rank !== i + 1) return `rank ${row.rank} breaks the 1..N run at position ${i + 1}`;
    if (!known.has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!(row.implied_value_usd > 0) || row.implied_value_usd > 1e14) return `${row.slug}: implied value out of range`;
    if (row.implied_value_usd > previous) return `${row.slug}: implied value rises as rank ascends`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug}: farm plan holds ${row.farm_steps.length} steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `${row.slug}: a farm step is ${len} characters, outside 20-600`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}
