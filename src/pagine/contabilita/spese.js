// Scheda «Spese»: un quadro solo per l'anno, con i pagamenti per centro di costo, per fornitura o per fornitore accanto agli
// anni prima, alla proiezione (per l'anno in corso) e al preventivo. Ogni pagamento si apre e si corregge qui: la scheda «Per
// condomino» ne tiene conto. I calcoli stanno in dati/quadro-spese.js e dati/proiezione.js, il disegno in quadro.js.
import { esc } from '../../ui/html.js';
import { creaEsecutore } from '../../ui/esegui.js';
import { deposito } from '../../dati/client.js';
import { inCentesimi, situazionePatrimoniale, raggruppaPartite } from '../../dati/contabilita.js';
import { vociPagamenti, filtraPagamenti, riepilogoPagamenti, anniPrima, controllaPagamento, differenzaQuote, MOSTRA, SENZA_FORNITORE } from '../../dati/pagamenti.js';
import { proiezione, registratiFinoAl } from '../../dati/proiezione.js';
import { vociContabili, previstoPerCentro, quadroSpese, chiaviDi, spesoDalRiparto, saldiCondomini } from '../../dati/quadro-spese.js';
import { conferma } from '../assemblea/comuni.js';
import { soldi } from './comuni.js';
import { PER, vistaQuadro, tabellaQuadro, numeriSpese, lateraleSpese } from './quadro.js';
import { moduloPagamento, campiDi, campiVuoti, leggiModulo, aggiungiParte, togliParte, mostraParti } from './modulo-pagamento.js';

const SPARITO = 'questo pagamento non c\'è più, forse è stato eliminato da un altro consigliere.';
const PRIMI_FORNITORI = 5;
// le attività che sono soldi a disposizione: banche e cassa, non i depositi cauzionali
const LIQUIDITA = /^(disponibilit|banca|cassa)(?!.*cauzional)/i;
const somma = (voci) => voci.reduce((s, v) => s + v.centesimi, 0);

// Quello che sta nella colonna laterale: controlli sui pagamenti dell'anno, fornitori, e l'ultima situazione patrimoniale nota.
function datiLaterali(ctx, { dellAnno, speso }) {
  const { dati } = ctx.stato;
  const { anno, consuntivo } = ctx.anno;
  const ultimo = (ha) => ctx.anni.findLast((a) => a.anno <= anno && a.consuntivo && ha(a.consuntivo.id));
  const controllo = (mostra, nome, prova) => ({ mostra, nome, quanti: dellAnno.filter(prova).length });
  const controlli = [
    controllo('da_confermare', 'Da confermare', (v) => v.da_confermare),
    controllo('senza_colonna', 'Senza chi paga', (v) => !v.quote.length),
    controllo('senza_data', 'Senza data di pagamento', (v) => consuntivo && !v.data_pagamento),
  ].filter((c) => c.quanti);
  const delRendiconto = dati.spese.filter((s) => s.esercizio_id === consuntivo?.id);
  const scartoRendiconto = delRendiconto.length ? speso + delRendiconto.reduce((s, x) => s + inCentesimi(x.importo), 0) : 0;
  const fornitori = riepilogoPagamenti(dellAnno, { anno, per: 'fornitore' }).gruppi.filter((g) => g.nome !== SENZA_FORNITORE && g.totale > 0)
    .slice(0, PRIMI_FORNITORI).map((g) => ({ id: g.voci[0].ditta?.id, nome: g.nome, totale: g.totale, parte: (100 * g.totale) / speso }));

  const conPatrimonio = ultimo((id) => dati.stato_patrimoniale.some((r) => r.esercizio_id === id) || dati.partite_terzi.some((p) => p.esercizio_id === id));
  const partite = (tipo) => raggruppaPartite(dati.partite_terzi, { esercizioId: conPatrimonio.consuntivo.id, tipo }).totaleComplessivo;
  const patrimonio = conPatrimonio && {
    anno: conPatrimonio.anno, fine: conPatrimonio.consuntivo.fine,
    righe: [
      ...situazionePatrimoniale(dati.stato_patrimoniale, conPatrimonio.consuntivo.id).attivita.filter((v) => LIQUIDITA.test(v.voce.trim()))
        .map((v) => [v.voce.replace(/^\s*disponibilità:\s*/i, ''), v.importo]),
      ['Debiti verso terzi', partite('debito')], ['Crediti verso terzi', partite('credito')],
    ],
  };
  const conSaldi = ultimo((id) => saldiCondomini(dati.posizioni, id));
  return {
    controlli, scartoRendiconto: Math.abs(scartoRendiconto) > 100 ? scartoRendiconto : 0, conVoci: dellAnno.length > 0, fornitori, patrimonio,
    saldi: conSaldi && { anno: conSaldi.anno, fine: conSaldi.consuntivo.fine, ...saldiCondomini(dati.posizioni, conSaldi.consuntivo.id) },
  };
}

export function schedaSpese(ctx, contenitore) {
  const { stato, memoria } = ctx;
  const { anno, consuntivo, preventivo } = ctx.anno;
  const inCorso = !consuntivo;
  memoria.per ??= 'centro';
  memoria.mostra ??= 'tutti';
  memoria.testo ??= '';
  memoria.aperti ??= new Set();
  memoria.finoAl ??= {};
  const chiusi = new Set(); // durante una ricerca i gruppi sono aperti: qui quelli richiusi a mano
  let inModifica = null; // l'id del pagamento con il modulo aperto, oppure 'nuovo'
  let dove = null; // in quale gruppo è aperto il modulo: per centro di costo un pagamento può stare in più gruppi
  let bozza = null; // quello che si sta scrivendo nel modulo: ridisegnando la pagina si rimette
  let idNuovo = null;
  let toccato = null;
  let coda = Promise.resolve();
  const q = (selettore) => contenitore.querySelector(selettore);
  const filtrato = () => Boolean(memoria.testo.trim()) || memoria.mostra !== 'tutti';

  contenitore.innerHTML = `
    <div id="pag-errore" class="avviso grave" role="alert" hidden></div>
    <div class="conti-corpo">
      <div>
        <div class="filtri">
          <span class="nota">Vedi per</span>
          ${Object.entries(PER).map(([id, nome]) => `<button type="button" class="secondario" data-per="${id}" aria-pressed="${id === memoria.per}">${nome}</button>`).join('')}
          <input type="search" id="pag-cerca" placeholder="Cerca: descrizione, ditta, fattura, colonna" aria-label="Cerca nei pagamenti" value="${esc(memoria.testo)}">
          <select id="pag-mostra" aria-label="Quali pagamenti mostrare">${Object.entries(MOSTRA).map(([id, nome]) => `<option value="${id}">${nome}</option>`).join('')}</select>
          <button type="button" data-azione="nuovo">Aggiungi un pagamento</button>
        </div>
        <p id="pag-esito" class="avviso fatto" role="status" hidden></p>
        <div id="pag-nuovo"></div>
        <div id="pag-avviso"></div>
        <div class="scorri"><table class="tab-conti tab-conto tab-pagamenti" id="pag-tabella"></table></div>
        <div id="pag-stima"></div>
        <div id="pag-note"></div>
      </div>
      <aside class="conti-lato" id="pag-lato" aria-label="In breve"></aside>
    </div>`;

  const origineDi = (v) => {
    if (v.spesa_id) return `Viene dal rendiconto ${v.anno} dell'amministratore: se cambi l'importo o lo elimini, il totale dell'anno non torna più con il rendiconto.`;
    return v.fattura_id ? 'Viene dall\'elenco delle fatture dell\'amministratore.' : '';
  };
  const modulo = (id, voce, voci) => moduloPagamento(bozza, {
    id, dati: stato.dati, origine: voce ? origineDi(voce) : '',
    forniture: [...new Set(voci.map((v) => v.fornitura).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it')),
  });

  const avvisoAnno = (dellAnno, dalRiparto) => {
    if (dellAnno.some((v) => v.dalRendiconto)) return 'Queste spese vengono dal rendiconto e non sono ancora nell\'archivio dei pagamenti: qui si possono solo consultare.';
    return dalRiparto === null ? '' : `Del rendiconto ${anno} c'è solo il riparto per unità: il totale si conosce, le singole spese no. Per averle serve il rendiconto voce per voce, da caricare in Documenti.`;
  };
  const notaStima = (anni, finoAl) => `<p class="nota">La <strong>proiezione</strong> somma quello che è registrato fino al
      <input type="date" id="pag-fino-al" aria-label="Pagamenti registrati fino al" value="${esc(finoAl ?? '')}" min="${anno}-01-01" max="${anno}-12-31">
      e la media di quello che ${anni.length > 1 ? `negli anni ${anni.join(' e ')}` : `nel ${anni[0]}`} è arrivato dopo la stessa data. È una stima: un lavoro straordinario non si può prevedere.</p>`;
  const note = (v, conPreventivo) => [
    v.conScarti ? 'Con il + (in rosso) si spende di più, con il − (in verde) di meno.' : '',
    v.conPrevisto ? 'Il previsto sta nella colonna di millesimi scritta nel preventivo.' : '',
    v.per === 'centro' ? 'Un pagamento diviso tra più colonne compare in ognuna con la sua parte.' : conPreventivo ? 'Il preventivo esiste solo per centro di costo.' : '',
  ].filter(Boolean).join(' ');

  const disegna = () => {
    if (!contenitore.isConnected) return;
    const form = q('#pag-modulo');
    if (form && form.dataset.id === inModifica) bozza = leggiModulo(form);
    const voci = vociContabili(stato.dati);
    const dellAnno = voci.filter((v) => v.anno === anno);
    const cercando = filtrato();
    const prima = anniPrima(voci, anno);
    const finoAl = memoria.finoAl[anno] ?? registratiFinoAl(voci, anno);
    const stima = inCorso && prima.length ? proiezione(voci, { anno, prima, finoAl }) : null;
    const previsto = preventivo ? previstoPerCentro(stato.dati, preventivo.id) : new Map();
    const dalRiparto = consuntivo && !dellAnno.length ? spesoDalRiparto(stato.dati.posizioni, consuntivo.id) : null;
    const speso = dellAnno.length ? somma(dellAnno) : dalRiparto;
    const vista = vistaQuadro({ anno, per: memoria.per, prima, inCorso, conVoci: dellAnno.length > 0, stima: Boolean(stima), previsto: previsto.size > 0, cercando });
    const quadro = quadroSpese(cercando ? filtraPagamenti(dellAnno, memoria) : voci, {
      dati: stato.dati, anno, per: memoria.per, prima: vista.prima, previsto: vista.conPrevisto ? previsto : undefined, stima: vista.conStima ? stima : null,
    });

    for (const b of contenitore.querySelectorAll('[data-per]')) b.setAttribute('aria-pressed', String(b.dataset.per === memoria.per));
    q('#pag-mostra').value = memoria.mostra;
    q('.filtri [data-azione="nuovo"]').hidden = dellAnno.some((v) => v.dalRendiconto);
    q('#pag-nuovo').innerHTML = inModifica === 'nuovo' ? modulo('nuovo', null, voci) : '';
    ctx.numeri(numeriSpese({
      anno, inCorso, pagamenti: dellAnno.length, speso, dalRiparto: dalRiparto !== null, stima: stima?.totale ?? null,
      previsto: [...previsto.values()].reduce((s, x) => s + x, 0), ultimo: prima.length ? { anno: prima.at(-1), totale: somma(voci.filter((v) => v.anno === prima.at(-1))) } : null,
    }));
    const avviso = avvisoAnno(dellAnno, dalRiparto);
    q('#pag-avviso').innerHTML = avviso ? `<p class="avviso">${avviso}</p>` : '';

    let mostrato = false; // il modulo ha un id solo: si disegna una volta, anche se il pagamento compare in più gruppi
    const moduloQui = (v, chiave) => {
      if (v.id !== inModifica || mostrato || (dove && dove !== chiave)) return '';
      mostrato = true;
      return modulo(v.id, v, voci);
    };
    q('#pag-tabella').innerHTML = tabellaQuadro(quadro, vista, {
      aperto: (chiave) => (cercando ? !chiusi.has(chiave) : memoria.aperti.has(`${memoria.per}:${chiave}`)), moduloQui,
      vuota: cercando ? 'Nessun pagamento corrisponde alla ricerca.' : `Per il ${anno} non ci sono ancora spese.`,
    });
    // mentre si scrive la data il campo resta com'è: ridisegnarlo farebbe perdere il punto in cui si scrive
    if (document.activeElement?.id !== 'pag-fino-al') q('#pag-stima').innerHTML = stima && !cercando ? notaStima(prima, finoAl) : '';
    q('#pag-note').innerHTML = cercando ? '' : `<p class="nota">${note(vista, previsto.size > 0)}</p>`;
    q('#pag-lato').innerHTML = lateraleSpese(datiLaterali(ctx, { dellAnno, speso }));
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
  const apri = (id, campi, gruppo = null) => {
    esito('');
    inModifica = id;
    dove = gruppo;
    bozza = campi;
    idNuovo = null;
    disegna();
    q('#pag-modulo')?.scrollIntoView({ block: 'nearest' });
    q('#pag-modulo [name="descrizione"]')?.focus({ preventScroll: true });
  };
  const chiudi = () => { inModifica = null; dove = null; bozza = null; };
  const mostra = (quali) => { memoria.mostra = quali; chiusi.clear(); disegna(); };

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
      const [voce] = vociPagamenti({ ...stato.dati, pagamenti: [{ id, ...valori }], quote_pagamento: quote.map((x) => ({ ...x, pagamento_id: id })) });
      for (const chiave of chiaviDi(voce, memoria.per, stato.dati)) memoria.aperti.add(`${memoria.per}:${chiave}`);
      esito(`Salvato: ${esc(valori.descrizione)}.${valori.anno === anno ? '' : ` È nel ${valori.anno}: <a href="#/contabilita/${valori.anno}/spese">vai a quell'anno</a>.`}`);
    });
  };

  contenitore.onclick = async (evento) => {
    const bottone = evento.target.closest('button');
    if (!bottone) return;
    const { per, azione, id } = bottone.dataset;
    const form = bottone.closest('#pag-modulo');
    if (per) { memoria.per = per; dove = null; disegna(); }
    if (bottone.dataset.mostra) mostra(bottone.dataset.mostra);
    if (bottone.dataset.apri !== undefined) {
      const { apri: chiave } = bottone.dataset;
      const [elenco, voce] = filtrato() ? [chiusi, chiave] : [memoria.aperti, `${memoria.per}:${chiave}`];
      if (elenco.has(voce)) elenco.delete(voce); else elenco.add(voce);
      disegna();
      [...contenitore.querySelectorAll('[data-apri]')].find((b) => b.dataset.apri === chiave)?.focus({ preventScroll: true });
    }
    if (azione === 'nuovo') apri('nuovo', campiVuoti(anno));
    if (azione === 'modifica') apri(id, campiDi(vociPagamenti(stato.dati).find((v) => v.id === id)), bottone.dataset.dove);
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
    if (evento.target.id === 'pag-mostra') mostra(evento.target.value);
    // vuota: si torna alla data ricavata dalle fatture
    if (evento.target.id === 'pag-fino-al' && evento.target.validity.valid) { memoria.finoAl[anno] = evento.target.value || undefined; disegna(); }
  };
  contenitore.onsubmit = (evento) => {
    evento.preventDefault();
    if (evento.target.id === 'pag-modulo') salva(evento.target);
  };
  disegna();
}
