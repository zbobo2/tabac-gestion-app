/* Tabac — phone app (interface only). Data comes live from the Apps Script API bound to the V9 sheet
 * (URL + personal key typed in Réglages on the phone, never in this repo). Last answer kept on the phone: opens
 * instantly, works offline, entries wait in an outbox. The sheet is the truth: the app only reads V9's results
 * and writes into V9's typed cells (server refuses formulas). v0.4: Accueil = what changes during the day (caisse,
 * détail, orders to validate), Ventes = day / month / year, every date field has Auj. / Hier / any date, optimistic UI. */
(function () {
  'use strict';
  var VERSION = '0.6.2';
  var APP = { name: 'Tabac', ls: 'tabac_' };
  // Forms of the Saisir tab: action = API write; field types: date | number | text | select (list = snapshot list name, or opts) | lines | count
  var FORMS = {
    depense: { title: 'Dépense', icon: 'money-out', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'montant', label: 'Montant (DH)', type: 'number' }, { id: 'nature', label: 'Catégorie', type: 'select', list: 'naturesDepenses' }, { id: 'periode', label: 'Période concernée (ex. Novembre 2026, IR 2025)', type: 'text', opt: true, datalist: periodes }, { id: 'beneficiaire', label: 'Bénéficiaire', type: 'text', opt: true }, { id: 'observation', label: 'Observation', type: 'text', opt: true }, { id: 'tiroir', label: 'Payée avec l\'argent du tiroir', type: 'check' }],
      line: function (f) { return 'Dépense ' + f.montant + ' DH (' + f.nature + ')' + (f.tiroir ? ' · tiroir' : ''); } },
    prime: { title: 'Prime / promo', icon: 'money-in', fields: [{ id: 'date', label: 'Date', type: 'date' }, { id: 'fournisseur', label: 'Fournisseur', type: 'select', list: 'fournisseurs' }, { id: 'montant', label: 'Montant (DH)', type: 'number' }, { id: 'nature', label: 'Nature', type: 'select', list: 'naturesPrimes' }, { id: 'mode', label: 'Mode', type: 'select', list: 'modesPrime' }, { id: 'numero', label: 'N° commande (si déduite)', type: 'number', opt: true }, { id: 'observation', label: 'Observation', type: 'text', opt: true }],
      line: function (f) { return 'Prime ' + f.montant + ' DH (' + f.fournisseur + ')'; } },
    comptage: { title: 'Comptage du stock', icon: 'count', fields: [{ id: 'date', label: 'Date du comptage', type: 'date' }, { id: 'lignes', label: 'Remplir seulement les produits comptés (un ou plusieurs)', type: 'count' }],
      line: function (f) { return 'Comptage ' + Fd(f.date) + ' : ' + (f.lignes || []).length + ' produit(s)'; } },
    commande: { title: 'Nouvelle commande', icon: 'order', fields: [{ id: 'fournisseur', label: 'Fournisseur', type: 'select', list: 'fournisseurs', refresh: true }, { id: 'date', label: 'Date de commande', type: 'date' }, { id: 'lignes', label: 'Cartouches par produit', type: 'lines' }],
      line: function (f) { return 'Commande ' + f.fournisseur + ' (' + (f.lignes || []).length + ' produit(s))'; } }
  };
  var LINES = {   // outbox labels of the quick actions (Accueil)
    caisse: function (f) { return 'Caisse ' + Fd(f.date) + ' : ' + f.montant + ' DH'; },
    detail: function (f) { return 'Détail ' + Fd(f.date) + ' : ' + (f.lignes || []).length + ' produit(s)'; },
    cde: function (f) { return 'Commande ' + f.fournisseur + ' n° ' + f.numero; },
    cdeEdit: function (f) { return 'Commande ' + f.fournisseur + ' n° ' + f.numero + ' modifiée'; },
    autre: function (f) { return f.type === 'Achat' ? 'Achat ' + f.produit + ' × ' + f.quantite + ' (' + f.paiement + ')' : 'Nouveau prix ' + f.produit; },
    caisseMvt: function (f) { return f.type + ' ' + Fd(f.date) + ' : ' + f.montant + ' DH'; }
  };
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
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'chart': '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    'minus': '<path d="M5 12h14"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'refresh': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
  };
  function icon(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'; }

  var F = window.Fmt, esc = F.esc;
  function numH(str) { return esc(str).replace(/\s?DH$/, ' <span class="cur">DH</span>'); }   // rule: currency small and muted
  function Fd(k) { return F.day(k); }
  var LS = { cfg: APP.ls + 'cfg', snap: APP.ls + 'snap', outbox: APP.ls + 'outbox', compte: APP.ls + 'compte' };
  var state = { tab: 'home', day: '', loading: false, error: '', user: '', form: '', formErr: [], busy: false, vals: {}, q: '',
    caisseEdit: false, caisseAdd: false, det: null, open: '', arm: '', inv: false, av: { month: '', form: '', vals: {} }, tir: { mode: '', vals: {} }, v: { mode: 'mois', day: '', month: '', year: '' }, ar: { per: 'm1', from: '', to: '', sup: '' } };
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
    try { var j = await api({ action: 'snapshot', fresh: !!fresh }); snap = j.data; state.user = j.user; save(LS.snap, snap); state.det = null; }
    catch (e) { state.error = navigator.onLine === false ? 'Hors ligne — dernières données affichées.' : e.message; }
    state.loading = false; render();
  }
  // one queued write -> 'ok' | 'invalid' (refused) | 'offline' (kept)
  async function sendOne(item) {
    var j;
    try { j = await api({ action: item.action, opId: item.opId, form: item.form }); } catch (e) { return 'offline'; }
    if (j.ok) { setOutbox(outbox().filter(function (x) { return x.opId !== item.opId; })); toast(j.message || 'Enregistré'); return 'ok'; }
    if (j.retry) return 'offline';
    var l = outbox();
    l.forEach(function (x) { if (x.opId === item.opId) x.errors = j.confirm ? ['Une autre valeur est déjà saisie'] : (j.errors || [j.error || 'Erreur']); });
    setOutbox(l);
    return 'invalid';
  }
  async function flush() {
    var sent = false, items = outbox().filter(function (x) { return !x.errors; });
    for (var i = 0; i < items.length; i++) { var r = await sendOne(items[i]); if (r === 'offline') break; if (r === 'ok') sent = true; }
    if (sent) refresh(true); else render();
  }
  // Optimistic: the screen changes at once (local patch of the snapshot), the server confirms; a refusal reloads the truth.
  async function submit(action, form, label) {
    var item = { opId: uid(), action: action, form: form, label: label || (FORMS[action] ? FORMS[action].line(form) : LINES[action](form)), at: new Date().toISOString() };
    setOutbox(outbox().concat([item]));
    applyLocal(action, form);
    var fromForm = !!state.form;
    state.busy = true; render();
    var r = await sendOne(item); state.busy = false;
    if (r === 'invalid') {
      var bad = outbox().filter(function (x) { return x.opId === item.opId; })[0];
      setOutbox(outbox().filter(function (x) { return x.opId !== item.opId; }));
      var msg = bad ? bad.errors.join(', ') : 'Erreur';
      if (fromForm) { state.formErr = bad ? bad.errors : ['Erreur']; render(); }
      else toast('Refusé : ' + msg);
      refresh(true); return false;
    }
    if (r === 'offline') toast('Hors ligne : gardé, envoyé dès que la connexion revient');
    if (fromForm) { state.form = ''; state.formErr = []; state.vals = {}; }
    if (r === 'ok') refresh(true); else render();
    return true;
  }
  function dayIndex(day) { var d = snap && snap.days; if (!d) return -1; var i = Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) - Date.UTC(+d.from.slice(0, 4), +d.from.slice(5, 7) - 1, +d.from.slice(8, 10))) / 864e5); return i >= 0 && i < d.n ? i : -1; }
  function applyLocal(action, f) {
    if (!snap) return;
    if (action === 'caisse') { var i = dayIndex(f.date); if (i >= 0) { snap.days.m.ca[i] = +f.montant; snap.days.m.jours[i] = 1; } }
    if (action === 'detail') { var dd = snap.detailDays = snap.detailDays || {}; dd[f.date] = dd[f.date] || {}; (f.lignes || []).forEach(function (l) { dd[f.date][l.produit] = +l.paquets; }); }
    if (action === 'cde') {
      (snap.commandes || []).forEach(function (o) {
        if (o.fournisseur !== f.fournisseur || o.numero !== +f.numero) return;
        if (f.statut) o.statut = f.statut;
        if (f.reception) o.reception = f.reception;
        if (f.facture) o.facture = +f.facture;
        if (f.raison) { o.raison = f.raison; o.alerte = o.alerte.replace(/·?\s*⚠ (Écart|Facture)[^·]*/, ''); }
        if (f.cheque) { o.cheque = f.cheque; o.payePar = f.payePar; o.statutCheque = 'À venir'; o.reste = 0; }
        if (f.statutCheque) o.statutCheque = f.statutCheque;
      });
    }
    if (action === 'cdeEdit') {
      (snap.commandes || []).forEach(function (o) {
        if (o.fournisseur !== f.fournisseur || o.numero !== +f.numero) return;
        if (f.date) o.date = f.date;
        (f.lignes || []).forEach(function (l) { if (+l.cartouches > 0) o.lignes[l.produit] = +l.cartouches; else delete o.lignes[l.produit]; });
        var prix = (snap.cdePrix || {})[o.fournisseur] || {};
        o.calcule = Object.keys(o.lignes).reduce(function (a, p) { return a + o.lignes[p] * num(prix[p]); }, 0); o.retenu = o.calcule;
      });
    }
    if (action === 'autre' && f.type === 'Achat') {
      var A = snap.autres = snap.autres || { produits: [], mois: [], mvts: [] }, mt = Math.round(f.quantite * f.prixAchat * 100) / 100, be = Math.round(f.quantite * (f.prixVente - f.prixAchat) * 100) / 100;
      A.mvts.push({ date: f.date, type: 'Achat', produit: f.produit, quantite: +f.quantite, prixAchat: f.prixAchat, prixVente: f.prixVente, fournisseur: f.fournisseur, paiement: f.paiement, observation: f.observation || '', montant: mt, benefice: be });
      var mo = A.mois.filter(function (x) { return x.mois === f.date.slice(0, 7); })[0];
      if (!mo) { mo = { mois: f.date.slice(0, 7), achats: 0, tiroir: 0, benefice: 0, n: 0 }; A.mois.push(mo); }
      mo.achats += mt; mo.benefice += be; mo.n += 1; if (f.paiement === 'Tiroir') mo.tiroir += mt;
    }
    if (action === 'caisseMvt' && snap.caisse) {
      var C = snap.caisse, row = { date: f.date, type: f.type, montant: +f.montant, billets: f.billets || '', pieces: f.pieces || '', observation: f.observation || '', attendu: '', ecart: '' };
      if (f.type === 'Comptage') { if (C.last && f.date === today()) { row.attendu = C.attenduNow; row.ecart = Math.round((row.montant - C.attenduNow) * 100) / 100; } C.last = row; C.attenduNow = row.montant; C.depuis = { caisse: 0, sorties: 0 }; }
      else if (C.last) { var sg = f.type === 'Ajout au tiroir' ? -1 : 1; C.attenduNow -= sg * f.montant; C.depuis.sorties += sg * +f.montant; }
      C.rows.push(row);
    }
    save(LS.snap, snap);
  }

  /* ── snapshot helpers ── */
  function col(block, re) { return block && block.head ? block.head.findIndex(function (h) { return re.test(h); }) : -1; }
  function num(v) { var n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.')); return isNaN(n) ? 0 : n; }
  function statusCls(s) { s = String(s || ''); return /🔴|⚠/.test(s) ? 'bad' : /🟠|⏳/.test(s) ? 'warn' : /🟢|✔/.test(s) ? 'good' : 'muted'; }
  function statusText(s) { return String(s || '').replace(/^[^A-Za-zÀ-ÿ0-9]+/, ''); }
  function chip(s, cls) { return '<span class="chip ' + (cls || statusCls(s)) + '">' + esc(statusText(s)) + '</span>'; }
  function list(name) { return ((snap && snap.lists) || {})[name] || []; }
  function today() { return cfg.demo && snap && snap.today ? snap.today : F.localKey(); }
  function isDay(x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x)); }
  function theDay() { return state.day || today(); }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function monthLabel(m) { return MOIS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }
  function dayLabel(k) { if (k === today()) return 'Aujourd\'hui'; if (k === F.addDays(today(), -1)) return 'Hier'; var d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)); return ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getDay()] + ' ' + Fd(k); }
  // Date chooser used everywhere: Auj. / Hier / any date. id = element id prefix, v = current day key
  function dateBar(id, v, emptyOk) {
    var t = today(), y = F.addDays(t, -1);
    return '<div class="datebar"><button data-dset="' + id + '" data-v="' + t + '" class="' + (v === t ? 'on' : '') + '">Auj.</button>' +
      '<button data-dset="' + id + '" data-v="' + y + '" class="' + (v === y ? 'on' : '') + '">Hier</button>' +
      '<input type="date" id="' + id + '" value="' + esc(v || '') + '" aria-label="Date"' + (emptyOk ? '' : ' required') + '></div>';
  }
  function dayValue(metric, day) { var i = dayIndex(day); return i < 0 ? 0 : snap.days.m[metric][i] || 0; }

  /* ── Accueil: caisse, détail, à valider ── */
  function caisseCard(day) {
    var v = dayValue('ca', day), has = dayValue('jours', day) > 0 || v > 0, head = '<div class="lbl">Montant caisse — ' + esc(dayLabel(day)) + '</div>';
    if (state.caisseAdd) {
      return '<div class="card quick">' + head + '<div class="small muted">Ajouter ce qui a été reçu depuis le dernier montant</div>' +
        '<div class="chips">' + [100, 200, 500, 1000].map(function (x) { return '<button data-cadd="' + x + '">+' + x + '</button>'; }).join('') + '</div>' +
        '<div class="inrow"><input id="qAdd" type="number" inputmode="decimal" step="any" placeholder="Montant reçu (DH)" value="' + esc(state.vals.add || '') + '">' +
        '<button id="qAddOk" class="primary">' + icon('check') + '</button></div>' +
        '<div class="small" id="qAddSum">' + esc(F.money(v)) + ' + ' + esc(F.money(num(state.vals.add))) + ' = <b>' + esc(F.money(v + num(state.vals.add))) + '</b></div>' +
        '<div class="btns"><button id="qCaisseBack">Annuler</button></div></div>';
    }
    if (state.caisseEdit) {
      return '<div class="card quick">' + head + '<div class="inrow"><input id="qCaisse" type="number" inputmode="decimal" step="any" placeholder="Montant total (DH)" value="' + (has ? esc(v) : '') + '">' +
        '<button id="qCaisseOk" class="primary">' + icon('check') + '</button></div><div class="btns"><button id="qCaisseBack">Annuler</button></div></div>';
    }
    return '<div class="card quick">' + head + '<div class="inrow"><div class="num">' + numH(F.money(v)) + (has ? '' : ' <span class="chip muted">pas encore saisie</span>') + '</div></div>' +
      '<div class="btns"><button id="qCaisseEdit" class="ghost">' + (has ? 'Modifier le total' : 'Saisir le total') + '</button><button id="qCaissePlus" class="primary">+ Ajouter</button></div></div>';
  }
  function detailCard(day) {
    var saved = (snap.detailDays || {})[day] || {}, prods = list('detail');
    if (!prods.length) return '';
    if (!state.det || state.det.day !== day) { state.det = { day: day, v: {} }; prods.forEach(function (p) { state.det.v[p] = num(saved[p]); }); }
    var changed = prods.filter(function (p) { return state.det.v[p] !== num(saved[p]); }), tot = prods.reduce(function (a, p) { return a + state.det.v[p]; }, 0);
    return '<div class="card quick"><div class="lbl">Détail — paquets vendus · ' + esc(dayLabel(day)) + ' <span class="muted">(' + tot + ')</span></div>' +
      prods.map(function (p) {
        var v = state.det.v[p];
        return '<div class="step' + (v !== num(saved[p]) ? ' changed' : '') + '"><span>' + esc(p) + '</span><button data-step="' + esc(p) + '" data-d="-1" aria-label="moins">' + icon('minus') + '</button>' +
          '<b>' + v + '</b><button data-step="' + esc(p) + '" data-d="1" aria-label="plus">' + icon('plus') + '</button></div>';
      }).join('') +
      (changed.length ? '<div class="btns"><button id="qDetCancel">Annuler</button><button id="qDetOk" class="primary">Enregistrer (' + changed.length + ')</button></div>' : '') + '</div>';
  }
  // next steps of an order -> [{ act, label }]
  function orderActions(o) {
    var a = [], valid = o.statut === 'Validée' || o.statut === 'Reçue';
    if (valid && !o.raison && /⚠ (Écart|Facture)/.test(o.alerte)) a.push({ act: 'raison', label: 'Raison ?' });
    if (o.statut === 'Brouillon') a.push({ act: 'valider', label: 'Valider' });
    if (o.statut === 'Brouillon' || o.statut === 'Validée') a.push({ act: 'modifier', label: 'Modifier' });
    if (o.statut === 'Validée') a.push({ act: 'recue', label: 'Reçue' });
    if (valid && !o.cheque && !/esp[eè]ces/i.test(o.payePar) && o.reste > 0.5) a.push({ act: 'cheque', label: 'Chèque' });
    if (/venir/i.test(o.statutCheque)) a.push({ act: 'encaisse', label: 'Encaissé' });
    return a;
  }
  function oKey(o) { return o.fournisseur + '|' + o.numero; }
  function orderForm(o, act) {
    var k = oKey(o), net = o.net !== '' ? o.net : o.retenu;
    if (act === 'recue') return '<div class="sub">' + dateBar('oDate', state.vals.oDate || today()) +
      '<label>Montant facturé (vide = ' + esc(F.money(o.calcule)) + ')<input id="oFact" type="number" inputmode="decimal" step="any" value="' + esc(state.vals.oFact || '') + '"></label>' +
      '<label>Raison si facturé ≠ calculé<select id="oRaison"><option value=""></option>' + (snap.raisons || []).map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></label>' +
      '<div class="btns"><button data-oclose="1">Annuler</button><button class="primary" data-osave="' + esc(k) + '" data-act="recue">Enregistrer</button></div></div>';
    if (act === 'cheque') {
      var comptes = list('comptes').filter(function (c) { return !/esp[eè]ces/i.test(c); }), last = load(LS.compte) || comptes[0] || '';
      return '<div class="sub"><label>N° chèque<input id="oChq" inputmode="numeric" autocomplete="off"></label>' +
        '<label>Montant (vide = net à payer ' + esc(F.money(net)) + ')<input id="oMt" type="number" inputmode="decimal" step="any"></label>' +
        '<label>Compte<select id="oCpt">' + comptes.map(function (c) { return '<option' + (c === last ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
        '<div class="btns"><button data-oclose="1">Annuler</button><button class="primary" data-osave="' + esc(k) + '" data-act="cheque">Enregistrer</button></div></div>';
    }
    if (act === 'modifier') {
      var prix = (snap.cdePrix || {})[o.fournisseur] || {}, ed = state.vals.ed || (state.vals.ed = JSON.parse(JSON.stringify(o.lignes || {})));
      var prods = Object.keys(prix).concat(Object.keys(o.lignes || {}).filter(function (p) { return !(p in prix); }));
      prods.sort(function (a, b) { return (num(ed[b]) > 0) - (num(ed[a]) > 0); });
      var armed = state.arm === k + '#annuler';
      return '<div class="sub"><div class="lbl">Date de commande</div>' + dateBar('oEdDate', state.vals.oEdDate || o.date) +
        '<div class="seg"><button data-inv="0" class="' + (state.inv ? '' : 'on') + '">Produits</button><button data-inv="1" class="' + (state.inv ? 'on' : '') + '">Comme la facture</button></div>' +
        (state.inv ? invoiceTable(o, ed) : '<div class="lbl">Quantités (0 = retirer le produit)</div>' + prods.map(function (p) {
          return '<label class="inline"><span>' + esc(p) + '</span><input data-ed="' + esc(p) + '" type="number" inputmode="numeric" min="0" value="' + esc(ed[p] || '') + '"></label>';
        }).join('')) + '<div class="small">Nouveau total calculé : <b id="oEdTot">' + esc(F.money(edTotal(o))) + '</b> <span class="muted">(avant : ' + esc(F.money(o.calcule)) + ')</span></div>' +
        '<div class="btns"><button data-oclose="1">Fermer</button><button class="primary" data-oedit="' + esc(k) + '">Enregistrer</button></div>' +
        '<div class="btns">' + (o.statut === 'Validée' ? '<button data-ostat="' + esc(k) + '" data-v="Brouillon">Remettre en brouillon</button>' : '') +
        '<button class="danger' + (armed ? ' armed' : '') + '" data-ostat="' + esc(k) + '" data-v="Annulée">' + (armed ? 'Confirmer l\'annulation ?' : 'Annuler la commande') + '</button></div></div>';
    }
    if (act === 'raison') return '<div class="sub"><div class="small muted">' + esc(o.alerte) + '</div><div class="chips">' +
      (snap.raisons || []).map(function (r) { return '<button data-oraison="' + esc(k) + '" data-v="' + esc(r) + '">' + esc(r) + '</button>'; }).join('') + '</div>' +
      '<p class="small muted">Prime = l\'écart compte automatiquement comme prime (facture déjà nette).</p></div>';
    return '';
  }
  function edTotal(o) { var prix = (snap.cdePrix || {})[o.fournisseur] || {}, ed = state.vals.ed || o.lignes || {}; return Object.keys(ed).reduce(function (a, p) { return a + num(ed[p]) * num(prix[p]); }, 0); }
  function aValider() {
    var rows = (snap.commandes || []).map(function (o) { return { o: o, a: orderActions(o) }; }).filter(function (x) { return x.a.length; })
      .sort(function (a, b) { return a.o.date < b.o.date ? 1 : -1; });
    if (!rows.length) return '<h3>' + icon('check') + ' À valider</h3><p class="muted small">Rien à valider.</p>';
    return '<h3>À valider <span class="pill">' + rows.length + '</span></h3>' + rows.map(function (x) {
      var o = x.o, k = oKey(o), open = state.open.split('#'), net = o.net !== '' ? o.net : o.retenu;
      var info = esc(Fd(o.date)) + ' · ' + esc(o.statut) + (net ? ' · ' + esc(F.money(net)) : '') + (o.cheque ? ' · chèque ' + esc(o.cheque) : '');
      return '<div class="order"><div><b>' + esc(o.fournisseur) + ' n° ' + esc(o.numero) + '</b> <span class="muted small">' + info + '</span>' +
        (/⚠/.test(o.alerte) ? '<div class="small warntxt">' + esc(o.alerte.split('·').filter(function (t) { return /⚠/.test(t); }).join(' ')) + '</div>' : '') + '</div>' +
        '<div class="acts">' + x.a.map(function (a) {
          var armed = state.arm === k + '#' + a.act, one = a.act === 'valider' || a.act === 'encaisse';
          return '<button class="' + (one ? 'ok' : 'ghost') + (armed ? ' armed' : '') + '" data-oact="' + esc(k) + '" data-act="' + a.act + '">' + (armed ? 'Confirmer ?' : esc(a.label)) + '</button>';
        }).join('') + '</div>' + (open[0] === k ? orderForm(o, open[1]) : '') + '</div>';
    }).join('');
  }
  function homeKpis() {
    var t = today(), m = F.period('month', t), d = F.sumDays(snap.days, t, t) || {}, mm = F.sumDays(snap.days, m.from, m.to) || {};
    return '<div class="grid mini"><div class="card"><div class="lbl">Bénéfice aujourd\'hui</div><div class="num">' + numH(F.money(d.net || 0)) + '</div></div>' +
      '<div class="card"><div class="lbl">CA ce mois</div><div class="num">' + numH(F.money(mm.ca || 0)) + '</div><div class="d muted">bénéfice ' + esc(F.money(mm.net || 0)) + '</div></div></div>';
  }
  function alerts() {
    var out = [], s = snap.stock || {}, iP = col(s, /^produit$/i), iS = col(s, /^statut/i), iC = col(s, /^couverture/i);
    (s.rows || []).filter(function (r) { return /🔴|🟠/.test(r[iS]); })
      .sort(function (a, b) { return (statusCls(a[iS]) === 'bad' ? 0 : 1) - (statusCls(b[iS]) === 'bad' ? 0 : 1); })
      .slice(0, 6).forEach(function (r) { out.push('<div class="row">' + chip(r[iS]) + ' ' + esc(r[iP]) + (r[iC] !== '' ? ' <span class="muted small">' + esc(Math.round(num(r[iC]))) + ' j</span>' : '') + '</div>'); });
    return out.length ? '<h3>' + icon('alert') + ' Stock à surveiller</h3>' + out.join('') : '';
  }
  function home() {
    if (!snap) return '<p class="muted">' + (state.loading ? 'Chargement…' : 'Pas encore de données. Ouvrez Réglages.') + '</p>';
    var day = theDay(), late = snap.newest && snap.newest < F.addDays(today(), -1);
    var h = snap.health ? '<div class="health ' + snap.health.level + '">' + snap.health.items.map(function (i) { return esc(i.text); }).join(' · ') + '</div>' : '';
    return dateBar('hDay', day) + caisseCard(day) + detailCard(day) +
      (late ? '<div class="warnline">' + icon('alert') + ' Dernière caisse saisie : ' + esc(Fd(snap.newest)) + '</div>' : '') +
      aValider() + tiroirCard() + homeKpis() + alerts() + h;
  }

  /* ── V11: tiroir (Accueil), autres ventes (Saisir), commande « comme la facture » ── */
  function dec(n) { n = num(n); return String(Math.round(n * 1000) / 1000).replace('.', ','); }
  function m2(n) { return num(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function signed(n) { return (n > 0 ? '+' : '') + F.money(n); }
  function periodes() {
    var t = today(), y = +t.slice(0, 4), mi = +t.slice(5, 7) - 1, cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
    var prev = mi === 0 ? cap(MOIS[11]) + ' ' + (y - 1) : cap(MOIS[mi - 1]) + ' ' + y;
    return [prev, cap(MOIS[mi]) + ' ' + y, 'IR ' + (y - 1), 'Année ' + y, 'Année ' + (y - 1)];
  }
  function tiroirCard() {
    var C = snap.caisse;
    if (!C) return '';
    var T = state.tir, v = T.vals, out = '<div class="card quick"><div class="lbl">' + icon('money') + ' Tiroir</div>';
    if (C.last) {
      out += '<div class="small">Dernier comptage : <b>' + esc(Fd(C.last.date)) + '</b> — ' + esc(F.money(C.last.montant)) + (C.last.ecart !== '' && C.last.ecart !== undefined ? ' · écart <b class="' + (Math.abs(C.last.ecart) > 0.5 ? 'warntxt' : '') + '">' + esc(signed(C.last.ecart)) + '</b>' : '') + '</div>' +
        '<div class="small muted">Attendu maintenant : <b>' + esc(F.money(C.attenduNow)) + '</b> (+ caisse ' + esc(F.money((C.depuis || {}).caisse || 0)) + ' − sorties ' + esc(F.money((C.depuis || {}).sorties || 0)) + ')</div>';
    } else out += '<div class="small muted">Aucun comptage : le premier sert de départ.</div>';
    if (T.mode === 'count') {
      var tot = v.tot ? num(v.tot) : num(v.b) + num(v.p), live = C.last && (v.date || today()) === today() && (v.tot || v.b || v.p);
      out += '<div class="sub">' + dateBar('tDate', v.date || today()) +
        '<label>Total compté (DH)<input id="tTot" type="number" inputmode="decimal" step="any" value="' + esc(v.tot || '') + '" placeholder="ou billets + pièces"></label>' +
        '<div class="inrow"><label>Billets<input id="tB" type="number" inputmode="decimal" step="any" value="' + esc(v.b || '') + '"></label><label>Pièces<input id="tP" type="number" inputmode="decimal" step="any" value="' + esc(v.p || '') + '"></label></div>' +
        '<div class="small" id="tLive">' + (live ? 'Compté ' + esc(F.money(tot)) + ' · attendu ' + esc(F.money(C.attenduNow)) + ' · écart <b>' + esc(signed(Math.round((tot - C.attenduNow) * 100) / 100)) + '</b>' : '') + '</div>' +
        '<div class="btns"><button data-tback="1">Annuler</button><button class="primary" id="tSave">Enregistrer</button></div></div>';
    } else if (T.mode === 'out') {
      out += '<div class="sub"><div class="chips">' + ['Retrait pour le perso', 'Vers banque', 'Ajout au tiroir'].map(function (x) { return '<button data-ttype="' + esc(x) + '" class="' + (v.type === x ? 'on' : '') + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
        dateBar('tDate', v.date || today()) + '<label>Montant (DH)<input id="tMt" type="number" inputmode="decimal" step="any" value="' + esc(v.mt || '') + '"></label>' +
        '<label>Observation <span class="muted small">(option)</span><input id="tObs" value="' + esc(v.obs || '') + '"></label>' +
        '<p class="small muted">Ce n\'est pas une dépense. Dépense payée du tiroir : Saisir › Dépense, cocher « tiroir ».</p>' +
        '<div class="btns"><button data-tback="1">Annuler</button><button class="primary" id="tSave">Enregistrer</button></div></div>';
    } else out += '<div class="btns"><button id="tOut" class="ghost">Sortie / ajout</button><button id="tCount" class="primary">Compter le tiroir</button></div>';
    return out + '</div>';
  }
  function readTir() { var v = state.tir.vals; [['tTot', 'tot'], ['tB', 'b'], ['tP', 'p'], ['tMt', 'mt'], ['tObs', 'obs']].forEach(function (x) { if ($(x[0])) v[x[1]] = $(x[0]).value.trim(); }); }
  function avProd(name) { return ((snap.autres || {}).produits || []).filter(function (p) { return p.produit === name; })[0]; }
  function avForm() {
    var A = snap.autres || {}, V = state.av.vals, p = avProd(V.produit), kind = state.av.form, cats = {};
    (A.produits || []).forEach(function (x) { (cats[x.categorie || 'Autre'] = cats[x.categorie || 'Autre'] || []).push(x.produit); });
    var sel = '<label>Produit<select id="avProd"><option value=""></option>' + Object.keys(cats).map(function (c) {
      return '<optgroup label="' + esc(c) + '">' + cats[c].map(function (n) { return '<option' + (n === V.produit ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</optgroup>'; }).join('') + '</select></label>';
    var out = '<div class="sub">' + dateBar('avDate', V.date || today()) + sel;
    if (p && kind === 'achat') {
      out += '<label>Quantité (unités' + (/recharge/i.test(p.categorie) ? ' = DH de recharge' : '') + ')<input id="avQ" type="number" inputmode="decimal" step="any" value="' + esc(V.q || '') + '"></label>' +
        '<label>Montant payé (DH) <span class="muted small">(vide = quantité × ' + esc(dec(p.pa)) + ')</span><input id="avMt" type="number" inputmode="decimal" step="any" value="' + esc(V.mt || '') + '"></label>' +
        '<label>Prix vente / unité<input id="avPv" type="number" inputmode="decimal" step="any" value="' + esc(V.pv !== undefined ? V.pv : p.pv) + '"></label>' +
        '<div class="small" id="avInfo">' + avInfo(p) + '</div>' +
        '<label>Fournisseur<input id="avF" value="' + esc(V.f !== undefined ? V.f : p.fournisseur) + '"></label>' +
        '<div class="lbl">Paiement</div><div class="chips">' + list('paiementsAV').map(function (x) { return '<button data-avpay="' + esc(x) + '" class="' + (V.pay === x ? 'on' : '') + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
        '<label>Observation <span class="muted small">(option)</span><input id="avObs" value="' + esc(V.obs || '') + '"></label>';
    }
    if (p && kind === 'prix') {
      out += '<div class="small muted">Actuel : achat ' + esc(dec(p.pa)) + ' · vente ' + esc(dec(p.pv)) + ' DH / unité</div>' +
        '<label>Nouveau prix vente / unité<input id="avNpv" type="number" inputmode="decimal" step="any" value="' + esc(V.npv || '') + '"></label>' +
        '<label>Nouveau prix achat / unité <span class="muted small">(option)</span><input id="avNpa" type="number" inputmode="decimal" step="any" value="' + esc(V.npa || '') + '"></label>';
    }
    return out + '<div class="btns"><button data-avf="">Annuler</button><button class="primary" id="avSave"' + (p ? '' : ' disabled') + '>Enregistrer</button></div></div>';
  }
  function avNums(p) { var V = state.av.vals, q = num(V.q), pa = num(V.mt) > 0 && q > 0 ? num(V.mt) / q : p.pa, pv = V.pv !== undefined && V.pv !== '' ? num(V.pv) : p.pv; return { q: q, pa: pa, pv: pv, mt: q * pa, be: q * (pv - pa) }; }
  function avInfo(p) { var n = avNums(p); return 'Achat / unité ' + esc(dec(n.pa)) + ' · total ' + esc(F.money(n.mt)) + ' · bénéfice prévu <b>' + esc(F.money(n.be)) + '</b>'; }
  function readAv() { var V = state.av.vals; [['avProd', 'produit'], ['avQ', 'q'], ['avMt', 'mt'], ['avPv', 'pv'], ['avF', 'f'], ['avObs', 'obs'], ['avNpv', 'npv'], ['avNpa', 'npa']].forEach(function (x) { if ($(x[0])) V[x[1]] = $(x[0]).value.trim(); }); }
  function avView() {
    if (!snap) return '<p class="muted">Pas encore de données.</p>';
    var A = snap.autres || { produits: [], mois: [], mvts: [] }, m = state.av.month || today().slice(0, 7);
    var mo = (A.mois || []).filter(function (x) { return x.mois === m; })[0] || { achats: 0, tiroir: 0, benefice: 0, n: 0 };
    var card = function (l, v, d) { return '<div class="card"><div class="lbl">' + esc(l) + '</div><div class="num sm">' + v + '</div>' + (d ? '<div class="d muted">' + esc(d) + '</div>' : '') + '</div>'; };
    var mv = (A.mvts || []).filter(function (x) { return x.date.slice(0, 7) === m; }).slice().reverse();
    return '<button class="link" data-tab="add">‹ Saisir</button><h2>Autres ventes</h2><p class="small muted">Eau, boissons, biscuits, recharges — résumé du mois.</p>' +
      '<div class="datebar"><button data-avnav="-1">‹</button><input type="month" id="avMonth" value="' + esc(m) + '"><button data-avnav="1">›</button></div>' +
      '<h3>' + esc(monthLabel(m)) + '</h3><div class="grid">' + card('Achats', numH(F.money(mo.achats)), mo.n + ' achat(s)') + card('Bénéfice prévu', numH(F.money(mo.benefice)), 'quantité × (vente − achat)') +
      card('Payé du tiroir', numH(F.money(mo.tiroir))) + '</div>' +
      (state.av.form ? '<h3>' + (state.av.form === 'achat' ? 'Achat / stock' : 'Changer un prix') + '</h3>' + avForm()
        : '<div class="btns"><button data-avf="prix" class="ghost">Changer un prix</button><button data-avf="achat" class="primary">+ Achat / stock</button></div>') +
      '<h3>Mouvements du mois <span class="pill">' + mv.length + '</span></h3>' + (mv.length ? mv.map(function (x) {
        return '<div class="row"><b>' + esc(x.produit) + '</b> <span class="muted small">' + esc(Fd(x.date)) + ' · ' + esc(x.type) + '</span><br><span class="small">' +
          (x.type === 'Achat' ? esc(F.int(x.quantite)) + ' u · ' + esc(F.money(x.montant)) + ' · bénéfice ' + esc(F.money(x.benefice)) + ' · ' + esc(x.paiement) + (x.fournisseur ? ' · ' + esc(x.fournisseur) : '')
            : 'prix ' + (x.prixAchat ? 'achat ' + esc(dec(x.prixAchat)) + ' ' : '') + (x.prixVente ? 'vente ' + esc(dec(x.prixVente)) : '')) + '</span></div>';
      }).join('') : '<p class="muted small">Rien ce mois.</p>') +
      '<details><summary class="lbl">Prix actuels (' + (A.produits || []).length + ')</summary><div class="tbl"><table><tr><th>Produit</th><th>Achat</th><th>Vente</th><th>Marge</th></tr>' +
      (A.produits || []).map(function (p) { return '<tr><td>' + esc(p.produit) + '</td><td>' + esc(dec(p.pa)) + '</td><td>' + esc(dec(p.pv)) + '</td><td>' + esc(dec(p.pv - p.pa)) + '</td></tr>'; }).join('') + '</table></div></details>';
  }
  // Order lines grouped by the supplier invoice code (Stock « Code facture »), in the invoice order (Feuille 1)
  function invoiceTable(o, ed) {
    var s = snap.stock || {}, iP = col(s, /^produit$/i), iC = col(s, /^code facture/i), codeOf = {}, prix = (snap.cdePrix || {})[o.fournisseur] || {}, g = {};
    (s.rows || []).forEach(function (r) { if (iC >= 0 && r[iC]) codeOf[r[iP]] = String(r[iC]); });
    Object.keys(ed).forEach(function (p) { var q = num(ed[p]); if (!q) return; var c = codeOf[p] || p, x = g[c] = g[c] || { n: 0, t: 0, pu: {}, prods: [] }; x.n += q; x.t += q * num(prix[p]); x.pu[num(prix[p])] = 1; x.prods.push(p); });
    var ord = snap.codeOrder || [], rank = function (c) { var i = ord.indexOf(c); return i < 0 ? 999 : i; };
    var keys = Object.keys(g).sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); }), tn = 0, tt = 0;
    var rows = keys.map(function (c) {
      var x = g[c], pus = Object.keys(x.pu); tn += x.n; tt += x.t;
      return '<tr><td><b>' + esc(c) + '</b>' + (x.prods.length > 1 || x.prods[0] !== c ? '<br><span class="small muted">' + esc(x.prods.join(' + ')) + '</span>' : '') + '</td><td>' + esc(pus.length === 1 ? m2(pus[0]) : 'moy. ' + m2(x.t / x.n)) + '</td><td>' + esc(x.n) + '</td><td>' + esc(m2(x.t)) + '</td></tr>';
    }).join('');
    return '<div class="tbl"><table><tr><th>CDE</th><th>P UC</th><th>NBRE</th><th>PTC</th></tr>' + rows + '<tr><td><b>Total</b></td><td></td><td><b>' + tn + '</b></td><td><b>' + esc(m2(tt)) + '</b></td></tr></table></div>' +
      (o.facture ? '<div class="small muted">Facturé : ' + esc(m2(o.facture)) + ' DH</div>' : '');
  }

  /* ── Ventes: jour / mois / année ── */
  function mensuelRows() {
    var me = snap.mensuel || {}, kB = col(me, /^début$/i), kM = col(me, /^mois$/i);
    return (me.rows || []).filter(function (r) { return !/^total/i.test(r[kM]) && isDay(r[kB]); });
  }
  // Mensuel-shaped row for a month the sheet does not list yet (0 jours saisis): CA / bénéfice from the per-day block
  function monthRowFromDays(m) {
    var me = snap.mensuel || { head: [] }, k = F.sumDays(snap.days, m + '-01', today()) || {}, r = me.head.map(function () { return 0; });
    var set = function (re, v) { var i = col(me, re); if (i >= 0) r[i] = v; };
    set(/^mois$/i, monthLabel(m)); set(/^début$/i, m + '-01'); set(/^jours saisis/i, k.jours || 0); set(/^ca/i, k.ca || 0); set(/^recette détail/i, k.detail || 0);
    set(/^primes/i, k.primes || 0); set(/^dépenses/i, k.depenses || 0); set(/^bénéfice net/i, k.net || 0);
    return r;
  }
  function mval(r, re) { var i = col(snap.mensuel, re); return i < 0 ? 0 : num(r[i]); }
  function kpiCards(k, extra) {
    var cards = [['Chiffre d\'affaires', F.money(k.ca)], ['Bénéfice net', F.money(k.net)], ['Marge nette', F.pct(k.ca ? k.net / k.ca : null)],
      ['Recette détail', F.money(k.detail)], ['Primes', F.money(k.primes)], ['Dépenses', F.money(k.depenses)],
      ['IR estimé', F.money(k.ca * ((snap.params || {}).tauxIr || 0))]].concat(extra || []);
    return '<div class="grid">' + cards.map(function (c) { return '<div class="card"><div class="lbl">' + esc(c[0]) + '</div><div class="num sm">' + numH(c[1]) + '</div>' + (c[2] ? '<div class="d muted">' + esc(c[2]) + '</div>' : '') + '</div>'; }).join('') + '</div>';
  }
  function ventes() {
    if (!snap) return '<p class="muted">Pas encore de données.</p>';
    var v = state.v, t = today(), out = '<div class="seg">' + [['jour', 'Jour'], ['mois', 'Mois'], ['annee', 'Année']].map(function (x) {
      return '<button data-vmode="' + x[0] + '" class="' + (v.mode === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (v.mode === 'jour') {
      var d = v.day || t, k = F.sumDays(snap.days, d, d) || {}, det = (snap.detailDays || {})[d] || {};
      out += dateBar('vDay', d) + '<h2>' + esc(dayLabel(d)) + (k.jours ? '' : ' <span class="chip muted">caisse non saisie</span>') + '</h2>' +
        '<div class="btns"><button class="primary" data-vcaisse="' + esc(d) + '">Saisir / modifier la caisse</button></div>' + kpiCards(k);
      var ps = Object.keys(det);
      out += '<h3>Détail vendu</h3>' + (ps.length ? ps.map(function (p) { return '<div class="row line"><span>' + esc(p) + '</span><b>' + det[p] + ' paq.</b></div>'; }).join('') : '<p class="muted small">Rien.</p>');
      return out;
    }
    if (v.mode === 'mois') {
      var m = v.month || t.slice(0, 7), last = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(), from = m + '-01', to = m + '-' + (last < 10 ? '0' : '') + last;
      var km = F.sumDays(snap.days, from, to) || {}, mr = mensuelRows().filter(function (r) { return String(r[col(snap.mensuel, /^début$/i)]).slice(0, 7) === m; })[0];
      var extra = mr ? [['Achats reçus', F.money(mval(mr, /^achats/i))], ['TVA sur achats', F.money(mval(mr, /^tva/i)), 'incluse dans les achats']] : [];
      out += '<div class="datebar"><button data-mnav="-1">‹</button><input type="month" id="vMonth" value="' + esc(m) + '"><button data-mnav="1">›</button></div>' +
        '<h2>' + esc(monthLabel(m)) + ' <span class="muted small">' + (km.jours || 0) + ' jours saisis</span></h2>' + kpiCards(km, extra);
      var rows = [];
      for (var dd = to < t ? to : t; dd >= from; dd = F.addDays(dd, -1)) {
        var x = F.sumDays(snap.days, dd, dd) || {};
        rows.push('<tr data-vday="' + dd + '"><td>' + esc(dayLabel(dd)) + '</td>' + (x.jours ? '<td>' + esc(F.money(x.ca)) + '</td><td>' + esc(F.money(x.detail)) + '</td><td>' + esc(F.money(x.net)) + '</td>'
          : '<td>—</td><td colspan="2"><span class="chip muted">non saisie</span></td>') + '</tr>');
      }
      return out + '<h3>Par jour</h3>' + (rows.length ? '<div class="tbl"><table><tr><th>Jour</th><th>CA</th><th>Détail</th><th>Bénéfice</th></tr>' + rows.join('') + '</table></div>' : '<p class="muted small">Aucun jour saisi.</p>');
    }
    var mrs = mensuelRows(), years = [];
    mrs.forEach(function (r) { var y = String(r[col(snap.mensuel, /^début$/i)]).slice(0, 4); if (years.indexOf(y) < 0 && mval(r, /^jours saisis/i) > 0) years.push(y); });
    if (years.indexOf(t.slice(0, 4)) < 0) years.push(t.slice(0, 4));
    years.sort();
    var yr = v.year || t.slice(0, 4), iB = col(snap.mensuel, /^début$/i), ym = mrs.filter(function (r) { return String(r[iB]).slice(0, 4) === yr && (mval(r, /^jours saisis/i) > 0 || String(r[iB]).slice(0, 7) === t.slice(0, 7)); });
    if (yr === t.slice(0, 4) && !ym.some(function (r) { return String(r[iB]).slice(0, 7) === t.slice(0, 7); })) ym.push(monthRowFromDays(t.slice(0, 7)));
    var sum = function (re) { return ym.reduce(function (a, r) { return a + mval(r, re); }, 0); };
    var ky = { ca: sum(/^ca/i), net: sum(/^bénéfice net/i), detail: sum(/^recette détail/i), primes: sum(/^primes/i), depenses: sum(/^dépenses/i) };
    out += '<div class="seg">' + years.map(function (y) { return '<button data-vyear="' + y + '" class="' + (y === yr ? 'on' : '') + '">' + y + '</button>'; }).join('') + '</div>' +
      '<h2>Année ' + esc(yr) + ' <span class="muted small">' + sum(/^jours saisis/i) + ' jours saisis</span></h2>' +
      kpiCards(ky, [['Achats reçus', F.money(sum(/^achats/i))], ['TVA sur achats', F.money(sum(/^tva/i)), 'incluse dans les achats']]);
    return out + '<h3>Par mois</h3>' + (ym.length ? '<div class="tbl"><table><tr><th>Mois</th><th>CA</th><th>Bénéfice</th><th>Achats</th><th>TVA</th><th>IR est.</th></tr>' + ym.map(function (r) {
      var b = String(r[col(snap.mensuel, /^début$/i)]).slice(0, 7);
      return '<tr data-vmonth="' + b + '"><td>' + esc(monthLabel(b)) + '</td><td>' + esc(F.money(mval(r, /^ca/i))) + '</td><td>' + esc(F.money(mval(r, /^bénéfice net/i))) + '</td><td>' + esc(F.money(mval(r, /^achats/i))) + '</td><td>' + esc(F.money(mval(r, /^tva/i))) + '</td><td>' + esc(F.money(mval(r, /^ir/i))) + '</td></tr>';
    }).join('') + '</table></div>' : '<p class="muted small">Aucun mois saisi.</p>');
  }

  /* ── Argent: suppliers, orders filtered by period + supplier, months ── */
  function arPeriod() {
    var a = state.ar, t = today();
    if (a.per === 'custom' && a.from && a.to) return a.from <= a.to ? [a.from, a.to] : [a.to, a.from];
    if (a.per === 'm1') return [t.slice(0, 8) + '01', t];
    if (a.per === 'annee') return [t.slice(0, 4) + '-01-01', t];
    if (a.per === 'tout') return ['0000-00-00', '9999-99-99'];
    return [F.addDays(t, -90), t];
  }
  function argent() {
    if (!snap) return '<p class="muted">Pas encore de données.</p>';
    var a = state.ar, rc = (snap.fournisseurs || {}).recap || {}, me = snap.mensuel || {}, p = arPeriod(), t = today();
    var iF = col(rc, /^fournisseur/i), iA = col(rc, /^chèques à venir/i), iR = col(rc, /^reste/i), iE = col(rc, /^prochaine/i);
    var sups = list('fournisseurs').filter(function (s) { return !a.sup || s === a.sup; });
    var inSup = function (f) { return !a.sup || f === a.sup; };
    var achats = function (from, to, f) { return (snap.commandes || []).filter(function (o) { var d = o.reception || o.date; return o.statut === 'Reçue' && d >= from && d <= to && (f ? o.fournisseur === f : inSup(o.fournisseur)); }).reduce(function (s, o) { return s + num(o.retenu); }, 0); };
    var primes = function (from, to, f) { return (snap.primesRows || []).filter(function (r) { return r.day >= from && r.day <= to && (f ? r.fournisseur === f : inSup(r.fournisseur)); }).reduce(function (s, r) { return s + num(r.montant); }, 0); };
    var due = (snap.commandes || []).filter(function (o) { return (o.statut === 'Validée' || o.statut === 'Reçue') && num(o.reste) > 0.5 && inSup(o.fournisseur); });
    var dueSum = due.reduce(function (s, o) { return s + num(o.reste); }, 0), venir = 0, next = '';
    (rc.rows || []).filter(function (r) { return r[iF] && !/^total/i.test(r[iF]) && inSup(r[iF]); }).forEach(function (r) { venir += num(r[iA]); if (isDay(r[iE]) && (!next || r[iE] < next)) next = r[iE]; });
    var ach = achats(p[0], p[1]), pr = primes(p[0], p[1]), ca = (F.sumDays(snap.days, p[0], p[1]) || {}).ca || 0, tva = ach * ((snap.params || {}).tauxTva || 0.2) / (1 + ((snap.params || {}).tauxTva || 0.2));
    var cmp = '';
    if (a.per === 'm1') { var pm = F.period('month', t); cmp = 'mois dernier ' + F.money(achats(pm.pfrom, pm.pto)) + ' (même nb de jours)'; }
    var plabel = p[0] === '0000-00-00' ? 'depuis le début' : a.per === 'm1' ? 'ce mois' : 'période';
    var card = function (l, v, d, cls) { return '<div class="card' + (cls ? ' ' + cls : '') + '"><div class="lbl">' + esc(l) + '</div><div class="num sm">' + numH(F.money(v)) + '</div><div class="d muted">' + esc(d || '') + '</div></div>'; };
    var objOf = function (f) { var o = (snap.objectifs || []).filter(function (x) { return String(x.titre).toUpperCase().indexOf(String(f).toUpperCase()) === 0; })[0]; if (!o) return ''; var iD = col(o, /^début/i), iP = col(o, /% atteint/i), r = (o.rows || []).filter(function (x) { return String(x[iD]).slice(0, 7) === t.slice(0, 7); })[0]; return r ? Math.round(num(r[iP]) * 100) + ' %' : ''; };
    var resteOf = function (f) { var r = (rc.rows || []).filter(function (x) { return x[iF] === f; })[0]; return r ? num(r[iR]) : 0; };
    var sup = '<div class="grid">' + card('À payer maintenant', dueSum, due.length + ' commande(s) sans chèque', dueSum > 0.5 ? 'alert' : '') +
      card('Chèques à venir', venir, next ? 'prochaine échéance ' + Fd(next) : 'aucune échéance') +
      card('Achats reçus — ' + plabel, ach, (ca ? Math.round(ach / ca * 100) + ' % du CA' : '') + (cmp ? ' · ' + cmp : '')) +
      card('Primes — ' + plabel, pr, 'TVA sur achats ' + F.money(tva)) + '</div>' +
      '<h3>Par fournisseur — ' + esc(plabel) + ' <span class="muted small">(DH)</span></h3><div class="tbl"><table><tr><th>Fourn.</th><th>Achats</th><th>Primes</th><th>Obj.</th><th>Reste</th></tr>' +
      sups.map(function (f) { var rs = resteOf(f); return '<tr><td>' + esc(f) + '</td><td>' + esc(F.int(achats(p[0], p[1], f))) + '</td><td>' + esc(F.int(primes(p[0], p[1], f))) + '</td><td>' + esc(objOf(f)) + '</td><td>' + esc(rs < 0 ? 'avance ' + F.int(-rs) : F.int(rs)) + '</td></tr>'; }).join('') + '</table></div>';
    var ords = (snap.commandes || []).filter(function (o) { return o.date >= p[0] && o.date <= p[1] && (!a.sup || o.fournisseur === a.sup) && o.statut !== 'Annulée'; })
      .sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : y.numero - x.numero; });
    var totNet = 0, totChq = 0;
    var rows = ords.map(function (o) {
      var net = o.net !== '' ? num(o.net) : num(o.retenu); totNet += o.statut === 'Brouillon' ? 0 : net; if (o.cheque) totChq += num(o.montantCheque) || net;
      return '<div class="row"><b>' + esc(o.fournisseur) + ' n° ' + esc(o.numero) + '</b> <span class="muted small">' + esc(Fd(o.date)) + (o.reception ? ' · reçue ' + esc(Fd(o.reception)) : '') + '</span> ' + chip(o.statut, o.statut === 'Reçue' ? 'good' : o.statut === 'Brouillon' ? 'muted' : 'warn') + '<br>' +
        '<span class="small">Net ' + esc(F.money(net)) + (o.cheque ? ' · chèque ' + esc(o.cheque) + (num(o.montantCheque) ? ' (' + esc(F.money(num(o.montantCheque))) + ')' : '') : '') + '</span> ' +
        '<span class="small muted">' + esc(statusText(o.statutCheque || o.paiement)) + '</span></div>';
    }).join('');
    var kM = col(me, /^mois$/i), kB = col(me, /^début$/i), kCA = col(me, /^ca/i), kN = col(me, /^bénéfice net/i), kA = col(me, /^achats/i), kCh = col(me, /^chèques/i), kT = col(me, /^tva/i);
    var mon = (me.rows || []).filter(function (r) { var b = String(r[kB]); return /^total/i.test(r[kM]) || (b.slice(0, 10) >= p[0].slice(0, 8) + '01' && b <= p[1]); }).map(function (r) {
      return '<tr><td>' + esc(r[kM]) + '</td><td>' + esc(F.money(num(r[kCA]))) + '</td><td>' + esc(F.money(num(r[kN]))) + '</td><td>' + esc(F.money(num(r[kA]))) + '</td><td>' + esc(F.money(num(r[kCh]))) + '</td>' + (kT >= 0 ? '<td>' + esc(F.money(num(r[kT]))) + '</td>' : '') + '</tr>';
    }).join('');
    var pers = [['m1', 'Ce mois'], ['m3', '3 mois'], ['annee', 'Année'], ['tout', 'Tout']];
    return '<div class="seg">' + pers.map(function (x) { return '<button data-aper="' + x[0] + '" class="' + (a.per === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="datebar"><span class="small muted">Du</span><input type="date" id="aFrom" value="' + esc(a.per === 'custom' ? a.from : '') + '"><span class="small muted">au</span><input type="date" id="aTo" value="' + esc(a.per === 'custom' ? a.to : '') + '"></div>' +
      '<div class="chips">' + [''].concat(list('fournisseurs')).map(function (s) { return '<button data-asup="' + esc(s) + '" class="' + (a.sup === s ? 'on' : '') + '">' + esc(s || 'Tous') + '</button>'; }).join('') + '</div>' +
      sup +
      '<h3>Commandes et chèques <span class="pill">' + ords.length + '</span></h3><div class="small muted">' + (p[0] === '0000-00-00' ? 'Toutes les dates' : 'Du ' + esc(Fd(p[0])) + ' au ' + esc(Fd(p[1]))) + ' · plus récentes en haut · net ' + esc(F.money(totNet)) + ' · chèques ' + esc(F.money(totChq)) + '</div>' +
      (rows || '<p class="muted">Aucune commande sur la période.</p>') +
      '<h3>Par mois</h3><div class="tbl"><table><tr><th>Mois</th><th>CA</th><th>Bénéfice net</th><th>Achats reçus</th><th>Chèques réglés</th>' + (kT >= 0 ? '<th>TVA achats</th>' : '') + '</tr>' + mon + '</table></div>';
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

  /* ── Saisir: forms ── */
  function fieldHtml(x) {
    var v = state.vals[x.id] !== undefined ? state.vals[x.id] : (x.type === 'date' ? today() : '');
    var lab = esc(x.label) + (x.opt ? ' <span class="muted small">(option)</span>' : '');
    if (x.type === 'date') return '<div class="lbl">' + lab + '</div>' + dateBar('f_' + x.id, v);
    if (x.type === 'select') {
      var opts = x.opts || list(x.list);
      return '<label>' + lab + '<select id="f_' + x.id + '"' + (x.refresh ? ' data-refresh="1"' : '') + '><option value=""></option>' +
        opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
    }
    if (x.type === 'count') {
      var c = state.vals.count || {}, n = Object.keys(c).filter(function (p) { return c[p].ct !== '' || c[p].vr !== ''; }).length;
      return '<div class="lbl">' + lab + ' · <b>' + n + '</b> rempli(s)</div><input id="cq" class="search" placeholder="Chercher un produit…" value="' + esc(state.q) + '">' +
        '<div class="cnthead"><span></span><span>Cartons</span><span>Vrac</span></div>' +
        list('produits').filter(function (p) { return F.matches(p, state.q) || (c[p] && (c[p].ct !== '' || c[p].vr !== '')); }).map(function (p) {
          var e = c[p] || { ct: '', vr: '' };
          return '<div class="cnt"><span>' + esc(p) + '</span><input data-cnt="' + esc(p) + '" data-k="ct" type="number" inputmode="numeric" min="0" value="' + esc(e.ct) + '">' +
            '<input data-cnt="' + esc(p) + '" data-k="vr" type="number" inputmode="numeric" min="0" value="' + esc(e.vr) + '"></div>';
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
    if (x.type === 'check') return '<label class="chk"><input id="f_' + x.id + '" type="checkbox"' + (v ? ' checked' : '') + '> ' + esc(x.label) + '</label>';
    var dl = x.datalist ? x.datalist() : null;
    return '<label>' + lab + '<input id="f_' + x.id + '" type="' + x.type + '"' + (x.type === 'number' ? ' inputmode="decimal" step="any"' : '') + (dl ? ' list="dl_' + x.id + '" autocomplete="off"' : '') + ' value="' + esc(v) + '"></label>' +
      (dl ? '<datalist id="dl_' + x.id + '">' + dl.map(function (o) { return '<option value="' + esc(o) + '">'; }).join('') + '</datalist>' : '');
  }
  function readForm() {
    if (!state.form) return;
    FORMS[state.form].fields.forEach(function (x) {
      if (x.type === 'lines') {
        var l = {}; document.querySelectorAll('[data-line]').forEach(function (i) { if (i.value) l[i.dataset.line] = i.value; });
        state.vals.lignes = l;
      } else if (x.type === 'count') {
        var c = state.vals.count || {};
        document.querySelectorAll('[data-cnt]').forEach(function (i) { var p = i.dataset.cnt; c[p] = c[p] || { ct: '', vr: '' }; c[p][i.dataset.k] = i.value; });
        state.vals.count = c;
      } else if (x.type === 'check') { if ($('f_' + x.id)) state.vals[x.id] = $('f_' + x.id).checked; }
      else if ($('f_' + x.id)) state.vals[x.id] = $('f_' + x.id).value.trim();
    });
  }
  function formView() {
    var f = FORMS[state.form];
    return '<h2>' + esc(f.title) + '</h2>' + (state.formErr.length ? '<div class="err">' + state.formErr.map(esc).join('<br>') + '</div>' : '') +
      f.fields.map(fieldHtml).join('') +
      '<div class="btns sticky"><button id="fCancel">Annuler</button><button id="fOk" class="primary"' + (state.busy ? ' disabled' : '') + '>' + (state.busy ? 'Envoi…' : 'Enregistrer') + '</button></div>';
  }
  function addView() {
    var pend = outbox();
    return '<h2>Saisir</h2><p class="small muted">Caisse, détail et commandes à valider : page Accueil.</p><div class="tiles">' + Object.keys(FORMS).map(function (a) { return '<button class="tile" data-form="' + a + '">' + icon(FORMS[a].icon) + '<span>' + esc(FORMS[a].title) + '</span></button>'; }).join('') +
      '<button class="tile" data-tab="av">' + icon('sale') + '<span>Autres ventes (eau, boissons, recharges…)</span></button></div>' +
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
  var TABS = [['home', 'Accueil', 'home'], ['ventes', 'Ventes', 'chart'], ['add', 'Saisir', 'entry'], ['money', 'Argent', 'money'], ['stock', 'Stock', 'stock']];
  function render() {
    var pend = outbox().length;
    $('top').innerHTML = '<b>' + esc(APP.name) + (cfg.demo ? ' <span class="chip warn">démo</span>' : '') + (pend ? ' <span class="chip">' + pend + ' en attente</span>' : '') + '</b><span>' +
      (state.loading ? '<span class="muted small">…</span>' : '<button id="rf" aria-label="Actualiser">' + icon('refresh') + '</button>') +
      '<button data-tab="set" aria-label="Réglages">' + icon('settings') + '</button></span>';
    var y = window.scrollY;
    $('main').innerHTML = (state.error ? '<div class="err">' + esc(state.error) + '</div>' : '') +
      (state.form ? formView() : state.tab === 'add' ? addView() : state.tab === 'money' ? argent() : state.tab === 'stock' ? stockView() : state.tab === 'ventes' ? ventes() : state.tab === 'set' ? settings() : state.tab === 'av' ? avView() : home());
    window.scrollTo(0, y);
    $('nav').innerHTML = TABS.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (state.tab === t[0] ? 'on' : '') + '">' + icon(t[2]) + '<span>' + t[1] + '</span></button>'; }).join('');
    bind();
  }
  function findOrder(k) { var p = k.split('|'); return (snap.commandes || []).filter(function (o) { return o.fournisseur === p[0] && String(o.numero) === p[1]; })[0]; }
  function setDate(id, v) {
    if (id === 'hDay') { state.day = v; state.caisseEdit = false; state.caisseAdd = false; }
    else if (id === 'vDay') state.v.day = v;
    else if (id === 'oEdDate') { readEd(); state.vals.oEdDate = v; }
    else if (id === 'oDate') { state.vals.oDate = v; if ($('oFact')) state.vals.oFact = $('oFact').value; }
    else if (id.indexOf('f_') === 0) { readForm(); state.vals[id.slice(2)] = v; }
    else if (id === 'tDate') { readTir(); state.tir.vals.date = v; }
    else if (id === 'avDate') { readAv(); state.av.vals.date = v; }
    render();
  }
  function readEd() { if (!state.vals.ed) return; document.querySelectorAll('[data-ed]').forEach(function (i) { state.vals.ed[i.dataset.ed] = i.value === '' ? 0 : +i.value; }); }
  function bind() {
    var on = function (sel, fn) { document.querySelectorAll(sel).forEach(function (b) { b.onclick = function () { fn(b); }; }); };
    on('[data-tab]', function (b) { state.tab = b.dataset.tab; state.form = ''; state.open = ''; state.arm = ''; state.q = ''; window.scrollTo(0, 0); render(); });
    on('[data-form]', function (b) { state.form = b.dataset.form; state.formErr = []; state.vals = {}; state.q = ''; window.scrollTo(0, 0); render(); });
    on('[data-drop]', function (b) { setOutbox(outbox().filter(function (x) { return x.opId !== b.dataset.drop; })); render(); });
    on('[data-dset]', function (b) { setDate(b.dataset.dset, b.dataset.v); });
    document.querySelectorAll('.datebar input[type=date]').forEach(function (i) { if (i.id !== 'aFrom' && i.id !== 'aTo') i.onchange = function () { if (i.value) setDate(i.id, i.value); }; });
    if ($('rf')) $('rf').onclick = function () { refresh(true); };
    // Accueil: caisse
    if ($('qCaisseEdit')) $('qCaisseEdit').onclick = function () { state.caisseEdit = true; state.caisseAdd = false; render(); $('qCaisse').focus(); $('qCaisse').select(); };
    if ($('qCaissePlus')) $('qCaissePlus').onclick = function () { state.caisseAdd = true; state.caisseEdit = false; state.vals.add = ''; render(); $('qAdd').focus(); };
    if ($('qCaisseBack')) $('qCaisseBack').onclick = function () { state.caisseAdd = false; state.caisseEdit = false; state.vals.add = ''; render(); };
    var addSum = function () { var v = dayValue('ca', theDay()), a = num(state.vals.add); $('qAddSum').innerHTML = esc(F.money(v)) + ' + ' + esc(F.money(a)) + ' = <b>' + esc(F.money(v + a)) + '</b>'; };
    if ($('qAdd')) { $('qAdd').oninput = function () { state.vals.add = $('qAdd').value; addSum(); }; $('qAdd').onkeydown = function (e) { if (e.key === 'Enter') $('qAddOk').click(); }; }
    on('[data-cadd]', function (b) { state.vals.add = String(num(state.vals.add) + +b.dataset.cadd); $('qAdd').value = state.vals.add; addSum(); });
    if ($('qAddOk')) $('qAddOk').onclick = function () {
      var a = num(state.vals.add), v = dayValue('ca', theDay());
      if (!(a > 0)) { toast('Montant reçu invalide'); return; }
      state.caisseAdd = false; state.vals.add = '';
      submit('caisse', { date: theDay(), montant: String(Math.round((v + a) * 100) / 100), replace: true }, 'Caisse ' + Fd(theDay()) + ' : ' + v + ' + ' + a + ' = ' + (v + a) + ' DH');
    };
    if ($('qCaisseOk')) $('qCaisseOk').onclick = function () {
      var v = $('qCaisse').value.trim();
      if (v === '' || isNaN(+v) || +v < 0) { toast('Montant invalide'); return; }
      state.caisseEdit = false; state.caisseAdd = false; submit('caisse', { date: theDay(), montant: v, replace: true });
    };
    if ($('qCaisse')) $('qCaisse').onkeydown = function (e) { if (e.key === 'Enter') $('qCaisseOk').click(); };
    // Accueil: détail steppers
    on('[data-step]', function (b) { var p = b.dataset.step; state.det.v[p] = Math.max(0, state.det.v[p] + +b.dataset.d); render(); });
    if ($('qDetCancel')) $('qDetCancel').onclick = function () { state.det = null; render(); };
    if ($('qDetOk')) $('qDetOk').onclick = function () {
      var day = state.det.day, saved = (snap.detailDays || {})[day] || {};
      var lignes = Object.keys(state.det.v).filter(function (p) { return state.det.v[p] !== num(saved[p]); }).map(function (p) { return { produit: p, paquets: state.det.v[p] }; });
      state.det = null; submit('detail', { date: day, lignes: lignes, replace: true });
    };
    // Accueil: à valider
    on('[data-oact]', function (b) {
      var k = b.dataset.oact, act = b.dataset.act, o = findOrder(k);
      if (!o) return;
      if (act === 'valider' || act === 'encaisse') {
        if (state.arm !== k + '#' + act) { state.arm = k + '#' + act; render(); return; }
        state.arm = '';
        submit('cde', act === 'valider' ? { fournisseur: o.fournisseur, numero: o.numero, statut: 'Validée' } : { fournisseur: o.fournisseur, numero: o.numero, statutCheque: 'Encaissé' });
        return;
      }
      state.arm = ''; state.vals = {}; state.inv = false;
      state.open = state.open === k + '#' + act ? '' : k + '#' + act; render();
    });
    on('[data-oclose]', function () { state.open = ''; state.vals = {}; state.arm = ''; render(); });
    document.querySelectorAll('[data-ed]').forEach(function (i) { i.oninput = function () { readEd(); var o = findOrder(state.open.split('#')[0]); if (o && $('oEdTot')) $('oEdTot').textContent = F.money(edTotal(o)); }; });
    on('[data-oedit]', function (b) {
      readEd();
      var o = findOrder(b.dataset.oedit), ed = state.vals.ed || {}, old = o.lignes || {}, f = { fournisseur: o.fournisseur, numero: o.numero };
      f.lignes = Object.keys(ed).filter(function (p) { return num(ed[p]) !== num(old[p]); }).map(function (p) { return { produit: p, cartouches: num(ed[p]) }; });
      if (state.vals.oEdDate && state.vals.oEdDate !== o.date) f.date = state.vals.oEdDate;
      if (!f.lignes.length && !f.date) { toast('Rien à changer'); return; }
      if (!Object.keys(ed).some(function (p) { return num(ed[p]) > 0; })) { toast('Aucun produit : utilisez « Annuler la commande »'); return; }
      state.open = ''; state.vals = {}; submit('cdeEdit', f);
    });
    on('[data-ostat]', function (b) {
      var k = b.dataset.ostat, o = findOrder(k), v = b.dataset.v;
      if (v === 'Annulée' && state.arm !== k + '#annuler') { state.arm = k + '#annuler'; render(); return; }
      state.arm = ''; state.open = ''; state.vals = {}; submit('cde', { fournisseur: o.fournisseur, numero: o.numero, statut: v });
    });
    on('[data-oraison]', function (b) { var o = findOrder(b.dataset.oraison); state.open = ''; submit('cde', { fournisseur: o.fournisseur, numero: o.numero, raison: b.dataset.v }); });
    on('[data-osave]', function (b) {
      var o = findOrder(b.dataset.osave), f = { fournisseur: o.fournisseur, numero: o.numero, replace: true };
      if (b.dataset.act === 'recue') {
        f.statut = 'Reçue'; f.reception = $('oDate').value || today();
        var fa = $('oFact').value.trim();
        if (fa !== '') { if (!(+fa > 0)) { toast('Montant facturé invalide'); return; } if (Math.abs(+fa - o.calcule) > 0.5) f.facture = fa; }
        if ($('oRaison').value) f.raison = $('oRaison').value;
      } else {
        var n = $('oChq').value.trim(), mt = $('oMt').value.trim();
        if (!n) { toast('N° chèque manquant'); return; }
        f.cheque = n; f.payePar = $('oCpt').value; f.statutCheque = 'À venir'; if (mt) f.montantCheque = mt;
        save(LS.compte, f.payePar);
      }
      state.open = ''; submit('cde', f);
    });
    // V11: invoice view toggle
    on('[data-inv]', function (b) { readEd(); state.inv = b.dataset.inv === '1'; render(); });
    // V11: tiroir
    if ($('tCount')) $('tCount').onclick = function () { state.tir = { mode: 'count', vals: {} }; render(); $('tTot').focus(); };
    if ($('tOut')) $('tOut').onclick = function () { state.tir = { mode: 'out', vals: { type: 'Retrait pour le perso' } }; render(); };
    on('[data-tback]', function () { state.tir = { mode: '', vals: {} }; render(); });
    on('[data-ttype]', function (b) { readTir(); state.tir.vals.type = b.dataset.ttype; render(); });
    ['tTot', 'tB', 'tP'].forEach(function (id) { if ($(id)) $(id).oninput = function () {
      readTir(); var v = state.tir.vals, C = snap.caisse || {}, tot = v.tot ? num(v.tot) : num(v.b) + num(v.p);
      if ($('tLive') && C.last && (v.date || today()) === today()) $('tLive').innerHTML = 'Compté ' + esc(F.money(tot)) + ' · attendu ' + esc(F.money(C.attenduNow)) + ' · écart <b>' + esc(signed(Math.round((tot - C.attenduNow) * 100) / 100)) + '</b>';
    }; });
    if ($('tSave')) $('tSave').onclick = function () {
      readTir();
      var T = state.tir, v = T.vals, f = { date: v.date || today() }, saved = JSON.parse(JSON.stringify(T));
      if (T.mode === 'count') {
        if (!(v.tot || v.b || v.p)) { toast('Total compté manquant'); return; }
        f.type = 'Comptage';
        if (v.b) f.billets = v.b;
        if (v.p) f.pieces = v.p;
        f.montant = v.tot ? v.tot : String(num(v.b) + num(v.p));
        if (!(num(f.montant) >= 0)) { toast('Total invalide'); return; }
      } else {
        f.type = v.type; f.montant = v.mt; if (v.obs) f.observation = v.obs;
        if (!f.type) { toast('Choisir le mouvement'); return; }
        if (!(num(v.mt) > 0)) { toast('Montant invalide'); return; }
      }
      state.tir = { mode: '', vals: {} };
      submit('caisseMvt', f).then(function (ok) { if (!ok) { state.tir = saved; render(); } });
    };
    // V11: autres ventes
    on('[data-avf]', function (b) { state.av.form = b.dataset.avf; state.av.vals = {}; render(); });
    on('[data-avnav]', function (b) { var m = state.av.month || today().slice(0, 7), d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + +b.dataset.avnav, 1); state.av.month = d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); render(); });
    if ($('avMonth')) $('avMonth').onchange = function () { if ($('avMonth').value) { state.av.month = $('avMonth').value; render(); } };
    if ($('avProd')) $('avProd').onchange = function () { readAv(); var V = state.av.vals; delete V.pv; delete V.f; render(); };
    on('[data-avpay]', function (b) { readAv(); state.av.vals.pay = b.dataset.avpay; render(); });
    ['avQ', 'avMt', 'avPv'].forEach(function (id) { if ($(id)) $(id).oninput = function () { readAv(); var p = avProd(state.av.vals.produit); if (p && $('avInfo')) $('avInfo').innerHTML = avInfo(p); }; });
    if ($('avSave')) $('avSave').onclick = function () {
      readAv();
      var V = state.av.vals, p = avProd(V.produit), kind = state.av.form, f, saved = { form: kind, vals: JSON.parse(JSON.stringify(V)) };
      if (!p) { toast('Choisir un produit'); return; }
      if (kind === 'achat') {
        var n = avNums(p);
        if (!(n.q > 0)) { toast('Quantité invalide'); return; }
        if (!V.pay) { toast('Choisir le paiement'); return; }
        if (!(n.pv > 0)) { toast('Prix vente invalide'); return; }
        f = { type: 'Achat', date: V.date || today(), produit: p.produit, quantite: n.q, prixAchat: Math.round(n.pa * 10000) / 10000, prixVente: n.pv, fournisseur: V.f !== undefined ? V.f : p.fournisseur, paiement: V.pay };
        if (V.obs) f.observation = V.obs;
      } else {
        if (!(num(V.npv) > 0) && !(num(V.npa) > 0)) { toast('Nouveau prix manquant'); return; }
        f = { type: 'Prix', date: V.date || today(), produit: p.produit };
        if (num(V.npv) > 0) f.prixVente = num(V.npv);
        if (num(V.npa) > 0) f.prixAchat = num(V.npa);
        p.pv = f.prixVente || p.pv; p.pa = f.prixAchat || p.pa;
      }
      state.av.form = ''; state.av.vals = {};
      submit('autre', f).then(function (ok) { if (!ok) { state.av.form = saved.form; state.av.vals = saved.vals; render(); } });
    };
    // Ventes
    on('[data-vmode]', function (b) { state.v.mode = b.dataset.vmode; render(); });
    on('[data-vyear]', function (b) { state.v.year = b.dataset.vyear; render(); });
    on('[data-vmonth]', function (b) { state.v.mode = 'mois'; state.v.month = b.dataset.vmonth; window.scrollTo(0, 0); render(); });
    on('[data-vcaisse]', function (b) { state.day = b.dataset.vcaisse; state.tab = 'home'; state.caisseEdit = true; state.caisseAdd = false; window.scrollTo(0, 0); render(); });
    on('[data-vday]', function (b) { state.v.mode = 'jour'; state.v.day = b.dataset.vday; window.scrollTo(0, 0); render(); });
    on('[data-mnav]', function (b) { var m = state.v.month || today().slice(0, 7), d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + +b.dataset.mnav, 1); state.v.month = d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); render(); });
    if ($('vMonth')) $('vMonth').onchange = function () { if ($('vMonth').value) { state.v.month = $('vMonth').value; render(); } };
    // Argent
    on('[data-aper]', function (b) { state.ar.per = b.dataset.aper; render(); });
    on('[data-asup]', function (b) { state.ar.sup = b.dataset.asup; render(); });
    var pick = function () { var a = $('aFrom').value, z = $('aTo').value; if (a && z) { state.ar = { per: 'custom', from: a, to: z, sup: state.ar.sup }; render(); } };
    if ($('aFrom')) { $('aFrom').onchange = pick; $('aTo').onchange = pick; }
    // Stock search / comptage search
    if ($('q')) $('q').oninput = function () { state.q = $('q').value; var pos = $('q').selectionStart; render(); $('q').focus(); $('q').setSelectionRange(pos, pos); };
    if ($('cq')) $('cq').oninput = function () { readForm(); state.q = $('cq').value; var pos = $('cq').selectionStart; render(); $('cq').focus(); $('cq').setSelectionRange(pos, pos); };
    document.querySelectorAll('[data-cnt]').forEach(function (i) { i.onchange = function () { readForm(); }; });
    document.querySelectorAll('[data-refresh]').forEach(function (s) { s.onchange = function () { readForm(); render(); }; });
    if ($('fCancel')) $('fCancel').onclick = function () { state.form = ''; state.vals = {}; state.q = ''; render(); };
    if ($('fOk')) $('fOk').onclick = function () {
      readForm();
      var f = FORMS[state.form], form = {}, miss = [];
      f.fields.forEach(function (x) {
        if (x.type === 'lines') {
          form.lignes = Object.keys(state.vals.lignes || {}).map(function (p) { return { produit: p, cartouches: state.vals.lignes[p] }; });
          if (!form.lignes.length) miss.push('au moins un produit');
        } else if (x.type === 'count') {
          var c = state.vals.count || {};
          form.lignes = Object.keys(c).filter(function (p) { return c[p].ct !== '' || c[p].vr !== ''; }).map(function (p) { var o = { produit: p }; if (c[p].ct !== '') o.cartons = c[p].ct; if (c[p].vr !== '') o.vrac = c[p].vr; return o; });
          if (!form.lignes.length) miss.push('au moins un produit compté');
        } else if (x.type === 'date') { form[x.id] = state.vals[x.id] || ($('f_' + x.id) && $('f_' + x.id).value) || today(); }
        else if (x.type === 'check') { form[x.id] = !!state.vals[x.id]; }
        else { form[x.id] = state.vals[x.id] || ''; if (!x.opt && !form[x.id]) miss.push(x.label); }
      });
      if (miss.length) { state.formErr = ['À remplir : ' + miss.join(', ')]; render(); return; }
      state.formErr = []; state.q = ''; submit(state.form, form);
    };
    if ($('sSave')) $('sSave').onclick = function () {
      cfg.url = $('sUrl').value.trim(); cfg.key = $('sKey').value.trim(); cfg.demo = $('sDemo').checked; save(LS.cfg, cfg);
      snap = null; localStorage.removeItem(LS.snap); toast('Enregistré'); state.tab = 'home'; refresh(true);
    };
  }
  window.addEventListener('online', flush);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('offline cache off: ' + e.message); });
  window.__tabacTest = { state: state, render: render, setSnap: function (x) { snap = x; } };
  render(); refresh(false); flush();
})();
