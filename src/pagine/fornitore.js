// La scheda di un fornitore (#/fornitori/<id>) e quella per aggiungerne uno (#/fornitori/nuovo): anagrafica sempre
// modificabile, voci dei rendiconti unite alla stessa ditta, pagamenti per anno, fatture e contratti in PDF.
import { deposito } from '../dati/client.js';
import { costruisciModello } from '../dati/modello.js';
import { esc, euro, data } from '../ui/html.js';
import { creaEsecutore } from '../ui/esegui.js';
import { conferma } from './assemblea/comuni.js';
import {
  TIPI_INTERVENTO, STATI_FORNITORE, nomeFornitore, statoFornitore, elencoFornitori, pagamentiPerAnno, fatturePerAnno,
  controllaFornitore, nomeDoppio, numeriTelefono, unisci, eliminabile, schedaAssente, spiegaErrore, AVVISO_MIGRAZIONE,
} from '../dati/fornitori.js';
import { etichettaStato, nomiTipi } from './fornitori.js';
import { htmlDocumenti, azioneDocumento, salvaDocumento } from './fornitore-documenti.js';

// [campo, etichetta, tipo, largo, suggerimento]; la ragione sociale fa da titolo della scheda
const CAMPI = [
  ['ragione_sociale', 'Ragione sociale', 'text', true, ''],
  ['partita_iva', 'Partita IVA', 'text', false, '11 cifre'],
  ['codice_fiscale', 'Codice fiscale', 'text', false, 'se diverso dalla partita IVA'],
  ['indirizzo', 'Indirizzo', 'text', true, 'via, numero, città'],
  ['telefono', 'Telefono', 'tel', false, ''],
  ['telefono_emergenza', 'Numero di emergenza', 'tel', false, 'reperibilità per i guasti'],
  ['email', 'Email', 'email', false, ''],
  ['pec', 'PEC', 'email', false, ''],
  ['referente', 'Referente', 'text', false, 'la persona da chiamare'],
  ['iban', 'IBAN', 'text', false, 'IT…'],
  ['settore', 'Settore', 'text', false, 'facoltativo'],
  ['data_inizio', 'Inizio collaborazione', 'date', false, ''],
  ['data_fine', 'Fine collaborazione', 'date', false, ''],
  ['scadenza_contratto', 'Scadenza del contratto', 'date', false, ''],
];
const vuoto = '<span class="nota">—</span>';
const scelte = (voci, scelta) => voci.map(([valore, nome]) => `<option value="${esc(valore)}" ${valore === scelta ? 'selected' : ''}>${esc(nome)}</option>`).join('');

function valore(v, tipo) {
  if (!v) return vuoto;
  // più numeri nello stesso campo («02 1234567 / 333 7654321»): un link per numero
  if (tipo === 'tel') {
    return String(v).split(/\s*[/,;]\s*/).map((pezzo) => {
      const [numero] = numeriTelefono(pezzo);
      return numero ? `<a href="tel:${esc(numero)}">${esc(pezzo)}</a>` : esc(pezzo);
    }).join(' / ');
  }
  if (tipo === 'email') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
  if (tipo === 'date') return esc(data(v));
  return esc(v);
}
const conACapo = (testo) => esc(testo).replace(/\n/g, '<br>');

function lettura(f, puoEliminare) {
  return `
    <div class="riquadri">
      ${CAMPI.slice(1).map(([c, nome, tipo]) => `<div class="riquadro"><span class="nota">${esc(nome)}</span><span>${valore(f[c], tipo)}</span></div>`).join('')}
      <div class="riquadro"><span class="nota">Tipo di intervento</span><span>${esc(nomiTipi(f)) || vuoto}</span></div>
    </div>
    ${f.note ? `<p class="nota">${conACapo(f.note)}</p>` : ''}
    <p><button type="button" data-azione="modifica">Modifica la scheda</button>
      ${puoEliminare ? '<button type="button" class="secondario" data-azione="elimina">Elimina il fornitore</button>'
    : '<span class="nota">Ha pagamenti, fatture, documenti o voci unite, quindi non si elimina: quando la collaborazione finisce metti la data di fine.</span>'}</p>`;
}

function modulo(f, nuovo) {
  return `
    <form class="modulo" id="forn-modulo">
      ${CAMPI.map(([c, nome, tipo, largo, suggerimento]) => `<label class="${largo ? 'largo' : ''}">${esc(nome)}
        <input name="${c}" type="${tipo === 'date' ? 'date' : tipo === 'tel' ? 'tel' : 'text'}" ${tipo === 'email' ? 'inputmode="email"' : ''}
          ${tipo === 'date' ? 'min="1900-01-01" max="2100-12-31"' : ''} ${c === 'ragione_sociale' ? 'required' : ''}
          placeholder="${esc(suggerimento)}" value="${esc(f?.[c] ?? '')}"></label>`).join('')}
      <label>Stato <select name="stato">${scelte(Object.entries(STATI_FORNITORE), f?.stato ?? 'in_servizio')}</select></label>
      <fieldset class="largo caselle"><legend>Tipo di intervento</legend>
        ${Object.entries(TIPI_INTERVENTO).map(([k, nome]) => `<label class="scelta"><input type="checkbox" name="tipi_intervento" value="${k}"
          ${(f?.tipi_intervento ?? []).includes(k) ? 'checked' : ''}> ${esc(nome)}</label>`).join('')}
      </fieldset>
      <label class="largo">Note <textarea name="note" rows="3">${esc(f?.note ?? '')}</textarea></label>
      ${nuovo ? '<p class="nota largo">La ragione sociale diventa anche il nome con cui il fornitore si riconosce nei rendiconti.</p>' : ''}
      <p class="nota largo">«Cessata» non si sceglie: la ditta lo diventa da sola dal giorno della fine della collaborazione.</p>
      <p class="errore" role="alert"></p>
      <div class="azioni"><button type="submit">Salva</button> <button type="button" class="secondario" data-azione="annulla">Annulla</button></div>
    </form>`;
}

function unite(f, voce, altri) {
  return `
    <h2>Nei rendiconti compare come</h2>
    <ul>
      <li><strong>${esc(f.denominazione)}</strong> <span class="nota">(voce principale)</span></li>
      ${voce.unite.map((u) => `<li>${esc(u.denominazione)} · <button type="button" class="collegamento piccolo" data-azione="separa" data-id="${esc(u.id)}">separa</button></li>`).join('')}
    </ul>
    <p class="nota">Se nei rendiconti la stessa ditta compare scritta in un altro modo, unisci qui quella voce: i pagamenti si sommano.</p>
    <div class="filtri">
      <select id="forn-unisci" aria-label="Voce da unire"><option value="">Scegli la voce da unire…</option>
        ${altri.map(({ fornitore: a }) => `<option value="${esc(a.id)}">${esc(nomeFornitore(a))}${a.denominazione !== nomeFornitore(a) ? ` (${esc(a.denominazione)})` : ''}</option>`).join('')}</select>
      <button type="button" class="secondario" data-azione="unisci">Unisci a questa scheda</button>
    </div>`;
}

// Le fatture ricevute, anno per anno: aperti gli anni senza consuntivo. Se la ditta non ne ha, la sezione non compare.
function fattureRicevute(anni, nonLette) {
  if (nonLette) return `<section><h2>Fatture ricevute</h2><p class="avviso">${esc(nonLette)}</p></section>`;
  if (!anni.length) return '';
  return `<section>
    <h2>Fatture ricevute</h2>
    ${anni.map((a) => `
      <details class="gruppo" ${a.aRendiconto ? '' : 'open'}>
        <summary><span>Fatture ${a.anno} (${a.aRendiconto ? 'anno già a rendiconto' : 'non ancora a rendiconto'})</span>
          <span>${euro(a.totale)} · ${a.voci.length} ${a.voci.length === 1 ? 'fattura' : 'fatture'}</span></summary>
        <div class="scorri"><table>
          <thead><tr><th>Data</th><th>Numero</th><th>Descrizione</th><th class="num">Imponibile</th><th class="num">IVA</th><th class="num">Totale</th></tr></thead>
          <tbody>${a.voci.map((v) => `<tr><td>${esc(data(v.data))}</td><td>${esc(v.numero)}</td><td>${esc(v.descrizione)}</td>
            <td class="num">${euro(v.imponibile)}</td><td class="num">${euro(v.iva)}</td><td class="num">${euro(v.totale)}</td></tr>`).join('')}</tbody>
        </table></div>
      </details>`).join('')}
    <p class="nota">Le fatture registrate dall'amministratore, anche se non ancora pagate. Non si sommano ai pagamenti qui sotto,
      che vengono dai rendiconti.</p>
  </section>`;
}

function pagamenti(anni) {
  return `
    <h2>Pagamenti per anno</h2>
    ${anni.map((a, i) => `
      <details class="gruppo" ${i === 0 ? 'open' : ''}>
        <summary><span>${a.anno}</span><span>${euro(Math.abs(a.totale))} · ${a.voci.length} ${a.voci.length === 1 ? 'spesa' : 'spese'}</span></summary>
        <div class="scorri"><table>
          <thead><tr><th>Pagata il</th><th>Descrizione</th><th>Voce di spesa</th><th>Fattura</th><th class="num">Importo</th></tr></thead>
          <tbody>${a.voci.map((v) => `<tr><td>${esc(data(v.data_pagamento))}</td><td>${esc(v.descrizione)}</td><td>${esc(v.conto)}</td>
            <td>${esc([v.numero_fattura, v.data_fattura ? `del ${data(v.data_fattura)}` : ''].filter(Boolean).join(' '))}</td>
            <td class="num">${euro(v.importo)}</td></tr>`).join('')}</tbody>
        </table></div>
      </details>`).join('') || '<p class="nota">Nessun pagamento nei rendiconti caricati.</p>'}
    <p class="nota">Dalle spese dei rendiconti consuntivi caricati in Contabilità, con gli importi come nel rendiconto.</p>`;
}

export async function schedaFornitore(stato, contenitore, id) {
  const nuovo = id === 'nuovo';
  let inModifica = nuovo;
  let attiva = true;
  stato.allUscita = () => { attiva = false; };
  let documenti = [];
  let nonLetti = null;
  let fatture = [];
  let fattureNonLette = null;
  const ctxDoc = { fornitoreId: id, documenti, tentativo: null, scrivi: null, mostra: null };
  let tentativoNuovo = null;
  // quello che si sta scrivendo nel modulo: dopo un salvataggio non riuscito la pagina si ridisegna e lo rimette
  let bozza = null;

  contenitore.innerHTML = `
    <p><a href="#/fornitori">← Fornitori</a></p>
    <div id="forn-errore" class="avviso grave" role="alert" hidden></div>
    <div id="forn-corpo"><p class="nota">Caricamento…</p></div>`;
  const corpo = contenitore.querySelector('#forn-corpo');

  const leggiDocumenti = async () => {
    if (nuovo) return;
    try {
      documenti = await deposito.leggi('documenti', { fornitore_id: id });
      nonLetti = null;
    } catch (errore) {
      documenti = [];
      nonLetti = spiegaErrore(errore);
    }
    ctxDoc.documenti = documenti;
  };
  // la voce della scheda e quelle unite a lei: pagamenti e fatture sono di tutte
  const idsDitta = () => [id, ...stato.dati.fornitori.filter((f) => f.principale_id === id).map((f) => f.id)];
  const leggiFatture = async () => {
    if (nuovo) return;
    try {
      fatture = await deposito.leggi('fatture', { fornitore_id: idsDitta() });
      fattureNonLette = null;
    } catch (errore) {
      fatture = [];
      fattureNonLette = spiegaErrore(errore);
    }
  };
  const aggiornaFornitori = async () => {
    stato.dati.fornitori = await deposito.leggi('fornitori');
    stato.modello = costruisciModello(stato.dati, stato.oggi);
  };
  const disegna = () => {
    if (!attiva) return;
    const d = stato.dati;
    const f = nuovo ? null : d.fornitori.find((x) => x.id === id);
    if (!nuovo && !f) {
      corpo.innerHTML = '<p class="avviso">Questo fornitore non c\'è più: forse è stato eliminato. Torna all\'elenco.</p>';
      return;
    }
    const principale = f?.principale_id ? d.fornitori.find((x) => x.id === f.principale_id) : null;
    if (principale) {
      corpo.innerHTML = `
        <header class="testata"><h1>${esc(f.denominazione)}</h1></header>
        <p class="avviso">Questa voce dei rendiconti è unita a <a href="#/fornitori/${encodeURIComponent(principale.id)}">${esc(nomeFornitore(principale))}</a>:
          la scheda e i pagamenti sono là.</p>
        <p><button type="button" class="secondario" data-azione="separa" data-id="${esc(f.id)}">Separala e torna una scheda a sé</button></p>`;
      return;
    }
    const voci = elencoFornitori(d.fornitori);
    const voce = voci.find((v) => v.fornitore.id === id) ?? { unite: [] };
    const ids = idsDitta();
    const anni = nuovo ? [] : pagamentiPerAnno({ ids, spese: d.spese, esercizi: d.esercizi, conti: d.conti });
    const puoEliminare = !nuovo && eliminabile(id, { spese: d.spese, pagamenti: d.pagamenti, fatture, documenti, fornitori: d.fornitori });
    corpo.innerHTML = `
      <header class="testata">
        <h1>${nuovo ? 'Nuovo fornitore' : esc(nomeFornitore(f))}</h1>
        ${nuovo ? '' : `<p>${etichettaStato(statoFornitore(f, stato.oggi))} ${(f.tipi_intervento ?? []).map((t) => `<span class="etichetta">${esc(TIPI_INTERVENTO[t] ?? t)}</span>`).join(' ')}</p>`}
      </header>
      ${schedaAssente(d.fornitori) ? `<p class="avviso">${esc(AVVISO_MIGRAZIONE)}</p>` : ''}
      <section>${inModifica ? modulo(bozza ?? f, nuovo) : lettura(f, puoEliminare)}</section>
      ${nuovo ? '' : `
        <section>${unite(f, voce, voci.filter((v) => v.fornitore.id !== id))}</section>
        ${fattureRicevute(fatturePerAnno({ ids, fatture, esercizi: d.esercizi }), fattureNonLette)}
        <section>${pagamenti(anni)}</section>
        <section>${htmlDocumenti({ documenti, nonLetti, anno: stato.oggi.slice(0, 4) })}</section>`}`;
    if (inModifica) corpo.querySelector('#forn-modulo [name="ragione_sociale"]')?.focus();
  };
  const ricarica = async () => {
    await aggiornaFornitori();
    await Promise.all([leggiDocumenti(), leggiFatture()]);
    disegna();
  };
  const { esegui, mostra } = creaEsecutore(contenitore.querySelector('#forn-errore'), ricarica);
  // ogni scrittura passa da qui: l'errore del database diventa una frase chiara, poi si rilegge e si ridisegna
  const scrivi = (azione) => esegui(async () => {
    try {
      await azione();
    } catch (errore) {
      throw new Error(spiegaErrore(errore));
    }
  });
  Object.assign(ctxDoc, { scrivi, mostra });

  corpo.addEventListener('click', async (evento) => {
    const bottone = evento.target.closest('[data-azione]');
    if (!bottone) return;
    const azione = bottone.dataset.azione;
    const fornitori = stato.dati.fornitori;
    const f = fornitori.find((x) => x.id === id);
    if (azione === 'modifica') { inModifica = true; bozza = null; disegna(); }
    if (azione === 'annulla') {
      if (nuovo) location.hash = '#/fornitori';
      else { inModifica = false; bozza = null; disegna(); }
    }
    if (azione === 'separa') scrivi(() => deposito.aggiorna('fornitori', { id: bottone.dataset.id }, { principale_id: null }));
    if (azione === 'unisci') {
      const scelto = corpo.querySelector('#forn-unisci').value;
      const sorgente = fornitori.find((x) => x.id === scelto);
      if (!sorgente) return;
      let aggiornamenti;
      try {
        aggiornamenti = unisci(id, scelto, fornitori);
      } catch (errore) {
        mostra(errore.message, () => {});
        return;
      }
      if (!(await conferma(`Unire «${nomeFornitore(sorgente)}» a «${nomeFornitore(f)}»? I suoi pagamenti si sommano a questa scheda e la sua scheda `
        + 'non compare più nell\'elenco (i suoi dati restano e tornano separandola).', 'Unisci'))) return;
      scrivi(async () => {
        for (const a of aggiornamenti) await deposito.aggiorna('fornitori', { id: a.id }, { principale_id: a.principale_id });
      });
    }
    if (azione === 'elimina' && f) {
      if (!(await conferma(`Eliminare il fornitore «${nomeFornitore(f)}»? L'operazione non si può annullare.`, 'Elimina il fornitore'))) return;
      scrivi(async () => {
        await deposito.elimina('fornitori', { id });
        await aggiornaFornitori();
        if (attiva) location.hash = '#/fornitori';
      });
    }
    if (azione === 'apri-doc' || azione === 'elimina-doc') await azioneDocumento(bottone, ctxDoc);
  });

  corpo.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    if (form.id === 'forn-doc-modulo') {
      await salvaDocumento(form, ctxDoc);
      return;
    }
    if (form.id !== 'forn-modulo') return;
    const campi = Object.fromEntries(CAMPI.map(([c]) => [c, form.elements[c].value]));
    campi.stato = form.elements.stato.value;
    campi.note = form.elements.note.value;
    campi.tipi_intervento = [...form.querySelectorAll('[name="tipi_intervento"]:checked')].map((c) => c.value);
    const { valori, errori } = controllaFornitore(campi);
    const scheda = nuovo ? null : stato.dati.fornitori.find((x) => x.id === id) ?? null;
    if (valori.ragione_sociale && nomeDoppio(valori.ragione_sociale, stato.dati.fornitori, scheda)) {
      errori.push(nuovo ? 'Esiste già un fornitore con questo nome: cercalo nell\'elenco.'
        : 'Esiste già un altro fornitore con questo nome: se è la stessa ditta, uniscilo a questa scheda (più sotto).');
    }
    form.querySelector('.errore').textContent = errori.join(' · ');
    if (errori.length) return;
    bozza = campi;
    if (nuovo) {
      // l'id si decide una volta: riprovando dopo un errore si salva la stessa riga, senza doppioni
      tentativoNuovo ??= crypto.randomUUID();
      const nuovoId = tentativoNuovo;
      scrivi(async () => {
        await deposito.salva('fornitori', [{ id: nuovoId, denominazione: valori.ragione_sociale, ...valori }], ['id']);
        await aggiornaFornitori();
        if (attiva) location.hash = `#/fornitori/${encodeURIComponent(nuovoId)}`;
      });
      return;
    }
    scrivi(async () => {
      await deposito.aggiorna('fornitori', { id }, valori);
      inModifica = false;
      bozza = null;
    });
  });

  await Promise.all([leggiDocumenti(), leggiFatture()]);
  disegna();
}
