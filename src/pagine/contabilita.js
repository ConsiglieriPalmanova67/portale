// Contabilità: si sceglie l'anno e le schede usano il consuntivo, il preventivo e i pagamenti di quell'anno.
// Indirizzo: #/contabilita/<anno>/<scheda>. Ogni scheda è una funzione disegna(ctx, contenitore) elencata qui sotto;
// `ctx` = { stato, dati, anni (tutti, da eserciziPerAnno), anno (quello scelto: { anno, consuntivo, preventivo }), memoria,
// numeri(html): riempie la fascia dei numeri in cima alla pagina }.
import { esc } from '../ui/html.js';
import { eserciziPerAnno } from '../dati/contabilita.js';
import { schedaSpese } from './contabilita/spese.js';
import { schedaVoci } from './contabilita/voci.js';
import { schedaRaffronto } from './contabilita/raffronto.js';
import { schedaPatrimoniale } from './contabilita/patrimoniale.js';
import { schedaAndamento } from './contabilita/andamento.js';
import { schedaPerCondomino } from './contabilita/ripartizione.js';
import { conAnniArchivio } from '../dati/pagamenti.js';

// `conEsercizio`: la scheda legge il consuntivo o il preventivo, quindi non serve a un anno che ha solo pagamenti
const SCHEDE = [
  { id: 'spese', titolo: 'Spese', disegna: schedaSpese },
  { id: 'condomini', titolo: 'Per condomino', disegna: schedaPerCondomino },
  { id: 'patrimoniale', titolo: 'Situazione patrimoniale', disegna: schedaPatrimoniale, conEsercizio: true },
];
// Il rendiconto così come l'ha consegnato l'amministratore, in tre viste: ci si arriva dal collegamento a destra delle schede
const RENDICONTO = [
  { id: 'voci', titolo: 'Voce per voce', disegna: schedaVoci, conEsercizio: true },
  { id: 'raffronto', titolo: 'Preventivo e consuntivo', disegna: schedaRaffronto, conEsercizio: true },
  { id: 'andamento', titolo: 'Negli anni', disegna: schedaAndamento },
];
// i collegamenti salvati prima che i pagamenti entrassero nella scheda «Spese»
const SPOSTATE = { pagamenti: 'spese' };

// Scelte fatte nelle schede (ordinamenti, ricerca…): restano mentre si passa da una scheda o da un anno all'altro.
const memoria = {};

const contenuto = (a) => (a.consuntivo && a.preventivo ? 'consuntivo e preventivo' : a.consuntivo ? 'solo consuntivo' : a.preventivo ? 'solo preventivo' : 'solo pagamenti');

export function contabilita(stato, contenitore, parametro, schedaScelta) {
  const { dati } = stato;
  const anni = conAnniArchivio(eserciziPerAnno(dati.esercizi), dati.pagamenti);
  if (!anni.length) {
    contenitore.innerHTML = '<p class="nota">Nessun esercizio caricato.</p>';
    return;
  }
  // i vecchi collegamenti portavano l'id dell'esercizio al posto dell'anno
  const cercato = dati.esercizi.find((e) => e.id === parametro)?.anno ?? parametro;
  // senza scelta: l'ultimo anno che ha un consuntivo, altrimenti l'ultimo
  const anno = anni.find((a) => String(a.anno) === String(cercato)) ?? anni.findLast((a) => a.consuntivo) ?? anni.at(-1);
  const idScheda = SPOSTATE[schedaScelta] ?? schedaScelta;
  const delRendiconto = RENDICONTO.some((s) => s.id === idScheda);
  const scheda = [...SCHEDE, ...RENDICONTO].find((s) => s.id === idScheda) ?? SCHEDE[0];
  const collegamento = (id, titolo, attiva, classe = '') =>
    `<a href="#/contabilita/${esc(anno.anno)}/${id}" ${classe ? `class="${classe}"` : ''} ${attiva ? 'aria-current="page"' : ''}>${esc(titolo)}</a>`;

  contenitore.innerHTML = `<div class="conti-pagina">
    <header class="conti-testa">
      <div class="chi"><h1>Contabilità</h1>
        <label class="interruttore">Anno
          <select id="anno">${anni.map((a) => `<option value="${esc(a.anno)}" ${a === anno ? 'selected' : ''}>${esc(a.anno)} — ${contenuto(a)}</option>`).join('')}</select>
        </label></div>
      <div id="conti-numeri" class="numeri"></div>
    </header>
    <nav class="schede" aria-label="Schede della contabilità">${SCHEDE.map((s) => collegamento(s.id, s.titolo, s === scheda)).join('')}
      ${collegamento(RENDICONTO[0].id, 'Rendiconto dell\'amministratore', delRendiconto, 'a-destra')}</nav>
    ${delRendiconto ? `<div class="filtri">${RENDICONTO.map((s) => `<button type="button" class="secondario" data-vista="${s.id}" aria-pressed="${s === scheda}">${esc(s.titolo)}</button>`).join('')}
      <span class="nota">Com'è stato consegnato, in sola consultazione.</span></div>` : ''}
    <section id="conti-scheda"></section></div>`;

  const vai = (suoAnno, id) => { location.hash = `#/contabilita/${suoAnno}/${id}`; };
  contenitore.querySelector('#anno').addEventListener('change', (evento) => vai(evento.target.value, scheda.id));
  for (const b of contenitore.querySelectorAll('[data-vista]')) b.addEventListener('click', () => vai(anno.anno, b.dataset.vista));
  // sugli schermi stretti le schede scorrono: quella scelta deve restare in vista
  contenitore.querySelector('.schede [aria-current="page"]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (scheda.conEsercizio && !anno.consuntivo && !anno.preventivo) {
    contenitore.querySelector('#conti-scheda').innerHTML = `<p class="avviso">Per il ${esc(anno.anno)} non sono caricati né il consuntivo né il preventivo: ci sono solo i pagamenti, nella scheda Spese.</p>`;
    return;
  }
  memoria[scheda.id] ??= {};
  const numeri = (html) => { contenitore.querySelector('#conti-numeri').innerHTML = html; };
  scheda.disegna({ stato, dati, anni, anno, memoria: memoria[scheda.id], numeri }, contenitore.querySelector('#conti-scheda'));
}
