/* Pure helpers (browser + node tests). No data, no secrets. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fmt = factory();
})(this, function () {
  'use strict';
  var CUR = 'DH';
  function group(n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function money(n) { return n === null || n === undefined || isNaN(n) ? '—' : (n < 0 ? '−' : '') + group(n) + ' ' + CUR; }
  function int(n) { return n === null || n === undefined || isNaN(n) ? '—' : (n < 0 ? '−' : '') + group(n); }
  function pct(r) { return r === null || r === undefined || isNaN(r) ? '—' : Math.round(r * 100) + ' %'; }
  function value(kind, v) { return kind === 'money' ? money(v) : kind === 'pct' ? pct(v) : int(v); }
  // change vs previous period -> { text, cls }; good = true (up is good) / false (up is bad) / null (neutral)
  function delta(kind, cur, prev, good) {
    if (cur == null || prev == null || isNaN(cur) || isNaN(prev)) return { text: '', cls: '' };
    var d = cur - prev;
    if (Math.abs(d) < 1e-9 || (kind === 'pct' && Math.round(Math.abs(d) * 100) === 0) || (kind !== 'pct' && prev !== 0 && Math.round(Math.abs(d / prev) * 100) === 0)) return { text: '=', cls: 'flat' };
    var text = kind === 'pct' ? (d > 0 ? '+' : '−') + Math.round(Math.abs(d) * 100) + ' pt'
      : prev !== 0 ? (d > 0 ? '+' : '−') + Math.round(Math.abs(d / prev) * 100) + ' %' : (d > 0 ? '+' : '−') + group(Math.abs(d));
    return { text: text, cls: good === null ? 'flat' : ((d > 0) === good ? 'up' : 'down') };
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function matches(text, q) { var t = fold(text); return fold(q).split(/\s+/).filter(Boolean).every(function (w) { return t.indexOf(w) >= 0; }); }
  function day(k) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k || ''); return m ? m[3] + '/' + m[2] : (k || ''); }
  /* periods: summed on the phone from the API per-day block (same totals as the server) */
  function p2(x) { return (x < 10 ? '0' : '') + x; }
  function dms(k) { return Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)); }
  function dkey(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function addDays(k, n) { return dkey(dms(k) + n * 864e5); }
  function localKey(d) { d = d || new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  var PLABEL = { today: 'Aujourd\'hui', yesterday: 'Hier', week: '7 derniers jours', d30: '30 derniers jours', month: 'Ce mois' };
  // key = today | yesterday | week | month | custom (from, to) -> { key, from, to, pfrom, pto (previous window), label }
  function period(key, t, from, to) {
    var r;
    if (key === 'yesterday') { var y = addDays(t, -1); r = { from: y, to: y, pfrom: addDays(t, -2), pto: addDays(t, -2) }; }
    else if (key === 'week') r = { from: addDays(t, -6), to: t, pfrom: addDays(t, -13), pto: addDays(t, -7) };
    else if (key === 'd30') r = { from: addDays(t, -29), to: t, pfrom: addDays(t, -59), pto: addDays(t, -30) };
    else if (key === 'month') {
      var yy = +t.slice(0, 4), mm = +t.slice(5, 7), dd = +t.slice(8, 10), py = mm === 1 ? yy - 1 : yy, pm = mm === 1 ? 12 : mm - 1;
      var pLast = new Date(Date.UTC(yy, mm - 1, 0)).getUTCDate();
      r = { from: t.slice(0, 8) + '01', to: t, pfrom: py + '-' + p2(pm) + '-01', pto: py + '-' + p2(pm) + '-' + p2(Math.min(dd, pLast)) };
    } else if (key === 'custom' && from && to) {
      if (from > to) { var x = from; from = to; to = x; }
      var n = Math.round((dms(to) - dms(from)) / 864e5) + 1;
      r = { from: from, to: to, pfrom: addDays(from, -n), pto: addDays(from, -1) };
    } else { key = 'today'; r = { from: t, to: t, pfrom: addDays(t, -1), pto: addDays(t, -1) }; }
    r.key = key;
    r.label = PLABEL[key] || (r.from === r.to ? day(r.from) : day(r.from) + ' → ' + day(r.to));
    return r;
  }
  // days = { from, to, n, m: { metric: [per day] } } -> { metric: sum } over [from, to]; null when wholly outside the data
  function sumDays(days, from, to) {
    if (!days || !days.n || to < days.from || from > days.to) return null;
    var a = Math.max(0, Math.round((dms(from) - dms(days.from)) / 864e5)), b = Math.min(days.n - 1, Math.round((dms(to) - dms(days.from)) / 864e5)), k = {};
    Object.keys(days.m).forEach(function (m) { var s = 0, arr = days.m[m]; for (var i = a; i <= b; i++) s += arr[i] || 0; k[m] = s; });
    k.partial = from < days.from;
    return k;
  }
  return { money: money, int: int, pct: pct, value: value, delta: delta, esc: esc, matches: matches, day: day,
    addDays: addDays, localKey: localKey, period: period, sumDays: sumDays };
});
