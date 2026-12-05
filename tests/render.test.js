// Render checks of app.js in a stub DOM (demo data only): a day with no caisse yet (0 DH) stays visible and editable.
'use strict';
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');
const TODAY = '2026-12-05';

// demo snapshot where today has jours = 0 and ca = 0, and Mensuel has no row for the current month
function snapshot() {
  const s = JSON.parse(fs.readFileSync(path.join(WWW, 'demo.json'), 'utf8'));
  const d = s.days, ms = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  const n = Math.round((ms(TODAY) - ms(d.from)) / 864e5) + 1;
  Object.keys(d.m).forEach((m) => { d.m[m] = d.m[m].slice(0, n); while (d.m[m].length < n) d.m[m].push(0); });
  d.to = TODAY; d.n = n;
  d.m.jours[n - 1] = 0; d.m.ca[n - 1] = 0;
  s.today = TODAY;
  const iB = s.mensuel.head.findIndex((h) => /^début$/i.test(h));
  s.mensuel.rows = s.mensuel.rows.filter((r) => String(r[iB]).slice(0, 7) !== TODAY.slice(0, 7));
  return s;
}

async function boot() {
  const snap = snapshot(), store = {}, els = {};
  ['top', 'main', 'nav', 'toast'].forEach((id) => { els[id] = { innerHTML: '', textContent: '', className: '' }; });
  const ctx = {
    console, setTimeout, clearTimeout, crypto: { randomUUID: () => 'x' },
    navigator: { onLine: true },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: (id) => els[id] || null, querySelectorAll: () => [] },
    fetch: async () => ({ json: async () => JSON.parse(JSON.stringify(snap)) }),
    addEventListener() {}, scrollTo() {}, scrollY: 0
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WWW, 'fmt.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(WWW, 'app.js'), 'utf8'), ctx);
  await new Promise((r) => setTimeout(r, 20));   // demo refresh
  const T = ctx.__tabacTest;
  T.setSnap(snapshot());
  const show = (fn) => { fn(T.state); T.render(); return els.main.innerHTML; };
  return { T, show };
}

test('day with no caisse yet: Accueil card, Mois list, Jour button, Année current month', async () => {
  const { show } = await boot();
  const home = show((s) => { s.tab = 'home'; s.day = ''; s.caisseEdit = false; s.caisseAdd = false; });
  assert.match(home, /Montant caisse — Aujourd(&#39;|')hui/);
  assert.match(home, /pas encore saisie/);
  assert.match(home, /id="qCaissePlus"[^>]*>\+ Ajouter/);
  assert.match(home, /Saisir le total/);
  const add = show((s) => { s.caisseAdd = true; });
  assert.match(add, /id="qAdd"/, '+ Ajouter works from 0');
  const mois = show((s) => { s.caisseAdd = false; s.tab = 'ventes'; s.v.mode = 'mois'; s.v.month = ''; });
  assert.match(mois, new RegExp('data-vday="' + TODAY + '"'));
  assert.match(mois, /data-vday="2026-12-01"/);
  assert.doesNotMatch(mois, /data-vday="2026-12-06"/, 'no future days');
  assert.match(mois, /non saisie/);
  const jour = show((s) => { s.v.mode = 'jour'; s.v.day = TODAY; });
  assert.match(jour, new RegExp('data-vcaisse="' + TODAY + '"[^>]*>Saisir / modifier la caisse'));
  const annee = show((s) => { s.v.mode = 'annee'; s.v.year = ''; });
  assert.match(annee, /data-vmonth="2026-12"/);
  assert.match(annee, /décembre 2026/);
});

test('past month lists all its days', async () => {
  const { show } = await boot();
  const mois = show((s) => { s.tab = 'ventes'; s.v.mode = 'mois'; s.v.month = '2026-11'; });
  for (const d of ['2026-11-01', '2026-11-15', '2026-11-30']) assert.match(mois, new RegExp('data-vday="' + d + '"'));
});
