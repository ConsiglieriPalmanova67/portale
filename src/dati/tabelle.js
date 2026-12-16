// Il condominio n. 1 (il nostro): id fisso dato dalla migrazione 023.
export const CONDOMINIO_1 = '00000000-0000-4000-8000-000000000001';

// Le tabelle i cui dati appartengono a un condominio (colonna condominio_id, migrazione 024),
// in ordine alfabetico. Un test le confronta con le tabelle create dalle migrazioni.
export const TABELLE_DEL_CONDOMINIO = Object.freeze([
  'amministratori', 'assemblee', 'bozze_verbale', 'consiglieri', 'conti', 'custodi', 'deleghe', 'documenti',
  'esercizi', 'estrazioni', 'estrazioni_blocchi', 'fornitori', 'millesimi', 'partite_terzi',
  'posizioni', 'presenze', 'punti_odg', 'rate', 'referenti_amministratore', 'registrazioni',
  'siti_collegati', 'soggetti', 'spese', 'stato_patrimoniale', 'tabelle_millesimali',
  'teste_assemblea', 'titolarita', 'todo', 'unita', 'verbali', 'voti',
]);
