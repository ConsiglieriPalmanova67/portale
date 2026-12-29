// Proiezione della spesa di un anno in corso, fornitura per fornitura, dai pagamenti già registrati e dagli anni prima.
// Funzioni pure, senza rete né DOM; importi in centesimi interi. Riceve le voci di vociPagamenti (pagamenti.js).
//
// Costi con fattura: quello che è registrato fino a una data, più la media di quello che negli anni prima è arrivato dopo
// la stessa data. Così ogni costo segue la sua stagione: le bollette del gas d'inverno, le rate che mancano, i lavori
// che di solito si fanno in autunno. Se dopo quella data è già registrato di più, vale il registrato.
// Media dell'anno intero (o il registrato, quando la supera) per quello che di solito non è ancora registrato: i costi
// senza fattura (stipendi, tasse, banca, assicurazione) e le forniture regolari di cui quest'anno manca ogni fattura,
// cioè quelle che in tutti gli anni di confronto ne avevano già una entro la stessa data.
import { nomeGruppo } from './pagamenti.js';

const dataDi = (v) => v.data_fattura ?? v.data_pagamento ?? null;
const piuGrande = (a, b) => (Math.abs(a) > Math.abs(b) ? a : b);

// Fino a quando sono registrati i pagamenti dell'anno: la data dell'ultima fattura caricata dall'elenco dell'amministratore;
// un pagamento aggiunto a mano non la sposta, perché da solo non dice che anche gli altri sono stati registrati.
export function registratiFinoAl(voci, anno) {
  const date = (scelte) => scelte.map(dataDi).filter((d) => d && d <= `${anno}-12-31`).sort();
  const dellAnno = voci.filter((v) => v.anno === anno);
  return date(dellAnno.filter((v) => v.fattura_id)).at(-1) ?? date(dellAnno).at(-1) ?? null;
}

// → { forniture: Map nome → centesimi, totale }; `prima` = gli anni di confronto, `finoAl` = data ISO (null: niente registrato)
export function proiezione(voci, { anno, prima, finoAl }) {
  const serie = new Map();
  for (const v of voci) {
    if (v.anno !== anno && !prima.includes(v.anno)) continue;
    const nome = nomeGruppo(v, 'fornitura');
    const conFattura = Boolean(v.numero_fattura);
    const chiave = `${conFattura}\u0000${nome}`;
    if (!serie.has(chiave)) serie.set(chiave, { nome, conFattura, registrato: { entro: 0, dopo: 0, voci: 0 }, passato: { entro: 0, dopo: 0 }, anniEntro: new Set() });
    const s = serie.get(chiave);
    // la stessa data negli altri anni; una voce senza date si conta alla fine dell'anno
    const limite = finoAl ? `${v.anno + Number(finoAl.slice(0, 4)) - anno}${finoAl.slice(4)}` : '';
    const parte = finoAl && dataDi(v) && dataDi(v) <= limite ? 'entro' : 'dopo';
    if (v.anno === anno) {
      s.registrato[parte] += v.centesimi;
      s.registrato.voci += 1;
    } else {
      s.passato[parte] += v.centesimi;
      if (parte === 'entro') s.anniEntro.add(v.anno);
    }
  }
  const forniture = new Map();
  for (const { nome, conFattura, registrato, passato, anniEntro } of serie.values()) {
    const media = (importo) => Math.round(importo / prima.length);
    const mancaTutto = !registrato.voci && prima.every((a) => anniEntro.has(a));
    const stima = conFattura && !mancaTutto
      ? registrato.entro + piuGrande(registrato.dopo, media(passato.dopo))
      : piuGrande(registrato.entro + registrato.dopo, media(passato.entro + passato.dopo));
    forniture.set(nome, (forniture.get(nome) ?? 0) + stima);
  }
  return { forniture, totale: [...forniture.values()].reduce((s, v) => s + v, 0) };
}
