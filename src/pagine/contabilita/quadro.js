// Disegno della scheda «Spese»: la tabella grande, i numeri in cima e la colonna laterale. Solo HTML: i calcoli stanno in
// dati/quadro-spese.js, i gesti e i salvataggi in contabilita/spese.js.
import { esc, data } from '../../ui/html.js';
import { scarto } from '../../dati/quadro-spese.js';
import { soldi, conSegno, percento, coloreSpesa, numero } from './comuni.js';
import { percentuale } from './modulo-pagamento.js';

export const PER = { centro: 'Centro di costo', fornitura: 'Fornitura', fornitore: 'Fornitore' };
const quanti = (n) => `${n} ${n === 1 ? 'pagamento' : 'pagamenti'}`;

const cella = (centesimi, classe = '') => `<td class="num ${classe}">${soldi(centesimi)}</td>`;
const celleScarto = (s, classe = '') => `<td class="num ${classe} ${coloreSpesa(s?.differenza)}">${conSegno(s?.differenza ?? null)}</td>
  <td class="num ${coloreSpesa(s?.differenza)}">${percento(s?.percento ?? null)}</td>`;

// Quali colonne si vedono. Un anno in corso si confronta con la sua proiezione: i pagamenti finora sono una parte dell'anno.
// Il preventivo esiste solo per centro di costo; con un filtro attivo il confronto non avrebbe senso.
export function vistaQuadro({ anno, per, prima, inCorso, conVoci, stima, previsto, cercando }) {
  const conStima = stima && !cercando && per !== 'fornitore';
  const conScarti = conStima || (conVoci && !inCorso && !cercando);
  return {
    anno, per, inCorso, prima: cercando ? [] : prima, conAnno: conVoci || cercando, conStima, conScarti,
    conConfronto: conScarti && prima.length > 0, conPrevisto: previsto && !cercando && per === 'centro',
  };
}

// `sotto`: una riga dentro un centro di costo, per cui il preventivo non c'è
function importi(r, v, sotto = false) {
  const valore = v.conStima ? r.stima : r.totale;
  const previsto = !v.conPrevisto ? '' : sotto ? `<td class="inizio" colspan="${v.conScarti ? 3 : 1}"></td>`
    : cella(r.previsto, 'inizio') + (v.conScarti ? celleScarto(scarto(valore, r.previsto)) : '');
  return r.prima.map((x) => cella(x)).join('') + (v.conAnno ? cella(r.totale, 'dell-anno') : '') + (v.conStima ? cella(r.stima, 'stima') : '')
    + (v.conConfronto ? celleScarto(scarto(valore, r.prima.at(-1)), 'inizio') : '') + previsto;
}

function rigaPagamento(v, { per, chiave, modulo }) {
  const altro = per === 'fornitore' ? v.fornitura : v.nomeDitta;
  const fattura = [v.numero_fattura ? `fattura ${v.numero_fattura}` : '', v.data_fattura ? `del ${data(v.data_fattura)}` : ''].filter(Boolean).join(' ');
  const intero = v.intero ?? v.centesimi;
  const tasto = (azione, nome) => `<button type="button" class="secondario" data-azione="${azione}" data-id="${esc(v.id)}" data-dove="${esc(chiave)}">${nome}</button>`;
  return `<tr>
      <td>${v.data_pagamento ? esc(data(v.data_pagamento)) : '<span class="spento">—</span>'}</td>
      <td>${esc(v.descrizione)} ${v.da_confermare ? '<span class="etichetta stato-avviso">da confermare</span>' : ''}
        ${altro || fattura ? `<br><span class="nota">${esc([altro, fattura].filter(Boolean).join(' · '))}</span>` : ''}
        ${v.note ? `<br><span class="nota">${esc(v.note)}</span>` : ''}</td>
      <td>${v.parti.length ? v.parti.map((p) => esc(v.parti.length > 1 ? `${percentuale(p.percento)} ${p.nome}` : p.nome)).join('<br>') : '<span class="etichetta stato-avviso">da scegliere</span>'}</td>
      <td class="num ${v.centesimi < 0 ? 'pos' : ''}">${soldi(v.centesimi)}${intero === v.centesimi ? '' : `<br><span class="nota">su ${soldi(intero)}</span>`}</td>
      <td class="tasti">${v.dalRendiconto ? '' : `${v.da_confermare && v.quote.length ? tasto('conferma', 'Conferma') : ''} ${tasto('modifica', 'Modifica')}`}</td>
    </tr>${modulo ? `<tr class="riga-modulo"><td colspan="5">${modulo}</td></tr>` : ''}`;
}

const elencoPagamenti = (r, v, moduloQui) => (r.voci.length ? `<div class="scorri"><table>
    <thead><tr><th>Pagato il</th><th>Pagamento</th><th>Chi paga</th><th class="num">Importo</th><th></th></tr></thead>
    <tbody>${r.voci.map((x) => rigaPagamento(x, { per: v.per, chiave: r.chiave, modulo: moduloQui(x, r.chiave) })).join('')}</tbody></table></div>`
  : `<p class="nota">Nel ${v.anno} non c'è nessun pagamento.</p>`);

// `aperto(chiave)` dice se una riga è aperta; `moduloQui(voce, chiave)` dà il modulo di quel pagamento, se è qui che si modifica.
export function tabellaQuadro(q, v, { aperto, moduloQui, vuota }) {
  const anni = v.prima.length + Number(v.conAnno) + Number(v.conStima);
  const delPrevisto = v.conScarti ? 3 : 1;
  const colonne = 1 + anni + (v.conConfronto ? 2 : 0) + (v.conPrevisto ? delPrevisto : 0);
  const riga = (r, sotto = false) => {
    const siApre = r.sotto ? r.sotto.length > 0 : true;
    const apro = siApre && aperto(r.chiave);
    const nome = siApre ? `<button type="button" class="ordina" data-apri="${esc(r.chiave)}" aria-expanded="${apro}"><span class="freccia">${apro ? '▾' : '▸'}</span>${esc(r.nome)}</button>${
      r.voci.length ? ` <span class="nota">(${r.voci.length})</span>` : ''}` : `<span class="freccia"></span>${esc(r.nome)}`;
    const dentro = !apro ? '' : r.sotto ? r.sotto.map((s) => riga(s, true)).join('')
      : `<tr class="dettaglio"><td colspan="${colonne}">${elencoPagamenti(r, v, moduloQui)}</td></tr>`;
    return `<tr class="${sotto ? 'sotto' : ''}"><td class="voce ${sotto ? 'rientro' : ''}">${nome}</td>${importi(r, v, sotto)}</tr>${dentro}`;
  };
  return `<thead>
      <tr><th class="voce" rowspan="2">${PER[v.per]}</th>${anni ? `<th class="gruppo" colspan="${anni}">Speso</th>` : ''}
        ${v.conConfronto ? `<th class="gruppo inizio" colspan="2">${v.conStima ? 'Proiezione' : 'Differenza'} sul ${v.prima.at(-1)}</th>` : ''}
        ${v.conPrevisto ? `<th class="gruppo inizio" colspan="${delPrevisto}">Preventivo ${v.anno}</th>` : ''}</tr>
      <tr>${v.prima.map((a) => `<th class="num">${a}</th>`).join('')}${v.conAnno ? `<th class="num">${v.anno}${v.inCorso ? ' finora' : ''}</th>` : ''}
        ${v.conStima ? '<th class="num">Proiezione</th>' : ''}${v.conConfronto ? '<th class="num inizio">€</th><th class="num">%</th>' : ''}
        ${v.conPrevisto ? `<th class="num inizio">Previsto</th>${v.conScarti ? '<th class="num">Differenza</th><th class="num">%</th>' : ''}` : ''}</tr>
    </thead>
    <tbody>${q.gruppi.map((g) => riga(g)).join('') || `<tr><td colspan="${colonne}" class="nota">${vuota}</td></tr>`}</tbody>
    ${q.gruppi.length ? `<tfoot><tr><td class="voce"><span class="freccia"></span>Totale</td>${importi(q.totale, v)}</tr></tfoot>` : ''}`;
}

// I numeri in cima. `speso` e `previsto` possono mancare (null); `ultimo` = { anno, totale } dell'anno di confronto.
export function numeriSpese({ anno, inCorso, pagamenti, speso, dalRiparto, stima, previsto, ultimo }) {
  const valore = stima ?? (inCorso ? null : speso);
  const confronto = (titolo, base, nota) => {
    const s = scarto(valore, base);
    return numero(titolo, conSegno(s.differenza), `${nota} ${soldi(base)} (${percento(s.percento)})`, coloreSpesa(s.differenza));
  };
  const proiettato = stima === null ? '' : ', con la proiezione';
  return [
    speso === null ? '' : numero(`Speso ${anno}${inCorso ? ' finora' : ''}`, soldi(speso), dalRiparto ? 'dal riparto per unità' : quanti(pagamenti)),
    stima === null ? '' : numero(`Proiezione ${anno}`, soldi(stima), 'stima sull\'anno intero'),
    !previsto ? '' : valore === null ? numero(`Preventivo ${anno}`, soldi(previsto), 'dell\'amministratore') : confronto(`Sul preventivo${proiettato}`, previsto, 'previsti'),
    !ultimo || valore === null ? '' : confronto(`Sul ${ultimo.anno}${proiettato}`, ultimo.totale, `nel ${ultimo.anno}`),
  ].join('');
}

const sezione = (titolo, righe) => (righe.length ? `<section><h2>${titolo}</h2><div class="scorri"><ul class="righe-unita">${righe.map(([nome, valore]) =>
  `<li><span>${nome}</span><span class="num">${valore}</span></li>`).join('')}</ul></div></section>` : '');

// La colonna laterale. `controlli` = [{ mostra, nome, quanti }]; `fornitori` = [{ id, nome, totale, parte }];
// `patrimonio` = { anno, fine, righe: [[voce, centesimi]] }; `saldi` = { anno, fine, debito, credito }.
export function lateraleSpese({ controlli, scartoRendiconto, conVoci, fornitori, patrimonio, saldi }) {
  const daSistemare = controlli.map((c) => [`<button type="button" class="collegamento" data-mostra="${c.mostra}">${esc(c.nome)}</button>`, c.quanti]);
  if (scartoRendiconto) daSistemare.push(['Differenza con il rendiconto', conSegno(scartoRendiconto)]);
  if (!daSistemare.length && conVoci) daSistemare.push(['<span class="pos">Niente da sistemare</span>', '']);
  const al = (x) => (x.fine ? `al ${data(x.fine)}` : x.anno);
  return sezione('Da sistemare', daSistemare)
    + sezione('Primi fornitori', fornitori.map((f) => [f.id ? `<a href="#/fornitori/${encodeURIComponent(f.id)}">${esc(f.nome)}</a>` : esc(f.nome),
      `${soldi(f.totale)} <span class="nota">${percentuale(f.parte)}</span>`]))
    + (patrimonio ? sezione(`<a href="#/contabilita/${patrimonio.anno}/patrimoniale">Cassa e debiti</a> <span class="nota">${al(patrimonio)}</span>`,
      patrimonio.righe.map(([voce, importo]) => [esc(voce), soldi(importo)])) : '')
    + (saldi ? sezione(`Saldi dei condòmini <span class="nota">${al(saldi)}</span>`, [
      [`${saldi.debito.quanti} a debito`, `<span class="neg">${soldi(saldi.debito.totale)}</span>`], [`${saldi.credito.quanti} a credito`, soldi(saldi.credito.totale)],
    ]) : '');
}
