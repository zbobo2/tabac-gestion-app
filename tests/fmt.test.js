// Phone helpers: periods and their previous windows, formats, escaping.
'use strict';
const assert = require('assert');
const F = require('../www/fmt.js');

module.exports = [
  { name: 'period: today / yesterday / week / month / custom and the window before', fn() {
    let p = F.period('today', '2026-12-04');
    assert.deepStrictEqual([p.from, p.to, p.pfrom, p.pto], ['2026-12-04', '2026-12-04', '2026-12-03', '2026-12-03']);
    p = F.period('week', '2026-12-04');
    assert.deepStrictEqual([p.from, p.pfrom, p.pto], ['2026-11-28', '2026-11-21', '2026-11-27']);
    p = F.period('d30', '2026-12-04');
    assert.deepStrictEqual([p.from, p.to, p.pfrom, p.pto, p.label], ['2026-11-05', '2026-12-04', '2026-10-06', '2026-11-04', '30 derniers jours']);
    p = F.period('month', '2026-03-31');
    assert.deepStrictEqual([p.from, p.pfrom, p.pto], ['2026-03-01', '2026-02-01', '2026-02-28']);
    p = F.period('month', '2026-01-15');
    assert.deepStrictEqual([p.pfrom, p.pto], ['2025-12-01', '2025-12-15']);
    p = F.period('custom', '2026-12-04', '2026-12-03', '2026-12-01');
    assert.deepStrictEqual([p.from, p.to, p.pfrom, p.pto], ['2026-12-01', '2026-12-03', '2026-11-28', '2026-11-30']);
  } },
  { name: 'sumDays: window edges, partial flag, outside = null', fn() {
    const days = { from: '2026-12-01', to: '2026-12-03', n: 3, m: { a: [1, 2, 3] } };
    assert.strictEqual(F.sumDays(days, '2026-12-02', '2026-12-03').a, 5);
    assert.strictEqual(F.sumDays(days, '2026-11-25', '2026-12-01').partial, true);
    assert.strictEqual(F.sumDays(days, '2026-11-01', '2026-11-05'), null);
  } },
  { name: 'formats and escaping', fn() {
    assert.strictEqual(F.money(1234.5), '1 235 DH');
    assert.strictEqual(F.money(null), '—');
    assert.strictEqual(F.pct(0.801), '80 %');
    assert.strictEqual(F.esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    assert.strictEqual(F.delta('int', 12, 10, true).cls, 'up');
    assert.strictEqual(F.delta('pct', 0.5, 0.6, true).text, '−10 pt');
    assert.ok(F.matches('Café Noir', 'cafe noi'));
  } }
];
