// Il deposito verso Supabase (interfaccia in deposito.js). Riceve il client già creato (deposito-supabase.js),
// così si prova anche con un client finto. Lavora sempre nel condominio corrente (vedi nel-condominio.js).
import {
  richiediCondominio, validaCondominio, richiediTabella, righeNelCondominio, chiaveNelCondominio,
  valoriSenzaCondominio, percorsoNelCondominio, controllaPercorso, controllaPercorsoVecchio,
} from './nel-condominio.js';

// L'API restituisce al massimo 1000 righe per richiesta: si legge a pagine.
const PAGINA = 1000;
// Per leggere a pagine serve un ordine stabile: la chiave primaria. Dove non è indicata è `id`.
const CHIAVE_PRIMARIA = {
  millesimi: ['unita_id', 'tabella_id'],
  rate: ['posizione_id', 'numero'],
  presenze: ['assemblea_id', 'testa_id'],
  voti: ['punto_id', 'testa_id'],
};
// Durata degli indirizzi temporanei dei file, in secondi.
const DURATA_URL = 300;

const CODICI = {
  23505: 'esiste già una riga con questi dati',
  23503: 'la riga è collegata ad altri dati e non si può togliere o non trova il dato a cui si riferisce',
  23514: 'un valore non è tra quelli ammessi',
  42501: 'non hai il permesso per questa operazione (mandato di consigliere scaduto?)',
  PGRST301: 'la sessione è scaduta: esci e rientra',
};

// Ogni errore diventa un Error con un messaggio che si può mostrare a chi usa il portale.
function leggibile(dove, errore) {
  const testo = String(errore?.message ?? errore ?? '');
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(testo)) {
    return new Error(`${dove}: connessione assente, l'operazione non è stata eseguita.`);
  }
  return new Error(`${dove}: ${CODICI[errore?.code] ?? (testo || 'errore sconosciuto')}`);
}

// supabase-js restituisce { data, error } ma se manca la rete può anche lanciare: si coprono entrambi i casi.
async function esegui(dove, richiesta) {
  let risposta;
  try {
    risposta = await richiesta();
  } catch (errore) {
    throw leggibile(dove, errore);
  }
  if (risposta.error) throw leggibile(dove, risposta.error);
  return risposta;
}

function conChiave(chiave) {
  if (!chiave || !Object.keys(chiave).length) throw new Error('Serve una chiave: senza, l\'operazione toccherebbe tutte le righe.');
}

export function creaDepositoSupabase(client) {
  let corrente = null;
  let altri = []; // gli altri condomini dell'utente: un loro id in testa a un percorso non è un file da spostare
  // Prima di ogni richiesta: un condominio scelto e una tabella del condominio.
  const pronto = (tabella) => {
    richiediCondominio(corrente);
    if (tabella !== undefined) richiediTabella(tabella);
    return corrente;
  };

  return {
    impostaCondominio(id, condominiNoti = []) {
      corrente = validaCondominio(id);
      altri = [...condominiNoti];
    },
    condominioCorrente() { return corrente; },

    async leggi(tabella, filtri = {}) {
      const condominio = pronto(tabella);
      // un elenco vuoto di valori ammessi non può dare righe: inutile chiedere
      if (Object.values(filtri).some((v) => Array.isArray(v) && !v.length)) return [];
      const righe = [];
      for (let da = 0; ; da += PAGINA) {
        const { data } = await esegui(tabella, () => {
          let domanda = client.from(tabella).select('*').eq('condominio_id', condominio);
          for (const [colonna, valore] of Object.entries(filtri)) {
            domanda = Array.isArray(valore) ? domanda.in(colonna, valore) : domanda.eq(colonna, valore);
          }
          for (const colonna of CHIAVE_PRIMARIA[tabella] ?? ['id']) domanda = domanda.order(colonna);
          return domanda.range(da, da + PAGINA - 1);
        });
        righe.push(...data);
        if (data.length < PAGINA) return righe;
      }
    },

    async inserisci(tabella, righe) {
      const condominio = pronto(tabella);
      if (!righe.length) return [];
      const marcate = righeNelCondominio(tabella, righe, condominio);
      const { data } = await esegui(tabella, () => client.from(tabella).insert(marcate).select());
      return data;
    },

    async aggiorna(tabella, chiave, valori) {
      const condominio = pronto(tabella);
      conChiave(chiave);
      valoriSenzaCondominio(tabella, valori, condominio);
      const nelCondominio = chiaveNelCondominio(chiave, condominio);
      if (!nelCondominio) return [];
      const { data } = await esegui(tabella, () => client.from(tabella).update(valori).match(nelCondominio).select());
      return data;
    },

    // Le colonne chiave restano quelle indicate (chiavi primarie o id): una riga con la stessa chiave
    // in un altro condominio la respingono le regole RLS del database.
    async salva(tabella, righe, colonneChiave) {
      const condominio = pronto(tabella);
      if (!colonneChiave?.length) throw new Error('Servono le colonne chiave per sapere quali righe esistono già.');
      if (!righe.length) return [];
      const marcate = righeNelCondominio(tabella, righe, condominio);
      const { data } = await esegui(tabella, () => client.from(tabella).upsert(marcate, { onConflict: colonneChiave.join(',') }).select());
      return data;
    },

    async elimina(tabella, chiave) {
      const condominio = pronto(tabella);
      conChiave(chiave);
      const nelCondominio = chiaveNelCondominio(chiave, condominio);
      if (!nelCondominio) return 0;
      const { count } = await esegui(tabella, () => client.from(tabella).delete({ count: 'exact' }).match(nelCondominio));
      return count ?? 0;
    },

    // `percorso` è relativo al condominio; restituisce il percorso salvato, con il prefisso.
    async caricaFile(bucket, percorso, file) {
      const completo = percorsoNelCondominio(pronto(), percorso);
      const { data } = await esegui(`Archivio ${bucket}`, () =>
        client.storage.from(bucket).upload(completo, file, { upsert: true, contentType: file.type || undefined }));
      return data.path;
    },

    async urlFile(bucket, percorso) {
      controllaPercorso(percorso, pronto());
      const { data } = await esegui(`Archivio ${bucket}`, () => client.storage.from(bucket).createSignedUrl(percorso, DURATA_URL));
      return data.signedUrl;
    },

    async eliminaFile(bucket, percorso) {
      controllaPercorso(percorso, pronto());
      await esegui(`Archivio ${bucket}`, () => client.storage.from(bucket).remove([percorso]));
    },

    // Porta un file salvato senza prefisso (prima dei più condomini) sotto «<condominio>/<da>», in quest'ordine:
    // copia → verifica che il nuovo si apra → `aggiornaRiferimento(nuovo)` (la riga che lo usa) → cancella il vecchio.
    // Se un passo fallisce ci si ferma e il vecchio resta. Un file di arrivo già presente vale come copiato,
    // così lo spostamento si può ripetere senza danni. Il vecchio percorso, apposta, non deve avere il prefisso.
    async spostaNelCondominio(bucket, da, aggiornaRiferimento) {
      const corrente = pronto();
      controllaPercorsoVecchio(da, corrente, altri);
      const nuovo = percorsoNelCondominio(corrente, da);
      const archivio = client.storage.from(bucket);
      const dove = `Archivio ${bucket}`;
      await esegui(dove, async () => {
        const risposta = await archivio.copy(da, nuovo);
        const giaPresente = /already exists|duplicate/i.test(String(risposta.error?.message ?? '')) || String(risposta.error?.statusCode) === '409';
        return giaPresente ? { data: null, error: null } : risposta;
      });
      await esegui(dove, () => archivio.createSignedUrl(nuovo, 60));
      await aggiornaRiferimento(nuovo);
      await esegui(dove, () => archivio.remove([da]));
      return nuovo;
    },

    // Inserimenti e modifiche filtrati sul condominio. Le cancellazioni non si possono filtrare (limite di Supabase
    // Realtime): arrivano tutte, ma la callback riceve solo il nome della tabella e la pagina rilegge dal deposito.
    ascolta(tabelle, callback) {
      const condominio = pronto();
      for (const tabella of tabelle) richiediTabella(tabella);
      let canale = client.channel(`modifiche-${crypto.randomUUID()}`);
      for (const tabella of tabelle) {
        const filtro = { schema: 'public', table: tabella, filter: `condominio_id=eq.${condominio}` };
        canale = canale
          .on('postgres_changes', { event: 'INSERT', ...filtro }, () => callback(tabella))
          .on('postgres_changes', { event: 'UPDATE', ...filtro }, () => callback(tabella))
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: tabella }, () => callback(tabella));
      }
      canale.subscribe();
      return () => { client.removeChannel(canale); };
    },
  };
}
