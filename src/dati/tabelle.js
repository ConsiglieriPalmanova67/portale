// Il condominio n. 1 (il nostro): id fisso dato dalla migrazione 023.
export const CONDOMINIO_1 = '00000000-0000-4000-8000-000000000001';

// Le tabelle a cui la tappa 1 (migrazioni 024 e 025) ha dato la colonna condominio_id, in ordine alfabetico.
// Questo elenco non cambia più: i test lo confrontano con le migrazioni 001-025 e con gli script di verifica.
export const TABELLE_TAPPA_1 = Object.freeze([
  'amministratori', 'assemblee', 'bozze_verbale', 'consiglieri', 'conti', 'custodi', 'deleghe', 'documenti',
  'esercizi', 'estrazioni', 'estrazioni_blocchi', 'fornitori', 'millesimi', 'partite_terzi',
  'posizioni', 'presenze', 'punti_odg', 'rate', 'referenti_amministratore', 'registrazioni',
  'siti_collegati', 'soggetti', 'spese', 'stato_patrimoniale', 'tabelle_millesimali',
  'teste_assemblea', 'titolarita', 'todo', 'unita', 'verbali', 'voti',
]);

// Tutte le tabelle i cui dati appartengono a un condominio: quelle della tappa 1 e quelle nate dopo (dalla 027),
// che ricevono colonna, regola e trigger dalla loro stessa migrazione. Una tabella nuova si aggiunge qui.
export const TABELLE_DEL_CONDOMINIO = Object.freeze([...TABELLE_TAPPA_1, 'fatture', 'pagamenti', 'quote_pagamento', 'coordinate_bancarie'].sort());
