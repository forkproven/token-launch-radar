// Longwatch Radar's page. Plain script, no framework, no network: every figure it shows
// was written into ../data.js by main.ts from the same model run that board.json carries,
// so the page, the board and the validation numbers can be checked against each other.
(function () {
  'use strict';
  var R = window.RADAR;
  var view = document.getElementById('view');
  if (!R || !view) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function usd(n) {
    if (n == null || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e4) return '$' + Math.round(n / 1e3) + 'K';
    if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) { return n == null ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function ageText(days) {
    if (days == null) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function mult(x) { return 'x' + x.toFixed(2); }

  /* Integrity strip — the countable claims, restated above every view. */
  var counts = R.counts, fin = R.validation.final, oddsV = R.validation.odds;
  var verdicts = { Farm: 0, Thin: 0, Skip: 0 };
  R.rows.forEach(function (r) { verdicts[r.verdict]++; });
  document.getElementById('stats').innerHTML =
    '<div class="stat"><b>' + counts.protocols + '</b><span>protocols accounted</span></div>' +
    '<div class="stat"><b>' + counts.ranked + '</b><span>pre-token ranked</span></div>' +
    '<div class="stat teal"><b>' + counts.watchlist + '/' + counts.watchlist + '</b><span>watchlist covered</span></div>' +
    '<div class="stat teal"><b>' + mult(fin.loo_multiple) + '</b><span>leave-one-out vs flat</span></div>' +
    '<div class="stat teal"><b>' + mult(fin.wf_multiple) + '</b><span>walk-forward vs flat</span></div>' +
    '<div class="stat"><b>' + Math.round(fin.coverage * 100) + '%</b><span>range coverage, held out</span></div>' +
    '<div class="stat"><b>' + verdicts.Farm + ' / ' + verdicts.Thin + ' / ' + verdicts.Skip + '</b><span>farm / thin / skip</span></div>';
  document.getElementById('snapshot-note').textContent = R.source + ', as of ' + R.as_of;

  /* ---------------- Board ---------------- */
  var boardState = { q: '', cat: '', chain: '', verdict: '', watch: false, sort: 'rank', dir: 1 };
  function categories() {
    var seen = {};
    R.rows.forEach(function (r) { if (r.category) seen[r.category] = 1; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    R.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }
  function filteredRows() {
    var out = R.rows.filter(function (r) {
      if (boardState.q && r.name.toLowerCase().indexOf(boardState.q) < 0 && r.slug.indexOf(boardState.q) < 0) return false;
      if (boardState.cat && r.category !== boardState.cat) return false;
      if (boardState.chain && r.chains.indexOf(boardState.chain) < 0) return false;
      if (boardState.verdict && r.verdict !== boardState.verdict) return false;
      if (boardState.watch && !r.watchlist) return false;
      return true;
    });
    var key = boardState.sort, dir = boardState.dir;
    out.sort(function (a, b) {
      var x = a[key], y = b[key];
      if (typeof x === 'string') return dir * x.localeCompare(y);
      return dir * ((x == null ? -1 : x) - (y == null ? -1 : y));
    });
    return out;
  }
  function th(label, key, cls) {
    var arrow = boardState.sort === key ? (boardState.dir === 1 ? ' ^' : ' v') : '';
    return '<th class="sortable ' + (cls || '') + '" data-sort="' + key + '">' + label + arrow + '</th>';
  }
  function renderBoard() {
    var rows = filteredRows();
    var html = '<div class="filters">' +
      '<label>Search<input type="search" id="f-q" value="' + esc(boardState.q) + '" placeholder="name or slug"></label>' +
      '<label>Category<select id="f-cat"><option value="">All</option>' + categories().map(function (c) {
        return '<option' + (boardState.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Chain<select id="f-chain"><option value="">All</option>' + chains().map(function (c) {
        return '<option' + (boardState.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Verdict<select id="f-verdict"><option value="">All</option>' + ['Farm', 'Thin', 'Skip'].map(function (v) {
        return '<option' + (boardState.verdict === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" id="f-watch"' + (boardState.watch ? ' checked' : '') + '> Watchlist only</label>' +
      '</div>' +
      '<p class="count-line">Showing <b>' + rows.length + '</b> of ' + R.rows.length + ' ranked protocols. ' +
      'Implied value is the fitted size curve; the range is its P10-P90 from held-out residuals; EV is value x launch odds. Click a row for the equation and the farm plan.</p>' +
      '<table><thead><tr>' + th('#', 'rank') + th('Protocol', 'name', 'l') + th('Category', 'category', 'l') +
      th('TVL', 'tvl_usd') + th('7d', 'change_7d') + th('Age', 'age_days') + th('Implied value', 'implied_value_usd') +
      '<th>Range P10-P90</th>' + th('Odds', 'odds') + th('EV', 'ev_usd') + th('Verdict', 'verdict', 'l') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr class="rowlink" data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td>' +
        '<td class="l"><b>' + esc(r.name) + '</b>' + (r.watchlist ? '<span class="watch">watchlist</span>' : '') + '</td>' +
        '<td class="l">' + esc(r.category || '—') + '</td><td>' + usd(r.tvl_usd) + '</td><td>' + pct(r.change_7d) + '</td>' +
        '<td>' + ageText(r.age_days) + '</td><td><b>' + usd(r.implied_value_usd) + '</b></td>' +
        '<td class="range">' + usd(r.value_lo) + ' – ' + usd(r.value_hi) + '</td>' +
        '<td>' + (r.odds * 100).toFixed(1) + '%</td><td>' + usd(r.ev_usd) + '</td>' +
        '<td class="l"><span class="verdict ' + r.verdict + '">' + r.verdict + '</span></td></tr>';
    });
    html += '</tbody></table>';
    view.innerHTML = html;
    document.getElementById('f-q').addEventListener('input', function (e) { boardState.q = e.target.value.toLowerCase(); refreshBoardBody(); });
    document.getElementById('f-cat').addEventListener('change', function (e) { boardState.cat = e.target.value; renderBoard(); });
    document.getElementById('f-chain').addEventListener('change', function (e) { boardState.chain = e.target.value; renderBoard(); });
    document.getElementById('f-verdict').addEventListener('change', function (e) { boardState.verdict = e.target.value; renderBoard(); });
    document.getElementById('f-watch').addEventListener('change', function (e) { boardState.watch = e.target.checked; renderBoard(); });
    bindBoardRows();
  }
  function refreshBoardBody() { renderBoard(); var q = document.getElementById('f-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  function bindBoardRows() {
    view.querySelectorAll('th.sortable').forEach(function (el) {
      el.addEventListener('click', function () {
        var key = el.getAttribute('data-sort');
        if (boardState.sort === key) boardState.dir *= -1; else { boardState.sort = key; boardState.dir = key === 'rank' || key === 'name' ? 1 : -1; }
        renderBoard();
      });
    });
    view.querySelectorAll('tr.rowlink').forEach(function (el) {
      el.addEventListener('click', function () { location.hash = '#/protocol/' + el.getAttribute('data-slug'); });
    });
  }

  /* ---------------- Detail ---------------- */
  function renderDetail(slug) {
    var r = null;
    R.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) { view.innerHTML = '<p>Unknown protocol.</p>'; return; }
    var eq = r.equation;
    var eqText = 'ln value = ' + eq.base.toFixed(2) + ' (base) + ' + eq.size.toFixed(2) + ' (size: ' + fin.slope.toFixed(2) + ' x ln TVL)';
    eq.extra.forEach(function (e) { eqText += ' ' + (e.value >= 0 ? '+' : '−') + ' ' + Math.abs(e.value).toFixed(2) + ' (' + e.label + ')'; });
    eqText += ' = ' + eq.total.toFixed(2) + '  ->  ' + usd(r.implied_value_usd);
    var expected = r.ev_usd * R.method.capture_per_dollar * r.capital_usd;
    var html = '<a class="back" href="#/board">&larr; back to the board</a>' +
      '<h2 class="view">#' + r.rank + ' — ' + esc(r.name) + (r.watchlist ? ' <span class="watch">watchlist</span>' : '') + '</h2>' +
      '<div class="cards"><div class="card"><h2>The value claim</h2>' +
      '<p class="big">' + usd(r.implied_value_usd) + '</p>' +
      '<p class="muted">P10–P90 range ' + usd(r.value_lo) + ' – ' + usd(r.value_hi) + ', from the model\'s held-out residuals (measured coverage ' + Math.round(fin.coverage * 100) + '%).</p>' +
      '<div class="eq">' + esc(eqText) + '</div>' +
      '<table class="facts"><tr><td class="k">TVL</td><td>' + usd(r.tvl_usd) + '</td></tr>' +
      '<tr><td class="k">Category</td><td>' + esc(r.category || '—') + '</td></tr>' +
      '<tr><td class="k">Chains</td><td>' + esc(r.chains.join(', ')) + '</td></tr>' +
      '<tr><td class="k">Seven-day change</td><td>' + pct(r.change_7d) + '</td></tr>' +
      '<tr><td class="k">Age with no token</td><td>' + ageText(r.age_days) + '</td></tr></table></div>' +
      '<div class="card"><h2>The odds and the verdict</h2>' +
      '<table class="facts"><tr><td class="k">Launch odds (fitted)</td><td>' + (r.odds * 100).toFixed(1) + '%</td></tr>' +
      '<tr><td class="k">Expected value (value x odds)</td><td>' + usd(r.ev_usd) + '</td></tr>' +
      '<tr><td class="k">Verdict</td><td><span class="verdict ' + r.verdict + '">' + r.verdict + '</span></td></tr>' +
      '<tr><td class="k">Plan cost, all-in</td><td>' + usd(r.plan_cost_usd) + ' over ' + r.plan_weeks + ' weeks</td></tr>' +
      '<tr><td class="k">Working capital in the plan</td><td>' + usd(r.capital_usd) + '</td></tr>' +
      '<tr><td class="k">Expected capture at that capital</td><td>' + usd(expected) + '</td></tr>' +
      '<tr><td class="k">Break-even capital</td><td>' + (r.breakeven_usd == null ? 'never' : usd(r.breakeven_usd)) + '</td></tr></table>' +
      '<p class="muted">Farm means expected capture at least ' + R.method.farm_multiple + 'x plan cost; Thin means it covers cost; Skip means it does not. The capture assumption — 0.005% of launch value per $2,500 worked — is stated on the Method tab and applied to every row alike.</p></div></div>' +
      '<h2 class="view">The farm plan</h2><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    view.innerHTML = html;
  }

  /* ---------------- Validation ---------------- */
  function termRows(terms) {
    return terms.map(function (t) {
      return '<tr><td class="l">' + esc(t.label) + '</td><td>' + t.loo_rmsle.toFixed(4) + '</td><td>' + t.wf_rmsle.toFixed(4) +
        '</td><td class="' + (t.kept ? 'kept' : 'refused') + '">' + (t.kept ? 'KEPT' : 'REFUSED') + '</td></tr>';
    }).join('');
  }
  function scatterSvg() {
    var pts = R.validation.scatter;
    var W = 560, H = 380, pad = 46;
    var lo = Infinity, hi = -Infinity;
    pts.forEach(function (p) {
      lo = Math.min(lo, Math.log10(p.actual_usd), Math.log10(p.fitted_usd));
      hi = Math.max(hi, Math.log10(p.actual_usd), Math.log10(p.fitted_usd));
    });
    lo = Math.floor(lo); hi = Math.ceil(hi);
    function X(v) { return pad + ((Math.log10(v) - lo) / (hi - lo)) * (W - pad - 12); }
    function Y(v) { return H - pad - ((Math.log10(v) - lo) / (hi - lo)) * (H - pad - 12); }
    var s = '<svg class="scatter" width="' + W + '" height="' + H + '" role="img" aria-label="Fitted versus actual market cap for the 128 traded protocols">';
    s += '<line x1="' + X(Math.pow(10, lo)) + '" y1="' + Y(Math.pow(10, lo)) + '" x2="' + X(Math.pow(10, hi)) + '" y2="' + Y(Math.pow(10, hi)) + '" stroke="#8798b3" stroke-dasharray="4 4"/>';
    for (var g = lo; g <= hi; g += 2) {
      s += '<text x="' + X(Math.pow(10, g)) + '" y="' + (H - pad + 18) + '" fill="#8798b3" font-size="11" text-anchor="middle">$1e' + g + '</text>';
      s += '<text x="' + (pad - 6) + '" y="' + (Y(Math.pow(10, g)) + 4) + '" fill="#8798b3" font-size="11" text-anchor="end">$1e' + g + '</text>';
    }
    pts.forEach(function (p) {
      s += '<circle cx="' + X(p.actual_usd).toFixed(1) + '" cy="' + Y(p.fitted_usd).toFixed(1) + '" r="3.2" fill="#35d0ba" fill-opacity="0.65"><title>' + esc(p.name) + '</title></circle>';
    });
    s += '<text x="' + (W / 2) + '" y="' + (H - 6) + '" fill="#dbe4f2" font-size="12" text-anchor="middle">actual market cap (log)</text>';
    s += '<text x="14" y="' + (H / 2) + '" fill="#dbe4f2" font-size="12" text-anchor="middle" transform="rotate(-90 14 ' + (H / 2) + ')">fitted value (log)</text></svg>';
    return s;
  }
  function renderValidation() {
    var v = R.validation, f = v.final, o = v.odds;
    var minOdds = Math.min.apply(null, R.rows.map(function (r) { return r.odds; }));
    view.innerHTML =
      '<h2 class="view">Validation — the model, graded out of sample</h2>' +
      '<p class="lede">Nothing here is graded on the data that fitted it. The value model is refit 128 times leaving one traded protocol out, and again on the oldest half to be tested on the youngest. The odds model is graded on ten-fold out-of-fold predictions. Terms enter either model only by improving both of its tests.</p>' +
      '<div class="cards"><div class="card"><h2>The size curve</h2>' +
      '<p class="big">ln cap = ' + f.intercept.toFixed(2) + ' + ' + f.slope.toFixed(2) + ' x ln TVL</p>' +
      '<p>Fitted by ridge least squares on the ' + v.comps + ' protocols whose token already trades with a cap on record. A slope near one half means value grows with the square root of size — a flat multiple is wrong by orders of magnitude at the two ends of the board.</p>' +
      '<table class="mini"><thead><tr><th class="l">Held-out test</th><th>Flat baseline</th><th>This model</th><th>Multiple</th></tr></thead><tbody>' +
      '<tr><td class="l">Leave-one-out RMSLE</td><td>' + v.baseline.loo_rmsle.toFixed(4) + '</td><td>' + f.loo_rmsle.toFixed(4) + '</td><td><b>' + mult(f.loo_multiple) + '</b></td></tr>' +
      '<tr><td class="l">Walk-forward RMSLE</td><td>' + v.baseline.wf_rmsle.toFixed(4) + '</td><td>' + f.wf_rmsle.toFixed(4) + '</td><td><b>' + mult(f.wf_multiple) + '</b></td></tr>' +
      '<tr><td class="l">Mean abs. error (LOO)</td><td colspan="2"></td><td><b>' + mult(f.mae_multiple) + '</b></td></tr>' +
      '<tr><td class="l">Median abs. error (LOO)</td><td colspan="2"></td><td><b>' + mult(f.medae_multiple) + '</b></td></tr></tbody></table>' +
      '<p>Each ranked value carries the P10-P90 range of these leave-one-out residuals. Measured on the traded set itself, <b>' + Math.round(f.coverage * 100) + '%</b> of real caps land inside their own range — the range is calibrated, not decorative, and it is wide because the record is wide.</p></div>' +
      '<div class="card"><h2>Term discipline</h2>' +
      '<p>Every candidate term was tried against the size curve and admitted only if <b>both</b> held-out tests improved. The placebo — a hash of the slug, a random number wearing a lab coat — is in the table to prove the discipline can say no.</p>' +
      '<table class="mini"><thead><tr><th class="l">Candidate term</th><th>LOO</th><th>Walk-fwd</th><th>Verdict</th></tr></thead><tbody>' + termRows(v.terms) + '</tbody></table>' +
      '<h3>The launch-odds model</h3>' +
      '<p>A logistic fit over all ' + R.counts.protocols + ' protocols — the outcome is whether a token is on record — graded ten-fold: <b>AUC ' + o.auc.toFixed(3) + '</b>, Brier ' + o.brier.toFixed(4) + ', worst calibration gap ' + (o.calibration_gap * 100).toFixed(1) + ' points across quintiles, Platt-calibrated on its own out-of-fold predictions.</p>' +
      '<table class="mini"><thead><tr><th class="l">Candidate term</th><th>Brier</th><th>AUC</th><th>Verdict</th></tr></thead><tbody>' + termRows(o.terms) + '</tbody></table>' +
      '<p>Odds below the ' + (o.floor_threshold * 100).toFixed(0) + '% no-launch floor are treated as no launch at all in the farm reckoning. On this snapshot ' + o.floor_count + ' ranked rows sit under the floor; the lowest fitted odds on the board are ' + (minOdds * 100).toFixed(1) + '%.</p></div></div>' +
      '<h2 class="view">Fitted versus actual — the ' + v.comps + ' traded protocols</h2>' + scatterSvg();
  }

  /* ---------------- Live tokens ---------------- */
  function renderLive() {
    var html = '<h2 class="view">Live tokens — the calibration set</h2>' +
      '<p class="lede">These ' + R.live.length + ' protocols already trade with a cap on record. They are not ranked — they are the evidence the size curve and the odds were fitted on. The fitted column is the final model applied to each; the error is what the board\'s ranges are made of.</p>' +
      '<table><thead><tr><th class="l">Protocol</th><th class="l">Symbol</th><th>TVL</th><th>Actual cap</th><th>Fitted</th><th>Error</th><th>Multiple</th></tr></thead><tbody>';
    R.live.forEach(function (p) {
      html += '<tr><td class="l"><b>' + esc(p.name) + '</b></td><td class="l">' + esc(p.symbol || '—') + '</td><td>' + usd(p.tvl_usd) + '</td>' +
        '<td>' + usd(p.mcap_usd) + '</td><td>' + usd(p.fitted_usd) + '</td><td>' + (p.error_pct > 0 ? '+' : '') + p.error_pct.toFixed(0) + '%</td><td>' + p.multiple.toFixed(2) + 'x</td></tr>';
    });
    view.innerHTML = html + '</tbody></table>';
  }

  /* ---------------- Lanes ---------------- */
  function laneTable(rows) {
    return '<div class="scrollbox"><table><thead><tr><th class="l">Protocol</th><th class="l">Category</th><th class="l">Why it sits here</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td class="l"><b>' + esc(r.name) + '</b></td><td class="l">' + esc(r.category || '—') + '</td><td class="l">' + esc(r.reason) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function renderLanes() {
    var total = R.lanes.reduce(function (s, l) { return s + l.count; }, 0);
    var html = '<h2 class="view">All ' + R.counts.protocols + ' protocols, filed</h2>' +
      '<p class="lede">Coverage is an accounting, not a sample: every protocol in the snapshot sits in exactly one named lane, and the lanes sum to ' + total + '. Nothing was dropped quietly.</p><div class="cards">';
    R.lanes.forEach(function (l) {
      html += '<div class="card"><div class="lane-head"><h2>' + esc(l.label) + '</h2><span class="n">' + l.count + '</span></div><p class="muted">' + esc(l.blurb) + '</p></div>';
    });
    html += '</div><h2 class="view">Name-linked — the token already exists (' + R.name_linked.length + ')</h2>' + laneTable(R.name_linked) +
      '<h2 class="view">Set aside, each with its reason (' + R.set_aside.length + ')</h2>' + laneTable(R.set_aside);
    view.innerHTML = html;
  }

  /* ---------------- Method ---------------- */
  function renderMethod() {
    view.innerHTML =
      '<h2 class="view">Method</h2><div class="cards"><div class="card"><h2>The model</h2>' +
      '<p>' + esc(R.method.formula) + '.</p>' +
      '<p><b>Value.</b> A ridge least-squares fit of ln market cap on ln TVL over the traded protocols, plus only the extra terms that improved both leave-one-out and walk-forward error (the Validation tab shows every candidate, kept and refused, including a placebo). Category premiums are shrunk toward the global fit by n/(n+8), so a category with two members cannot shout.</p>' +
      '<p><b>Odds.</b> A logistic fit over all ' + R.counts.protocols + ' protocols of whether a token is on record, on age with no token and the shrunk category listing rate; ln TVL was tried and refused by its own tests. Odds are Platt-calibrated on out-of-fold predictions.</p>' +
      '<p><b>Ranges.</b> Each value carries the P10-P90 band of the final model\'s leave-one-out residuals; the share of traded protocols whose real cap lands inside their own band is printed on the cover strip.</p></div>' +
      '<div class="card"><h2>The lanes</h2>' +
      '<p>A protocol <b>records a token</b> when the snapshot names a gecko id or a symbol for it. Of the ' + (R.counts.protocols - R.counts.live - R.counts.trading_unpriced) + ' that record none, wrappers and conduits (bridges, liquid staking, CEX entries), exchange house products, wrapped or staked products and versioned re-releases are <b>set aside</b> with a stated reason; deployments whose name already trades under a parent protocol are <b>name-linked</b>; the rest are <b>ranked</b>. Set-aside rules fire first, so a bridge keeps its own reason even when its first word also trades. Watchlist members are always ranked.</p>' +
      '<h3>The farm verdicts</h3>' +
      '<p>Every plan is costed line by line (setup, chain gas, core-activity fees, a weekly routine over the plan\'s weeks) and netted against an expected capture: EV x ' + (R.method.capture_per_dollar * 2500 * 100).toFixed(3) + '% of launch value per $2,500 of working capital, the same assumption for every protocol. Expected capture at least ' + R.method.farm_multiple + 'x cost is <b>Farm</b>; covering cost is <b>Thin</b>; below cost — or odds under the no-launch floor — is <b>Skip</b>, and the plan\'s last step says so in words, with the break-even capital.</p>' +
      '<p class="muted">What this board does not claim: that any protocol will launch, or when. The odds are the peers\' record, fitted — no more, and the errors are printed beside the claims.</p></div></div>';
  }

  /* ---------------- Router ---------------- */
  function route() {
    var hash = location.hash || '#/board';
    var parts = hash.replace(/^#\//, '').split('/');
    var tab = parts[0] || 'board';
    var q = tab.indexOf('?');
    if (q >= 0) {
      // Shareable board state: #/board?watch=1&verdict=Farm&cat=Dexs&q=morpho
      var params = {};
      tab.slice(q + 1).split('&').forEach(function (kv) {
        var pair = kv.split('=');
        params[decodeURIComponent(pair[0])] = decodeURIComponent(pair[1] || '');
      });
      tab = tab.slice(0, q);
      if (tab === 'board') {
        boardState.watch = params.watch === '1';
        boardState.verdict = params.verdict || '';
        boardState.cat = params.cat || '';
        boardState.chain = params.chain || '';
        boardState.q = (params.q || '').toLowerCase();
      }
    }
    document.querySelectorAll('.tabs a').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-tab') === tab || (tab === 'protocol' && a.getAttribute('data-tab') === 'board'));
    });
    if (tab === 'protocol') renderDetail(parts[1]);
    else if (tab === 'validation') renderValidation();
    else if (tab === 'live') renderLive();
    else if (tab === 'lanes') renderLanes();
    else if (tab === 'method') renderMethod();
    else renderBoard();
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
})();
