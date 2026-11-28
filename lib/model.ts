// Longwatch Radar — the valuation model and farm-plan writer (model id: longwatch-1).
//
// Everything on the board is derived from the sealed snapshot's own figures, in three
// multiplications a reader can re-check by hand:
//
//   implied value = TVL x category multiple x growth factor x maturity factor
//
// - The category multiple is the median market-cap / TVL ratio of the protocols in the
//   same DefiLlama category that already have a token, taken from this snapshot alone.
//   A category with fewer than three traded comparables falls back to its family, and a
//   family with too few falls back to the global median of every traded protocol.
// - The growth factor reads change_7d as what it is — a percentage — clamped to
//   [-40, +60] so one wild week cannot carry a ranking, then mapped to 1 + 0.6 * pct/100
//   with a floor of 0.55.
// - The maturity factor rewards time survived without a token: 0.70 on day one, rising
//   linearly to 1.20 at four years. A protocol DefiLlama gives no listing day for is
//   treated as one year old.
//
// The board ranks every pre-token protocol that is not an exchange house product, not
// a bridge or staking wrapper of something that already trades, and not a versioned
// re-release of another protocol; the 40-name watchlist is a floor the board must
// cover, never its ceiling. A protocol "records a token" when the snapshot carries a
// gecko id or a symbol for it — its market cap may still be missing, so market cap
// alone never decides the question (Morpho Blue records MORPHO with no cap figure).
// Protocols whose token already trades are set aside as the calibration set and shown
// on the dashboard's Live tokens tab.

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
  multiple: number;
  growth: number;
  maturity: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  symbol: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

export interface Radar {
  model: string;
  as_of: string;
  source: string;
  floor_usd: number;
  counts: { protocols: number; ranked: number; watchlist: number; live: number };
  rows: RankedRow[];
  live: LiveRow[];
  category_multiples: { category: string; comparables: number; multiple: number }[];
  method: {
    formula: string;
    growth_clamp: [number, number];
    growth_floor: number;
    maturity_base: number;
    maturity_span_days: number;
    multiple_clamp: [number, number];
    global_multiple: number;
  };
}

const DAY_MS = 86_400_000;
const MULTIPLE_MIN = 0.03;
const MULTIPLE_MAX = 1.5;
const GROWTH_CLAMP_LO = -40;
const GROWTH_CLAMP_HI = 60;
const GROWTH_FLOOR = 0.55;
const MATURITY_BASE = 0.7;
const MATURITY_SPAN_DAYS = 1460;
const UNKNOWN_AGE_DAYS = 365;

/** Category families: the fallback rung when a category has too few traded peers. */
const FAMILY: Record<string, string> = {
  'Liquid Staking': 'staking',
  'Liquid Restaking': 'staking',
  'Restaking': 'staking',
  'Restaked BTC': 'staking',
  'Lending': 'lending',
  'CDP': 'lending',
  'Uncollateralized Lending': 'lending',
  'Leveraged Farming': 'lending',
  'Dexs': 'exchange',
  'Bridge': 'exchange',
  'Canonical Bridge': 'exchange',
  'Cross Chain Bridge': 'exchange',
  'Yield': 'yield',
  'Yield Aggregator': 'yield',
  'Basis Trading': 'yield',
  'Onchain Capital Allocator': 'yield',
  'Risk Curators': 'yield',
  'Indexes': 'yield',
  'RWA': 'rwa',
  'RWA Lending': 'rwa',
};

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot does not carry protocols and watchlist arrays');
  }
  return raw;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Whole days between the day DefiLlama began tracking the protocol and the snapshot day. */
export function ageInDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  const pct = clamp(change7d, GROWTH_CLAMP_LO, GROWTH_CLAMP_HI);
  return Math.max(GROWTH_FLOOR, 1 + 0.6 * (pct / 100));
}

export function maturityFactor(ageDays: number | null): number {
  const age = ageDays === null ? UNKNOWN_AGE_DAYS : ageDays;
  return MATURITY_BASE + 0.5 * (Math.min(age, MATURITY_SPAN_DAYS) / MATURITY_SPAN_DAYS);
}

interface Calibration {
  byCategory: Map<string, { count: number; multiple: number }>;
  byFamily: Map<string, { count: number; multiple: number }>;
  global: number;
}

/** Median mcap/TVL of the traded protocols, grouped by category and by family. */
function calibrate(snapshot: Snapshot): Calibration {
  const catValues = new Map<string, number[]>();
  const famValues = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const category = p.category ?? '(uncategorised)';
    const cat = catValues.get(category) ?? [];
    cat.push(ratio);
    catValues.set(category, cat);
    const family = FAMILY[p.category ?? ''];
    if (family !== undefined) {
      const fam = famValues.get(family) ?? [];
      fam.push(ratio);
      famValues.set(family, fam);
    }
  }
  const summarise = (groups: Map<string, number[]>) => {
    const out = new Map<string, { count: number; multiple: number }>();
    for (const [name, values] of groups) out.set(name, { count: values.length, multiple: median(values) });
    return out;
  };
  return { byCategory: summarise(catValues), byFamily: summarise(famValues), global: median(all) };
}

/** The multiple one protocol is valued at: category, then family, then the global median. */
function multipleFor(category: string | null, cal: Calibration): number {
  const cat = cal.byCategory.get(category ?? '(uncategorised)');
  if (cat !== undefined && cat.count >= 3) return clamp(cat.multiple, MULTIPLE_MIN, MULTIPLE_MAX);
  const family = FAMILY[category ?? ''];
  if (family !== undefined) {
    const fam = cal.byFamily.get(family);
    if (fam !== undefined && fam.count >= 3) return clamp(fam.multiple, MULTIPLE_MIN, MULTIPLE_MAX);
  }
  return clamp(cal.global, MULTIPLE_MIN, MULTIPLE_MAX);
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

/** A protocol belongs on the board when it records no token and is not a house product
 *  or a wrapped/staked wrapper of something that already trades. */
export function isRankable(p: Protocol): boolean {
  if (recordsToken(p)) return false;
  if (p.category !== null && WRAPPER_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (PRODUCT_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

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

/** Working capital a farm of this size is worth running with, scaled to the protocol's TVL. */
function capitalTier(tvl: number): string {
  if (tvl >= 1_000_000_000) return 'about $2,500';
  if (tvl >= 250_000_000) return 'about $1,200';
  if (tvl >= 50_000_000) return 'about $600';
  if (tvl >= 10_000_000) return 'about $250';
  return 'about $100';
}

/** How long a farm of a protocol this old should be planned for. */
function holdTier(ageDays: number | null): string {
  if (ageDays === null) return '6 months';
  if (ageDays >= 1095) return '9-12 months';
  if (ageDays >= 540) return '6-9 months';
  if (ageDays >= 180) return '4-6 months';
  return '3-4 months';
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

/** Seven concrete steps, each carrying its cost and its time, written for one protocol. */
export function farmPlan(p: Protocol, ageDays: number | null): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const secondChain = p.chains[1];
  const gas = gasBudget(chain);
  const capital = capitalTier(p.tvl_usd);
  const hold = holdTier(ageDays);
  const [core1, core2] = coreActivity(p.category);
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
  ];
}

/** Rank the board and assemble everything the dashboard needs. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const cal = calibrate(snapshot);
  const watch = new Set(snapshot.watchlist);
  const ranked: RankedRow[] = [];
  const live: LiveRow[] = [];
  for (const p of snapshot.protocols) {
    if (recordsToken(p)) {
      // Calibration needs a real ratio: a recorded token with no cap figure on record
      // is set aside entirely — it is neither ranked nor used to value anyone else.
      if (p.mcap_usd !== null && p.tvl_usd > 0 && p.mcap_usd > 0) {
        live.push({
          slug: p.slug, name: p.name, category: p.category, symbol: p.symbol,
          tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
          multiple: Math.round((p.mcap_usd / p.tvl_usd) * 10000) / 10000,
        });
      }
      continue;
    }
    if (!isRankable(p) && !watch.has(p.slug)) continue;
    const age = ageInDays(p.listed_at, snapshot.as_of);
    const multiple = multipleFor(p.category, cal);
    const growth = growthFactor(p.change_7d);
    const maturity = maturityFactor(age);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth * maturity));
    ranked.push({
      slug: p.slug, name: p.name, rank: 0, implied_value_usd: implied,
      farm_steps: farmPlan(p, age),
      category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, age_days: age, watchlist: watch.has(p.slug),
      multiple: Math.round(multiple * 10000) / 10000,
      growth: Math.round(growth * 10000) / 10000,
      maturity: Math.round(maturity * 10000) / 10000,
    });
  }
  ranked.sort((a, b) =>
    b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  ranked.forEach((row, i) => { row.rank = i + 1; });
  live.sort((a, b) => b.mcap_usd - a.mcap_usd);
  const categoryMultiples = [...cal.byCategory.entries()]
    .map(([category, v]) => ({ category, comparables: v.count, multiple: Math.round(clamp(v.multiple, MULTIPLE_MIN, MULTIPLE_MAX) * 10000) / 10000 }))
    .sort((a, b) => (a.category < b.category ? -1 : 1));
  const radar: Radar = {
    model: 'longwatch-1',
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    counts: { protocols: snapshot.protocols.length, ranked: ranked.length, watchlist: snapshot.watchlist.length, live: live.length },
    rows: ranked,
    live,
    category_multiples: categoryMultiples,
    method: {
      formula: 'implied = TVL x category multiple x growth factor x maturity factor',
      growth_clamp: [GROWTH_CLAMP_LO, GROWTH_CLAMP_HI],
      growth_floor: GROWTH_FLOOR,
      maturity_base: MATURITY_BASE,
      maturity_span_days: MATURITY_SPAN_DAYS,
      multiple_clamp: [MULTIPLE_MIN, MULTIPLE_MAX],
      global_multiple: Math.round(cal.global * 10000) / 10000,
    },
  };
  const board: BoardRow[] = ranked.map((r) => ({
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
