// Regole comuni ai due depositi (deposito-prova.js e deposito-remoto.js) per lavorare in un solo condominio:
// ogni lettura e scrittura porta il condominio corrente, ogni file sta sotto «<id del condominio>/».
import { TABELLE_DEL_CONDOMINIO } from './tabelle.js';

const DEL_CONDOMINIO = new Set(TABELLE_DEL_CONDOMINIO);

export const eDelCondominio = (tabella) => DEL_CONDOMINIO.has(tabella);

export function richiediCondominio(corrente) {
  if (!corrente) throw new Error('Nessun condominio scelto.');
  return corrente;
}

export function validaCondominio(id) {
  if (typeof id !== 'string' || !id.trim()) throw new Error('Serve l\'id del condominio.');
  return id;
}

// Solo le tabelle del condominio passano dal deposito: una tabella nuova si aggiunge a TABELLE_DEL_CONDOMINIO apposta.
export function richiediTabella(tabella) {
  if (!eDelCondominio(tabella)) throw new Error(`${tabella}: non è una tabella del condominio.`);
}

// Le righe da scrivere, con il condominio corrente. Una riga di un altro condominio è un errore, non si corregge.
export function righeNelCondominio(tabella, righe, corrente) {
  return righe.map((riga) => {
    if (riga.condominio_id !== undefined && riga.condominio_id !== null && riga.condominio_id !== corrente) {
      throw new Error(`${tabella}: riga di un altro condominio.`);
    }
    return { ...riga, condominio_id: corrente };
  });
}

// La chiave di aggiorna/elimina ristretta al condominio corrente; null se chiede righe di un altro condominio.
export function chiaveNelCondominio(chiave, corrente) {
  if ('condominio_id' in chiave && chiave.condominio_id !== corrente) return null;
  return { ...chiave, condominio_id: corrente };
}

export function valoriSenzaCondominio(tabella, valori, corrente) {
  if ('condominio_id' in valori && valori.condominio_id !== corrente) {
    throw new Error(`${tabella}: il condominio di una riga non si cambia.`);
  }
}

// Il percorso relativo preparato dalle pagine diventa quello salvato, sotto il prefisso del condominio.
export const percorsoNelCondominio = (corrente, percorso) => `${corrente}/${percorso}`;

// Si spostano solo i file salvati prima dei più condomini: percorso relativo, senza «..», che non comincia
// con l'id del condominio corrente (già spostato) né con quello di un altro condominio noto (`altri`, quelli
// dell'utente). Un uuid in testa da solo non basta: verbali e scansioni delle deleghe stanno sotto l'id
// dell'assemblea («<assemblea>/<id>.pdf»). Come nel database (condominio_del_percorso), conta se è un condominio.
// Il database lo impedirebbe comunque (regole RLS dell'archivio): qui ci si ferma prima di chiedere.
export function controllaPercorsoVecchio(percorso, corrente, altri = []) {
  const segmenti = typeof percorso === 'string' ? percorso.split('/') : [];
  const condomini = new Set([corrente, ...altri].filter(Boolean).map((id) => String(id).toLowerCase()));
  if (!percorso || percorso.startsWith('/') || segmenti.includes('..') || condomini.has(segmenti[0].toLowerCase())) {
    throw new Error('Archivio: questo non è un file da spostare.');
  }
}

// Un percorso salvato si apre o si toglie solo se è del condominio corrente.
export function controllaPercorso(percorso, corrente) {
  if (typeof percorso !== 'string' || !percorso.startsWith(`${corrente}/`)) {
    throw new Error('Archivio: il file non è di questo condominio.');
  }
}
