// Longwatch Radar's page. Plain script, no framework, no network: every figure it shows
// was written into ../data.js by main.ts from the same board that board.json carries, so
// the page and the board can be checked against each other line by line.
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
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n == null) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function age(days) {
    if (days == null) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function mult(n) { return n.toFixed(3) + 'x'; }

  // Header statistics, filled once from the board's own counts.
  var stats = [
    [R.counts.protocols, 'protocols scanned'],
    [R.counts.ranked, 'pre-token ranked'],
    [R.counts.watchlist, 'watchlist covered'],
    [R.counts.live, 'live tokens set aside'],
  ];
  document.getElementById('stats').innerHTML = stats.map(function (s) {
    return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>';
  }).join('');
  document.getElementById('snapshot-note').textContent = 'as of ' + R.as_of + ', ' + R.source;

  var bySlug = {};
  R.rows.forEach(function (r) { bySlug[r.slug] = r; });
  var categories = [];
  var chains = [];
  R.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort(); chains.sort();

  function parseHash() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('?');
    var path = parts[0] || 'board';
    var params = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var at = kv.indexOf('=');
      params[decodeURIComponent(kv.slice(0, at))] = decodeURIComponent(kv.slice(at + 1));
    });
    return { path: path, params: params };
  }
  function boardHash(p) {
    var qs = Object.keys(p).filter(function (k) { return p[k] !== '' && p[k] != null; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(p[k]); }).join('&');
    return '#/board' + (qs ? '?' + qs : '');
  }
  function setTab(name) {
    var links = document.querySelectorAll('.tabs a');
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle('active', links[i].getAttribute('data-tab') === name);
    }
  }

  var SORTS = {
    rank: function (a, b) { return a.rank - b.rank; },
    name: function (a, b) { return a.name < b.name ? -1 : 1; },
    tvl: function (a, b) { return a.tvl_usd - b.tvl_usd; },
    change: function (a, b) { return (a.change_7d == null ? -1e9 : a.change_7d) - (b.change_7d == null ? -1e9 : b.change_7d); },
    age: function (a, b) { return (a.age_days == null ? -1 : a.age_days) - (b.age_days == null ? -1 : b.age_days); },
    multiple: function (a, b) { return a.multiple - b.multiple; },
    implied: function (a, b) { return a.implied_value_usd - b.implied_value_usd; },
  };

  function renderBoard(p) {
    setTab('board');
    var sortKey = SORTS[p.sort] ? p.sort : 'rank';
    var dir = p.dir === '1' ? 1 : -1;
    if (sortKey === 'rank' || sortKey === 'name') dir = p.dir === '-1' ? -1 : 1;
    var rows = R.rows.filter(function (r) {
      if (p.q && (r.name + ' ' + r.slug).toLowerCase().indexOf(p.q.toLowerCase()) < 0) return false;
      if (p.cat && r.category !== p.cat) return false;
      if (p.chain && r.chains.indexOf(p.chain) < 0) return false;
      if (p.watch === '1' && !r.watchlist) return false;
      if (p.mintvl && r.tvl_usd < Number(p.mintvl)) return false;
      return true;
    });
    rows = rows.slice().sort(function (a, b) { return SORTS[sortKey](a, b) * dir; });

    function opts(list, current, allLabel) {
      var out = '<option value="">' + allLabel + '</option>';
      list.forEach(function (v) {
        out += '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>';
      });
      return out;
    }
    function th(key, label, cls) {
      var arrow = sortKey === key ? (dir === 1 ? ' ↑' : ' ↓') : '';
      return '<th class="' + (cls || '') + (sortKey === key ? ' sorted' : '') + '" data-sort="' + key + '">' + label + arrow + '</th>';
    }
    var html = '<div class="controls">' +
      '<div class="field"><label for="q">Search</label><input type="search" id="q" placeholder="Protocol name" value="' + esc(p.q || '') + '"></div>' +
      '<div class="field"><label for="cat">Category</label><select id="cat">' + opts(categories, p.cat, 'All categories') + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain">' + opts(chains, p.chain, 'All chains') + '</select></div>' +
      '<div class="field"><label for="mintvl">Min TVL</label><select id="mintvl">' +
        [['', 'Any TVL'], ['50000000', '$50M+'], ['250000000', '$250M+'], ['1000000000', '$1B+']].map(function (o) {
          return '<option value="' + o[0] + '"' + (String(p.mintvl || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
      '<div class="field check"><input type="checkbox" id="watch"' + (p.watch === '1' ? ' checked' : '') + '><label for="watch">Watchlist only</label></div>' +
      '<div class="count">' + rows.length + ' of ' + R.rows.length + ' ranked</div></div>';

    if (rows.length === 0) {
      html += '<p class="empty">No protocol matches that filter. Loosen it — the radar covers ' + R.rows.length + ' pre-token protocols.</p>';
    } else {
      html += '<table><thead><tr>' + th('rank', '#') + th('name', 'Protocol', 'name') + th('tvl', 'TVL') +
        th('change', '7d change') + th('age', 'Age', 'hide-s') + th('multiple', 'Multiple', 'hide-s') + th('implied', 'Implied value') +
        '</tr></thead><tbody>';
      rows.forEach(function (r) {
        html += '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td>' +
          '<td class="name"><span class="pname">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="watch">WATCHLIST</span>' : '') +
          '<br><span class="pcat">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ')) + '</span></td>' +
          '<td class="num">' + usd(r.tvl_usd) + '</td>' +
          '<td class="num ' + (r.change_7d == null ? '' : r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td>' +
          '<td class="num hide-s">' + age(r.age_days) + '</td>' +
          '<td class="num hide-s">' + mult(r.multiple) + '</td>' +
          '<td class="num implied">' + usd(r.implied_value_usd) + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    view.innerHTML = html;

    function current() {
      return {
        q: document.getElementById('q').value, cat: document.getElementById('cat').value,
        chain: document.getElementById('chain').value, mintvl: document.getElementById('mintvl').value,
        watch: document.getElementById('watch').checked ? '1' : '', sort: sortKey, dir: String(dir),
      };
    }
    ['cat', 'chain', 'mintvl', 'watch'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () { location.hash = boardHash(current()); });
    });
    var search = document.getElementById('q');
    search.addEventListener('change', function () { location.hash = boardHash(current()); });
    search.addEventListener('search', function () { location.hash = boardHash(current()); });
    var heads = view.querySelectorAll('th[data-sort]');
    for (var i = 0; i < heads.length; i++) {
      heads[i].addEventListener('click', function () {
        var key = this.getAttribute('data-sort');
        var next = current();
        next.sort = key;
        next.dir = sortKey === key ? String(-dir) : (key === 'name' ? '1' : '-1');
        location.hash = boardHash(next);
      });
    }
    var body = view.querySelectorAll('tbody tr');
    for (var j = 0; j < body.length; j++) {
      body[j].addEventListener('click', function () { location.hash = '#/protocol/' + this.getAttribute('data-slug'); });
    }
  }

  function renderDetail(slug) {
    setTab('board');
    var r = bySlug[slug];
    if (!r) { view.innerHTML = '<p class="empty">That protocol is not on the board.</p>'; return; }
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    view.innerHTML =
      '<p><a class="back" href="#/board">&larr; Back to the board</a></p>' +
      '<div class="detail-head"><h2>' + esc(r.name) + '</h2>' + (r.watchlist ? '<span class="watch">WATCHLIST</span>' : '') +
      '<span class="pcat">rank #' + r.rank + ' of ' + R.rows.length + ' · ' + esc(r.category || 'Uncategorised') + '</span></div>' +
      '<div class="cards">' +
      '<section class="card"><h3>The valuation</h3>' +
      '<p class="eq">' + usd(r.tvl_usd) + ' x ' + mult(r.multiple) + ' x ' + r.growth.toFixed(3) + ' x ' + r.maturity.toFixed(3) + ' = ' + usd(r.implied_value_usd) + '</p>' +
      '<table>' +
      '<tr><td>TVL (snapshot)</td><td>' + usd(r.tvl_usd) + '</td></tr>' +
      '<tr><td>Category multiple</td><td>' + mult(r.multiple) + '</td></tr>' +
      '<tr><td>7d TVL change</td><td>' + pct(r.change_7d) + '</td></tr>' +
      '<tr><td>Growth factor</td><td>' + r.growth.toFixed(3) + '</td></tr>' +
      '<tr><td>Age with no token</td><td>' + age(r.age_days) + '</td></tr>' +
      '<tr><td>Maturity factor</td><td>' + r.maturity.toFixed(3) + '</td></tr>' +
      '<tr><td>Implied value</td><td class="implied">' + usd(r.implied_value_usd) + '</td></tr>' +
      '<tr><td>Chains</td><td>' + esc(r.chains.join(', ')) + '</td></tr>' +
      '</table></section>' +
      '<section class="card"><h3>The farm plan</h3><ol class="plan">' + steps + '</ol></section>' +
      '</div>';
  }

  function renderLive() {
    setTab('live');
    var html = '<div class="live-head"><h2>Live tokens — the calibration set</h2>' +
      '<p class="pcat">These protocols already have a token. The board does not rank them; it learns from them. ' +
      'Each one\u2019s market cap over TVL is a realised multiple, and the median of its category is what the board ' +
      'applies to that category\u2019s pre-token protocols.</p></div>';
    html += '<table><thead><tr><th class="name">Protocol</th><th>Symbol</th><th>TVL</th><th>Market cap</th><th>Realised multiple</th></tr></thead><tbody>';
    R.live.forEach(function (r) {
      html += '<tr><td class="name"><span class="pname">' + esc(r.name) + '</span><br><span class="pcat">' + esc(r.category || 'Uncategorised') + '</span></td>' +
        '<td>' + esc(r.symbol || '—') + '</td><td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num">' + usd(r.mcap_usd) + '</td><td class="num">' + mult(r.multiple) + '</td></tr>';
    });
    html += '</tbody></table>';
    view.innerHTML = html;
  }

  function renderMethod() {
    setTab('method');
    var m = R.method;
    var multRows = R.category_multiples.map(function (c) {
      return '<tr><td class="name">' + esc(c.category) + '</td><td class="num">' + c.comparables + '</td><td class="num">' + mult(c.multiple) + '</td></tr>';
    }).join('');
    view.innerHTML = '<div class="method"><h2>How the board values a protocol with no token</h2>' +
      '<p class="formula">' + esc(m.formula) + '</p>' +
      '<p><b>Category multiple.</b> For every protocol in the snapshot whose token already trades, take market cap over TVL. ' +
      'A pre-token protocol is valued at the median of its own category, clamped between ' + m.multiple_clamp[0] + 'x and ' + m.multiple_clamp[1] + 'x. ' +
      'A category with fewer than three traded peers falls back to its family (staking, lending, exchange, yield, real-world assets), ' +
      'and then to the global median, ' + mult(m.global_multiple) + ' here. No name is valued by hand: change the snapshot and every multiple moves.</p>' +
      '<p><b>Growth factor.</b> The seven-day TVL change is a percentage. It is clamped to ' + m.growth_clamp[0] + '% to +' + m.growth_clamp[1] + '% ' +
      'so one wild week cannot carry a ranking, then mapped to 1 + 0.6 x pct/100 with a floor of ' + m.growth_floor + '. A protocol that reports no change is read as flat.</p>' +
      '<p><b>Maturity factor.</b> ' + m.maturity_base + ' on the first day, rising to ' + (m.maturity_base + 0.5).toFixed(2) + ' at ' + m.maturity_span_days + ' days — ' +
      'time survived with no token is evidence a launch, if it comes, lands on a protocol that lasted. No listing day on record counts as one year.</p>' +
      '<p><b>Coverage.</b> The board ranks ' + R.counts.ranked + ' pre-token protocols, every one of the ' + R.counts.watchlist + ' watchlist names among them, ' +
      'and sets the ' + R.counts.live + ' traded protocols aside on the Live tokens tab, where the multiples they realised can be checked. ' +
      'Bridges, staking wrappers and exchange house products are not ranked: each is a conduit for an asset that already trades, not a launch of its own.</p>' +
      '<h3>Category multiples used</h3><table class="mult-table"><thead><tr><th class="name">Category</th><th>Traded peers</th><th>Median multiple</th></tr></thead><tbody>' +
      multRows + '</tbody></table></div>';
  }

  function render() {
    var route = parseHash();
    if (route.path === 'live') renderLive();
    else if (route.path === 'method') renderMethod();
    else if (route.path.indexOf('protocol/') === 0) renderDetail(route.path.slice('protocol/'.length));
    else renderBoard(route.params);
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', render);
  render();
})();
