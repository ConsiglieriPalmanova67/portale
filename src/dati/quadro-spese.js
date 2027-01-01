// Quadro delle spese di un anno (scheda «Spese» della Contabilità): i pagamenti raccolti per centro di costo, per fornitura
// o per fornitore, accanto agli anni prima, al preventivo e alla proiezione. Funzioni pure, senza rete né DOM; importi in
// centesimi interi e positivo = spesa, come in pagamenti.js.
import { inCentesimi } from './contabilita.js';
import { vociPagamenti, riepilogoPagamenti, nomeGruppo, nomeColonna } from './pagamenti.js';
import { dividi, unitaCitata } from './ripartizione.js';

// i centri di costo sono le colonne di millesimi («t:<id>»), più questi due che non ne hanno una
export const PERSONALI = 'personali';
export const SENZA_CENTRO = 'senza';
const NOMI = { [PERSONALI]: 'Spese personali', [SENZA_CENTRO]: 'Senza chi paga' };

const somma = (valori) => valori.reduce((s, v) => s + v, 0);
const sommaPer = (righe, chiave) => {
  const somme = new Map();
  for (const r of righe) somme.set(chiave(r), (somme.get(chiave(r)) ?? 0) + r.centesimi);
  return somme;
};
const chiaveTabella = (id) => `t:${id}`;
const chiaveSotto = (centro, fornitura) => `${centro}|${fornitura}`;
const comeTitolo = (testo) => {
  const pulito = String(testo ?? '').trim().toLowerCase();
  return pulito.charAt(0).toUpperCase() + pulito.slice(1);
};

// Le voci dell'archivio (vedi vociPagamenti) più, per gli anni che nell'archivio non hanno niente, quelle del consuntivo:
// un rendiconto appena caricato si vede subito. Queste portano `dalRendiconto` e non si modificano.
export function vociContabili(dati) {
  const archivio = vociPagamenti(dati);
  const conArchivio = new Set(archivio.map((v) => v.anno));
  const annoDi = new Map(dati.esercizi.filter((e) => e.tipo === 'consuntivo' && !conArchivio.has(e.anno)).map((e) => [e.id, e.anno]));
  const conti = new Map(dati.conti.map((c) => [c.id, c]));
  const pagamenti = [];
  const quote = [];
  for (const s of dati.spese) {
    const conto = conti.get(s.conto_id);
    if (!annoDi.has(s.esercizio_id) || !conto) continue;
    const unita = conto.tabella_id ? null : unitaCitata(s.descrizione, dati.unita);
    pagamenti.push({
      ...s, anno: annoDi.get(s.esercizio_id), descrizione: s.descrizione ?? '', fornitura: comeTitolo(conto.sottoconto), importo: 0 - Number(s.importo), note: null, da_confermare: false,
    });
    if (conto.tabella_id || unita) quote.push({ pagamento_id: s.id, tabella_id: conto.tabella_id ?? null, unita_id: unita?.id ?? null, peso: 1 });
  }
  if (!pagamenti.length) return archivio;
  return [...archivio, ...vociPagamenti({ ...dati, pagamenti, quote_pagamento: quote }).map((v) => ({ ...v, dalRendiconto: true }))];
}

// Ogni pagamento diviso tra i suoi centri di costo: → le stesse voci con `centro`, la parte in `centesimi` e l'importo
// di partenza in `intero`. Le quote di più unità singole finiscono insieme nelle spese personali.
export function partiPerCentro(voci, dati) {
  const tabelle = new Set(dati.tabelle_millesimali.map((t) => t.id));
  const unita = new Set(dati.unita.map((u) => u.id));
  const centroDi = (q) => (tabelle.has(q.tabella_id) ? chiaveTabella(q.tabella_id) : unita.has(q.unita_id) ? PERSONALI : SENZA_CENTRO);
  return voci.flatMap((v) => {
    if (!v.quote.length) return [{ ...v, centro: SENZA_CENTRO, intero: v.centesimi }];
    const parti = [...dividi(v.centesimi, v.quote.map((q) => [q, Number(q.peso)]))].map(([q, centesimi]) => ({ centro: centroDi(q), centesimi }));
    return [...sommaPer(parti, (p) => p.centro)].map(([centro, centesimi]) => ({ ...v, centro, centesimi, intero: v.centesimi }));
  });
}

// Il preventivo raccolto per centro di costo, con la colonna del conto a cui è scritto: → Map centro → centesimi
export function previstoPerCentro(dati, preventivoId) {
  const conti = new Map(dati.conti.map((c) => [c.id, c]));
  const tabelle = new Set(dati.tabelle_millesimali.map((t) => t.id));
  return sommaPer(dati.spese.filter((s) => s.esercizio_id === preventivoId).map((s) => {
    const tabella = conti.get(s.conto_id)?.tabella_id;
    return { centro: tabelle.has(tabella) ? chiaveTabella(tabella) : PERSONALI, centesimi: 0 - inCentesimi(s.importo) };
  }), (x) => x.centro);
}

// La proiezione è calcolata fornitura per fornitura: qui si divide tra i centri di costo. Quello che è già registrato resta
// nel suo centro, quello che manca si divide come negli anni di confronto. → Map centro → Map fornitura → centesimi
function stimePerCentro(parti, forniture, anno) {
  const stime = new Map();
  const aggiungi = (centro, fornitura, importo) => {
    if (!stime.has(centro)) stime.set(centro, new Map());
    stime.get(centro).set(fornitura, (stime.get(centro).get(fornitura) ?? 0) + importo);
  };
  const perCentro = (righe) => sommaPer(righe, (p) => p.centro);
  const positivi = (somme) => [...somme].filter(([, importo]) => importo > 0);
  for (const [fornitura, stima] of forniture) {
    const sue = parti.filter((p) => nomeGruppo(p, 'fornitura') === fornitura);
    const registrato = perCentro(sue.filter((p) => p.anno === anno));
    for (const [centro, importo] of registrato) aggiungi(centro, fornitura, importo);
    const resto = stima - somma([...registrato.values()]);
    if (!resto) continue;
    const pesi = [positivi(perCentro(sue.filter((p) => p.anno !== anno))), positivi(registrato), [[SENZA_CENTRO, 1]]].find((p) => p.length);
    for (const [centro, importo] of dividi(resto, pesi)) aggiungi(centro, fornitura, importo);
  }
  return stime;
}

// Il quadro di un anno. `per` = 'centro' | 'fornitura' | 'fornitore'; `prima` = gli anni da mettere accanto; `previsto` = Map
// centro → centesimi (solo per centro di costo); `stima` = il risultato di proiezione() (non per fornitore).
// → { gruppi: [{ chiave, nome, voci (dell'anno), totale, prima, stima, previsto, sotto }], totale: { totale, prima, stima, previsto } }
// Un importo null vuol dire «nessuna voce», diverso da zero. `sotto` = le forniture di un centro, fatte come i gruppi;
// null se il gruppo contiene direttamente i pagamenti. In alto quello che costa di più, in fondo i centri senza colonna.
export function quadroSpese(voci, { dati, anno, per = 'centro', prima = [], previsto = new Map(), stima = null }) {
  const rigaDi = (g, altro) => ({ ...g, totale: g.voci.length ? g.totale : null, previsto: null, sotto: null, ...altro });
  if (per !== 'centro') {
    const r = riepilogoPagamenti(voci, { anno, per, prima });
    const stime = per === 'fornitura' ? stima : null;
    return {
      gruppi: r.gruppi.map((g) => rigaDi(g, { chiave: g.nome, stima: stime?.forniture.get(g.nome) ?? null })),
      totale: { totale: r.totale, prima: r.prima, stima: stime?.totale ?? null, previsto: null },
    };
  }
  const parti = partiPerCentro(voci.filter((v) => v.anno === anno || prima.includes(v.anno)), dati);
  const stime = stima ? stimePerCentro(parti, stima.forniture, anno) : new Map();
  const nomi = new Map(dati.tabelle_millesimali.map((t) => [chiaveTabella(t.id), nomeColonna(t)]));
  const gruppi = [...new Set([...parti.map((p) => p.centro), ...previsto.keys(), ...stime.keys()])].map((chiave) => {
    const sue = parti.filter((p) => p.centro === chiave);
    const r = riepilogoPagamenti(sue, { anno, per: 'fornitura', prima });
    const sueStime = stime.get(chiave);
    const oNulla = (suoAnno, importo) => (sue.some((p) => p.anno === suoAnno) ? importo : null);
    return {
      chiave, nome: nomi.get(chiave) ?? NOMI[chiave], voci: sue.filter((p) => p.anno === anno),
      totale: oNulla(anno, r.totale), prima: prima.map((a, i) => oNulla(a, r.prima[i])),
      stima: sueStime ? somma([...sueStime.values()]) : null, previsto: previsto.get(chiave) ?? null,
      sotto: r.gruppi.map((g) => rigaDi(g, { chiave: chiaveSotto(chiave, g.nome), stima: sueStime?.get(g.nome) ?? null })),
    };
  });
  const inFondo = (g) => [PERSONALI, SENZA_CENTRO].indexOf(g.chiave);
  const peso = (g) => Math.max(...[g.totale, g.stima, g.previsto, ...g.prima].filter((x) => x !== null));
  gruppi.sort((a, b) => inFondo(a) - inFondo(b) || peso(b) - peso(a) || a.nome.localeCompare(b.nome, 'it', { numeric: true }));
  return {
    gruppi,
    totale: {
      totale: somma(gruppi.map((g) => g.totale ?? 0)), prima: prima.map((_, i) => somma(gruppi.map((g) => g.prima[i] ?? 0))),
      stima: stima?.totale ?? null, previsto: previsto.size ? somma([...previsto.values()]) : null,
    },
  };
}

// Le chiavi dei gruppi in cui sta un pagamento, dal più grande: servono a lasciarli aperti dopo averlo salvato.
export function chiaviDi(voce, per, dati) {
  if (per !== 'centro') return [nomeGruppo(voce, per)];
  const [{ centro }] = partiPerCentro([voce], dati);
  return [centro, chiaveSotto(centro, nomeGruppo(voce, 'fornitura'))];
}

// Quanto `valore` si scosta da `base`: → { differenza, percento } oppure null se mancano tutti e due. Un importo che manca
// da una parte sola vale zero; la percentuale c'è solo se c'è una base.
export function scarto(valore, base) {
  if ((valore ?? null) === null && (base ?? null) === null) return null;
  const differenza = (valore ?? 0) - (base ?? 0);
  return { differenza, percento: base ? Math.round((differenza / Math.abs(base)) * 1000) / 10 + 0 : null };
}

// Il totale di un consuntivo di cui si conosce solo il riparto per unità; null se non c'è nemmeno quello.
export function spesoDalRiparto(posizioni, esercizioId) {
  const sue = posizioni.filter((p) => p.esercizio_id === esercizioId);
  return sue.length ? 0 - somma(sue.map((p) => inCentesimi(p.totale_gestione ?? 0))) : null;
}

// I saldi di fine esercizio raccolti per persona (chi ha più unità conta una volta): negativo = a debito.
// → { debito: { quanti, totale }, credito: { quanti, totale } }, null se l'esercizio non li ha
export function saldiCondomini(posizioni, esercizioId) {
  const sue = posizioni.filter((p) => p.esercizio_id === esercizioId && (p.saldo_finale ?? null) !== null)
    .map((p) => ({ chi: p.soggetto_id ?? `unità ${p.unita_id}`, centesimi: inCentesimi(p.saldo_finale) }));
  if (!sue.length) return null;
  const saldi = [...sommaPer(sue, (p) => p.chi).values()];
  const lato = (valori) => ({ quanti: valori.length, totale: somma(valori) });
  return { debito: lato(saldi.filter((s) => s < 0)), credito: lato(saldi.filter((s) => s > 0)) };
}
