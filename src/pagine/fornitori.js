// Anagrafica → Fornitori: l'elenco delle ditte con ricerca e filtri per tipo di intervento e stato.
// La scheda di ogni ditta (e quella per aggiungerne una) è in fornitore.js.
import { esc, euro } from '../ui/html.js';
import {
  TIPI_INTERVENTO, STATI_FORNITORE, nomeFornitore, statoFornitore, elencoFornitori, filtraFornitori, pagamentiPerAnno,
  schedaAssente, AVVISO_MIGRAZIONE,
} from '../dati/fornitori.js';

const scelte = (voci, scelta) => voci.map(([valore, nome]) => `<option value="${esc(valore)}" ${valore === scelta ? 'selected' : ''}>${esc(nome)}</option>`).join('');
const CLASSE_STATO = { in_servizio: 'stato-in_corso', da_recuperare: 'stato-avviso', da_verificare: 'stato-avviso', cessata: '' };
export const etichettaStato = (s) => `<span class="etichetta ${CLASSE_STATO[s.chiave] ?? ''}">${esc(s.nome)}</span>`;
export const nomiTipi = (f) => (f.tipi_intervento ?? []).map((t) => TIPI_INTERVENTO[t] ?? t).join(', ');

// I filtri restano finché la scheda del browser è aperta: tornando dalla scheda di una ditta si ritrova l'elenco com'era.
const filtri = { testo: '', tipo: '', stato: '' };

export function paginaFornitori(stato, contenitore) {
  const d = stato.dati;
  const voci = elencoFornitori(d.fornitori);
  const senzaScheda = schedaAssente(d.fornitori);
  // l'ultimo anno con pagamenti, per ogni voce principale (sommando le voci unite)
  const ultimoAnno = new Map(voci.map(({ fornitore, unite }) => [fornitore.id,
    pagamentiPerAnno({ ids: [fornitore.id, ...unite.map((u) => u.id)], spese: d.spese, esercizi: d.esercizi, conti: d.conti })[0] ?? null]));

  contenitore.innerHTML = `<div class="fornitori-pagina">
    <header class="testata">
      <h1>Fornitori</h1>
      <p class="nota">Le ditte che lavorano o hanno lavorato per il condominio. Nell'elenco ci sono anche i fornitori letti dai
        rendiconti: apri la scheda per completarla, unire due voci della stessa ditta e vedere pagamenti e fatture.</p>
    </header>
    ${senzaScheda ? `<p class="avviso">${esc(AVVISO_MIGRAZIONE)}</p>` : ''}
    <p><a class="pulsante" href="#/fornitori/nuovo">Aggiungi un fornitore</a></p>
    <div class="filtri">
      <input type="search" id="forn-cerca" placeholder="Cerca: nome, settore, referente" aria-label="Cerca nei fornitori" value="${esc(filtri.testo)}">
      <select id="forn-tipo" aria-label="Tipo di intervento"><option value="">Tutti i tipi di intervento</option>${scelte(Object.entries(TIPI_INTERVENTO), filtri.tipo)}</select>
      <select id="forn-stato" aria-label="Stato"><option value="">Tutti gli stati</option>${scelte([...Object.entries(STATI_FORNITORE), ['cessata', 'Cessata']], filtri.stato)}</select>
    </div>
    <p class="nota" id="forn-conta" role="status"></p>
    <div class="scorri"><table>
      <thead><tr><th>Fornitore</th><th>Tipo di intervento</th><th>Stato</th><th>Telefono</th><th class="num">Ultimo anno pagato</th></tr></thead>
      <tbody id="forn-righe"></tbody>
    </table></div>
  </div>`;

  const riga = ({ fornitore: f, unite }) => {
    const nome = nomeFornitore(f);
    const altri = [f.denominazione, ...unite.map((u) => u.denominazione)].filter((n) => n && n !== nome);
    const ultimo = ultimoAnno.get(f.id);
    return `<tr>
      <td><a href="#/fornitori/${encodeURIComponent(f.id)}">${esc(nome)}</a>
        ${altri.length ? `<br><span class="nota">nei rendiconti: ${esc(altri.join(' · '))}</span>` : ''}</td>
      <td>${esc(nomiTipi(f)) || '<span class="nota">—</span>'}</td>
      <td>${senzaScheda ? '' : etichettaStato(statoFornitore(f, stato.oggi))}</td>
      <td>${esc(f.telefono ?? '')}</td>
      <td class="num">${ultimo ? `${euro(Math.abs(ultimo.totale))} <span class="nota">(${ultimo.anno})</span>` : '<span class="nota">—</span>'}</td>
    </tr>`;
  };
  const aggiorna = () => {
    const trovati = filtraFornitori(voci, filtri, stato.oggi);
    contenitore.querySelector('#forn-righe').innerHTML = trovati.map(riga).join('')
      || `<tr><td colspan="5" class="nota">${voci.length ? 'Nessun fornitore corrisponde ai filtri.' : 'Nessun fornitore: aggiungine uno.'}</td></tr>`;
    contenitore.querySelector('#forn-conta').textContent = trovati.length === voci.length
      ? `${voci.length} fornitori` : `${trovati.length} fornitori su ${voci.length}`;
  };
  contenitore.querySelector('.filtri').addEventListener('input', (evento) => {
    if (evento.target.id === 'forn-cerca') filtri.testo = evento.target.value;
    if (evento.target.id === 'forn-tipo') filtri.tipo = evento.target.value;
    if (evento.target.id === 'forn-stato') filtri.stato = evento.target.value;
    aggiorna();
  });
  aggiorna();
}
