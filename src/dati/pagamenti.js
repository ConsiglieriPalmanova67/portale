// Archivio dei pagamenti (migrazione 028): ogni spesa con il suo anno di competenza, il fornitore, la fornitura e chi la
// paga (una o più colonne di millesimi, oppure una singola unità). Funzioni pure, senza rete né DOM; importi in centesimi
// interi. Qui positivo = spesa e negativo = rimborso, al contrario delle «spese» del rendiconto.
import { normalizza } from '../ui/html.js';
import { inCentesimi } from './contabilita.js';
import { nomeFornitore } from './fornitori.js';
import { quotePerPagamento, SENZA_FORNITURA } from './ripartizione.js';
import { numero } from '../estrazione/numeri.js';

export const SENZA_FORNITORE = 'Senza fornitore';
export const MOSTRA = {
  tutti: 'Tutti i pagamenti', da_confermare: 'Da confermare', senza_colonna: 'Senza chi paga', senza_data: 'Senza data di pagamento',
};

const somma = (valori) => valori.reduce((s, v) => s + v, 0);

// Gli anni degli esercizi più quelli che hanno solo pagamenti (vedi eserciziPerAnno in contabilita.js).
export function conAnniArchivio(anni, pagamenti) {
  const noti = new Set(anni.map((a) => a.anno));
  const nuovi = [...new Set(pagamenti.map((p) => p.anno))].filter((a) => !noti.has(a));
  return [...anni, ...nuovi.map((anno) => ({ anno, consuntivo: null, preventivo: null }))].sort((a, b) => a.anno - b.anno);
}

// Una voce unita a un'altra («la stessa ditta di») vale come la voce principale.
export function cercaDitta(fornitori) {
  const perId = new Map(fornitori.map((f) => [f.id, f]));
  return (id) => {
    const f = perId.get(id);
    return perId.get(f?.principale_id) ?? f ?? null;
  };
}

// "6 - Spese generali Condominio B" → "Spese generali Condominio B"
export const nomeColonna = (tabella) => String(tabella?.nome ?? '').replace(/^\d+\s*-\s*/, '');

// Chi paga, in chiaro: → [{ nome, percento }], dalla parte più grande.
export function descriviQuote(quote, tabellaPerId, unitaPerId) {
  const totale = somma(quote.map((q) => Number(q.peso)));
  return quote.map((q) => ({
    nome: q.tabella_id ? nomeColonna(tabellaPerId.get(q.tabella_id)) || 'colonna eliminata' : `Unità ${unitaPerId.get(q.unita_id)?.codice ?? 'eliminata'}`,
    percento: (Number(q.peso) / totale) * 100,
  })).sort((a, b) => b.percento - a.percento || a.nome.localeCompare(b.nome, 'it'));
}

// I pagamenti con quello che serve a mostrarli: importo in centesimi, ditta, quote e la loro descrizione.
export function vociPagamenti(dati) {
  const ditta = cercaDitta(dati.fornitori);
  const quote = quotePerPagamento(dati.quote_pagamento);
  const tabelle = new Map(dati.tabelle_millesimali.map((t) => [t.id, t]));
  const unita = new Map(dati.unita.map((u) => [u.id, u]));
  return dati.pagamenti.map((p) => {
    const sua = ditta(p.fornitore_id);
    const sue = quote.get(p.id) ?? [];
    return { ...p, centesimi: inCentesimi(p.importo), ditta: sua, nomeDitta: sua ? nomeFornitore(sua) : '', quote: sue, parti: descriviQuote(sue, tabelle, unita) };
  });
}

export function filtraPagamenti(voci, { testo = '', mostra = 'tutti' } = {}) {
  const cercato = normalizza(testo.trim());
  return voci.filter((v) => {
    if (mostra === 'da_confermare' && !v.da_confermare) return false;
    if (mostra === 'senza_colonna' && v.quote.length) return false;
    if (mostra === 'senza_data' && v.data_pagamento) return false;
    if (!cercato) return true;
    return normalizza([v.descrizione, v.nomeDitta, v.fornitura, v.numero_fattura, v.protocollo, v.note, ...v.parti.map((p) => p.nome)].join(' ')).includes(cercato);
  });
}

// Gli ultimi anni dell'archivio prima di quello scelto, dal più vecchio: se un anno non è ancora caricato si va più indietro.
export const anniPrima = (voci, anno, quanti = 2) =>
  [...new Set(voci.map((v) => v.anno))].filter((a) => a < anno).sort((a, b) => b - a).slice(0, quanti).reverse();

export const nomeGruppo = (voce, per) => (per === 'fornitore' ? voce.nomeDitta || SENZA_FORNITORE : voce.fornitura || SENZA_FORNITURA);

const perData = (a, b) => String(a.data_pagamento ?? a.data_fattura ?? '9').localeCompare(String(b.data_pagamento ?? b.data_fattura ?? '9'))
  || a.descrizione.localeCompare(b.descrizione, 'it');

// I pagamenti dell'anno raccolti per fornitura o per fornitore, con i totali degli anni `prima` accanto.
// → { gruppi: [{ nome, voci (dell'anno), totale, prima: [centesimi o null] }], totale, prima: [centesimi] }
// Ci sono anche i gruppi che quest'anno non hanno ancora pagamenti; in alto quelli che costano di più.
export function riepilogoPagamenti(voci, { anno, per = 'fornitura', prima = [] }) {
  const gruppi = new Map();
  for (const v of voci) {
    const i = prima.indexOf(v.anno);
    if (v.anno !== anno && i < 0) continue;
    const nome = nomeGruppo(v, per);
    if (!gruppi.has(nome)) gruppi.set(nome, { nome, voci: [], totale: 0, prima: prima.map(() => null) });
    const g = gruppi.get(nome);
    if (i >= 0) g.prima[i] = (g.prima[i] ?? 0) + v.centesimi;
    else {
      g.voci.push(v);
      g.totale += v.centesimi;
    }
  }
  const peso = (g) => Math.max(...(g.voci.length ? [g.totale] : []), ...g.prima.filter((x) => x !== null));
  const elenco = [...gruppi.values()].sort((a, b) => peso(b) - peso(a) || a.nome.localeCompare(b.nome, 'it'));
  for (const g of elenco) g.voci.sort(perData);
  return { gruppi: elenco, totale: somma(elenco.map((g) => g.totale)), prima: prima.map((_, i) => somma(elenco.map((g) => g.prima[i] ?? 0))) };
}

const testoONulla = (valore) => String(valore ?? '').trim() || null;
const dataValida = (iso) => /^20\d{2}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`));

// I campi del modulo → { valori per «pagamenti», quote: [{ tabella_id, unita_id, peso }], errori leggibili }.
// `campi.quote` = [{ destinazione: 't:<tabella>' | 'u:<unità>' | '', peso: testo }]; le righe senza destinazione non contano.
// `pagamento`: la riga che si modifica (null se è nuova): se la ditta scelta è la stessa resta la voce del rendiconto.
export function controllaPagamento(campi, dati, pagamento = null) {
  const errori = [];
  const anno = Number(testoONulla(campi.anno));
  if (!Number.isInteger(anno) || anno < 2000 || anno > 2100) errori.push('L\'anno di competenza ha quattro cifre, per esempio 2026');
  const descrizione = testoONulla(campi.descrizione);
  if (!descrizione) errori.push('Manca la descrizione');
  const importo = numero(campi.importo);
  if (importo === null || Math.abs(importo) >= 1e9) errori.push('Scrivi l\'importo, per esempio 1.234,56 (con il meno davanti se è un rimborso)');
  const date = {};
  for (const [campo, nome] of [['data_fattura', 'La data della fattura'], ['data_pagamento', 'La data di pagamento']]) {
    date[campo] = testoONulla(campi[campo]);
    if (date[campo] && !dataValida(date[campo])) errori.push(`${nome} non è valida`);
  }
  const scelto = testoONulla(campi.fornitore_id);
  if (scelto && !dati.fornitori.some((f) => f.id === scelto)) errori.push('Il fornitore scelto non c\'è più: ricarica la pagina');
  const stessaDitta = pagamento && scelto && cercaDitta(dati.fornitori)(pagamento.fornitore_id)?.id === scelto;

  const righe = (campi.quote ?? []).filter((q) => q.destinazione);
  const esistono = { t: new Set(dati.tabelle_millesimali.map((t) => t.id)), u: new Set(dati.unita.map((u) => u.id)) };
  const quote = righe.map((q) => {
    const [tipo, id] = [q.destinazione.slice(0, 1), q.destinazione.slice(2)];
    if (!esistono[tipo]?.has(id)) errori.push('Una delle colonne scelte non c\'è più: ricarica la pagina');
    // con una riga sola paga tutto lei; il database tiene tre decimali
    const peso = righe.length === 1 ? 1 : Math.round((numero(q.peso) ?? 0) * 1000) / 1000;
    if (!(peso > 0) || peso >= 1e9) errori.push('Con più righe in «Chi paga» scrivi la parte di ognuna: una percentuale o un importo, maggiore di zero');
    return { tabella_id: tipo === 't' ? id : null, unita_id: tipo === 'u' ? id : null, peso };
  });
  if (new Set(righe.map((q) => q.destinazione)).size < righe.length) errori.push('In «Chi paga» la stessa colonna compare due volte');
  if (campi.confermato && !righe.length) errori.push('Per confermarlo scegli prima chi paga');

  return {
    valori: {
      anno, fornitore_id: stessaDitta ? pagamento.fornitore_id : scelto, fornitura: testoONulla(campi.fornitura), descrizione,
      importo: importo === null ? null : (Math.round(importo * 100) / 100).toFixed(2), numero_fattura: testoONulla(campi.numero_fattura),
      ...date, note: testoONulla(campi.note), da_confermare: !campi.confermato,
    },
    quote,
    errori: [...new Set(errori)],
  };
}

// Dalle quote che ci sono a quelle volute: le righe da salvare (con il loro id, se la destinazione c'era già) e gli id da togliere.
export function differenzaQuote(attuali, volute, nuovoId = () => crypto.randomUUID()) {
  const stessa = (a, b) => (a.tabella_id ?? null) === (b.tabella_id ?? null) && (a.unita_id ?? null) === (b.unita_id ?? null);
  const daSalvare = [];
  for (const q of volute) {
    const esistente = attuali.find((a) => stessa(a, q));
    if (!esistente || Number(esistente.peso) !== q.peso) daSalvare.push({ id: esistente?.id ?? nuovoId(), ...q });
  }
  return { daSalvare, daTogliere: attuali.filter((a) => !volute.some((q) => stessa(a, q))).map((a) => a.id) };
}
