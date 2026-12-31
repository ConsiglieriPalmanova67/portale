// Righe di dettaglio che si aprono sotto la loro, nelle tabelle della scheda di un condomino.
// `aperti` = Set con le chiavi delle righe aperte: lo tiene chi disegna la tabella.
import { esc } from '../../ui/html.js';

export const tastoApri = (chiave, titolo, aperti) => `<button type="button" class="apri-gruppo" data-apri="${esc(chiave)}"
  aria-expanded="${aperti.has(chiave)}" aria-label="${esc(titolo)}">${aperti.has(chiave) ? '▾' : '▸'}</button>`;

// tiene allineati i nomi delle righe senza tasto
export const SENZA_TASTO = '<span class="apri-gruppo-vuoto"></span>';

export const rigaDi = (chiave, aperti) => `data-di="${esc(chiave)}"${aperti.has(chiave) ? '' : ' hidden'}`;

export function apriChiudi(zona, tasto, aperti) {
  const { apri } = tasto.dataset;
  const apro = !aperti.has(apri);
  if (apro) aperti.add(apri); else aperti.delete(apri);
  for (const riga of zona.querySelectorAll('tr[data-di]')) if (riga.dataset.di === apri) riga.hidden = !apro;
  tasto.textContent = apro ? '▾' : '▸';
  tasto.setAttribute('aria-expanded', String(apro));
}
