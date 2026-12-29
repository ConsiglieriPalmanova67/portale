// Deposito in memoria per la modalità prova e per i test: stessa interfaccia di deposito-supabase.js
// (vedi deposito.js), nessuna rete. Imita del database quel che serve a non scoprire gli errori
// solo sui dati veri: id generati, valori predefiniti, vincoli di unicità, eliminazioni a cascata,
// e il condominio corrente (vedi nel-condominio.js) con le regole che nel database fanno RLS e chiavi composte.
import {
  eDelCondominio, richiediCondominio, validaCondominio, richiediTabella, righeNelCondominio, chiaveNelCondominio,
  valoriSenzaCondominio, percorsoNelCondominio, controllaPercorso, controllaPercorsoVecchio,
} from './nel-condominio.js';

// Tabelle con chiave primaria composta: non hanno la colonna id.
const SENZA_ID = new Set(['millesimi', 'rate', 'presenze', 'voti']);

const PREDEFINITI = {
  assemblee: () => ({
    convocazione: 'seconda', stato: 'bozza', luogo: null, ora: null, prima_data: null, prima_ora: null, prima_luogo: null,
    data_lettera: null, convocazione_path: null, ora_apertura: null, ora_appello: null, ora_chiusura: null,
  }),
  punti_odg: () => ({ tipo: 'delibera', candidati: [] }),
  presenze: () => ({ stato: 'assente' }),
  deleghe: () => ({ amministratore: false, ora_registrazione: new Date().toISOString() }),
  verbali: () => ({ stato: 'bozza' }),
  todo: () => ({ stato: 'aperto' }),
  documenti: () => ({ anno: null, data_documento: null, assemblea_id: null, nome_file: null, note: null, fornitore_id: null, creato_il: new Date().toISOString() }),
  fornitori: () => ({ tipi_intervento: [], stato: 'in_servizio', principale_id: null }),
  custodi: () => ({ inizio_rapporto: null, fine_rapporto: null, email: null, telefono: null, cellulare: null, orari: [], orari_note: null, note: null }),
  fatture: () => ({ protocollo: null, descrizione: null }),
  pagamenti: () => ({
    fornitore_id: null, fornitura: null, protocollo: null, numero_fattura: null, data_fattura: null, data_pagamento: null,
    da_confermare: false, note: null, spesa_id: null, fattura_id: null,
  }),
  quote_pagamento: () => ({ tabella_id: null, unita_id: null, peso: 1 }),
  coordinate_bancarie: () => ({ banca: null, causale: null, note: null }),
  partite_terzi: () => ({ controparte: null, protocollo: null }),
  estrazioni: () => ({ tipo: 'fascicolo_rendiconto', stato: 'indice', modello: null, pagine: null, mappa: null, correzioni: {}, token_ingresso: 0, token_uscita: 0, creato_il: new Date().toISOString() }),
  estrazioni_blocchi: () => ({ parte: null, stato: 'in_attesa', dati: null, errore: null, tentativi: 0, token_ingresso: 0, token_uscita: 0 }),
};

// Come nel database: codici e nomi unici dentro ogni condominio (migrazione 024). Un valore vuoto non conta (NULL).
const UNICI = {
  unita: [['condominio_id', 'codice']],
  tabelle_millesimali: [['condominio_id', 'nome']],
  esercizi: [['condominio_id', 'anno', 'tipo']],
  conti: [['condominio_id', 'gruppo', 'sottoconto']],
  fornitori: [['condominio_id', 'denominazione']],
  consiglieri: [['condominio_id', 'utente_id']],
  fatture: [['condominio_id', 'fornitore_id', 'numero', 'data']],
  pagamenti: [['spesa_id']],
  quote_pagamento: [['pagamento_id', 'tabella_id'], ['pagamento_id', 'unita_id']],
  coordinate_bancarie: [['condominio_id', 'iban']],
  teste_assemblea: [['assemblea_id', 'chiave']],
  punti_odg: [['assemblea_id', 'ordine']],
  presenze: [['assemblea_id', 'testa_id']],
  deleghe: [['assemblea_id', 'delegante_testa_id']],
  voti: [['punto_id', 'testa_id']],
  stato_patrimoniale: [['esercizio_id', 'lato', 'ordine']],
  estrazioni_blocchi: [['estrazione_id', 'sezione', 'pagina_da']],
  posizioni: [['unita_id', 'esercizio_id', 'soggetto_id', 'ruolo']],
};

// colonna → valori ammessi (i vincoli "check" del database)
const AMMESSI = {
  documenti: { tipo: ['rendiconto', 'preventivo', 'riparto', 'verbale', 'convocazione', 'regolamento', 'comunicazione', 'fattura', 'contratto', 'altro'] },
  fornitori: { stato: ['in_servizio', 'da_recuperare', 'da_verificare'] },
  // vuota = etichetta ricavata dal collegamento all'assemblea (vedi etichettaTodo)
  todo: { etichetta: [null, undefined, 'segnalazione', 'deliberato'] },
  stato_patrimoniale: { lato: ['attivita', 'passivita'] },
  partite_terzi: { tipo: ['credito', 'debito'] },
  estrazioni: { tipo: ['fascicolo_rendiconto', 'verbale'], stato: ['indice', 'lettura', 'revisione', 'importata', 'annullata'] },
  estrazioni_blocchi: { stato: ['in_attesa', 'in_corso', 'fatto', 'errore'] },
};
// colonne che non possono restare vuote
const OBBLIGATORI = { documenti: ['titolo', 'tipo', 'file_path'], custodi: ['nominativo'], fatture: ['fornitore_id', 'anno', 'numero', 'data', 'imponibile', 'iva'], pagamenti: ['anno', 'descrizione', 'importo'], quote_pagamento: ['pagamento_id', 'peso'], coordinate_bancarie: ['intestatario', 'iban'], estrazioni: ['documento_id', 'anno'], estrazioni_blocchi: ['estrazione_id', 'sezione', 'pagina_da', 'pagina_a'] };

// tabella eliminata → [tabella figlia, colonna che la collega]
const CASCATA = {
  assemblee: [['teste_assemblea', 'assemblea_id'], ['punti_odg', 'assemblea_id'], ['presenze', 'assemblea_id'], ['deleghe', 'assemblea_id'], ['verbali', 'assemblea_id']],
  teste_assemblea: [['presenze', 'testa_id'], ['deleghe', 'delegante_testa_id'], ['voti', 'testa_id']],
  punti_odg: [['voti', 'punto_id']],
  esercizi: [['stato_patrimoniale', 'esercizio_id'], ['partite_terzi', 'esercizio_id'], ['spese', 'esercizio_id'], ['posizioni', 'esercizio_id']],
  posizioni: [['rate', 'posizione_id']],
  pagamenti: [['quote_pagamento', 'pagamento_id']],
  documenti: [['estrazioni', 'documento_id']],
  estrazioni: [['estrazioni_blocchi', 'estrazione_id']],
};
// tabella eliminata → [tabella collegata, colonna che viene svuotata] ("on delete set null")
const SVUOTA = {
  assemblee: [['documenti', 'assemblea_id'], ['todo', 'assemblea_id']],
  punti_odg: [['todo', 'punto_id']],
  spese: [['pagamenti', 'spesa_id']],
  fatture: [['pagamenti', 'fattura_id']],
};

const copia = (valore) => structuredClone(valore);
const corrisponde = (riga, filtri) => Object.entries(filtri).every(([colonna, valore]) =>
  (Array.isArray(valore) ? valore.includes(riga[colonna]) : riga[colonna] === valore));

// `fileIniziali`: { 'bucket/percorso': contenuto } per i file già in archivio nei dati di prova
// (il percorso comincia con l'id del condominio, come nell'archivio vero).
// `condominio`: il condominio corrente da subito; le righe iniziali senza condominio_id vanno in quello.
export function creaDepositoProva(iniziali = {}, fileIniziali = {}, { condominio = null } = {}) {
  const tabelle = new Map(Object.entries(copia(iniziali)).map(([tabella, righe]) => [tabella,
    condominio && eDelCondominio(tabella) ? righe.map((r) => (r.condominio_id ? r : { ...r, condominio_id: condominio })) : righe]));
  const file = new Map(Object.entries(fileIniziali));
  const ascoltatori = new Set();
  let corrente = condominio ? validaCondominio(condominio) : null;
  let altri = []; // come in deposito-remoto.js: gli altri condomini dell'utente
  // Prima di ogni operazione: un condominio scelto e una tabella del condominio.
  const pronto = (tabella) => {
    richiediCondominio(corrente);
    if (tabella !== undefined) richiediTabella(tabella);
    return corrente;
  };
  const delCorrente = (riga) => riga.condominio_id === corrente;

  const righeDi = (tabella) => {
    if (!tabelle.has(tabella)) tabelle.set(tabella, []);
    return tabelle.get(tabella);
  };

  function controllaUnicita(tabella, righe) {
    const vincoli = [...(UNICI[tabella] ?? []), ...(SENZA_ID.has(tabella) ? [] : [['id']])];
    for (const colonne of vincoli) {
      const viste = new Set();
      for (const riga of righe) {
        if (colonne.some((c) => riga[c] === null || riga[c] === undefined)) continue;
        const chiave = JSON.stringify(colonne.map((c) => riga[c]));
        if (viste.has(chiave)) throw new Error(`${tabella}: esiste già una riga con ${colonne.join(' e ')} uguali.`);
        viste.add(chiave);
      }
    }
    for (const riga of righe) {
      for (const colonna of OBBLIGATORI[tabella] ?? []) {
        if (riga[colonna] === null || riga[colonna] === undefined || riga[colonna] === '') throw new Error(`${tabella}: manca ${colonna}.`);
      }
      for (const [colonna, valori] of Object.entries(AMMESSI[tabella] ?? {})) {
        if (!valori.includes(riga[colonna])) throw new Error(`${tabella}: ${colonna} non è tra i valori ammessi.`);
      }
    }
    if (tabella === 'quote_pagamento') {
      for (const q of righe) {
        if (Boolean(q.tabella_id) === Boolean(q.unita_id)) throw new Error('quote_pagamento: serve una colonna di millesimi oppure una unità.');
        if (!(Number(q.peso) > 0)) throw new Error('quote_pagamento: il peso deve essere maggiore di zero.');
      }
    }
    if (tabella === 'deleghe') {
      for (const d of righe) {
        if (!d.delegato_testa_id && !d.delegato_esterno) throw new Error('deleghe: manca il delegato.');
        if (d.delegato_testa_id && d.delegato_testa_id === d.delegante_testa_id) throw new Error('deleghe: una testa non può delegare sé stessa.');
      }
    }
  }

  // Le scritture lavorano su una copia e la sostituiscono solo se i vincoli reggono: o tutto o niente.
  function scrivi(tabella, modifica) {
    const bozza = copia(righeDi(tabella));
    const risultato = modifica(bozza);
    controllaUnicita(tabella, bozza);
    tabelle.set(tabella, bozza);
    return risultato;
  }

  function avvisa(tabella) {
    for (const a of ascoltatori) {
      if (a.tabelle.has(tabella)) queueMicrotask(() => ascoltatori.has(a) && a.callback(tabella));
    }
  }

  const nuovaRiga = (tabella, riga) => ({
    ...(SENZA_ID.has(tabella) ? {} : { id: crypto.randomUUID() }),
    ...(PREDEFINITI[tabella]?.() ?? {}),
    ...copia(riga),
  });

  const conChiave = (chiave) => {
    if (!chiave || !Object.keys(chiave).length) throw new Error('Serve una chiave: senza, l\'operazione toccherebbe tutte le righe.');
  };

  function eliminaRighe(tabella, filtri) {
    const tolte = righeDi(tabella).filter((r) => corrisponde(r, filtri));
    if (!tolte.length) return 0;
    tabelle.set(tabella, righeDi(tabella).filter((r) => !corrisponde(r, filtri)));
    for (const [figlia, colonna] of CASCATA[tabella] ?? []) {
      eliminaRighe(figlia, { [colonna]: tolte.map((r) => r.id) });
    }
    for (const [collegata, colonna] of SVUOTA[tabella] ?? []) {
      const orfane = righeDi(collegata).filter((r) => tolte.some((t) => t.id === r[colonna]));
      for (const r of orfane) r[colonna] = null;
      if (orfane.length) avvisa(collegata);
    }
    avvisa(tabella);
    return tolte.length;
  }

  return {
    impostaCondominio(id, condominiNoti = []) {
      corrente = validaCondominio(id);
      altri = [...condominiNoti];
    },
    condominioCorrente() { return corrente; },

    async leggi(tabella, filtri = {}) {
      pronto(tabella);
      return copia(righeDi(tabella).filter((r) => delCorrente(r) && corrisponde(r, filtri)));
    },

    async inserisci(tabella, righe) {
      const marcate = righeNelCondominio(tabella, righe, pronto(tabella));
      const nuove = scrivi(tabella, (bozza) => {
        const aggiunte = marcate.map((r) => nuovaRiga(tabella, r));
        bozza.push(...aggiunte);
        return aggiunte;
      });
      if (nuove.length) avvisa(tabella);
      return copia(nuove);
    },

    async aggiorna(tabella, chiave, valori) {
      const condominio = pronto(tabella);
      conChiave(chiave);
      valoriSenzaCondominio(tabella, valori, condominio);
      const nelCondominio = chiaveNelCondominio(chiave, condominio);
      if (!nelCondominio) return [];
      const aggiornate = scrivi(tabella, (bozza) => bozza.filter((r) => corrisponde(r, nelCondominio)).map((r) => Object.assign(r, copia(valori))));
      if (aggiornate.length) avvisa(tabella);
      return copia(aggiornate);
    },

    // Una riga con la stessa chiave in un altro condominio non si tocca: nel database la ferma la regola RLS.
    async salva(tabella, righe, colonneChiave) {
      const condominio = pronto(tabella);
      if (!colonneChiave?.length) throw new Error('Servono le colonne chiave per sapere quali righe esistono già.');
      const marcate = righeNelCondominio(tabella, righe, condominio);
      const salvate = scrivi(tabella, (bozza) => marcate.map((riga) => {
        const esistente = bozza.find((r) => colonneChiave.every((c) => r[c] === riga[c]));
        if (esistente && !delCorrente(esistente)) throw new Error(`${tabella}: la riga esiste in un altro condominio.`);
        if (esistente) return Object.assign(esistente, copia(riga));
        const nuova = nuovaRiga(tabella, riga);
        bozza.push(nuova);
        return nuova;
      }));
      if (salvate.length) avvisa(tabella);
      return copia(salvate);
    },

    async elimina(tabella, chiave) {
      const condominio = pronto(tabella);
      conChiave(chiave);
      const nelCondominio = chiaveNelCondominio(chiave, condominio);
      return nelCondominio ? eliminaRighe(tabella, nelCondominio) : 0;
    },

    // `percorso` è relativo al condominio; restituisce il percorso salvato, con il prefisso.
    async caricaFile(bucket, percorso, contenuto) {
      const completo = percorsoNelCondominio(pronto(), percorso);
      file.set(`${bucket}/${completo}`, contenuto);
      return completo;
    },

    async urlFile(bucket, percorso) {
      controllaPercorso(percorso, pronto());
      const contenuto = file.get(`${bucket}/${percorso}`);
      if (!contenuto) throw new Error(`File non trovato: ${percorso}`);
      return URL.createObjectURL(contenuto);
    },

    async eliminaFile(bucket, percorso) {
      controllaPercorso(percorso, pronto());
      file.delete(`${bucket}/${percorso}`);
    },

    // Come in deposito-remoto.js: copia → verifica → aggiornaRiferimento(nuovo) → cancella il vecchio.
    async spostaNelCondominio(bucket, da, aggiornaRiferimento) {
      const corrente = pronto();
      controllaPercorsoVecchio(da, corrente, altri);
      const nuovo = percorsoNelCondominio(corrente, da);
      const vecchio = `${bucket}/${da}`;
      const arrivo = `${bucket}/${nuovo}`;
      if (!file.has(arrivo)) {
        if (!file.has(vecchio)) throw new Error(`File non trovato: ${da}`);
        file.set(arrivo, file.get(vecchio));
      }
      if (!file.has(arrivo)) throw new Error(`File non trovato: ${nuovo}`);
      await aggiornaRiferimento(nuovo);
      file.delete(vecchio);
      return nuovo;
    },

    ascolta(elenco, callback) {
      pronto();
      for (const tabella of elenco) richiediTabella(tabella);
      const ascoltatore = { tabelle: new Set(elenco), callback };
      ascoltatori.add(ascoltatore);
      return () => ascoltatori.delete(ascoltatore);
    },
  };
}
