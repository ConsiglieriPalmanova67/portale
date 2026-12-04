// Custode del condominio (Rappresentanti › Custode): orari di servizio, controllo del modulo, ordine della tabella.
// Funzioni pure. Gli orari si salvano come elenco di fasce { giorno: 1-7 (lunedì-domenica), dalle: 'HH:MM', alle: 'HH:MM' };
// la migrazione 022b controlla nel database la stessa forma (orari_custode_validi).
import * as controlla from './contatti.js';

export const GIORNI = [[1, 'Lunedì', 'Lun'], [2, 'Martedì', 'Mar'], [3, 'Mercoledì', 'Mer'], [4, 'Giovedì', 'Gio'],
  [5, 'Venerdì', 'Ven'], [6, 'Sabato', 'Sab'], [7, 'Domenica', 'Dom']];
// fasce per giorno nel modulo (mattina e pomeriggio)
export const FASCE_PER_GIORNO = 2;

const nomeGiorno = (g) => GIORNI[g - 1][1];
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const vuoto = (v) => String(v ?? '').trim() === '';

// Ora del campo del modulo («07:30» o «07:30:00») → «07:30»; lancia un Error se non è un orario.
function ora(valore, giorno) {
  const v = String(valore).trim();
  const corta = /^\d\d:\d\d:\d\d$/.test(v) ? v.slice(0, 5) : v;
  if (!ORA.test(corta)) throw new Error(`${nomeGiorno(giorno)}: «${v}» non è un orario.`);
  return corta;
}

// Fasce scritte nel modulo (anche vuote) → fasce pulite, ordinate per giorno e ora; lancia un Error con il messaggio da
// mostrare se una fascia è a metà, finisce prima di cominciare o si sovrappone a un'altra dello stesso giorno.
export function controllaOrari(fasce) {
  const pulite = [];
  for (const x of fasce ?? []) {
    if (!Number.isInteger(x?.giorno) || x.giorno < 1 || x.giorno > 7) throw new Error('Orari: giorno della settimana non valido.');
    if (vuoto(x.dalle) && vuoto(x.alle)) continue;
    if (vuoto(x.dalle) || vuoto(x.alle)) throw new Error(`${nomeGiorno(x.giorno)}: indica sia l’inizio sia la fine della fascia.`);
    const dalle = ora(x.dalle, x.giorno);
    const alle = ora(x.alle, x.giorno);
    if (alle <= dalle) throw new Error(`${nomeGiorno(x.giorno)}: la fascia ${dalle}–${alle} finisce prima di cominciare.`);
    pulite.push({ giorno: x.giorno, dalle, alle });
  }
  pulite.sort((a, b) => a.giorno - b.giorno || a.dalle.localeCompare(b.dalle));
  for (let i = 1; i < pulite.length; i += 1) {
    const [a, b] = [pulite[i - 1], pulite[i]];
    if (a.giorno === b.giorno && b.dalle < a.alle) {
      throw new Error(`${nomeGiorno(a.giorno)}: le fasce ${a.dalle}–${a.alle} e ${b.dalle}–${b.alle} si sovrappongono.`);
    }
  }
  return pulite;
}

const oraBreve = (hhmm) => hhmm.replace(/^0(\d)/, '$1');

// Orari salvati → righe da mostrare, con i giorni di seguito che hanno le stesse fasce raggruppati:
// ['Lun–Ven 7:30–12:30, 15:00–19:00', 'Sab 8:00–12:00']. Le fasce che non hanno la forma giusta si saltano.
export function orariLeggibili(orari) {
  if (!Array.isArray(orari)) return [];
  const valide = orari.filter((x) => Number.isInteger(x?.giorno) && x.giorno >= 1 && x.giorno <= 7
    && ORA.test(String(x.dalle)) && ORA.test(String(x.alle)));
  const perGiorno = GIORNI.map(([g]) => valide.filter((x) => x.giorno === g)
    .sort((a, b) => a.dalle.localeCompare(b.dalle))
    .map((x) => `${oraBreve(x.dalle)}–${oraBreve(x.alle)}`).join(', '));
  const righe = [];
  for (let g = 0; g < 7; g += 1) {
    if (!perGiorno[g]) continue;
    let fine = g;
    while (fine + 1 < 7 && perGiorno[fine + 1] === perGiorno[g]) fine += 1;
    righe.push(`${GIORNI[g][2]}${fine > g ? `–${GIORNI[fine][2]}` : ''} ${perGiorno[g]}`);
    g = fine;
  }
  return righe;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
function dataModulo(valore, nome) {
  if (vuoto(valore)) return null;
  const v = String(valore).trim();
  // il giro di andata e ritorno scarta i giorni che il calendario non ha (2026-02-30 diventerebbe il 2 marzo)
  const giorno = new Date(`${v}T00:00:00Z`);
  if (!DATA.test(v) || Number.isNaN(giorno.getTime()) || giorno.toISOString().slice(0, 10) !== v) {
    throw new Error(`La data di ${nome} non è valida.`);
  }
  return v;
}
const testo = (v) => (vuoto(v) ? null : String(v).trim());

// Campi del modulo → riga da salvare; lancia un Error con il messaggio da mostrare.
// campi: { nominativo, inizio_rapporto, fine_rapporto, email, telefono, cellulare, orari_note, note, fasce }
export function valoriCustode(campi) {
  const nominativo = testo(campi.nominativo);
  if (!nominativo) throw new Error('Scrivi nome e cognome del custode.');
  const inizio = dataModulo(campi.inizio_rapporto, 'inizio');
  const fine = dataModulo(campi.fine_rapporto, 'fine');
  if (inizio && fine && fine < inizio) throw new Error('La fine del rapporto è prima dell’inizio.');
  return {
    nominativo,
    inizio_rapporto: inizio,
    fine_rapporto: fine,
    email: controlla.email(campi.email),
    telefono: controlla.telefono(campi.telefono),
    cellulare: controlla.telefono(campi.cellulare),
    orari: controllaOrari(campi.fasce),
    orari_note: testo(campi.orari_note),
    note: testo(campi.note),
  };
}

// Rapporto finito (in grigio, nello storico) e rapporto in corso. Chi è registrato in anticipo, con l'inizio dopo oggi,
// non è né l'uno né l'altro: deve ancora iniziare.
export const finito = (c, oggi) => Boolean(c.fine_rapporto) && c.fine_rapporto < oggi;
export const inServizio = (c, oggi) => !finito(c, oggi) && (!c.inizio_rapporto || c.inizio_rapporto <= oggi);

// Prima chi è in servizio, poi chi deve ancora iniziare, poi i precedenti dal rapporto finito più di recente.
export function ordinaCustodi(custodi, oggi) {
  const gruppo = (c) => (inServizio(c, oggi) ? 0 : finito(c, oggi) ? 2 : 1);
  return [...custodi].sort((a, b) => gruppo(a) - gruppo(b)
    || (b.fine_rapporto ?? '9999-12-31').localeCompare(a.fine_rapporto ?? '9999-12-31')
    || (b.inizio_rapporto ?? '').localeCompare(a.inizio_rapporto ?? '')
    || a.nominativo.localeCompare(b.nominativo, 'it'));
}
