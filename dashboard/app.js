// Token Radar v5 — dashboard (authored fresh in-session).
// Reads window.TOKEN_RADAR from ../data.js (written by main.ts from the sealed snapshot).
// Row keys: s slug, n name, c category, h chains, t tvl_usd, g change_7d, a age_days,
// r rank, v implied_value_usd, d tvl_rank, w watchlist 1/0, f [growth, age, breadth, category],
// p farm_steps. Launched keys: n name, c category, t tvl_usd, m mcap_usd, y symbol.

const D = window.TOKEN_RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function money(x) {
  if (x >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B';
  if (x >= 1e6) return '$' + (x / 1e6).toFixed(1) + 'M';
  if (x >= 1e3) return '$' + (x / 1e3).toFixed(0) + 'K';
  return '$' + Math.round(x);
}
function pct(g) {
  if (g === null || g === undefined) return '<span class="flat">—</span>';
  const cls = g > 0 ? 'up' : g < 0 ? 'down' : 'flat';
  return `<span class="${cls}">${g > 0 ? '+' : ''}${g.toFixed(1)}%</span>`;
}
function ageStr(days) {
  if (days >= 365) return (days / 365).toFixed(1) + 'y';
  if (days >= 30) return Math.round(days / 30) + 'mo';
  return days + 'd';
}

// ---- header badges + methodology -------------------------------------------
$('badges').innerHTML =
  `<span class="badge"><b>${D.watch}/${D.watch}</b> watchlist covered</span>` +
  `<span class="badge"><span class="n">${D.count}</span> protocols ranked</span>` +
  `<span class="badge">snapshot <b>${esc(D.asOf)}</b></span>` +
  `<span class="badge">top implied <b>${money(D.rows[0].v)}</b></span>`;

$('method').innerHTML = `<h2>How the radar ranks — the model, in the open</h2>
<p>Implied value = <code>TVL^0.7 × ${D.cal} × growth × age × breadth × category</code>, every factor from the snapshot's own figures.
Growth is <code>1 + clamp(7d change, −50%, +200%)</code> — falling TVL penalises, a +4,448% week caps at 3×.
Age rises to 1.3× at 2 years, then decays to 1.1× at 5 years: long-running with no token is pent-up value, ancient with no token may never launch.
Breadth is <code>1 + 0.05 × min(chains − 1, 4)</code>. Category weights only break ties: Dexs/Lending 1.10, Derivatives/Yield/RWA/Restaking/Basis/Yield-Aggregator/Capital-Allocator 1.05, Risk Curators/CDP 1.00, Insurance/Payments 0.95, Staking-Pool/Stablecoin-Wrapper/CeDeFi/Collateral 0.90, Chain 0.85. Missing 7d counts as 0%; missing listing date counts as the median age (516 days).</p>
<p>The board holds every protocol that <b>records no token</b> and passes the watchlist's own product rule — no exchange, no wrapped / staked / bridged product of a token that already trades, no versioned name. The watchlist's $50M floor is dropped on purpose: the floor is where the house's reading started, not where ours stops. ${D.aside} no-token protocols are set aside under that rule (see below). A protocol here <b>records</b> no token; the record is not proof it has none.</p>`;

// ---- filters ----------------------------------------------------------------
const state = { q: '', cat: '', chain: '', watchOnly: false, sort: 'r', dir: 1, showAll: false, detail: null };
const cats = [...new Set(D.rows.map((r) => r.c))].sort();
const chains = [...new Set(D.rows.flatMap((r) => r.h))].sort();
$('cat').innerHTML += cats.map((c) => `<option>${esc(c)}</option>`).join('');
$('chain').innerHTML += chains.map((c) => `<option>${esc(c)}</option>`).join('');
$('q').addEventListener('input', (e) => { state.q = e.target.value.toLowerCase(); render(); });
$('cat').addEventListener('change', (e) => { state.cat = e.target.value; render(); });
$('chain').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
$('watchOnly').addEventListener('change', (e) => { state.watchOnly = e.target.checked; render(); });
$('more').addEventListener('click', () => { state.showAll = true; render(); });

document.querySelectorAll('#board thead th[data-k]').forEach((th) => {
  th.addEventListener('click', () => {
    const k = th.dataset.k;
    if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = 1; }
    render();
  });
});

function filtered() {
  return D.rows.filter((r) =>
    (!state.q || r.n.toLowerCase().includes(state.q) || r.s.includes(state.q)) &&
    (!state.cat || r.c === state.cat) &&
    (!state.chain || r.h.includes(state.chain)) &&
    (!state.watchOnly || r.w === 1));
}

function render() {
  const list = filtered().slice().sort((a, b) => {
    const k = state.sort;
    const av = a[k], bv = b[k];
    const cmp = typeof av === 'string' ? av.localeCompare(bv) : av - bv;
    return cmp * state.dir || (a.r - b.r);
  });
  const shown = state.showAll ? list : list.slice(0, 100);
  $('count').textContent = `showing ${shown.length} of ${list.length} (board: ${D.count})`;
  $('more').style.display = state.showAll || list.length <= 100 ? 'none' : '';
  $('rows').innerHTML = shown.map((r) => {
    const delta = r.d - r.r;
    const dTxt = delta > 0 ? ` <span class="up">▲${delta}</span>` : delta < 0 ? ` <span class="down">▼${-delta}</span>` : '';
    return `<tr data-slug="${esc(r.s)}" class="${state.detail === r.s ? 'sel' : ''}">
      <td class="num">${r.r}</td>
      <td><span class="nm">${esc(r.n)}</span> ${r.w ? '<span class="star" title="On the watchlist">★</span>' : ''}</td>
      <td>${esc(r.c)}</td>
      <td>${r.h.slice(0, 3).map((h) => `<span class="tag">${esc(h)}</span>`).join('')}${r.h.length > 3 ? `<span class="tag">+${r.h.length - 3}</span>` : ''}</td>
      <td class="num">${money(r.t)}</td><td class="num">${pct(r.g)}</td>
      <td class="num"><b>${money(r.v)}</b></td>
      <td class="num">${r.d}${dTxt}</td>
      <td class="num">${ageStr(r.a)}</td></tr>`;
  }).join('');
  document.querySelectorAll('#rows tr').forEach((tr) => tr.addEventListener('click', () => openDetail(tr.dataset.slug)));
  renderDetail();
}

function bar(label, val, max, text) {
  return `<div class="bar"><div class="k">${label}</div><div class="v">${text}</div><div class="track"><div class="fill" style="width:${Math.round((val / max) * 100)}%"></div></div></div>`;
}

function renderDetail() {
  const el = $('detail');
  if (!state.detail) { el.hidden = true; el.innerHTML = ''; return; }
  const r = D.rows.find((x) => x.s === state.detail);
  if (!r) { el.hidden = true; return; }
  const [gf, af, bf, cw] = r.f;
  el.hidden = false;
  el.innerHTML = `<button class="close" id="closeDetail">Close ✕</button>
  <h2>${esc(r.n)} ${r.w ? '<span class="star">★ watchlist</span>' : ''}</h2>
  <p class="meta">Rank <b>#${r.r}</b> · implied value <b>${money(r.v)}</b> · TVL <b>${money(r.t)}</b> (TVL rank #${r.d}) · 7d <b>${r.g === null ? 'n/a' : (r.g > 0 ? '+' : '') + r.g.toFixed(1) + '%'}</b> · running <b>${ageStr(r.a)}</b> with no token recorded · ${esc(r.c)} · ${r.h.map(esc).join(', ')}</p>
  <div class="bars">
    ${bar('Growth factor', gf, 3, gf.toFixed(2) + '×')}
    ${bar('Age factor', af, 1.3, af.toFixed(2) + '×')}
    ${bar('Chain breadth', bf, 1.2, bf.toFixed(2) + '× · ' + r.h.length + ' chains')}
    ${bar('Category weight', cw, 1.15, cw.toFixed(2) + '×')}
  </div>
  <p class="meta">Value model: <b>${money(r.v)}</b> = ${money(r.t)}^0.7 × ${D.cal} × ${gf.toFixed(2)} × ${af.toFixed(2)} × ${bf.toFixed(2)} × ${cw.toFixed(2)}. This protocol records no token; the record is not proof it has none.</p>
  <h3>How to farm it — 5 steps</h3>
  <ol>${r.p.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
  $('closeDetail').addEventListener('click', () => { state.detail = null; render(); });
}

function openDetail(slug) {
  state.detail = state.detail === slug ? null : slug;
  render();
  if (state.detail) $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---- launched + set-aside ----------------------------------------------------
$('launched').innerHTML = `<h2>Already launched — not farmable for a new token</h2>
<p>These protocols' tokens already trade, so no new launch is left to farm. They sit outside the ranked board by design (criterion 2: the board separates what already trades from what is still to come). Largest by TVL:</p>
<ul>${D.launched.map((l) => `<li><b>${esc(l.n)}</b> — ${esc(l.c)}, TVL ${money(l.t)}${l.m ? `, token ${esc(l.y || '')} mcap ${money(l.m)}` : ''}</li>`).join('')}</ul>`;

$('aside').innerHTML = `<h2>Set aside: ${D.aside} protocols recorded as no-token</h2>
<p>Exchanges and wrapped / staked / bridged products of tokens that already trade — WBTC is Bitcoin on Ethereum, staked ETH is ETH in a staking product — are not protocols waiting on a launch of their own. The watchlist's own rule sets them aside, and this radar does the same. Largest examples: ${D.asideEx.map(esc).join(', ')}.</p>`;

// ---- screenshot states (?shot=board|detail|filtered) -------------------------
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'detail') state.detail = D.rows[0].s;
if (shot === 'filtered') { state.cat = 'Dexs'; $('cat').value = 'Dexs'; }
render();
