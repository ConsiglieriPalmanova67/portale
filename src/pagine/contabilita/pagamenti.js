// Scheda «Pagamenti»: l'archivio delle spese dell'anno per fornitura o per fornitore, accanto ai due anni prima e, per l'anno
// in corso, alla proiezione. Ogni pagamento dice chi lo paga e si corregge qui: la scheda «Per condomino» ne tiene conto.
// I calcoli stanno in dati/pagamenti.js e dati/proiezione.js, il modulo in modulo-pagamento.js.
import { esc, data } from '../../ui/html.js';
import { creaEsecutore } from '../../ui/esegui.js';
import { deposito } from '../../dati/client.js';
import { inCentesimi } from '../../dati/contabilita.js';
import {
  vociPagamenti, filtraPagamenti, riepilogoPagamenti, anniPrima, nomeGruppo, controllaPagamento, differenzaQuote, MOSTRA,
} from '../../dati/pagamenti.js';
import { proiezione, registratiFinoAl } from '../../dati/proiezione.js';
import { conferma } from '../assemblea/comuni.js';
import { soldi } from './comuni.js';
import { moduloPagamento, campiDi, campiVuoti, leggiModulo, aggiungiParte, togliParte, mostraParti, percentuale } from './modulo-pagamento.js';

const PER = { fornitura: 'Fornitura', fornitore: 'Fornitore' };
const SPARITO = 'questo pagamento non c\'è più, forse è stato eliminato da un altro consigliere.';
const quanti = (n) => `${n} ${n === 1 ? 'pagamento' : 'pagamenti'}`;

export function schedaPagamenti(ctx, contenitore) {
  const { stato, memoria } = ctx;
  const { anno, preventivo } = ctx.anno;
  const inCorso = !ctx.anno.consuntivo;
  const annoInCorso = ctx.anni.find((a) => a.anno > anno && !a.consuntivo)?.anno;
  memoria.per ??= 'fornitura';
  memoria.mostra ??= 'tutti';
  memoria.testo ??= '';
  memoria.aperti ??= new Set();
  memoria.finoAl ??= {};
  const chiusi = new Set(); // durante una ricerca i gruppi sono aperti: qui quelli richiusi a mano
  let inModifica = null; // l'id del pagamento con il modulo aperto, oppure 'nuovo'
  let bozza = null; // quello che si sta scrivendo nel modulo: ridisegnando la pagina si rimette
  let idNuovo = null;
  let toccato = null;
  let coda = Promise.resolve();
  const q = (selettore) => contenitore.querySelector(selettore);
  const filtrato = () => Boolean(memoria.testo.trim()) || memoria.mostra !== 'tutti';

  contenitore.innerHTML = `
    <div id="pag-errore" class="avviso grave" role="alert" hidden></div>
    <div class="filtri">
      <span class="nota">Vedi per</span>
      ${Object.entries(PER).map(([id, nome]) => `<button type="button" class="secondario" data-per="${id}" aria-pressed="${id === memoria.per}">${nome}</button>`).join('')}
      <input type="search" id="pag-cerca" placeholder="Cerca: descrizione, ditta, fattura, colonna" aria-label="Cerca nei pagamenti" value="${esc(memoria.testo)}">
      <select id="pag-mostra" aria-label="Quali pagamenti mostrare">${Object.entries(MOSTRA).map(([id, nome]) =>
        `<option value="${id}" ${id === memoria.mostra ? 'selected' : ''}>${nome}</option>`).join('')}</select>
      <button type="button" data-azione="nuovo">Aggiungi un pagamento</button>
    </div>
    <p id="pag-esito" class="avviso fatto" role="status" hidden></p>
    <div id="pag-nuovo"></div>
    <div id="pag-riquadri" class="riquadri"></div>
    <div class="scorri"><table class="tab-conti tab-pagamenti" id="pag-tabella"></table></div>
    <div id="pag-stima"></div>`;

  const origineDi = (v) => {
    if (v.spesa_id) return `Viene dal rendiconto ${v.anno} dell'amministratore: se cambi l'importo o lo elimini, il totale dell'anno non torna più con il rendiconto.`;
    return v.fattura_id ? 'Viene dall\'elenco delle fatture dell\'amministratore.' : '';
  };
  const modulo = (id, voce, voci) => moduloPagamento(bozza, {
    id, dati: stato.dati, origine: voce ? origineDi(voce) : '',
    forniture: [...new Set(voci.map((v) => v.fornitura).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it')),
  });

  const rigaPagamento = (v, voci) => {
    const altro = memoria.per === 'fornitura' ? v.nomeDitta : v.fornitura;
    const fattura = [v.numero_fattura ? `fattura ${v.numero_fattura}` : '', v.data_fattura ? `del ${data(v.data_fattura)}` : ''].filter(Boolean).join(' ');
    return `<tr>
        <td>${v.data_pagamento ? esc(data(v.data_pagamento)) : '<span class="spento">—</span>'}</td>
        <td>${esc(v.descrizione)} ${v.da_confermare ? '<span class="etichetta stato-avviso">da confermare</span>' : ''}
          ${altro || fattura ? `<br><span class="nota">${esc([altro, fattura].filter(Boolean).join(' · '))}</span>` : ''}
          ${v.note ? `<br><span class="nota">${esc(v.note)}</span>` : ''}</td>
        <td>${v.parti.length ? v.parti.map((p) => esc(v.parti.length > 1 ? `${percentuale(p.percento)} ${p.nome}` : p.nome)).join('<br>') : '<span class="etichetta stato-avviso">da scegliere</span>'}</td>
        <td class="num ${v.centesimi < 0 ? 'pos' : ''}">${soldi(v.centesimi)}</td>
        <td class="tasti">${v.da_confermare && v.quote.length ? `<button type="button" class="secondario" data-azione="conferma" data-id="${esc(v.id)}">Conferma</button> ` : ''}
          <button type="button" class="secondario" data-azione="modifica" data-id="${esc(v.id)}">Modifica</button></td>
      </tr>${inModifica === v.id ? `<tr class="riga-modulo"><td colspan="5">${modulo(v.id, v, voci)}</td></tr>` : ''}`;
  };

  const notaStima = ({ stima, prima, finoAl, colonnaStima }) => {
    if (!stima) {
      return annoInCorso && !inCorso
        ? `<p class="nota">La proiezione si calcola per l'anno in corso: <a href="#/contabilita/${annoInCorso}/pagamenti">vai al ${annoInCorso}</a>.</p>` : '';
    }
    const confronto = prima.length > 1 ? `negli anni ${prima.join(' e ')}` : `nel ${prima[0]}`;
    return `<p class="nota">La <strong>proiezione ${anno}</strong> somma quello che è registrato fino al
        <input type="date" id="pag-fino-al" aria-label="Pagamenti registrati fino al" value="${esc(finoAl ?? '')}" min="${anno}-01-01" max="${anno}-12-31"> e quello che ${confronto} è arrivato
        dopo la stessa data (la media): così contano la stagione, le rate e le bollette che mancano. I costi senza fattura (stipendi, tasse, banca, assicurazione)
        e le forniture regolari che non hanno ancora fatture sono stimati sull'anno intero. È una stima: un lavoro straordinario non si può prevedere.
        ${colonnaStima ? '' : 'Si vede fornitura per fornitura: se cambia la ditta, la spesa resta.'}</p>`;
  };

  const disegna = () => {
    if (!contenitore.isConnected) return;
    const form = q('#pag-modulo');
    if (form && form.dataset.id === inModifica) bozza = leggiModulo(form);
    const voci = vociPagamenti(stato.dati);
    const dellAnno = voci.filter((v) => v.anno === anno);
    const cercando = filtrato();
    const anniConfronto = anniPrima(voci, anno);
    // con un filtro si vedono solo i pagamenti trovati: il confronto con gli altri anni non avrebbe senso
    const prima = cercando ? [] : anniConfronto;
    const r = riepilogoPagamenti(cercando ? filtraPagamenti(dellAnno, memoria) : voci, { anno, per: memoria.per, prima });
    const finoAl = memoria.finoAl[anno] ?? registratiFinoAl(voci, anno);
    const stima = inCorso && anniConfronto.length ? proiezione(voci, { anno, prima: anniConfronto, finoAl }) : null;
    const colonnaStima = stima && !cercando && memoria.per === 'fornitura';

    for (const b of contenitore.querySelectorAll('[data-per]')) b.setAttribute('aria-pressed', String(b.dataset.per === memoria.per));
    q('#pag-nuovo').innerHTML = inModifica === 'nuovo' ? modulo('nuovo', null, voci) : '';
    const daConfermare = dellAnno.filter((v) => v.da_confermare).length;
    const senzaColonna = dellAnno.filter((v) => !v.quote.length).length;
    const previsto = preventivo ? Math.abs(stato.dati.spese.filter((s) => s.esercizio_id === preventivo.id).reduce((s, x) => s + inCentesimi(x.importo), 0)) : 0;
    const riquadro = (valore, nota) => `<div class="riquadro"><span class="valore">${valore}</span><span class="nota">${esc(nota)}</span></div>`;
    q('#pag-riquadri').innerHTML = riquadro(soldi(dellAnno.reduce((s, v) => s + v.centesimi, 0)), `${quanti(dellAnno.length)} del ${anno}${inCorso ? ' finora' : ''}`)
      + (stima ? riquadro(soldi(stima.totale), `proiezione ${anno}`) : '') + (stima && previsto ? riquadro(soldi(previsto), `preventivo ${anno} dell'amministratore`) : '')
      + (daConfermare ? riquadro(daConfermare, 'da confermare') : '') + (senzaColonna ? riquadro(senzaColonna, 'senza chi paga') : '');

    const colonne = prima.length + (colonnaStima ? 3 : 2);
    const righe = r.gruppi.map((g) => {
      const aperto = cercando ? !chiusi.has(g.nome) : memoria.aperti.has(`${memoria.per}:${g.nome}`);
      return `<tr class="riga-gruppo"><td><button type="button" class="ordina" data-apri="${esc(g.nome)}" aria-expanded="${aperto}">${aperto ? '▾' : '▸'} ${esc(g.nome)}</button>
            <span class="nota">(${g.voci.length})</span></td>
          ${g.prima.map((x) => `<td class="num">${soldi(x)}</td>`).join('')}<td class="num">${soldi(g.voci.length ? g.totale : null)}</td>
          ${colonnaStima ? `<td class="num stima">${soldi(stima.forniture.get(g.nome) ?? null)}</td>` : ''}</tr>
        ${aperto ? `<tr class="dettaglio"><td colspan="${colonne}">${g.voci.length ? `<div class="scorri"><table>
          <thead><tr><th>Pagato il</th><th>Pagamento</th><th>Chi paga</th><th class="num">Importo</th><th></th></tr></thead>
          <tbody>${g.voci.map((v) => rigaPagamento(v, voci)).join('')}</tbody></table></div>` : `<p class="nota">Nel ${anno} non c'è ancora nessun pagamento.</p>`}</td></tr>` : ''}`;
    }).join('');
    q('#pag-tabella').innerHTML = `
      <thead><tr><th>${PER[memoria.per]}</th>${prima.map((a) => `<th class="num">${a}</th>`).join('')}<th class="num">${anno}${inCorso ? ' finora' : ''}</th>
        ${colonnaStima ? `<th class="num">Proiezione ${anno}</th>` : ''}</tr></thead>
      <tbody>${righe || `<tr><td colspan="${colonne}" class="nota">${cercando ? 'Nessun pagamento corrisponde alla ricerca.' : `Per il ${anno} l'archivio non ha ancora pagamenti.`}</td></tr>`}</tbody>
      ${righe ? `<tfoot><tr><td>Totale${cercando ? ' dei pagamenti trovati' : ''}</td>${r.prima.map((x) => `<td class="num">${soldi(x)}</td>`).join('')}<td class="num">${soldi(r.totale)}</td>
        ${colonnaStima ? `<td class="num stima">${soldi(stima.totale)}</td>` : ''}</tr></tfoot>` : ''}`;
    // mentre si scrive la data il campo resta com'è: ridisegnarlo farebbe perdere il punto in cui si scrive
    if (document.activeElement?.id !== 'pag-fino-al') q('#pag-stima').innerHTML = notaStima({ stima, prima: anniConfronto, finoAl, colonnaStima });
    if (q('#pag-modulo')) mostraParti(q('#pag-modulo'));
  };

  // dopo ogni scrittura si rilegge solo il pagamento toccato: la pagina mostra quello che c'è davvero nel database
  const rileggi = async (id) => {
    const [righe, quote] = await Promise.all([deposito.leggi('pagamenti', { id }), deposito.leggi('quote_pagamento', { pagamento_id: id })]);
    const d = stato.dati;
    d.pagamenti = [...d.pagamenti.filter((p) => p.id !== id), ...righe];
    d.quote_pagamento = [...d.quote_pagamento.filter((x) => x.pagamento_id !== id), ...quote];
  };
  const { esegui } = creaEsecutore(q('#pag-errore'), async () => {
    if (toccato) await rileggi(toccato);
    disegna();
  });
  // le scritture si mettono in fila: premendo «Conferma» su più righe di seguito non se ne perde nessuna
  const scrivi = (id, azione) => {
    coda = coda.then(() => esegui(async () => { toccato = id; await azione(); }));
  };
  const esito = (html) => {
    q('#pag-esito').innerHTML = html;
    q('#pag-esito').hidden = !html;
  };
  const apri = (id, campi) => {
    esito('');
    inModifica = id;
    bozza = campi;
    idNuovo = null;
    disegna();
    q('#pag-modulo')?.scrollIntoView({ block: 'nearest' });
    q('#pag-modulo [name="descrizione"]')?.focus({ preventScroll: true });
  };
  const chiudi = () => { inModifica = null; bozza = null; };

  const salva = (form) => {
    const nuovo = form.dataset.id === 'nuovo';
    const pagamento = nuovo ? null : stato.dati.pagamenti.find((p) => p.id === form.dataset.id) ?? null;
    const { valori, quote, errori } = controllaPagamento(leggiModulo(form), stato.dati, pagamento);
    form.querySelector('.errore').textContent = errori.join(' · ');
    if (errori.length) return;
    // l'id si decide una volta: riprovando dopo un errore si salva la stessa riga, senza doppioni
    if (nuovo) idNuovo ??= crypto.randomUUID();
    const id = nuovo ? idNuovo : form.dataset.id;
    scrivi(id, async () => {
      const salvate = nuovo ? await deposito.salva('pagamenti', [{ id, ...valori }], ['id']) : await deposito.aggiorna('pagamenti', { id }, valori);
      if (!salvate.length) throw new Error(SPARITO);
      const { daSalvare, daTogliere } = differenzaQuote(await deposito.leggi('quote_pagamento', { pagamento_id: id }), quote);
      if (daSalvare.length) await deposito.salva('quote_pagamento', daSalvare.map((x) => ({ ...x, pagamento_id: id })), ['id']);
      for (const x of daTogliere) await deposito.elimina('quote_pagamento', { id: x });
      chiudi();
      // il gruppo in cui è finito resta aperto, anche se è cambiato
      const [voce] = vociPagamenti({ ...stato.dati, pagamenti: [{ id, ...valori }] });
      memoria.aperti.add(`${memoria.per}:${nomeGruppo(voce, memoria.per)}`);
      esito(`Salvato: ${esc(valori.descrizione)}.${valori.anno === anno ? '' : ` È nel ${valori.anno}: <a href="#/contabilita/${valori.anno}/pagamenti">vai a quell'anno</a>.`}`);
    });
  };

  contenitore.onclick = async (evento) => {
    const bottone = evento.target.closest('button');
    if (!bottone) return;
    const { per, azione, id } = bottone.dataset;
    const form = bottone.closest('#pag-modulo');
    if (per) { memoria.per = per; disegna(); }
    if (bottone.dataset.apri !== undefined) {
      const [elenco, chiave] = filtrato() ? [chiusi, bottone.dataset.apri] : [memoria.aperti, `${memoria.per}:${bottone.dataset.apri}`];
      if (elenco.has(chiave)) elenco.delete(chiave); else elenco.add(chiave);
      disegna();
    }
    if (azione === 'nuovo') apri('nuovo', campiVuoti(anno));
    if (azione === 'modifica') apri(id, campiDi(vociPagamenti(stato.dati).find((v) => v.id === id)));
    if (azione === 'annulla') { chiudi(); disegna(); }
    if (azione === 'aggiungi-parte') { aggiungiParte(form, stato.dati); mostraParti(form); }
    if (azione === 'togli-parte') { togliParte(form, bottone, stato.dati); mostraParti(form); }
    if (azione === 'conferma') {
      bottone.disabled = true;
      scrivi(id, async () => {
        if (!(await deposito.aggiorna('pagamenti', { id }, { da_confermare: false })).length) throw new Error(SPARITO);
      });
    }
    if (azione === 'elimina') {
      const p = stato.dati.pagamenti.find((x) => x.id === form.dataset.id);
      if (!p || !(await conferma(`Eliminare il pagamento «${p.descrizione}» di ${soldi(inCentesimi(p.importo))}?\n${origineDi(p)}\nL'operazione non si può annullare.`, 'Elimina il pagamento'))) return;
      scrivi(p.id, async () => {
        await deposito.elimina('pagamenti', { id: p.id });
        chiudi();
        esito(`Eliminato: ${esc(p.descrizione)}.`);
      });
    }
  };
  contenitore.oninput = (evento) => {
    if (evento.target.id === 'pag-cerca') { memoria.testo = evento.target.value; chiusi.clear(); disegna(); }
    const form = evento.target.closest('#pag-modulo');
    if (form) mostraParti(form);
  };
  contenitore.onchange = (evento) => {
    if (evento.target.id === 'pag-mostra') { memoria.mostra = evento.target.value; chiusi.clear(); disegna(); }
    // vuota: si torna alla data ricavata dalle fatture
    if (evento.target.id === 'pag-fino-al' && evento.target.validity.valid) { memoria.finoAl[anno] = evento.target.value || undefined; disegna(); }
  };
  contenitore.onsubmit = (evento) => {
    evento.preventDefault();
    if (evento.target.id === 'pag-modulo') salva(evento.target);
  };
  disegna();
}
