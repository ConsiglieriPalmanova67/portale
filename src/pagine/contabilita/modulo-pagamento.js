// Il modulo di un pagamento dell'archivio (scheda «Pagamenti»): dati, fornitura e chi paga. Solo HTML e lettura dei campi:
// i controlli stanno in dati/pagamenti.js, il salvataggio in contabilita/pagamenti.js.
import { esc } from '../../ui/html.js';
import { nomeFornitore, elencoFornitori } from '../../dati/fornitori.js';
import { perCodice } from '../../dati/modello.js';
import { dividi } from '../../dati/ripartizione.js';
import { centesimi, numero } from '../../estrazione/numeri.js';
import { soldi } from './comuni.js';

const fmtPercento = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
export const percentuale = (valore) => `${fmtPercento.format(valore)}%`;

const conVirgola = (n) => String(n).replace('.', ',');
const PARTE_VUOTA = { destinazione: '', peso: '' };

export const campiVuoti = (anno) => ({
  anno: String(anno), fornitore_id: '', fornitura: '', descrizione: '', importo: '', numero_fattura: '', data_fattura: '', data_pagamento: '',
  note: '', confermato: true, quote: [{ ...PARTE_VUOTA }],
});

// Una voce di vociPagamenti → i campi del modulo. Con una riga sola la parte resta vuota: paga tutto lei.
export const campiDi = (v) => ({
  anno: String(v.anno), fornitore_id: v.ditta?.id ?? '', fornitura: v.fornitura ?? '', descrizione: v.descrizione,
  importo: conVirgola((v.centesimi / 100).toFixed(2)), numero_fattura: v.numero_fattura ?? '', data_fattura: v.data_fattura ?? '',
  data_pagamento: v.data_pagamento ?? '', note: v.note ?? '', confermato: !v.da_confermare,
  quote: v.quote.length
    ? v.quote.map((q) => ({ destinazione: q.tabella_id ? `t:${q.tabella_id}` : `u:${q.unita_id}`, peso: v.quote.length > 1 ? conVirgola(Number(q.peso)) : '' }))
    : [{ ...PARTE_VUOTA }],
});

function parte({ destinazione, peso }, dati) {
  const scelta = (valore, nome) => `<option value="${esc(valore)}" ${valore === destinazione ? 'selected' : ''}>${esc(nome)}</option>`;
  const tabelle = [...dati.tabelle_millesimali].sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));
  return `<div class="parte">
      <select data-parte="destinazione" aria-label="Colonna di millesimi o unità che paga"><option value="">Scegli chi paga…</option>
        <optgroup label="Colonne di millesimi">${tabelle.map((t) => scelta(`t:${t.id}`, t.nome)).join('')}</optgroup>
        <optgroup label="Una sola unità">${[...dati.unita].sort(perCodice).map((u) => scelta(`u:${u.id}`, `Unità ${u.codice}`)).join('')}</optgroup></select>
      <input data-parte="peso" class="corto" inputmode="decimal" aria-label="Parte: percentuale o importo" placeholder="parte" value="${esc(peso)}">
      <output class="nota"></output>
      <button type="button" class="secondario" data-azione="togli-parte">Togli</button>
    </div>`;
}

const testo = (nome, etichetta, campi, attributi = '') => `<label>${etichetta} <input name="${nome}" value="${esc(campi[nome])}" ${attributi}></label>`;

// `origine`: la frase che dice da dove viene il pagamento; vuota se è stato aggiunto a mano.
export function moduloPagamento(campi, { id, dati, forniture, origine = '' }) {
  const nuovo = id === 'nuovo';
  return `<form id="pag-modulo" class="modulo" data-id="${esc(id)}" novalidate>
      <h3 class="largo">${nuovo ? 'Nuovo pagamento' : 'Modifica il pagamento'}</h3>
      <label class="largo">Descrizione <input name="descrizione" value="${esc(campi.descrizione)}"></label>
      <label>Fornitore <select name="fornitore_id"><option value="">Nessun fornitore</option>${elencoFornitori(dati.fornitori).map(({ fornitore: f }) =>
        `<option value="${esc(f.id)}" ${f.id === campi.fornitore_id ? 'selected' : ''}>${esc(nomeFornitore(f))}</option>`).join('')}</select></label>
      ${testo('fornitura', 'Fornitura', campi, 'list="pag-forniture" autocomplete="off" placeholder="Per esempio: Acqua"')}
      <datalist id="pag-forniture">${forniture.map((f) => `<option value="${esc(f)}"></option>`).join('')}</datalist>
      ${testo('importo', 'Importo (€)', campi, 'inputmode="decimal" placeholder="1.234,56"')}
      ${testo('anno', 'Anno di competenza', campi, 'inputmode="numeric" maxlength="4"')}
      ${testo('data_pagamento', 'Pagato il', campi, 'type="date"')}
      ${testo('numero_fattura', 'Fattura n.', campi)}
      ${testo('data_fattura', 'Data della fattura', campi, 'type="date"')}
      <fieldset class="largo chi-paga"><legend>Chi paga</legend>
        ${campi.quote.map((q) => parte(q, dati)).join('')}
        <p><button type="button" class="secondario" data-azione="aggiungi-parte">Aggiungi un'altra colonna o unità</button></p>
        <p class="nota">Con una riga sola paga tutto quella colonna, in proporzione ai suoi millesimi. Con più righe scrivi la parte di ognuna:
          percentuali (73, 11, 8, 8) oppure importi.</p>
      </fieldset>
      <label class="largo">Note <textarea name="note" rows="2">${esc(campi.note)}</textarea></label>
      <label class="scelta largo"><input type="checkbox" name="confermato" ${campi.confermato ? 'checked' : ''}> Controllato: il pagamento è confermato</label>
      ${origine ? `<p class="nota largo">${esc(origine)}</p>` : ''}
      <p class="errore largo" role="alert"></p>
      <div class="azioni largo"><button type="submit">Salva</button> <button type="button" class="secondario" data-azione="annulla">Annulla</button>
        ${nuovo ? '' : '<button type="button" class="secondario pericolo" data-azione="elimina">Elimina</button>'}</div>
    </form>`;
}

const leggiParti = (form) => [...form.querySelectorAll('.parte')].map((riga) => ({
  destinazione: riga.querySelector('[data-parte="destinazione"]').value, peso: riga.querySelector('[data-parte="peso"]').value,
}));

export function leggiModulo(form) {
  const campi = Object.fromEntries(['descrizione', 'fornitore_id', 'fornitura', 'importo', 'anno', 'data_pagamento', 'numero_fattura', 'data_fattura', 'note']
    .map((nome) => [nome, form.elements[nome].value]));
  return { ...campi, confermato: form.elements.confermato.checked, quote: leggiParti(form) };
}

export function aggiungiParte(form, dati) {
  [...form.querySelectorAll('.parte')].at(-1).insertAdjacentHTML('afterend', parte(PARTE_VUOTA, dati));
}

export function togliParte(form, bottone, dati) {
  bottone.closest('.parte').remove();
  if (!form.querySelector('.parte')) form.querySelector('.chi-paga legend').insertAdjacentHTML('afterend', parte(PARTE_VUOTA, dati));
}

// Accanto a ogni riga di «Chi paga»: la sua percentuale e quanto fa in euro.
export function mostraParti(form) {
  const righe = [...form.querySelectorAll('.parte')];
  const parti = leggiParti(form);
  const scelte = parti.map((p, i) => ({ i, peso: parti.length === 1 ? 1 : numero(p.peso) ?? 0, scelta: Boolean(p.destinazione) })).filter((p) => p.scelta && p.peso > 0);
  const totale = scelte.reduce((s, p) => s + p.peso, 0);
  const importo = centesimi(form.elements.importo.value);
  const quote = importo === null || !scelte.length ? null : dividi(importo, scelte.map((p) => [p.i, p.peso]));
  righe.forEach((riga, i) => {
    const sua = scelte.find((p) => p.i === i);
    riga.querySelector('output').innerHTML = sua ? `${percentuale((sua.peso / totale) * 100)}${quote ? ` · ${soldi(quote.get(i))}` : ''}` : '';
  });
}
