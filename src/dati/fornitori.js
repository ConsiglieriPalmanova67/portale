// Fornitori: scheda anagrafica, stato, voci unite e pagamenti per anno. Funzioni pure, senza rete né DOM.
// `denominazione` è il nome come compare nel rendiconto (la chiave dell'importazione) e non cambia mai;
// il nome mostrato è la ragione sociale, se c'è. Una voce con `principale_id` è «la stessa ditta di» un'altra.
import { normalizza } from '../ui/html.js';

export const TIPI_INTERVENTO = {
  pulizie: 'Pulizie', custode: 'Custode', riscaldamento: 'Riscaldamento', autoclave: 'Autoclave', ascensori: 'Ascensori',
  cancelli: 'Cancelli', elettricista: 'Elettricista', idraulico: 'Idraulico', giardino: 'Giardino', antenna: 'Antenna',
  spurghi: 'Spurghi', antincendio: 'Antincendio', fabbro: 'Fabbro', luce_gas: 'Luce e gas', lavori_edili: 'Lavori edili', altro: 'Altro',
};

// Gli stati che si scelgono; «Cessata» non si sceglie: la dà la data di fine della collaborazione.
export const STATI_FORNITORE = { in_servizio: 'In servizio', da_recuperare: 'Da recuperare', da_verificare: 'Contratto da verificare' };
const CESSATA = { chiave: 'cessata', nome: 'Cessata' };

const CAMPI_TESTO = ['ragione_sociale', 'partita_iva', 'codice_fiscale', 'indirizzo', 'telefono', 'telefono_emergenza', 'email', 'pec', 'referente', 'iban', 'settore', 'note'];
const CAMPI_DATA = ['data_inizio', 'data_fine', 'scadenza_contratto'];

export const nomeFornitore = (f) => String(f?.ragione_sociale ?? '').trim() || f?.denominazione || '';

export function statoFornitore(f, oggi) {
  if (f?.data_fine && f.data_fine <= oggi) return { ...CESSATA };
  const chiave = Object.hasOwn(STATI_FORNITORE, f?.stato ?? '') ? f.stato : 'in_servizio';
  return { chiave, nome: STATI_FORNITORE[chiave] };
}

// → [{ fornitore, unite }] con le sole voci principali; chi punta a una voce che non c'è più resta principale.
export function elencoFornitori(fornitori) {
  const ids = new Set(fornitori.map((f) => f.id));
  const principale = (f) => !f.principale_id || !ids.has(f.principale_id);
  return fornitori.filter(principale)
    .map((fornitore) => ({ fornitore, unite: fornitori.filter((f) => f.principale_id === fornitore.id) }))
    .sort((a, b) => nomeFornitore(a.fornitore).localeCompare(nomeFornitore(b.fornitore), 'it', { numeric: true }));
}

// filtri vuoti = nessun filtro; `stato` può essere anche «cessata».
export function filtraFornitori(voci, { testo = '', tipo = '', stato = '' } = {}, oggi) {
  const cercato = normalizza(testo.trim());
  return voci.filter(({ fornitore: f, unite }) => {
    if (tipo && !(f.tipi_intervento ?? []).includes(tipo)) return false;
    if (stato && statoFornitore(f, oggi).chiave !== stato) return false;
    if (!cercato) return true;
    const dove = [nomeFornitore(f), f.denominazione, f.settore, f.referente, ...unite.map((u) => u.denominazione)];
    return dove.some((v) => normalizza(v).includes(cercato));
  });
}

const centesimi = (importo) => Math.round(Number(importo) * 100) || 0;

// Le spese dei rendiconti consuntivi pagate ai fornitori `ids` (la voce principale e quelle unite), anno per anno.
export function pagamentiPerAnno({ ids, spese, esercizi, conti }) {
  const annoConsuntivo = new Map(esercizi.filter((e) => e.tipo === 'consuntivo').map((e) => [e.id, e.anno]));
  const contoPerId = new Map(conti.map((c) => [c.id, c]));
  const cercati = new Set(ids);
  const anni = new Map();
  for (const s of spese) {
    if (!cercati.has(s.fornitore_id) || !annoConsuntivo.has(s.esercizio_id)) continue;
    const anno = annoConsuntivo.get(s.esercizio_id);
    if (!anni.has(anno)) anni.set(anno, { anno, centesimi: 0, voci: [] });
    const gruppo = anni.get(anno);
    const c = contoPerId.get(s.conto_id);
    gruppo.centesimi += centesimi(s.importo);
    gruppo.voci.push({ ...s, conto: c ? [c.gruppo, c.sottoconto].filter(Boolean).join(' — ') : '' });
  }
  const senzaData = (v) => v.data_pagamento === null || v.data_pagamento === undefined;
  const perData = (a, b) => senzaData(a) - senzaData(b) || String(a.data_pagamento ?? '').localeCompare(String(b.data_pagamento ?? ''));
  return [...anni.values()]
    .sort((a, b) => b.anno - a.anno)
    .map(({ anno, centesimi: c, voci }) => ({ anno, totale: c / 100, voci: voci.sort(perData) }));
}

// Le fatture dei fornitori `ids`, per anno di gestione, dalla più recente. Il totale è imponibile più IVA.
// `aRendiconto`: di quell'anno c'è già il consuntivo, quindi le stesse spese sono anche nei pagamenti (e non si sommano).
export function fatturePerAnno({ ids, fatture, esercizi }) {
  const consuntivi = new Set(esercizi.filter((e) => e.tipo === 'consuntivo').map((e) => e.anno));
  const cercati = new Set(ids);
  const anni = new Map();
  for (const f of fatture) {
    if (!cercati.has(f.fornitore_id)) continue;
    if (!anni.has(f.anno)) anni.set(f.anno, { anno: f.anno, aRendiconto: consuntivi.has(f.anno), centesimi: 0, voci: [] });
    const gruppo = anni.get(f.anno);
    const totale = centesimi(f.imponibile) + centesimi(f.iva);
    gruppo.centesimi += totale;
    gruppo.voci.push({ ...f, totale: totale / 100 });
  }
  const recenti = (a, b) => String(b.data).localeCompare(String(a.data)) || String(b.numero).localeCompare(String(a.numero), 'it', { numeric: true });
  return [...anni.values()]
    .sort((a, b) => b.anno - a.anno)
    .map(({ centesimi: c, voci, ...gruppo }) => ({ ...gruppo, totale: c / 100, voci: voci.sort(recenti) }));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// I campi del modulo → { valori pronti per il database, errori leggibili }. I campi vuoti sono sempre ammessi.
export function controllaFornitore(campi) {
  const valori = {};
  for (const c of [...CAMPI_TESTO, ...CAMPI_DATA]) valori[c] = String(campi[c] ?? '').trim() || null;
  const errori = [];
  if (!valori.ragione_sociale) errori.push('Manca la ragione sociale');
  if (valori.partita_iva) {
    valori.partita_iva = valori.partita_iva.replace(/^IT/i, '').replace(/[\s.]/g, '');
    if (!/^\d{11}$/.test(valori.partita_iva)) errori.push('La partita IVA ha 11 cifre');
  }
  if (valori.codice_fiscale) {
    valori.codice_fiscale = valori.codice_fiscale.replace(/\s/g, '').toUpperCase();
    if (!/^([A-Z0-9]{16}|\d{11})$/.test(valori.codice_fiscale)) errori.push('Il codice fiscale ha 16 caratteri (11 cifre per le società)');
  }
  if (valori.iban) {
    valori.iban = valori.iban.replace(/\s/g, '').toUpperCase();
    if (!/^IT\d{2}[A-Z]\d{10}[A-Z0-9]{12}$/.test(valori.iban)) errori.push('L\'IBAN italiano ha 27 caratteri e inizia con IT');
  }
  if (valori.email && !EMAIL.test(valori.email)) errori.push('L\'email non sembra scritta bene');
  if (valori.pec && !EMAIL.test(valori.pec)) errori.push('La PEC non sembra scritta bene');
  if (valori.data_inizio && valori.data_fine && valori.data_fine < valori.data_inizio) errori.push('La fine della collaborazione è prima dell\'inizio');
  const stato = String(campi.stato ?? '').trim() || 'in_servizio';
  if (!Object.hasOwn(STATI_FORNITORE, stato)) errori.push('Stato sconosciuto: scegline uno dall\'elenco');
  valori.stato = stato;
  valori.tipi_intervento = [...new Set((campi.tipi_intervento ?? []).filter((t) => Object.hasOwn(TIPI_INTERVENTO, t)))];
  return { valori, errori };
}

const chiaveNome = (nome) => normalizza(nome).replace(/[^a-z0-9]/g, '');

// Il nome è già di un altro fornitore (come denominazione del rendiconto o come ragione sociale)?
export function nomeGiaUsato(nome, fornitori, escludiId = null) {
  const cercato = chiaveNome(nome);
  if (!cercato) return false;
  return fornitori.some((f) => f.id !== escludiId && [f.denominazione, f.ragione_sociale].some((n) => n && chiaveNome(n) === cercato));
}

// Il nome salvato dalla scheda `scheda` (null = fornitore nuovo) è un doppione? Se la scheda tiene il suo nome non lo è
// mai, anche quando nei rendiconti c'è un'altra voce simile (da unire); le voci già unite a lei non contano.
export function nomeDoppio(nome, fornitori, scheda = null) {
  if (scheda && [nomeFornitore(scheda), scheda.denominazione].some((n) => n && chiaveNome(n) === chiaveNome(nome))) return false;
  const altri = scheda ? fornitori.filter((f) => f.id !== scheda.id && f.principale_id !== scheda.id) : fornitori;
  return nomeGiaUsato(nome, altri);
}

// Un campo telefono può avere più numeri («02 1234567 / 333 7654321»): uno per link tel:.
export const numeriTelefono = (testo) => String(testo ?? '').split(/[/,;]/)
  .map((pezzo) => pezzo.replace(/[^\d+]/g, '')).filter((n) => /\d{3,}/.test(n));

// Unisce la voce `sorgenteId` (e quelle già unite a lei) alla voce principale `destinazioneId`.
// → gli aggiornamenti da fare [{ id, principale_id }]. Mai una catena: la destinazione deve essere principale.
export function unisci(destinazioneId, sorgenteId, fornitori) {
  const destinazione = fornitori.find((f) => f.id === destinazioneId);
  const sorgente = fornitori.find((f) => f.id === sorgenteId);
  if (!destinazione || !sorgente) throw new Error('Fornitore non trovato: ricarica la pagina.');
  if (destinazioneId === sorgenteId) throw new Error('Una voce non si unisce a sé stessa.');
  if (destinazione.principale_id && fornitori.some((f) => f.id === destinazione.principale_id)) {
    throw new Error('Questa voce è già unita a un\'altra: unisci alla voce principale.');
  }
  const unite = fornitori.filter((f) => f.principale_id === sorgenteId && f.id !== destinazioneId);
  return [sorgente, ...unite].map((f) => ({ id: f.id, principale_id: destinazioneId }));
}

// Si elimina solo una voce senza spese, pagamenti, fatture, documenti e voci unite: le altre si chiudono con la data di fine.
export const eliminabile = (id, { spese, pagamenti = [], fatture, documenti, fornitori }) => ![...spese, ...pagamenti, ...fatture, ...documenti].some((r) => r.fornitore_id === id)
  && !fornitori.some((f) => f.principale_id === id);

// L'errore dice che nel database manca la migrazione 022 (colonne nuove o tipi di documento nuovi)?
export function mancaMigrazione(errore) {
  const messaggio = String(errore?.message ?? '');
  return /documenti_tipo_check/.test(messaggio)
    || (/(tipi_intervento|principale_id|ragione_sociale|telefono_emergenza|fornitore_id|fornitori\.stato)/i.test(messaggio) && /(does not exist|schema cache|column)/i.test(messaggio));
}

// I fornitori letti non hanno le colonne della scheda: il database è ancora senza la migrazione 022.
export const schedaAssente = (fornitori) => fornitori.length > 0 && !Object.hasOwn(fornitori[0], 'tipi_intervento');

export const AVVISO_MIGRAZIONE = 'Nel database manca la migrazione 022_fornitori: lanciala dal SQL Editor di Supabase, poi ricarica la pagina.';
export const AVVISO_FATTURE = AVVISO_MIGRAZIONE.replace('022_fornitori', '027_fatture');

// L'errore dice che nel database manca la tabella delle fatture (migrazione 027)?
const mancaTabellaFatture = (messaggio) => /public\.fatture\b/.test(messaggio) && /(does not exist|schema cache)/i.test(messaggio);

// Un errore del deposito → la frase da mostrare.
export function spiegaErrore(errore) {
  const messaggio = String(errore?.message ?? errore ?? '');
  // Postgres grezzo, il deposito Supabase («questi dati», codice 23505) e quello della modalità prova
  if (/duplicate key|unique constraint|esiste già una riga con (denominazione|questi dati)/i.test(messaggio)) return 'Esiste già un fornitore con questo nome.';
  if (mancaTabellaFatture(messaggio)) return AVVISO_FATTURE;
  if (mancaMigrazione(errore)) return AVVISO_MIGRAZIONE;
  return messaggio;
}
