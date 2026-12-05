// www/demo.json = a FULLY INVENTED snapshot (same shape as the real API snapshot, see ../v9sheet/src/80_api.js).
// Nothing here comes from the shop: fake products, fake suppliers, random amounts (fixed seed so the file is stable).
// This repo is public: never feed real data into this file.
// Usage: node tools/demo.js
'use strict';
const fs = require('fs'), path = require('path');

let seed = 20261201;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + rnd() * (b - a);
const r2 = (v) => Math.round(v * 100) / 100;
const key = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

const TODAY = new Date(2026, 10, 30), FROM = new Date(2025, 10, 30), FIRST_DAY = new Date(2026, 9, 1);
const SUP = ['Fournisseur A', 'Fournisseur B', 'Fournisseur C', 'Autre'];
const PRODUITS = [
  ['Atlas Rouge', 'Fournisseur A', 'Oui', 22, 24], ['Atlas Bleu', 'Fournisseur A', 'Oui', 22, 24], ['Atlas Gold', 'Fournisseur A', 'Non', 25, 27],
  ['Sahara Classic', 'Fournisseur A', 'Oui', 18, 19.5], ['Sahara Light', 'Fournisseur A', 'Non', 18, 19.5], ['Medina 20', 'Fournisseur B', 'Oui', 15, 16.5],
  ['Medina Menthe', 'Fournisseur B', 'Non', 15.5, 17], ['Oasis Filtre', 'Fournisseur B', 'Oui', 12, 13], ['Oasis Long', 'Fournisseur B', 'Non', 13, 14],
  ['Rif Original', 'Fournisseur C', 'Non', 20, 22], ['Rif Slim', 'Fournisseur C', 'Non', 21, 23], ['Papier à rouler', 'Fournisseur C', 'Oui', 3, 4],
  ['Briquet', 'Autre', 'Non', 2.5, 4]
];

// ---- days: one value per day from FROM to TODAY, filled from FIRST_DAY to the day before TODAY
const m = { ca: [], detail: [], benPaquets: [], benDetail: [], primes: [], depenses: [], net: [], jours: [] };
for (let d = new Date(FROM); d <= TODAY; d.setDate(d.getDate() + 1)) {
  const on = d >= FIRST_DAY && d < TODAY;
  const ca = on ? Math.round(between(3500, 6500) / 10) * 10 : 0, det = on ? Math.round(between(150, 400)) : 0;
  const bp = r2(ca * between(0.045, 0.06)), bd = r2(det * between(0.18, 0.25));
  const pr = on && rnd() < 0.08 ? Math.round(between(200, 900)) : 0, dp = on && rnd() < 0.12 ? Math.round(between(30, 250)) : 0;
  m.ca.push(ca); m.detail.push(det); m.benPaquets.push(bp); m.benDetail.push(bd); m.primes.push(pr); m.depenses.push(dp);
  m.net.push(r2(bp + bd + pr - dp)); m.jours.push(on ? 1 : 0);
}

// ---- stock
const stock = { head: ['Produit', 'Vendu au détail ?', 'Fournisseur', 'Paquets (ou unités) par colis', 'Prix achat colis (auto : feuille Prix achat)', 'Prix achat paquet', 'Prix vente paquet', 'Marge / paquet', 'Marge %', 'STOCK ESTIMÉ (paquets)', 'En cartons', 'Couverture (jours)', 'Statut', 'Valeur stock (achat)', 'Valeur stock (vente)', 'Stock cible manuel (option)', 'Code facture'], rows: [] };
const CODES = ['ATR', 'ATR', 'ATG', 'SAH', 'SAH', 'MED', 'MEDM', 'OAS', 'OAS', 'RIF', 'RIF', 'PAP', ''];   // invented invoice codes
const STATUTS = ['🟢 OK', '🟢 OK', '🟢 OK', '🟠 Bas', '🔴 Critique', '⚪ À compter'];
PRODUITS.forEach(([p, f, det, pa, pv], i) => {
  const st = STATUTS[i % STATUTS.length], q = st[0] === '🔴' ? 20 : st[0] === '🟠' ? 60 : Math.round(between(100, 600) / 10) * 10;
  const cov = st[0] === '⚪' ? '' : Math.round(st[0] === '🔴' ? between(1, 3) : st[0] === '🟠' ? between(4, 7) : between(10, 30));
  stock.rows.push([p, det, f, 10, pa * 10, pa, pv, r2(pv - pa), (pv - pa) / pv, q, Math.floor(q / 10) + ' ct' + (q % 10 ? ' + ' + (q % 10) : ''), cov, st, r2(q * pa), r2(q * pv), '', CODES[i]]);
});

// ---- orders + cheques (last 6 weeks), recap per supplier
const cheques = { head: ['Date commande', 'Fournisseur', 'N° commande', 'Net à payer (commande)', 'N° chèque', 'Montant payé', 'Compte / Mode', 'Statut chèque', 'Paiement', 'Reste à payer'], rows: [] };
const tot = {};
SUP.slice(0, 3).forEach((f, si) => {
  tot[f] = { cmd: 0, valid: 0, enc: 0, venir: 0, next: '' };
  for (let n = 1; n <= 4; n++) {
    const d = new Date(2026, 9, 10 + n * 9 + si * 2), net = r2(between(4000, 14000));
    const last = n === 4 && si < 2, paid = last ? 0 : net, status = last ? 'À venir' : 'Encaissé';
    if (d >= TODAY) continue;
    cheques.rows.push([key(d), f, n, net, '••••', last ? net : paid, si === 2 ? 'Espèces' : 'Banque 1', status, last ? '⏳ Chèque à venir' : '✔ Payée', 0]);
    tot[f].cmd += net; tot[f].valid += net;
    if (last) { tot[f].venir += net; const e = new Date(d); e.setDate(e.getDate() + 15); tot[f].next = key(e); } else tot[f].enc += net;
  }
});
cheques.rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
const recap = { head: ['Fournisseur', 'Commandé net (validé + reçu)', 'Chèques valables', 'Déjà encaissés', 'Chèques à venir', 'Rejetés / annulés', 'Reste à payer', 'Prochaine échéance de paiement'], rows: [] };
SUP.forEach((f) => {
  const t = tot[f] || { cmd: 0, valid: 0, enc: 0, venir: 0, next: '' };
  const reste = f === 'Fournisseur C' ? 1250 : 0;   // one supplier still to pay, to show the card
  recap.rows.push([f, r2(t.cmd + reste), r2(t.valid), r2(t.enc), r2(t.venir), 0, reste, t.next]);
});

// ---- months
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const mensuel = { head: ['Mois', 'Début', 'Jours saisis', 'CA (Montant)', 'Recette détail', 'Bénéfice paquets', 'Bénéfice détail', 'Primes / Promos', 'Dépenses', 'Bénéfice net', 'Marge nette %', 'CA moyen / jour', 'Bénéfice moyen / jour', 'Achats reçus (fournisseurs)', 'Chèques réglés (encaissés / espèces)', 'Écart (Achats − Chèques)', 'Explication', 'Écart cumulé', 'TVA sur achats (incluse, TTC × 20/120)', 'IR estimé (CA × taux Paramètres)'], rows: [] };
const sumRange = (a, b) => { const s = {}; Object.keys(m).forEach((k) => { s[k] = 0; }); m.ca.forEach((_, i) => { const d = new Date(FROM); d.setDate(d.getDate() + i); if (d >= a && d < b) Object.keys(m).forEach((k) => { s[k] += m[k][i]; }); }); return s; };
const line = (label, start, s, achats, regles) => [label, start, s.jours, s.ca, s.detail, r2(s.benPaquets), r2(s.benDetail), s.primes, s.depenses, r2(s.net), s.ca ? s.net / s.ca : 0, r2(s.ca / (s.jours || 1)), r2(s.net / (s.jours || 1)), achats, regles, r2(achats - regles), '', '', r2(achats / 6), r2(s.ca * 0.0025)];
const all = sumRange(FIRST_DAY, TODAY);
[[9, new Date(2026, 9, 1), new Date(2026, 10, 1)], [10, new Date(2026, 10, 1), TODAY]].forEach(([mi, a, b]) => {
  const s = sumRange(a, b), ach = r2(s.ca * 0.93);
  mensuel.rows.push(line(MOIS[mi] + ' 2026', key(a), s, ach, ach));
});
mensuel.rows.push(line('TOTAL', '', all, r2(all.ca * 0.93), r2(all.ca * 0.93)));

// ---- objectives (one in DH, one in cartouches)
const objHead = (u) => ['Mois', 'Début', 'Objectif (' + u + ')', 'Sem. 1', 'Sem. 2', 'Sem. 3', 'Sem. 4', 'Sem. 5', 'Ajustement (hors commandes)', 'Réalisé', 'Reste à faire', '% atteint', 'Statut'];
const nov = sumRange(new Date(2026, 10, 1), TODAY);
const oA = 60000, rA = r2(nov.ca * 0.45), oB = 120, rB = 84;
const objectifs = [
  { titre: 'Fournisseur A — objectif mensuel en DH', head: objHead('DH'), rows: [['Novembre 2026', '2026-11-01', oA, 0, 0, 0, 0, 0, 0, rA, Math.max(0, r2(oA - rA)), rA / oA, rA >= oA ? '✔ Atteint' : '⏳ En cours']] },
  { titre: 'Fournisseur B — objectif mensuel en cartouches', head: objHead('cartouches'), rows: [['Novembre 2026', '2026-11-01', oB, 0, 0, 0, 0, 0, 0, rB, oB - rB, rB / oB, '⏳ En cours']] }
];

// ---- orders as the app reads them from the Cde tabs (one per order column), détail per day
const commandes = [];
SUP.slice(0, 3).forEach((f, si) => {
  for (let n = 1; n <= 5; n++) {
    const d = new Date(2026, 9, 10 + n * 8 + si * 2); if (d >= TODAY) continue;
    const calc = r2(between(4000, 14000)), st = n === 5 ? (si === 0 ? 'Brouillon' : 'Validée') : 'Reçue';
    const gap = n === 3 && si === 0 ? 347 : 0, fact = gap ? calc - gap : '', net = st === 'Brouillon' ? '' : r2(calc - gap);
    const chq = n <= 3 ? String(1000 + si * 10 + n) : n === 4 && si < 2 ? String(2000 + si) : '';
    const sc = !chq ? '' : n === 4 ? 'À venir' : 'Encaissé';
    const recv = st === 'Reçue' ? key(new Date(d.getTime() + 2 * 864e5)) : '';
    commandes.push({ fournisseur: f, numero: n, date: key(d), statut: st, reception: recv, facture: fact, calcule: calc, retenu: fact || calc, net,
      cheque: chq, montantCheque: '', payePar: chq ? 'Banque 1' : '', statutCheque: sc, reste: chq || st === 'Brouillon' ? 0 : net, paiement: chq ? (sc === 'Encaissé' ? '✔ Payée' : '⏳ Chèque à venir') : '',
      lignes: Object.fromEntries(PRODUITS.filter((pp) => pp[1] === f).slice(0, 3).map((pp, j) => [pp[0], 5 + j * 3])),
      alerte: (st === 'Reçue' ? '✔ Reçue' : st === 'Validée' ? '⏳ En attente' : '✎ En cours') + (gap ? ' · ⚠ Écart 347,00 DH : raison ?' : ''), raison: '' });
  }
});
const cdePrix = Object.fromEntries(SUP.map((f) => [f, Object.fromEntries(PRODUITS.filter((pp) => pp[1] === f).map((pp) => [pp[0], pp[3] * 10]))]));
commandes.forEach((o) => { o.calcule = r2(Object.keys(o.lignes).reduce((a, p) => a + o.lignes[p] * cdePrix[o.fournisseur][p], 0)); if (!o.facture) { o.retenu = o.calcule; if (o.net !== '') o.net = o.calcule; } });
const primesRows = [];
m.primes.forEach((v, i) => { if (!v) return; const d = new Date(FROM); d.setDate(d.getDate() + i); primesRows.push({ day: key(d), fournisseur: SUP[i % 3], montant: v, src: 'saisie' }); });
const detailDays = {};
m.detail.forEach((v, i) => { if (!v) return; const d = new Date(FROM); d.setDate(d.getDate() + i); const o = {};
  PRODUITS.filter((p) => p[2] === 'Oui').forEach((p) => { const q = Math.floor(between(0, 4)); if (q) o[p[0]] = q; }); detailDays[key(d)] = o; });

// ---- V11: autres ventes (invented products), tiroir counts, invoice code order
const AV = [['Eau 1,5L', 'Eau', 'Grossiste X', 3.5, 5], ['Eau 0,5L', 'Eau', 'Grossiste X', 1.5, 3], ['Soda 1L', 'Boissons', 'Grossiste Y', 7, 8], ['Soda canette', 'Boissons', 'Grossiste Y', 4.5, 5],
  ['Chewing-gum', 'Biscuits / chewing-gum', 'Grossiste Z', 0.8, 1], ['Biscuit', 'Biscuits / chewing-gum', 'Grossiste Z', 1.25, 1.5], ['Recharge opérateur 1', 'Recharges', '', 0.93, 1], ['Recharge opérateur 2', 'Recharges', '', 0.935, 1]];
const mvts = [];
[[3, 0, 120, 'Tiroir'], [5, 2, 48, 'Perso'], [9, 4, 200, 'Tiroir'], [12, 6, 1000, 'Banque'], [18, 1, 60, 'Tiroir'], [22, 3, 72, 'Perso'], [26, 7, 500, 'Banque']].forEach(([d, i, q, pay], n) => {
  const p = AV[i];
  mvts.push({ row: 5 + n, date: key(new Date(2026, 10, d)), type: 'Achat', produit: p[0], quantite: q, prixAchat: p[3], prixVente: p[4], fournisseur: p[2], paiement: pay, observation: '', montant: r2(q * p[3]), benefice: r2(q * (p[4] - p[3])) });
});
const avMois = ['2026-11', '2026-12'].map((mo) => { const l = mvts.filter((x) => x.date.slice(0, 7) === mo); return { mois: mo, achats: r2(l.reduce((a, x) => a + x.montant, 0)), tiroir: r2(l.filter((x) => x.paiement === 'Tiroir').reduce((a, x) => a + x.montant, 0)), benefice: r2(l.reduce((a, x) => a + x.benefice, 0)), n: l.length }; });
const autres = { produits: AV.map((p) => ({ produit: p[0], categorie: p[1], fournisseur: p[2], pa: p[3], pv: p[4] })), mois: avMois, mvts };
const caRange = (a, b) => m.ca.reduce((s, v, i) => { const d = new Date(FROM); d.setDate(d.getDate() + i); const k = key(d); return k > a && k <= b ? s + v : s; }, 0);
const c1 = { row: 5, date: '2026-11-20', type: 'Comptage', montant: 2500, billets: 2300, pieces: 200, observation: '', qui: 'Démo', attendu: '', ecart: '' };
const out1 = { row: 6, date: '2026-11-22', type: 'Retrait pour le perso', montant: 8000, billets: '', pieces: '', observation: '', qui: 'Démo', attendu: '', ecart: '' };
const out2 = { row: 7, date: '2026-11-25', type: 'Vers banque', montant: 15000, billets: '', pieces: '', observation: '', qui: 'Démo', attendu: '', ecart: '' };
const att2 = r2(2500 + caRange('2026-11-20', '2026-11-27') - 23000), c2 = { row: 8, date: '2026-11-27', type: 'Comptage', montant: r2(att2 - 40), billets: '', pieces: '', observation: '', qui: 'Démo', attendu: att2, ecart: -40 };
const sinceCa = caRange('2026-11-27', key(TODAY));
const caisse = { rows: [c1, out1, out2, c2], last: c2, depuis: { caisse: sinceCa, sorties: 0 }, attenduNow: r2(c2.montant + sinceCa) };

const snap = {
  at: TODAY.toISOString(), today: key(TODAY), newest: key(new Date(2026, 10, 29)),
  days: { from: key(FROM), to: key(TODAY), n: m.ca.length, m },
  stock, fournisseurs: { cheques, recap }, mensuel, objectifs, commandes, detailDays, cdePrix, primesRows, autres, caisse,
  codeOrder: ['ATR', 'ATG', 'SAH', 'MED', 'MEDM', 'OAS', 'RIF', 'PAP'],
  params: { tauxTva: 0.2, tauxIr: 0.0025 }, raisons: ['Prime', 'Erreur de prix', 'Hausse de prix', 'Erreur fournisseur', 'Frais', 'Autre'],
  lists: {
    fournisseurs: SUP, comptes: ['Espèces', 'Banque 1', 'Banque 2'],
    detail: PRODUITS.filter((p) => p[2] === 'Oui').map((p) => p[0]),
    naturesPrimes: ["Prime d'objectif", 'Promotion', 'Remise fin de mois', 'Ristourne', 'Marchandise gratuite', 'Autre'],
    modesPrime: ['Déduite (facture brute)', 'Déduite (facture déjà nette)', 'Reçue séparément', 'Marchandise gratuite'],
    naturesDepenses: ['Électricité', 'Eau', 'Wifi / Internet', 'Taxe professionnelle', 'Comptable', 'Impôt IR', 'Frais bancaires', 'Remise client', 'Loyer', 'Salaires', 'Transport', 'Entretien', 'Emballage', 'Autre'],
    mvtsCaisse: ['Comptage', 'Retrait pour le perso', 'Vers banque', 'Dépense payée du tiroir', 'Achat payé du tiroir', 'Ajout au tiroir'], paiementsAV: ['Tiroir', 'Perso', 'Banque', 'Chèque'],
    produits: PRODUITS.map((p) => p[0])
  },
  health: { level: 'ok', items: [{ level: 'ok', text: 'Démo — données inventées' }] }
};
fs.writeFileSync(path.join(__dirname, '..', 'www', 'demo.json'), JSON.stringify(snap));
console.log('OK demo.json (' + Math.round(JSON.stringify(snap).length / 1024) + ' KB, invented data), today ' + snap.today);
