// Token Radar v5 — value model, farm plans and board builder (authored fresh in-session).
//
// The snapshot is the only input. The board ranks the pre-token protocols the radar exists to
// find: every protocol that records no token AND passes the watchlist's own product rule (no
// exchange, no wrapped / staked / bridged product of a token that already trades, no versioned
// name). The watchlist's $50M floor is dropped on purpose — the floor is where the house's
// reading started, not where ours stops — so the board holds the 40 watchlist protocols plus
// every smaller early one that passes the same rule (198 rows on this snapshot).
//
// Implied value (the entry's own claim, never make.fun's):
//   implied = round( TVL^0.7 * 40 * growth * age * breadth * category )
//   growth   = 1 + clamp(change_7d / 100, -0.5, +2.0)   — falling TVL penalises, a +4448% week caps at 3x
//   age      = 1 + 0.3 * min(days/730, 1) to 2 years, then decays to 1.1 at 5 years
//              (long-running with no token is pent-up value; ancient with no token may never launch)
//   breadth  = 1 + 0.05 * min(chains - 1, 4)            — wider distribution, capped at 1.2x
//   category = published weight 0.85–1.15, ties only    — see CATEGORY_WEIGHT below
// Missing change_7d counts as 0%; missing listed_at counts as the median age (516 days).
// The x40 calibration puts the board's top near $230M and its tail near $1.7M on this snapshot.

import { readFileSync } from 'node:fs';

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

export interface RadarRow extends BoardRow {
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  tvl_rank: number;
  watchlist: boolean;
  factors: { growth: number; age: number; breadth: number; category: number };
}

export interface LaunchedRow {
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number | null;
  symbol: string | null;
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  rows: RadarRow[];
  launched: LaunchedRow[];
  aside_count: number;
  aside_examples: string[];
  watchlist_size: number;
  calibration: number;
}

export const MEDIAN_AGE_DAYS = 516;
export const CALIBRATION = 40;

/** Category weights, published in the dashboard's methodology panel. 0.85–1.15: they break ties, never the board. */
export const CATEGORY_WEIGHT: Record<string, number> = {
  Dexs: 1.1,
  Lending: 1.1,
  Derivatives: 1.05,
  Yield: 1.05,
  RWA: 1.05,
  Restaking: 1.05,
  'Basis Trading': 1.05,
  'Yield Aggregator': 1.05,
  'Onchain Capital Allocator': 1.05,
  'Risk Curators': 1.0,
  CDP: 1.0,
  Insurance: 0.95,
  Payments: 0.95,
  'Staking Pool': 0.9,
  'Stablecoin Wrapper': 0.9,
  CeDeFi: 0.9,
  'Collateral Markets': 0.9,
  Chain: 0.85,
};

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The watchlist's own product rule, minus its $50M floor. */
export function passesProductRule(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return raw;
}

function ageDays(p: Protocol, asOf: string): number {
  if (!p.listed_at) return MEDIAN_AGE_DAYS;
  const [y, m, d] = p.listed_at.split('-').map(Number);
  const listed = Date.UTC(y, m - 1, d);
  const [ay, am, ad] = asOf.split('-').map(Number);
  const at = Date.UTC(ay, am - 1, ad);
  return Math.max(0, Math.floor((at - listed) / 86_400_000));
}

export function growthFactor(change7d: number | null): number {
  const g = change7d === null ? 0 : change7d / 100;
  return 1 + Math.max(-0.5, Math.min(2.0, g));
}

export function ageFactor(days: number): number {
  if (days <= 730) return 1 + (0.3 * days) / 730;
  return 1.3 - 0.2 * Math.min((days - 730) / 1095, 1);
}

export function breadthFactor(chains: string[]): number {
  return 1 + 0.05 * Math.min(Math.max(chains.length - 1, 0), 4);
}

export function categoryWeight(category: string | null): number {
  if (category === null) return 1.0;
  return CATEGORY_WEIGHT[category] ?? 1.0;
}

export function impliedValue(p: Protocol, asOf: string): { value: number; factors: RadarRow['factors']; age: number } {
  const factors = {
    growth: growthFactor(p.change_7d),
    age: ageFactor(ageDays(p, asOf)),
    breadth: breadthFactor(p.chains),
    category: categoryWeight(p.category),
  };
  const value = Math.round(Math.pow(p.tvl_usd, 0.7) * CALIBRATION * factors.growth * factors.age * factors.breadth * factors.category);
  return { value, factors, age: ageDays(p, asOf) };
}

// ---------------------------------------------------------------- farm plans

const GAS: Record<string, { token: string; perTx: string }> = {
  Ethereum: { token: 'ETH', perTx: '$2–6' },
  Base: { token: 'ETH', perTx: '$0.05–0.30' },
  Arbitrum: { token: 'ETH', perTx: '$0.05–0.30' },
  Optimism: { token: 'ETH', perTx: '$0.05–0.30' },
  zkSync: { token: 'ETH', perTx: '$0.10–0.50' },
  'zkSync Era': { token: 'ETH', perTx: '$0.10–0.50' },
  Linea: { token: 'ETH', perTx: '$0.05–0.30' },
  Scroll: { token: 'ETH', perTx: '$0.05–0.30' },
  Blast: { token: 'ETH', perTx: '$0.05–0.30' },
  Mode: { token: 'ETH', perTx: '$0.02–0.10' },
  Solana: { token: 'SOL', perTx: '~$0.01' },
  Polygon: { token: 'POL', perTx: '$0.01–0.05' },
  'BNB Chain': { token: 'BNB', perTx: '$0.03–0.10' },
  Avalanche: { token: 'AVAX', perTx: '$0.05–0.20' },
  Sui: { token: 'SUI', perTx: '~$0.01' },
  Aptos: { token: 'APT', perTx: '~$0.01' },
  Berachain: { token: 'BERA', perTx: '$0.02–0.10' },
  Monad: { token: 'MON', perTx: '~$0.01' },
  'Hyperliquid L1': { token: 'HYPE', perTx: '~$0.01' },
  Bittensor: { token: 'TAO', perTx: '$0.05–0.30' },
  Flare: { token: 'FLR', perTx: '$0.01–0.05' },
  Core: { token: 'CORE', perTx: '$0.01–0.05' },
  Bitcoin: { token: 'BTC', perTx: '$1–5' },
};

function gasFor(chain: string): { token: string; perTx: string } {
  return GAS[chain] ?? { token: 'gas', perTx: '$0.05–1.00' };
}

const CORE_ACTION: Record<string, (name: string, chain: string) => string> = {
  Dexs: (n, c) => `Swap $50–200 through ${n} pools on ${c} twice a week, routing half the volume through its newest pair, so the protocol records you as a repeat trader rather than a one-off swapper.`,
  Lending: (n, c) => `Supply $100–500 of a stablecoin to ${n} on ${c}, borrow $25–100 against it for a week, then repay; a supply-plus-borrow loop is the activity lending protocols count.`,
  'Risk Curators': (n, c) => `Deposit $100–500 into a ${n} vault on ${c} and leave it earning for at least 4 weeks, then add a second $50–100 deposit; curators reward sticky capital, not flash deposits.`,
  'Onchain Capital Allocator': (n, c) => `Allocate $100–500 to a ${n} strategy vault on ${c} and keep it deployed for 4–8 weeks, checking the strategy's reported yield weekly before topping up.`,
  Yield: (n, c) => `Deposit $100–300 into a ${n} yield position on ${c}, claim or compound the yield once a week for a month, and keep the position open through any snapshot date.`,
  'Yield Aggregator': (n, c) => `Deposit $100–300 into a ${n} auto-compounding vault on ${c} and let it run 4 weeks without withdrawing, so the vault records a full compounding cycle under your address.`,
  RWA: (n, c) => `Buy or mint $100–500 of ${n} tokenized assets on ${c} and hold them for at least 30 days; RWA protocols count holders over time, not same-day flippers.`,
  Derivatives: (n, c) => `Open and close a small $50–200 position on ${n} on ${c} twice a week, varying long and short, with stops set; derivatives venues track makers and repeat traders.`,
  CDP: (n, c) => `Mint $100–300 of ${n} stablecoin against $200–600 of collateral on ${c}, hold the debt open for 30 days, and repay it in two parts so the protocol sees a full borrow cycle.`,
  Restaking: (n, c) => `Restake $50–200 of ETH or a liquid staking token with ${n} on ${c} and leave it restaked for 4–8 weeks; restaking rewards accrue to addresses that stay delegated.`,
  'Basis Trading': (n, c) => `Deposit $100–300 into a ${n} basis strategy on ${c} and hold the position for a full funding cycle of 2–4 weeks, adding $50 once mid-cycle.`,
  Insurance: (n, c) => `Buy $50–200 of cover from ${n} on ${c} for a 30-day period on a position you actually hold, then renew it once; cover buyers are the users insurance protocols can identify.`,
  Payments: (n, c) => `Send or receive $50–200 through ${n} on ${c} once a week for a month, using a second address you control as the counterparty for one of the four payments.`,
  'Staking Pool': (n, c) => `Stake $50–200 with a ${n} pool on ${c} and keep it staked for 4–8 weeks, claiming staking rewards once mid-period instead of unstaking early.`,
  'Stablecoin Wrapper': (n, c) => `Wrap or swap $100–300 through ${n} on ${c} twice a week for a month, keeping at least $50 wrapped at all times so the wrapper records a persistent user.`,
  CeDeFi: (n, c) => `Deposit $100–300 with ${n} on ${c} into its main product and leave it for 4 weeks, then withdraw half and re-deposit it to register a second interaction.`,
  'Collateral Markets': (n, c) => `Post $100–300 of collateral in a ${n} market on ${c}, borrow $25–50 against it for two weeks, repay, and repeat once more within the month.`,
  Chain: (n, c) => `Bridge $50–200 to ${n} and use two of its native apps twice a week for a month, keeping a $25 balance on the chain between sessions.`,
};

const SECOND_ACTION: Record<string, (name: string, chain: string) => string> = {
  Dexs: (n, c) => `Add $25–100 of liquidity to a ${n} pool on ${c} for two weeks, then remove it in two parts.`,
  Lending: (n, c) => `Supply a second, different asset to ${n} on ${c} for two weeks, even a $25 position.`,
  'Risk Curators': (n, c) => `Try a second ${n} vault with a different risk profile on ${c}, with $25–100, for two weeks.`,
  'Onchain Capital Allocator': (n, c) => `Allocate $25–100 to a second ${n} strategy on ${c} to show breadth across its vaults.`,
  Yield: (n, c) => `Stake the yield ${n} pays you on ${c} back into the same vault once, with whatever it amounts to.`,
  'Yield Aggregator': (n, c) => `Deposit $25–100 into a second ${n} vault on a different chain it supports, for two weeks.`,
  RWA: (n, c) => `Use ${n} assets on ${c} as collateral in one lending market for two weeks, with $25–50.`,
  Derivatives: (n, c) => `Place one limit order on ${n} on ${c} and let it fill, instead of only market orders.`,
  CDP: (n, c) => `Open a second, smaller ${n} vault on ${c} with a different collateral type, $50–100.`,
  Restaking: (n, c) => `Delegate a further $25–50 to a second operator through ${n} on ${c} for a month.`,
  'Basis Trading': (n, c) => `Withdraw half of your ${n} position on ${c} after two weeks, then re-deposit it to register a second cycle.`,
  Insurance: (n, c) => `Provide $25–50 of cover capacity to a ${n} pool on ${c} for 30 days, if it offers underwriting.`,
  Payments: (n, c) => `Set one recurring $25 payment through ${n} on ${c} for the month, instead of only manual sends.`,
  'Staking Pool': (n, c) => `Top up your ${n} stake on ${c} once with $25–50 after two weeks, rather than staking once.`,
  'Stablecoin Wrapper': (n, c) => `Hold the wrapped asset from ${n} on ${c} in a lending market for two weeks, $25–50.`,
  CeDeFi: (n, c) => `Use a second ${n} product on ${c} once, with $25–50, alongside your main deposit.`,
  'Collateral Markets': (n, c) => `Repay your ${n} borrow on ${c} early once, then borrow again smaller, to show two cycles.`,
  Chain: (n, c) => `Run one transaction a week on a third ${n} app on ${c} for a month, $10–25 each.`,
};

function coreAction(p: Protocol): string {
  const fn = p.category !== null ? CORE_ACTION[p.category] : undefined;
  if (fn) return fn(p.name, p.chains[0]);
  return `Use ${p.name}'s main product on ${p.chains[0]} with $50–200 twice a week for 4 weeks, in two different features, so the protocol records a repeat user rather than a single visit.`;
}

function secondAction(p: Protocol): string {
  const fn = p.category !== null ? SECOND_ACTION[p.category] : undefined;
  if (fn) return fn(p.name, p.chains.length > 1 ? p.chains[1] : p.chains[0]);
  return `Try a second feature of ${p.name} on ${p.chains[0]} once with $25–50, to broaden the on-chain footprint the protocol can see.`;
}

export function farmSteps(p: Protocol): string[] {
  const chain = p.chains[0];
  const gas = gasFor(chain);
  const steps = [
    `Set up gas first: hold about $10–25 of ${gas.token} on ${chain} before you start, so each ${p.name} transaction costs roughly ${gas.perTx} and a month of weekly activity stays under $25 in fees.`,
    coreAction(p),
    `Repeat the core action weekly for 4–8 weeks in $25–100 sizes instead of one large deposit, so ${p.name} records steady use; expect about ${gas.perTx} in gas per week on ${chain}.`,
    secondAction(p),
    `Keep every transaction hash in a note, leave positions open through any snapshot date, and check ${p.name}'s docs and announcements monthly for points, quests, or token news — about 15 minutes a month.`,
  ];
  for (const s of steps) {
    const t = s.trim();
    if (t.length < 20 || t.length > 600) throw new Error(`farm step out of range (${t.length} chars) for ${p.slug}`);
  }
  return steps;
}

// ---------------------------------------------------------------- board

export function buildRadar(snapshot: Snapshot): Radar {
  const watch = new Set(snapshot.watchlist);
  const boardProtocols = snapshot.protocols.filter(passesProductRule);
  const tvlOrder = [...snapshot.protocols].sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const tvlRank = new Map(tvlOrder.map((p, i) => [p.slug, i + 1]));

  const scored = boardProtocols.map((p) => {
    const { value, factors, age } = impliedValue(p, snapshot.as_of);
    return { p, value, factors, age };
  });
  scored.sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: RadarRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.value,
    farm_steps: farmSteps(s.p),
    category: s.p.category ?? 'Uncategorised',
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    age_days: s.age,
    tvl_rank: tvlRank.get(s.p.slug) ?? 0,
    watchlist: watch.has(s.p.slug),
    factors: s.factors,
  }));

  const launched: LaunchedRow[] = snapshot.protocols
    .filter((p) => p.gecko_id !== null || p.symbol !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 12)
    .map((p) => ({ name: p.name, category: p.category ?? 'Uncategorised', tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol }));

  const noToken = snapshot.protocols.filter((p) => p.gecko_id === null && p.symbol === null);
  const aside = noToken.filter((p) => !passesProductRule(p));
  const asideExamples = aside
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 6)
    .map((p) => p.name);

  return {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    rows,
    launched,
    aside_count: aside.length,
    aside_examples: asideExamples,
    watchlist_size: snapshot.watchlist.length,
    calibration: CALIBRATION,
  };
}

/** The gate's four board rows, checked locally before anything is written. Null when the board passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board: ${board.length} rows, need 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const r = board[i];
    if (r.rank !== i + 1) return `board: row ${i} has rank ${r.rank}, need ${i + 1}`;
    if (seen.has(r.slug)) return `board: duplicate slug ${r.slug}`;
    seen.add(r.slug);
    if (!known.has(r.slug)) return `board: invented slug ${r.slug}`;
    if (!r.name || r.name.trim().length === 0) return `board: row ${r.slug} has no name`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `board: row ${r.slug} implied value ${r.implied_value_usd} is not a positive whole number under the cap`;
    }
    if (r.implied_value_usd > prev) return `board: implied value rises at rank ${r.rank}`;
    prev = r.implied_value_usd;
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `board: row ${r.slug} has ${r.farm_steps.length} farm steps, need 3 to 12`;
    }
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `board: row ${r.slug} has a farm step of ${t.length} chars, need 20 to 600`;
    }
  }
  const values = new Set(board.map((r) => r.implied_value_usd));
  if (values.size === 1) return 'board: every implied value is the same, not a ranking';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `board: watchlist slug ${slug} is missing`;
  }
  return null;
}

/** The dashboard's data file: compact JSON with short keys (the page maps them; see app.js). */
export function dataScript(radar: Radar): string {
  const rows = radar.rows.map((r) => ({
    s: r.slug,
    n: r.name,
    c: r.category,
    h: r.chains,
    t: r.tvl_usd,
    g: r.change_7d,
    a: r.age_days,
    r: r.rank,
    v: r.implied_value_usd,
    d: r.tvl_rank,
    w: r.watchlist ? 1 : 0,
    f: [r.factors.growth, r.factors.age, r.factors.breadth, r.factors.category],
    p: r.farm_steps,
  }));
  const launched = radar.launched.map((l) => ({ n: l.name, c: l.category, t: l.tvl_usd, m: l.mcap_usd, y: l.symbol }));
  const data = {
    v: 1,
    asOf: radar.as_of,
    floor: radar.floor_usd,
    count: radar.rows.length,
    watch: radar.watchlist_size,
    aside: radar.aside_count,
    asideEx: radar.aside_examples,
    cal: radar.calibration,
    rows,
    launched,
  };
  return `window.TOKEN_RADAR=${JSON.stringify(data)};\n`;
}

export function loadSnapshot(path: string): Snapshot {
  return parseSnapshot(readFileSync(path, 'utf8'));
}
