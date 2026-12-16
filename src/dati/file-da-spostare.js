// I file di un condominio salvati prima dei più condomini, senza il prefisso «<id del condominio>/»:
// la pagina di manutenzione (pagine/manutenzione-file.js) li sposta sotto il prefisso, uno per uno.

// tabella, colonna con il percorso salvato, archivio (bucket) in cui sta il file
const COLONNE = [
  ['documenti', 'file_path', 'documenti'],
  ['verbali', 'file_path', 'verbali'],
  ['assemblee', 'convocazione_path', 'verbali'],
  ['deleghe', 'scansione_path', 'deleghe'],
];

// `righe`: { documenti, verbali, assemblee, deleghe, registrazioni } del condominio.
// → [{ tabella, id, colonna, bucket, percorso }] dei percorsi che non iniziano con il prefisso del condominio.
export function fileDaSpostare(righe, condominioId) {
  if (!condominioId) throw new Error('Nessun condominio scelto.');
  const prefisso = `${condominioId}/`;
  const senzaPrefisso = (percorso) => Boolean(percorso) && !percorso.startsWith(prefisso);
  // le registrazioni non hanno un archivio definito (migrazione 002): meglio fermarsi che indovinarlo
  if ((righe.registrazioni ?? []).some((r) => senzaPrefisso(r.file_path))) {
    throw new Error('registrazioni: ci sono file senza prefisso ma nessun archivio è definito per loro; vanno spostati a mano.');
  }
  return COLONNE.flatMap(([tabella, colonna, bucket]) => (righe[tabella] ?? [])
    .filter((riga) => senzaPrefisso(riga[colonna]))
    .map((riga) => ({ tabella, id: riga.id, colonna, bucket, percorso: riga[colonna] })));
}

// Sposta i file dell'elenco uno per uno (deposito.spostaNelCondominio): la riga si aggiorna solo dopo la copia
// verificata, il vecchio si cancella solo dopo la riga. Un errore non ferma gli altri: si raccoglie con il percorso.
// `avanza(fatti, totale)` dopo ogni file. → { spostati, errori: [{ percorso, messaggio }] }
export async function spostaTutti(deposito, elenco, avanza = () => {}) {
  let spostati = 0;
  const errori = [];
  for (const [i, f] of elenco.entries()) {
    try {
      await deposito.spostaNelCondominio(f.bucket, f.percorso, async (nuovo) => {
        const aggiornate = await deposito.aggiorna(f.tabella, { id: f.id }, { [f.colonna]: nuovo });
        if (aggiornate.length !== 1) throw new Error(`${f.tabella}: la riga ${f.id} non c'è più.`);
      });
      spostati += 1;
    } catch (errore) {
      errori.push({ percorso: f.percorso, messaggio: errore.message });
    }
    avanza(i + 1, elenco.length);
  }
  return { spostati, errori };
}
