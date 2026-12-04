/* Tabac — phone app (interface only). Data comes live from the Apps Script API bound to the V9 sheet
 * (URL + personal key typed in Réglages on the phone, never in this repo). Last answer kept on the phone: opens
 * instantly, works offline, entries wait in an outbox. The sheet is the truth: the app only reads V9's results
 * and writes into V9's typed cells (server refuses formulas, asks before replacing a different value). */
(function () {
  'use strict';
  var VERSION = '0.3.1';
  var APP = { name: 'Tabac', ls: 'tabac_' };
  var KPIS = [
    { id: 'ca', label: 'Chiffre d\'affaires', kind: 'money', good: true },
    { id: 'net', label: 'Bénéfice net', kind: 'money', good: true },
    { id: 'marge', label: 'Marge nette', kind: 'pct', good: true, calc: function (k) { return k.ca ? k.net / k.ca : null; } },
    { id: 'moy', label: 'CA moyen / jour', kind: 'money', good: true, calc: function (k) { return k.jours ? k.ca / k.jours : null; } },
    { id: 'detail', label: 'Recette détail', kind: 'money', good: true },
    { id: 'jours', label: 'Jours saisis', kind: 'int', good: null }
  ];
  var STATUTS = ['Brouillon', 'Validée', 'Reçue', 'Annulée'], STATUTS_CHEQUE = ['À venir', 'Encaissé', 'Rejeté', 'Annulé'];
  // Forms: action = API write; field types: date | number | text | select (list = snapshot list name, or opts) | lines (commande)
  var FORMS = {
    caisse: { title: 'Caisse du jour', icon: 'sale', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'montant', label: 'Montant de la caisse (DH)', type: 'number' }, { id: 'observation', label: 'Observation', type: 'text', opt: true }],
      line: function (f) { return 'Caisse ' + Fd(f.date) + ' : ' + f.montant + ' DH'; } },
    detail: { title: 'Vente au détail', icon: 'detail', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'lignes', label: 'Paquets vendus au détail (laisser vide = rien)', type: 'lines', from: 'detail', qty: 'paquets' }],
      line: function (f) { var l = f.lignes || [], n = l.reduce(function (a, x) { return a + (+x.paquets || 0); }, 0); return 'Détail ' + Fd(f.date) + ' : ' + l.length + ' produit(s), ' + n + ' paq.'; } },
    depense: { title: 'Dépense', icon: 'money-out', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'montant', label: 'Montant (DH)', type: 'number' }, { id: 'nature', label: 'Nature', type: 'select', list: 'naturesDepenses' }, { id: 'beneficiaire', label: 'Bénéficiaire', type: 'text', opt: true }, { id: 'observation', label: 'Observation', type: 'text', opt: true }],
      line: function (f) { return 'Dépense ' + f.montant + ' DH (' + f.nature + ')'; } },
    prime: { title: 'Prime / promo', icon: 'money-in', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'fournisseur', label: 'Fournisseur', type: 'select', list: 'fournisseurs' }, { id: 'montant', label: 'Montant (DH)', type: 'number' }, { id: 'nature', label: 'Nature', type: 'select', list: 'naturesPrimes' }, { id: 'mode', label: 'Mode', type: 'select', list: 'modesPrime' }, { id: 'numero', label: 'N° commande (si déduite)', type: 'number', opt: true }, { id: 'observation', label: 'Observation', type: 'text', opt: true }],
      line: function (f) { return 'Prime ' + f.montant + ' DH (' + f.fournisseur + ')'; } },
    comptage: { title: 'Comptage du stock', icon: 'count', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'produit', label: 'Produit', type: 'select', list: 'produits' }, { id: 'cartons', label: 'Cartons', type: 'number', opt: true }, { id: 'vrac', label: 'Vrac (paquets)', type: 'number', opt: true }],
      line: function (f) { return 'Comptage ' + f.produit + ' : ' + (f.cartons || 0) + ' ct + ' + (f.vrac || 0); } },
    commande: { title: 'Nouvelle commande', icon: 'order', fields: [{ id: 'fournisseur', label: 'Fournisseur', type: 'select', list: 'fournisseurs', refresh: true }, { id: 'date', label: 'Date de commande', type: 'date' }, { id: 'lignes', label: 'Cartouches par produit', type: 'lines' }],
      line: function (f) { return 'Commande ' + f.fournisseur + ' (' + (f.lignes || []).length + ' produit(s))'; } },
    cde: { title: 'Réception / chèque', icon: 'cheque', fields: [{ id: 'fournisseur', label: 'Fournisseur', type: 'select', list: 'fournisseurs' }, { id: 'numero', label: 'N° commande', type: 'number' },
      { id: 'statut', label: 'Statut', type: 'select', opts: STATUTS, opt: true }, { id: 'reception', label: 'Date de réception', type: 'date', opt: true, empty: true },
      { id: 'cheque', label: 'N° chèque (vide si espèces)', type: 'text', opt: true }, { id: 'montantCheque', label: 'Montant du chèque (vide = net à payer)', type: 'number', opt: true },
      { id: 'payePar', label: 'Payé par', type: 'select', list: 'comptes', opt: true }, { id: 'statutCheque', label: 'Statut du chèque', type: 'select', opts: STATUTS_CHEQUE, opt: true }],
      line: function (f) { return 'Commande ' + f.fournisseur + ' n° ' + f.numero + ' mise à jour'; } }
  };
  // One line-icon set: Lucide (ISC licence, lucide.dev), 24px, stroke = currentColor. Names = design-tokens.json "icons".
  var ICONS = {
    'home': '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    'entry': '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
    'money': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    'stock': '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
    'sale': '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>',
    'detail': '<path d="M17 12H3a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h14"/><path d="M18 8c0-2.5-2-2.5-2-5"/><path d="M21 16a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M22 8c0-2.5-2-2.5-2-5"/><path d="M7 12v4"/>',
    'count': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    'order': '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    'cheque': '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    'money-in': '<circle cx="12" cy="12" r="10"/><path d="M12 8v8"/><path d="m8 12 4 4 4-4"/>',
    'money-out': '<circle cx="12" cy="12" r="10"/><path d="m16 12-4-4-4 4"/><path d="M12 16V8"/>',
    'alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'settings': '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    'refresh': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
  };
  function icon(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'; }

  var F = window.Fmt, esc = F.esc;
  function numH(str) { return esc(str).replace(/\s?DH$/, ' <span class="cur">DH</span>'); }   // rule: currency small and muted
  function Fd(k) { return F.day(k); }
  var LS = { cfg: APP.ls + 'cfg', snap: APP.ls + 'snap', outbox: APP.ls + 'outbox' };
  var state = { tab: 'home', per: { key: 'month', from: '', to: '' }, loading: false, error: '', user: '', form: '', formErr: [], busy: false, vals: {}, confirm: null, q: '' };
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  var cfg = load(LS.cfg) || { url: '', key: '', demo: true };
  var snap = load(LS.snap);
  function outbox() { return load(LS.outbox) || []; }
  function setOutbox(l) { save(LS.outbox, l); }
  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $('toast'); t.textContent = m; t.className = 'show'; clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = ''; }, 2600); }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(16) + Math.random().toString(16).slice(2)).slice(0, 36); }

  /* ── API ── */
  async function api(body) {
    if (cfg.demo) {
      var d = await (await fetch('demo.json', { cache: 'no-store' })).json();
      if (body.action === 'snapshot') return { ok: true, user: 'Démo', data: d };
      return { ok: true, message: 'Démo : rien n\'est écrit' };
    }
    if (!cfg.url || !cfg.key) throw new Error('Réglages : collez l\'adresse de l\'API et votre clé.');
    body.key = cfg.key;
    var j = await (await fetch(cfg.url, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })).json();
    if (body.action !== 'snapshot') return j;
    if (!j.ok) throw new Error(j.error === 'invalid key' ? 'Clé refusée.' : (j.error || 'Erreur'));
    return j;
  }
  async function refresh(fresh) {
    if (state.loading) return;
    state.loading = true; state.error = ''; render();
    try { var j = await api({ action: 'snapshot', fresh: !!fresh }); snap = j.data; state.user = j.user; save(LS.snap, snap); }
    catch (e) { state.error = navigator.onLine === false ? 'Hors ligne — dernières données affichées.' : e.message; }
    state.loading = false; render();
  }
  function conflictText(c) { return (c || []).map(function (x) { return x.label + ' : ' + x.old + ' → ' + x.nouveau; }).join(' · '); }
  // one queued write -> 'ok' | 'invalid' (refused) | 'confirm' (a different value is already there) | 'offline' (kept)
  async function sendOne(item) {
    var j;
    try { j = await api({ action: item.action, opId: item.opId, form: item.form }); } catch (e) { return 'offline'; }
    if (j.ok) { setOutbox(outbox().filter(function (x) { return x.opId !== item.opId; })); toast(j.message || 'Enregistré'); return 'ok'; }
    if (j.retry) return 'offline';
    var l = outbox();
    l.forEach(function (x) { if (x.opId === item.opId) { x.errors = j.confirm ? ['Déjà saisi : ' + conflictText(j.conflicts)] : (j.errors || [j.error || 'Erreur']); x.conflicts = j.conflicts; } });
    setOutbox(l);
    return j.confirm ? 'confirm' : 'invalid';
  }
  async function flush() {
    var sent = false, items = outbox().filter(function (x) { return !x.errors; });
    for (var i = 0; i < items.length; i++) { var r = await sendOne(items[i]); if (r === 'offline') break; if (r === 'ok') sent = true; }
    if (sent) refresh(true); else render();
  }
  async function submit(action, form) {
    var item = { opId: uid(), action: action, form: form, label: FORMS[action].line(form), at: new Date().toISOString() };
    setOutbox(outbox().concat([item])); state.busy = true; render();
    var r = await sendOne(item); state.busy = false;
    if (r === 'invalid' || r === 'confirm') {
      var bad = outbox().filter(function (x) { return x.opId === item.opId; })[0];
      setOutbox(outbox().filter(function (x) { return x.opId !== item.opId; }));
      if (r === 'confirm') state.confirm = { action: action, form: form, conflicts: bad ? bad.conflicts : [] };
      else state.formErr = bad ? bad.errors : ['Erreur'];
      render(); return;
    }
    if (r === 'offline') toast('Hors ligne : gardé, envoyé dès que la connexion revient');
    state.form = ''; state.formErr = []; state.vals = {}; state.confirm = null;
    if (r === 'ok') refresh(true); else render();
  }

  /* ── snapshot helpers ── */
  function col(block, re) { return block && block.head ? block.head.findIndex(function (h) { return re.test(h); }) : -1; }
  function num(v) { var n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.')); return isNaN(n) ? 0 : n; }
  function statusCls(s) { s = String(s || ''); return /🔴/.test(s) ? 'bad' : /🟠/.test(s) ? 'warn' : /🟢/.test(s) ? 'good' : 'muted'; }
  function statusText(s) { return String(s || '').replace(/^[^A-Za-zÀ-ÿ0-9]+/, ''); }
  function chip(s) { return '<span class="chip ' + statusCls(s) + '">' + esc(statusText(s)) + '</span>'; }
  function list(name) { return ((snap && snap.lists) || {})[name] || []; }
  function today() { return cfg.demo && snap && snap.today ? snap.today : F.localKey(); }
  function isDay(x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x)); }

  /* ── views ── */
  function picker() {
    return '<div class="picker">' + [['today', 'Auj.'], ['yesterday', 'Hier'], ['week', '7 j'], ['d30', '30 j'], ['month', 'Mois']].map(function (x) {
      return '<button data-per="' + x[0] + '" class="' + (state.per.key === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
    }).join('') + '<input type="date" id="pFrom" value="' + esc(state.per.from) + '" aria-label="Du"><input type="date" id="pTo" value="' + esc(state.per.to) + '" aria-label="Au"></div>';
  }
  function alerts() {
    var out = [], s = snap.stock || {}, iP = col(s, /^produit$/i), iS = col(s, /^statut/i), iC = col(s, /^couverture/i);
    (s.rows || []).filter(function (r) { return /🔴|🟠/.test(r[iS]); })
      .sort(function (a, b) { return (statusCls(a[iS]) === 'bad' ? 0 : 1) - (statusCls(b[iS]) === 'bad' ? 0 : 1); })
      .slice(0, 6).forEach(function (r) { out.push('<div class="row">' + chip(r[iS]) + ' ' + esc(r[iP]) + (r[iC] !== '' ? ' <span class="muted small">' + esc(Math.round(num(r[iC]))) + ' j</span>' : '') + '</div>'); });
    return out.length ? '<h3>' + icon('alert') + ' Stock à surveiller</h3>' + out.join('') : '';
  }
  function moneyCards() {
    var rc = (snap.fournisseurs || {}).recap || {}, iF = col(rc, /^fournisseur/i), iR = col(rc, /^reste/i), iV = col(rc, /^chèques à venir/i), iE = col(rc, /^prochaine/i);
    var reste = 0, venir = 0, n = 0, next = '';
    (rc.rows || []).filter(function (r) { return !/^total/i.test(r[iF]); }).forEach(function (r) {
      if (num(r[iR]) > 0) { reste += num(r[iR]); n++; }
      venir += num(r[iV]);
      if (isDay(r[iE]) && (!next || r[iE] < next)) next = r[iE];
    });
    return '<div class="grid"><div class="card"><div class="lbl">À payer fournisseurs</div><div class="num">' + numH(F.money(reste)) + '</div><div class="d muted">' + n + ' fournisseur(s)</div></div>' +
      '<div class="card"><div class="lbl">Chèques à venir</div><div class="num">' + numH(F.money(venir)) + '</div><div class="d muted">' + (next ? 'prochain : ' + esc(Fd(next)) : '') + '</div></div></div>';
  }
  function objectifs() {
    var m = today().slice(0, 7), out = [];
    (snap.objectifs || []).forEach(function (o) {
      var iD = col(o, /^début/i), iO = col(o, /^objectif/i), iR = col(o, /^réalisé/i), iP = col(o, /% atteint/i);
      var r = (o.rows || []).filter(function (x) { return String(x[iD]).slice(0, 7) === m; })[0];
      if (!r) return;
      var unit = /cartouche/i.test(o.head[iO]) ? ' ct' : ' DH', pc = num(r[iP]);
      out.push('<div class="row"><b>' + esc(String(o.titre).split('—')[0].trim()) + '</b> ' + esc(F.int(num(r[iR]))) + ' / ' + esc(F.int(num(r[iO]))) + unit +
        '<div class="bar"><i style="width:' + Math.min(100, Math.round(pc * 100)) + '%"></i></div></div>');
    });
    return out.length ? '<h3>Objectifs du mois</h3>' + out.join('') : '';
  }
  function home() {
    if (!snap) return '<p class="muted">' + (state.loading ? 'Chargement…' : 'Pas encore de données. Ouvrez Réglages.') + '</p>';
    var p = F.period(state.per.key, today(), state.per.from, state.per.to), cur = F.sumDays(snap.days, p.from, p.to), prev = F.sumDays(snap.days, p.pfrom, p.pto);
    if (prev && !prev.jours) prev = null;   // nothing typed in the previous period: no misleading +100 %
    var cards = KPIS.map(function (k) {
      var v = cur ? (k.calc ? k.calc(cur) : cur[k.id]) : null, pv = prev ? (k.calc ? k.calc(prev) : prev[k.id]) : null, d = F.delta(k.kind, v, pv, k.good);
      return '<div class="card"><div class="lbl">' + esc(k.label) + '</div><div class="num">' + numH(F.value(k.kind, v)) + '</div><div class="d ' + d.cls + '">' + esc(d.text) + '</div></div>';
    }).join('');
    var late = snap.newest && snap.newest < F.addDays(today(), -1);
    var h = snap.health ? '<div class="health ' + snap.health.level + '">' + snap.health.items.map(function (i) { return esc(i.text); }).join(' · ') + '</div>' : '';
    return picker() + '<h2>' + esc(p.label) + '</h2><div class="grid">' + cards + '</div>' +
      (late ? '<div class="warnline">' + icon('alert') + ' Dernière caisse saisie : ' + esc(Fd(snap.newest)) + '</div>' : '') +
      '<h3>Situation aujourd\'hui</h3>' + moneyCards() + alerts() + objectifs() + h;
  }
  function argent() {
    if (!snap) return '<p class="muted">Pas encore de données.</p>';
    var rc = (snap.fournisseurs || {}).recap || {}, ch = (snap.fournisseurs || {}).cheques || {}, me = snap.mensuel || {};
    var iF = col(rc, /^fournisseur/i), iC = col(rc, /^command/i), iV = col(rc, /^chèques valables/i), iA = col(rc, /^chèques à venir/i), iR = col(rc, /^reste/i), iE = col(rc, /^prochaine/i);
    var sup = (rc.rows || []).filter(function (r) { return r[iF] && !/^total/i.test(r[iF]); }).map(function (r) {
      return '<div class="card wide"><div class="lbl">' + esc(r[iF]) + '</div><div class="num">' + numH(F.money(Math.abs(num(r[iR])))) + ' <span class="muted small">' + (num(r[iR]) < 0 ? 'avance chez le fournisseur' : 'reste à payer') + '</span></div>' +
        '<div class="small muted">Commandé ' + esc(F.money(num(r[iC]))) + ' · chèques ' + esc(F.money(num(r[iV]))) + (num(r[iA]) ? ' · à venir ' + esc(F.money(num(r[iA]))) : '') + (isDay(r[iE]) ? ' · échéance ' + esc(Fd(r[iE])) : '') + '</div></div>';
    }).join('');
    var jD = col(ch, /^date/i), jF = col(ch, /^fournisseur/i), jN = col(ch, /^n° commande/i), jNet = col(ch, /^net/i), jC = col(ch, /^n° chèque/i), jM = col(ch, /^montant/i), jS = col(ch, /^statut/i), jP = col(ch, /^paiement/i);
    var chq = (ch.rows || []).slice().reverse().slice(0, 25).map(function (r) {
      return '<div class="row"><b>' + esc(r[jF]) + ' n° ' + esc(r[jN]) + '</b> <span class="muted small">' + esc(Fd(r[jD])) + '</span><br>' +
        '<span class="small">Net ' + esc(F.money(num(r[jNet]))) + (r[jC] ? ' · chèque ' + esc(r[jC]) : '') + (num(r[jM]) ? ' · payé ' + esc(F.money(num(r[jM]))) : '') + '</span> ' +
        '<span class="small muted">' + esc(statusText(r[jS])) + ' · ' + esc(statusText(r[jP])) + '</span></div>';
    }).join('');
    var kM = col(me, /^mois$/i), kCA = col(me, /^ca/i), kN = col(me, /^bénéfice net/i), kA = col(me, /^achats/i), kCh = col(me, /^chèques/i);
    var mon = (me.rows || []).map(function (r) {
      return '<tr><td>' + esc(r[kM]) + '</td><td>' + esc(F.money(num(r[kCA]))) + '</td><td>' + esc(F.money(num(r[kN]))) + '</td><td>' + esc(F.money(num(r[kA]))) + '</td><td>' + esc(F.money(num(r[kCh]))) + '</td></tr>';
    }).join('');
    return '<h2>Fournisseurs</h2>' + (sup || '<p class="muted">Aucun.</p>') +
      '<h3>Commandes et chèques</h3>' + (chq || '<p class="muted">Aucune commande.</p>') +
      '<h3>Par mois</h3><div class="tbl"><table><tr><th>Mois</th><th>CA</th><th>Bénéfice net</th><th>Achats reçus</th><th>Chèques réglés</th></tr>' + mon + '</table></div>';
  }
  function stockView() {
    if (!snap) return '<p class="muted">Pas encore de données.</p>';
    var s = snap.stock || {}, iP = col(s, /^produit$/i), iF = col(s, /^fournisseur$/i), iE = col(s, /^stock estimé/i), iK = col(s, /^en cartons/i), iC = col(s, /^couverture/i), iS = col(s, /^statut/i), iV = col(s, /^valeur stock \(achat/i);
    var rank = { bad: 0, warn: 1, muted: 2, good: 3 }, total = 0;
    (s.rows || []).forEach(function (r) { total += num(r[iV]); });
    var rows = (s.rows || []).filter(function (r) { return F.matches(r[iP] + ' ' + r[iF], state.q); })
      .sort(function (a, b) { return rank[statusCls(a[iS])] - rank[statusCls(b[iS])]; });
    return '<h2>Stock</h2><div class="muted small">Valeur estimée (achat) : ' + esc(F.money(total)) + '</div>' +
      '<input id="q" class="search" placeholder="Chercher un produit…" value="' + esc(state.q) + '">' +
      rows.map(function (r) {
        return '<div class="row"><b>' + esc(r[iP]) + '</b> <span class="muted small">' + esc(r[iF]) + '</span> ' + chip(r[iS]) + '<br><span class="small">' +
          esc(F.int(num(r[iE]))) + ' paquets · ' + esc(r[iK]) + (r[iC] !== '' && r[iC] !== undefined ? ' · ' + esc(Math.round(num(r[iC]))) + ' j' : '') + '</span></div>';
      }).join('');
  }
  function fieldHtml(x) {
    var v = state.vals[x.id] !== undefined ? state.vals[x.id] : (x.type === 'date' && !x.empty ? today() : '');
    var lab = esc(x.label) + (x.opt ? ' <span class="muted small">(option)</span>' : '');
    if (x.type === 'select') {
      var opts = x.opts || list(x.list);
      return '<label>' + lab + '<select id="f_' + x.id + '"' + (x.refresh ? ' data-refresh="1"' : '') + '><option value=""></option>' +
        opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
    }
    if (x.type === 'lines' && x.from) {
      var ln = state.vals.lignes || {};
      return '<div class="lbl">' + lab + '</div>' + list(x.from).map(function (p) {
        return '<label class="inline"><span>' + esc(p) + '</span><input data-line="' + esc(p) + '" type="number" inputmode="numeric" min="0" value="' + esc(ln[p] || '') + '"></label>';
      }).join('');
    }
    if (x.type === 'lines') {
      var sup = state.vals.fournisseur, s = snap.stock || {}, iP = col(s, /^produit$/i), iF = col(s, /^fournisseur$/i);
      if (!sup) return '<p class="muted small">Choisissez le fournisseur pour voir ses produits.</p>';
      var lines = state.vals.lignes || {};
      return '<div class="lbl">' + lab + '</div>' + (s.rows || []).filter(function (r) { return r[iF] === sup; }).map(function (r) {
        return '<label class="inline"><span>' + esc(r[iP]) + '</span><input data-line="' + esc(r[iP]) + '" type="number" inputmode="numeric" min="0" value="' + esc(lines[r[iP]] || '') + '"></label>';
      }).join('');
    }
    return '<label>' + lab + '<input id="f_' + x.id + '" type="' + x.type + '"' + (x.type === 'number' ? ' inputmode="decimal" step="any"' : '') + ' value="' + esc(v) + '"></label>';
  }
  function readForm() {
    FORMS[state.form].fields.forEach(function (x) {
      if (x.type === 'lines') {
        var l = {}; document.querySelectorAll('[data-line]').forEach(function (i) { if (i.value) l[i.dataset.line] = i.value; });
        state.vals.lignes = l;
      } else if ($('f_' + x.id)) state.vals[x.id] = $('f_' + x.id).value.trim();
    });
  }
  function formView() {
    var f = FORMS[state.form];
    if (state.confirm) {
      return '<h2>' + esc(f.title) + '</h2><div class="err">Une autre valeur est déjà saisie :<br>' + (state.confirm.conflicts || []).map(function (c) {
        return '<b>' + esc(c.label) + '</b> : ' + esc(c.old) + ' → ' + esc(c.nouveau);
      }).join('<br>') + '</div><div class="btns"><button id="cNo">Garder l\'ancienne</button><button id="cYes" class="primary">Remplacer</button></div>';
    }
    return '<h2>' + esc(f.title) + '</h2>' + (state.formErr.length ? '<div class="err">' + state.formErr.map(esc).join('<br>') + '</div>' : '') +
      f.fields.map(fieldHtml).join('') +
      '<div class="btns"><button id="fCancel">Annuler</button><button id="fOk" class="primary"' + (state.busy ? ' disabled' : '') + '>' + (state.busy ? 'Envoi…' : 'Enregistrer') + '</button></div>';
  }
  function addView() {
    var pend = outbox();
    return '<h2>Saisir</h2><div class="tiles">' + Object.keys(FORMS).map(function (a) { return '<button class="tile" data-form="' + a + '">' + icon(FORMS[a].icon) + '<span>' + esc(FORMS[a].title) + '</span></button>'; }).join('') + '</div>' +
      (pend.length ? '<h3>En attente</h3>' + pend.map(function (x) {
        return '<div class="row' + (x.errors ? ' bad' : '') + '">' + esc(x.label) + (x.errors ? ' — ' + esc(x.errors.join(', ')) + ' <button class="link" data-drop="' + esc(x.opId) + '">Retirer</button>' : ' — envoi…') + '</div>';
      }).join('') : '');
  }
  function settings() {
    return '<h2>Réglages</h2><label>Adresse de l\'API<input id="sUrl" value="' + esc(cfg.url) + '" autocomplete="off"></label>' +
      '<label>Votre clé personnelle<input id="sKey" type="password" value="' + esc(cfg.key) + '" autocomplete="off"></label>' +
      '<label class="chk"><input id="sDemo" type="checkbox"' + (cfg.demo ? ' checked' : '') + '> Mode démo (données d\'exemple)</label>' +
      '<div class="btns"><button id="sSave" class="primary">Enregistrer</button></div><p class="muted small">v' + VERSION + (state.user ? ' · ' + esc(state.user) : '') +
      (snap && snap.at ? ' · données du ' + esc(new Date(snap.at).toLocaleString('fr-FR')) : '') + '</p>';
  }
  var TABS = [['home', 'Accueil', 'home'], ['add', 'Saisir', 'entry'], ['money', 'Argent', 'money'], ['stock', 'Stock', 'stock']];
  function render() {
    $('top').innerHTML = '<b>' + esc(APP.name) + (cfg.demo ? ' <span class="chip warn">démo</span>' : '') + '</b><span>' +
      (state.loading ? '<span class="muted small">…</span>' : '<button id="rf" aria-label="Actualiser">' + icon('refresh') + '</button>') +
      '<button data-tab="set" aria-label="Réglages">' + icon('settings') + '</button></span>';
    $('main').innerHTML = (state.error ? '<div class="err">' + esc(state.error) + '</div>' : '') +
      (state.form ? formView() : state.tab === 'add' ? addView() : state.tab === 'money' ? argent() : state.tab === 'stock' ? stockView() : state.tab === 'set' ? settings() : home());
    $('nav').innerHTML = TABS.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (state.tab === t[0] ? 'on' : '') + '">' + icon(t[2]) + '<span>' + t[1] + '</span></button>'; }).join('');
    bind();
  }
  function bind() {
    var on = function (sel, fn) { document.querySelectorAll(sel).forEach(function (b) { b.onclick = function () { fn(b); }; }); };
    on('[data-tab]', function (b) { state.tab = b.dataset.tab; state.form = ''; state.confirm = null; render(); });
    on('[data-per]', function (b) { state.per = { key: b.dataset.per, from: '', to: '' }; render(); });
    on('[data-form]', function (b) { state.form = b.dataset.form; state.formErr = []; state.vals = {}; state.confirm = null; render(); });
    on('[data-drop]', function (b) { setOutbox(outbox().filter(function (x) { return x.opId !== b.dataset.drop; })); render(); });
    if ($('rf')) $('rf').onclick = function () { refresh(true); };
    var pick = function () { var a = $('pFrom').value, z = $('pTo').value; if (a && z) { state.per = { key: 'custom', from: a, to: z }; render(); } };
    if ($('pFrom')) { $('pFrom').onchange = pick; $('pTo').onchange = pick; }
    if ($('q')) $('q').oninput = function () { state.q = $('q').value; var pos = $('q').selectionStart; render(); $('q').focus(); $('q').setSelectionRange(pos, pos); };
    document.querySelectorAll('[data-refresh]').forEach(function (s) { s.onchange = function () { readForm(); render(); }; });
    if ($('fCancel')) $('fCancel').onclick = function () { state.form = ''; state.vals = {}; render(); };
    if ($('fOk')) $('fOk').onclick = function () {
      readForm();
      var f = FORMS[state.form], form = {}, miss = [];
      f.fields.forEach(function (x) {
        if (x.type === 'lines') {
          form.lignes = Object.keys(state.vals.lignes || {}).map(function (p) { var o = { produit: p }; o[x.qty || 'cartouches'] = state.vals.lignes[p]; return o; });
          if (!form.lignes.length) miss.push('au moins un produit');
        } else { form[x.id] = state.vals[x.id] || ''; if (!x.opt && !form[x.id]) miss.push(x.label); }
      });
      if (miss.length) { state.formErr = ['À remplir : ' + miss.join(', ')]; render(); return; }
      state.formErr = []; submit(state.form, form);
    };
    if ($('cNo')) $('cNo').onclick = function () { state.confirm = null; state.form = ''; state.vals = {}; render(); };
    if ($('cYes')) $('cYes').onclick = function () { var c = state.confirm; state.confirm = null; c.form.replace = true; submit(c.action, c.form); };
    if ($('sSave')) $('sSave').onclick = function () {
      cfg.url = $('sUrl').value.trim(); cfg.key = $('sKey').value.trim(); cfg.demo = $('sDemo').checked; save(LS.cfg, cfg);
      snap = null; localStorage.removeItem(LS.snap); toast('Enregistré'); state.tab = 'home'; refresh(true);
    };
  }
  window.addEventListener('online', flush);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('offline cache off: ' + e.message); });
  render(); refresh(false); flush();
})();
