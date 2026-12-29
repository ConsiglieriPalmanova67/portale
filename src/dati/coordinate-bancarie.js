// Coordinate bancarie del condominio (Contabilità › Modalità di pagamento): controllo del modulo e testo da copiare.
// Funzioni pure, senza rete né DOM.
import * as controlla from './contatti.js';

const testo = (v) => String(v ?? '').trim() || null;

// Campi del modulo → riga da salvare; lancia un Error con il messaggio da mostrare.
// `esistenti`: le coordinate già salvate; `id`: quella che si sta modificando (null = nuova).
export function valoriCoordinate(campi, esistenti = [], id = null) {
  const intestatario = testo(campi.intestatario);
  if (!intestatario) throw new Error('Scrivi l’intestatario del conto.');
  if (!testo(campi.iban)) throw new Error('Scrivi l’IBAN.');
  const iban = controlla.iban(campi.iban);
  if (esistenti.some((c) => c.iban === iban && c.id !== id)) throw new Error('Questo IBAN c’è già in un’altra scheda.');
  return { intestatario, iban, banca: testo(campi.banca), causale: testo(campi.causale), note: testo(campi.note) };
}

// I dati per il bonifico, una riga per voce, da incollare in un messaggio.
export const testoCoordinate = (c) => [
  ['Beneficiario', c.intestatario], ['IBAN', controlla.ibanLeggibile(c.iban)], ['Banca', c.banca], ['Causale', c.causale],
].filter(([, valore]) => valore).map(([nome, valore]) => `${nome}: ${valore}`).join('\n');
