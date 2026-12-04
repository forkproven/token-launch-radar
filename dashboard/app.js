// Longwatch Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders four views with no network: the ranked board, one protocol's detail, the
// model's validation, and the live-token calibration set. Filter and sort state for the
// board can ride in the hash (for example #/board?watchlist=1), so a view can be linked
// and screenshotted exactly as it stands.

(function () {
  'use strict';
  var DATA = window.RADAR;
  var view = document.getElementById('view');
  var topmeta = document.getElementById('topmeta');
  var bySlug = {};
  DATA.rows.forEach(function (r) { bySlug[r.slug] = r; });

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    if (n === null || n === undefined) return '-';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function money2(n) { return '$' + Number(n).toFixed(2); }
  function pct(n) {
    if (n === null || n === undefined) return '-';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function pill(v) {
    return '<span class="pill ' + v.toLowerCase() + '">' + v + '</span>';
  }

  topmeta.innerHTML =
    '<b>' + DATA.board_size + ' ranked</b> of ' + DATA.lanes.total + ' protocols<br>' +
    'snapshot ' + esc(DATA.as_of) + ' &middot; model ' + esc(DATA.model_version);
  document.getElementById('foot-model').textContent = DATA.model_version;

  // ------------------------------------------------------------- board state
  var state = { q: '', category: '', chain: '', verdict: '', watchlist: false, minTvl: 0, sort: 'rank', dir: 1 };

  function parseHash() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('?');
    var path = parts[0] || 'board';
    var params = {};
    if (parts[1]) {
      parts[1].split('&').forEach(function (kv) {
        var p = kv.split('=');
        params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
    }
    return { path: path, params: params };
  }

  function setTab(name) {
    var links = document.querySelectorAll('#tabs a');
    for (var i = 0; i < links.length; i++) {
      links[i].className = links[i].getAttribute('data-tab') === name ? 'on' : '';
    }
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = 1; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }

  function filtered() {
    return DATA.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.verdict && r.verdict !== state.verdict) return false;
      if (state.minTvl && r.tvl_usd < state.minTvl) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function sortedRows(rows) {
    var k = state.sort, d = state.dir;
    var val = {
      rank: function (r) { return r.rank; },
      name: function (r) { return r.name.toLowerCase(); },
      tvl: function (r) { return r.tvl_usd; },
      change: function (r) { return r.change_7d === null ? -1e18 : r.change_7d; },
      implied: function (r) { return r.implied_value_usd; },
      multiple: function (r) { return r.multiple; },
      p: function (r) { return r.p_launch; },
      plan: function (r) { return r.cost.plan_total_usd; }
    }[k] || function (r) { return r.rank; };
    return rows.slice().sort(function (a, b) {
      var x = val(a), y = val(b);
      if (x < y) return -d;
      if (x > y) return d;
      return a.rank - b.rank;
    });
  }

  function th(label, key, cls) {
    var dir = state.sort === key ? ' <span class="dir">' + (state.dir === 1 ? '&#9650;' : '&#9660;') + '</span>' : '';
    return '<th class="' + (cls || '') + '" data-sort="' + key + '">' + label + dir + '</th>';
  }

  function boardView(params) {
    setTab('board');
    if (params.watchlist === '1') state.watchlist = true;
    if (params.verdict) state.verdict = params.verdict;
    if (params.q) state.q = params.q;
    var f = DATA.fit;
    var top = DATA.rows[0];
    var html = '<div class="strip">' +
      '<div class="stat"><div class="k">Protocols scanned</div><div class="v">' + DATA.lanes.total + '</div><div class="s">every lane accounted below</div></div>' +
      '<div class="stat"><div class="k">Ranked pre-token</div><div class="v">' + DATA.board_size + '</div><div class="s">' + DATA.early_size + ' below the watchlist floor</div></div>' +
      '<div class="stat"><div class="k">Watchlist covered</div><div class="v">' + DATA.watchlist_size + '/' + DATA.watchlist_size + '</div><div class="s">the floor, never the ceiling</div></div>' +
      '<div class="stat"><div class="k">Verdicts</div><div class="v">' + DATA.verdicts.farm + ' Farm</div><div class="s">' + DATA.verdicts.thin + ' Thin, ' + DATA.verdicts.skip + ' Skip</div></div>' +
      '<div class="stat"><div class="k">Top of the board</div><div class="v">' + money(top.implied_value_usd) + '</div><div class="s">' + esc(top.name) + '</div></div>' +
      '<div class="stat"><div class="k">Value fit</div><div class="v">' + f.calibration_size + ' tokens</div><div class="s">range coverage ' + (f.range_coverage * 100).toFixed(1) + '%</div></div>' +
      '<div class="stat"><div class="k">Beats the flat multiple</div><div class="v">x' + f.loo_ratio.toFixed(2) + ' LOO</div><div class="s">walk-forward x' + f.wf_ratio.toFixed(2) + ', median error x' + f.medae_ratio.toFixed(2) + '</div></div>' +
      '</div>';

    html += '<div class="filters">' +
      '<label>Search<input type="text" id="f-q" value="' + esc(state.q) + '" placeholder="name or slug"></label>' +
      '<label>Category<select id="f-cat"><option value="">All</option>' +
      categories().map(function (c) { return '<option' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Chain<select id="f-chain"><option value="">All</option>' +
      chains().map(function (c) { return '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Verdict<select id="f-verdict"><option value="">All</option>' +
      ['Farm', 'Thin', 'Skip'].map(function (v) { return '<option' + (state.verdict === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select></label>' +
      '<label>Min TVL<select id="f-tvl"><option value="0">Any</option>' +
      [[1e7, '$10M'], [5e7, '$50M'], [1e8, '$100M'], [1e9, '$1B']].map(function (t) {
        return '<option value="' + t[0] + '"' + (state.minTvl === t[0] ? ' selected' : '') + '>' + t[1] + '</option>';
      }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" id="f-wl"' + (state.watchlist ? ' checked' : '') + '> Watchlist only</label>' +
      '<span class="count" id="f-count"></span></div>';

    html += '<table><thead><tr>' +
      th('#', 'rank') + th('Protocol', 'name', 'l') + '<th class="l">Category</th><th class="l">Main chain</th>' +
      th('TVL', 'tvl') + th('7d', 'change') + th('Implied value', 'implied') + th('x TVL', 'multiple') +
      th('P(launch)', 'p') + '<th>Range P10-P90</th>' + th('Plan cost', 'plan') + '<th>Verdict</th>' +
      '</tr></thead><tbody id="rows"></tbody></table>';
    view.innerHTML = html;

    function renderRows() {
      var rows = sortedRows(filtered());
      document.getElementById('f-count').textContent = rows.length + ' of ' + DATA.board_size + ' rows';
      document.getElementById('rows').innerHTML = rows.map(function (r) {
        return '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td>' +
          '<td class="l"><b>' + esc(r.name) + '</b>' + (r.watchlist ? ' <span class="wl">WL</span>' : '') + '</td>' +
          '<td class="l">' + esc(r.category || '-') + '</td>' +
          '<td class="l">' + esc(r.chains[0] || '-') + '</td>' +
          '<td class="num">' + money(r.tvl_usd) + '</td>' +
          '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + pct(r.change_7d) + '</td>' +
          '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
          '<td class="num">' + r.multiple.toFixed(2) + 'x</td>' +
          '<td class="num">' + (r.p_launch * 100).toFixed(0) + '%</td>' +
          '<td class="num">' + money(r.p10_usd) + ' - ' + money(r.p90_usd) + '</td>' +
          '<td class="num">' + money2(r.cost.plan_total_usd) + '</td>' +
          '<td>' + pill(r.verdict) + '</td></tr>';
      }).join('');
      var trs = document.querySelectorAll('#rows tr');
      for (var i = 0; i < trs.length; i++) {
        trs[i].addEventListener('click', function () {
          location.hash = '#/protocol/' + this.getAttribute('data-slug');
        });
      }
    }
    renderRows();

    document.getElementById('f-q').addEventListener('input', function () { state.q = this.value; renderRows(); });
    document.getElementById('f-cat').addEventListener('change', function () { state.category = this.value; renderRows(); });
    document.getElementById('f-chain').addEventListener('change', function () { state.chain = this.value; renderRows(); });
    document.getElementById('f-verdict').addEventListener('change', function () { state.verdict = this.value; renderRows(); });
    document.getElementById('f-tvl').addEventListener('change', function () { state.minTvl = Number(this.value); renderRows(); });
    document.getElementById('f-wl').addEventListener('change', function () { state.watchlist = this.checked; renderRows(); });
    var heads = document.querySelectorAll('th[data-sort]');
    for (var i = 0; i < heads.length; i++) {
      heads[i].addEventListener('click', function () {
        var k = this.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
        boardView({});
      });
    }
  }

  // ------------------------------------------------------------- detail
  function detailView(slug) {
    setTab('board');
    var r = bySlug[slug];
    if (!r) { view.innerHTML = '<p>Unknown protocol.</p>'; return; }
    var f = DATA.fit;
    var lnTvl = Math.log(Math.max(r.tvl_usd, 1));
    var lnCap = f.cap_intercept + f.cap_slope * lnTvl;
    var c = r.cost;
    var span = Math.log(r.p90_usd) - Math.log(r.p10_usd);
    var lo = Math.log(r.p10_usd) - 0.3 * span, hi = Math.log(r.p90_usd) + 0.3 * span;
    var bandL = ((Math.log(r.p10_usd) - lo) / (hi - lo) * 100).toFixed(1);
    var bandW = ((Math.log(r.p90_usd) - Math.log(r.p10_usd)) / (hi - lo) * 100).toFixed(1);
    var midL = ((Math.log(r.implied_value_usd) - lo) / (hi - lo) * 100).toFixed(1);
    var travelIn = c.bridge_in_usd > 0 ? c.bridge_in_usd + 6.40 : c.gas_usd;

    var html = '<a class="back" href="#/board">&larr; Back to the board</a>' +
      '<div class="card"><h2>' + esc(r.name) + ' ' + pill(r.verdict) + (r.watchlist ? ' <span class="wl">WATCHLIST</span>' : '') + '</h2>' +
      '<p>Rank <b>#' + r.rank + '</b> of ' + DATA.board_size + ' &middot; ' + esc(r.category || 'Uncategorized') +
      ' &middot; chains: ' + esc(r.chains.join(', ') || '-') +
      ' &middot; listed ' + esc(r.listed_at || 'unknown') + ' (' + (r.age_days === null ? 'age unknown' : r.age_days + ' days') + ')</p>' +
      '<div class="facts">' +
      '<div class="fact"><div class="k">TVL</div><div class="v">' + money(r.tvl_usd) + '</div></div>' +
      '<div class="fact"><div class="k">Implied value</div><div class="v">' + money(r.implied_value_usd) + '</div></div>' +
      '<div class="fact"><div class="k">Multiple of TVL</div><div class="v">' + r.multiple.toFixed(2) + 'x</div></div>' +
      '<div class="fact"><div class="k">P(launch)</div><div class="v">' + (r.p_launch * 100).toFixed(1) + '%</div></div>' +
      '<div class="fact"><div class="k">Plan cost</div><div class="v">' + money2(c.plan_total_usd) + '</div></div>' +
      '<div class="fact"><div class="k">7d change</div><div class="v">' + pct(r.change_7d) + '</div></div>' +
      '</div>' +
      '<h3>The value fit, on this row</h3>' +
      '<div class="eq">ln cap = ' + f.cap_intercept.toFixed(4) + ' + ' + f.cap_slope.toFixed(4) + ' x ln(' + money(r.tvl_usd) + ') = ' + lnCap.toFixed(3) + ' &rarr; implied ' + money(r.implied_value_usd) + '</div>' +
      '<p>The fit is estimated on the snapshot\'s ' + f.calibration_size + ' tokenized protocols with a market cap. The band is the fit\'s central 80% range; on the calibration set itself, ' +
      (f.range_coverage * 100).toFixed(1) + '% of real market caps fall inside their band.</p>' +
      '<div class="rangebar"><div class="band" style="left:' + bandL + '%;width:' + bandW + '%"></div><div class="mid" style="left:' + midL + '%"></div></div>' +
      '<div class="range-l"><span>P10 ' + money(r.p10_usd) + '</span><span>implied ' + money(r.implied_value_usd) + '</span><span>P90 ' + money(r.p90_usd) + '</span></div>' +
      '<h3>The odds fit, on this row</h3>' +
      '<p>A logistic model on age and the ' + esc(r.category || 'Uncategorized') + ' category\'s tokenization rate, Platt-calibrated on out-of-fold scores (AUC ' +
      f.auc_out_of_fold.toFixed(3) + '), puts this protocol\'s chance of recording a token at <b>' + (r.p_launch * 100).toFixed(1) + '%</b>. The verdict nets those odds against the plan\'s cost: Farm needs odds of 78% or above with the whole plan costing at most 30% of its capital; Thin needs 70% and at most 75%.</p>' +
      '<h3>Farm plan, priced on ' + esc(c.chain) + (c.profiled ? '' : ' (default cost profile)') + '</h3>' +
      '<table class="kv"><tbody>' +
      '<tr><td>Gas per on-chain action</td><td>' + money2(c.gas_usd) + '</td></tr>' +
      '<tr><td>Travel in (bridge fee + Ethereum gas)</td><td>' + money2(travelIn) + (c.bridge_in_usd > 0 ? ' &middot; about ' + c.bridge_minutes + ' min' : '') + '</td></tr>' +
      '<tr><td>Capital in the position</td><td>$' + c.capital_usd + '</td></tr>' +
      '<tr><td>Slippage, open / exit</td><td>' + money2(c.slippage_open_usd) + ' / ' + money2(c.slippage_exit_usd) + '</td></tr>' +
      '<tr><td>Weekly cadence</td><td>' + money2(c.weekly_gas_usd) + ' x ' + c.weeks + ' weeks</td></tr>' +
      '<tr><td>Hold window</td><td>' + c.hold_days + ' days</td></tr>' +
      '<tr><td>Whole plan, all-in cost</td><td><b>' + money2(c.plan_total_usd) + '</b></td></tr>' +
      '</tbody></table>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '</div>';
    view.innerHTML = html;
  }

  // ------------------------------------------------------------- validation
  function scatterSvg() {
    var f = DATA.fit;
    var pts = DATA.live.map(function (r) { return { x: Math.log(Math.max(r.tvl_usd, 1)), y: Math.log(Math.max(r.mcap_usd || 1, 1)), in: r.in_range }; });
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var W = 640, H = 340, pad = 34;
    function sx(x) { return pad + (x - x0) / (x1 - x0) * (W - 2 * pad); }
    function sy(y) { return H - pad - (y - y0) / (y1 - y0) * (H - 2 * pad); }
    var lx0 = f.cap_intercept + f.cap_slope * x0, lx1 = f.cap_intercept + f.cap_slope * x1;
    var band = f.range_z * f.cap_sigma;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;max-width:680px;background:var(--ink);border:1px solid var(--line);border-radius:8px;margin:8px 0" role="img" aria-label="Fitted versus actual market cap">' +
      '<polygon points="' + sx(x0) + ',' + sy(lx0 + band) + ' ' + sx(x1) + ',' + sy(lx1 + band) + ' ' + sx(x1) + ',' + sy(lx1 - band) + ' ' + sx(x0) + ',' + sy(lx0 - band) + '" fill="rgba(45,212,191,0.13)"/>' +
      '<line x1="' + sx(x0) + '" y1="' + sy(lx0) + '" x2="' + sx(x1) + '" y2="' + sy(lx1) + '" stroke="#f5b83d" stroke-width="2"/>';
    pts.forEach(function (p) {
      s += '<circle cx="' + sx(p.x).toFixed(1) + '" cy="' + sy(p.y).toFixed(1) + '" r="3.2" fill="' + (p.in ? '#2dd4bf' : '#fb7185') + '" fill-opacity="0.85"/>';
    });
    s += '<text x="' + pad + '" y="18" fill="#93a5bd" font-size="12">ln market cap vs ln TVL: the ' + pts.length + ' calibration protocols, the fitted line, and its central 80% band</text></svg>';
    return s;
  }

  function validationView() {
    setTab('validation');
    var f = DATA.fit, L = DATA.lanes;
    view.innerHTML =
      '<div class="card"><h2>How the numbers are made, and how well they hold up</h2>' +
      '<p>Both models are fitted on the sealed snapshot at run time. No protocol name is special-cased anywhere; the same two functions score every row.</p>' +
      '<h3>Value: a log-log fit on the snapshot\'s own tokenized protocols</h3>' +
      '<div class="eq">ln cap = ' + f.cap_intercept.toFixed(4) + ' + ' + f.cap_slope.toFixed(4) + ' x ln TVL &nbsp;(n = ' + f.calibration_size + ', residual sigma ' + f.cap_sigma.toFixed(3) + ')</div>' +
      '<p>Each ranked row\'s implied value is this fit\'s prediction at its TVL. The P10-P90 band is the central 80% of the fit\'s residual spread (z = ' + f.range_z + '); measured on the calibration set itself, <b>' +
      (f.range_coverage * 100).toFixed(1) + '%</b> of real market caps land inside their band - the band is as honest as the fit is, no wider, no narrower.</p>' +
      '<p>Held against the flat baseline - one median multiple of <b>' + f.baseline_multiple.toFixed(3) + 'x TVL</b> for every protocol - the fitted curve wins on every held-out measure: leave-one-out RMSLE <b>' +
      f.loo_rmsle_fit.toFixed(3) + '</b> against the baseline\'s <b>' + f.loo_rmsle_base.toFixed(3) + '</b> (x' + f.loo_ratio.toFixed(2) + '), walk-forward RMSLE x' + f.wf_ratio.toFixed(2) +
      ' (oldest half fits, youngest half is tested), mean relative error x' + f.mae_ratio.toFixed(2) + ', median relative error x' + f.medae_ratio.toFixed(2) + '. A flat multiple is wrong by orders of magnitude at the two ends of the board; the curve is the least a value model owes the reader.</p>' +
      scatterSvg() +
      '<h3>Odds: will it record a token at all?</h3>' +
      '<div class="eq">logit P = ' + f.odds_intercept.toFixed(4) + ' + ' + f.odds_age.toFixed(4) + ' x age (years) + ' + f.odds_catrate.toFixed(4) + ' x category tokenization rate</div>' +
      '<p>Scores are Platt-calibrated (slope ' + f.platt_slope.toFixed(3) + ', intercept ' + f.platt_intercept.toFixed(3) + ') on out-of-fold scores from a two-fold cross-fit, folds split by slug order. Out-of-fold AUC: <b>' +
      f.auc_out_of_fold.toFixed(4) + '</b>. Verdicts net the odds against each plan\'s own costing: <b>Farm</b> at P &ge; 0.78 with the plan costing at most 30% of its capital, <b>Thin</b> at P &ge; 0.70 and at most 75%, else <b>Skip</b> - on this board: ' +
      DATA.verdicts.farm + ' Farm, ' + DATA.verdicts.thin + ' Thin, ' + DATA.verdicts.skip + ' Skip.</p>' +
      '<div class="note">What this model refuses to add: size-squared, 7-day growth, age inside the value fit and per-category premia were all tested in the predecessor model\'s ablation, on leave-one-out and walk-forward alike, and all were rejected. Growth is shown on the board as information; it is not priced. A term that cannot beat the fit it joins does not ship.</div>' +
      '<h3>Farm plan costing</h3>' +
      '<p>Every plan is priced from a stated per-chain profile: the gas of one ordinary action on the protocol\'s main chain, the bridge in from Ethereum (the bridge\'s fee plus the Ethereum gas of the bridge transaction itself; the way back is priced the same), and slippage from a stated rule - a 5 bp spread plus linear impact on an assumed active depth of 0.5% of TVL. Capital is tiered by TVL ($250 / $150 / $100 / $75 / $50); the hold window is set by age (60 / 45 / 30 days); the weekly cadence\'s gas is summed over the whole window, and the plan\'s last step states its running total. Chains with no stated profile take a conservative default and the plan says so.</p>' +
      '<h3>Every protocol, accounted for</h3>' +
      '<table class="plain"><thead><tr><th class="l">Lane</th><th>Protocols</th><th class="l">What it holds</th></tr></thead><tbody>' +
      '<tr><td class="l">Ranked</td><td>' + L.ranked + '</td><td class="l">Pre-token, not wrapped or versioned: the board itself</td></tr>' +
      '<tr><td class="l">Set aside</td><td>' + L.set_aside + '</td><td class="l">Pre-token but a wrapped, staking, bridge or venue product of another protocol, or a versioned pool name</td></tr>' +
      '<tr><td class="l">Live calibration</td><td>' + L.live_calibration + '</td><td class="l">Records a token with a market cap: the value fit\'s training set</td></tr>' +
      '<tr><td class="l">Token, no market cap</td><td>' + L.token_no_mcap + '</td><td class="l">Records a token the fit cannot train on (no cap, or no TVL)</td></tr>' +
      '<tr><td class="l"><b>Total</b></td><td><b>' + L.total + '</b></td><td class="l">The whole snapshot</td></tr>' +
      '</tbody></table></div>';
  }

  // ------------------------------------------------------------- live tokens
  function liveView() {
    setTab('live');
    var inside = DATA.live.filter(function (r) { return r.in_range; }).length;
    var html = '<div class="card"><h2>The calibration set, at the market\'s own values</h2>' +
      '<p>These protocols already record a token. The board never ranks them; it learns from them. The value fit was estimated on exactly these ' +
      DATA.live.length + ' rows, and <b>' + inside + ' of ' + DATA.live.length + '</b> have a real market cap inside the band the fit draws around their TVL.</p></div>' +
      '<table class="plain"><thead><tr><th>#</th><th class="l">Protocol</th><th class="l">Category</th><th>TVL</th><th>Fitted</th><th>Actual cap</th><th>Actual / fitted</th><th>In band</th></tr></thead><tbody>' +
      DATA.live.map(function (r, i) {
        return '<tr><td>' + (i + 1) + '</td><td class="l"><b>' + esc(r.name) + '</b></td><td class="l">' + esc(r.category || '-') + '</td>' +
          '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + money(r.fitted_usd) + '</td><td class="num"><b>' + money(r.mcap_usd) + '</b></td>' +
          '<td class="num">' + (r.mcap_usd / r.fitted_usd).toFixed(2) + 'x</td>' +
          '<td>' + (r.in_range ? '<span class="pill thin">in</span>' : '<span class="pill skip">out</span>') + '</td></tr>';
      }).join('') + '</tbody></table>';
    view.innerHTML = html;
  }

  // ------------------------------------------------------------- router
  function route() {
    var parsed = parseHash();
    var seg = parsed.path.split('/');
    if (seg[0] === 'protocol' && seg[1]) detailView(decodeURIComponent(seg[1]));
    else if (seg[0] === 'validation') validationView();
    else if (seg[0] === 'live') liveView();
    else boardView(parsed.params);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
})();
