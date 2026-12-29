// Dati finti per la modalità prova: un condominio inventato di 26 unità e 25 teste.
// Nessun nome o importo reale. Ogni chiamata restituisce una copia nuova.
// Qui anagrafica e contabilità; assemblee, verbali, to-do e documenti stanno in dati-prova-assemblee.js.
import { assembleeProva, fileProva as fileAssemblee } from './dati-prova-assemblee.js';
import { fascicoloProva } from './fascicolo-prova.js';
import { pdfDiTesto } from './pdf-finto.js';

// I due condomini della modalità prova: il primo con tutti i dati, il secondo con poche righe,
// per provare che un condominio non vede nulla dell'altro (anche con gli stessi codici e nomi).
export const CONDOMINIO_PROVA = 'cond1';
export const SECONDO_CONDOMINIO_PROVA = 'cond2';
export const CONDOMINI_PROVA = Object.freeze([
  { id: CONDOMINIO_PROVA, nome: 'Condominio di fantasia', codice: '10000001', stato: 'attivo', livello: 'comunita' },
  { id: SECONDO_CONDOMINIO_PROVA, nome: 'Secondo condominio di prova', codice: '20000002', stato: 'attivo', livello: 'comunita' },
]);

// Ogni riga con il suo condominio, ogni percorso di file sotto il prefisso del condominio (come nell'archivio vero).
const nelCondominio = (dati, condominio) =>
  Object.fromEntries(Object.entries(dati).map(([tabella, righe]) => [tabella, righe.map((r) => ({ ...r, condominio_id: condominio }))]));
const COLONNE_FILE = { documenti: 'file_path', verbali: 'file_path', assemblee: 'convocazione_path', deleghe: 'scansione_path' };
function conPrefisso(dati, condominio) {
  for (const [tabella, colonna] of Object.entries(COLONNE_FILE)) {
    for (const riga of dati[tabella] ?? []) if (riga[colonna]) riga[colonna] = `${condominio}/${riga[colonna]}`;
  }
  return dati;
}

// I file già in archivio: quelli delle assemblee e dei documenti, più il PDF del fascicolo di fantasia
// (vedi fascicolo-prova.js) da cui in modalità prova si provano l'estrazione dei dati e la revisione.
// Chiavi «archivio/<condominio>/percorso».
export function fileProva() {
  const pagine = fascicoloProva(datiProva()).righePagina;
  const file = { ...fileAssemblee(), 'documenti/2026/doc-fascicolo-2026.pdf': new Blob([pdfDiTesto(pagine)], { type: 'application/pdf' }) };
  return Object.fromEntries(Object.entries(file).map(([chiave, contenuto]) => {
    const [archivio, ...resto] = chiave.split('/');
    return [`${archivio}/${CONDOMINIO_PROVA}/${resto.join('/')}`, contenuto];
  }));
}

// Il secondo condominio: un'unità con lo stesso codice di una del primo, una tabella e un esercizio con gli stessi nomi.
export function datiSecondoCondominio() {
  return nelCondominio({
    unita: [
      { id: 'c2-u1', codice: 'A1', tipo: 'appartamento', piano: null, interno: null, note: null },
      { id: 'c2-u2', codice: 'B1', tipo: 'appartamento', piano: null, interno: null, note: null },
    ],
    soggetti: [{ id: 'c2-s1', denominazione: 'OLMI Otto', email: null, telefono: null, note: null }],
    tabelle_millesimali: [{ id: 'c2-tab-generali', nome: '1 - Spese generali', ambito: 'condominio', totale_dichiarato: '1000.000' }],
    esercizi: [{ id: 'c2-es-2026', anno: 2026, tipo: 'preventivo', inizio: '2026-01-01', fine: '2026-12-31' }],
  }, SECONDO_CONDOMINIO_PROVA);
}

// Tutte le righe dei due condomini insieme: è quello che contiene il deposito della modalità prova.
export function datiProvaCompleti() {
  const tutti = datiProva();
  for (const [tabella, righe] of Object.entries(datiSecondoCondominio())) tutti[tabella] = [...(tutti[tabella] ?? []), ...righe];
  return tutti;
}

const T_GENERALI = 'tab-generali';
const T_PROPRIETA = 'tab-proprieta';
const T_SCALA_A = 'tab-scala-a';
const T_TORRE_1 = 'tab-torre-1';

// Millesimi di proprietà delle unità A1…A26 (somma 1000).
const PROPRIETA = [52.5, 47.5, 44, 41.25, 38.75, 36, 40, 35, 42, 33, 39.5, 30.5, 45, 37, 31, 43, 34, 36.5, 38.5, 32, 41, 29, 46, 35.5, 40.5, 31];
// Torre 1 = unità A15…A26 (somma 1000).
const TORRE_1 = [80, 80, 80, 80, 80, 100, 80, 80, 80, 80, 80, 100];

// Proprietari delle unità da A6 in poi, uno per unità.
const SINGOLI = ['LAGHI Lia', 'MONTI Marco', 'NEVI Nora', 'ORTI Omar', 'PRATI VERDI S.R.L.', 'QUERCE Rino', 'RIVI Rosa', 'SASSI Sara', 'TORRI Tino',
  'UVE Ugo', 'VALLI Vera', 'ZOLLE Zeno', 'ABETI Aldo', 'BRINA Bice', 'CIELI Ciro', 'DUNE Dora', 'ERBE Ezio', 'FONTI Fede', 'GHIAIE Gino', 'ISOLE Ines', 'LUNE Livio'];

const dueCifre = (n) => String(n).padStart(2, '0');

// Esercizi, conti, spese, situazione patrimoniale e partite verso terzi.
// Tre anni: 2024 e 2025 con preventivo e consuntivo, 2026 con il solo preventivo.
function contabilitaProva() {
  const esercizio = (id, anno, tipo) => ({ id, anno, tipo, inizio: `${anno}-01-01`, fine: `${anno}-12-31` });
  const esercizi = [
    esercizio('es-2024-prev', 2024, 'preventivo'), esercizio('es-2024', 2024, 'consuntivo'),
    esercizio('es-2025-prev', 2025, 'preventivo'), esercizio('es-2025', 2025, 'consuntivo'),
    esercizio('es-2026', 2026, 'preventivo'),
  ];
  const conti = [
    { id: 'c1', gruppo: 'SPESE GENERALI', sottoconto: 'PULIZIE', tabella_id: T_GENERALI },
    { id: 'c2', gruppo: 'SPESE GENERALI', sottoconto: 'GIARDINO', tabella_id: T_GENERALI },
    { id: 'c3', gruppo: 'ASCENSORE SCALA A', sottoconto: 'MANUTENZIONE', tabella_id: T_SCALA_A },
    { id: 'c4', gruppo: 'SPESE GENERALI', sottoconto: 'ASSICURAZIONE', tabella_id: T_GENERALI },
    { id: 'c5', gruppo: 'ASCENSORE SCALA A', sottoconto: 'ENERGIA ELETTRICA', tabella_id: T_SCALA_A },
    { id: 'c6', gruppo: 'RISCALDAMENTO TORRE 1', sottoconto: 'GAS', tabella_id: T_TORRE_1 },
    { id: 'c7', gruppo: 'SPESE GENERALI', sottoconto: 'VIDEOSORVEGLIANZA', tabella_id: T_GENERALI },
  ];
  // f5 è la stessa ditta di f1, scritta diversamente in un rendiconto: nella scheda di f1 i pagamenti si sommano
  const scheda = (campi) => ({
    ragione_sociale: null, partita_iva: null, codice_fiscale: null, indirizzo: null, telefono: null, telefono_emergenza: null, email: null,
    pec: null, referente: null, iban: null, settore: null, tipi_intervento: [], stato: 'in_servizio', data_inizio: null, data_fine: null,
    scadenza_contratto: null, note: null, principale_id: null, ...campi,
  });
  const fornitori = [
    scheda({ id: 'f1', denominazione: 'PULITO ESEMPIO S.N.C.', ragione_sociale: 'Pulito Esempio snc', partita_iva: '01234567890',
      indirizzo: 'Via di Prova 1, Milano', telefono: '02 0000 0001', telefono_emergenza: '333 000 0001', email: 'info@pulito-esempio.example',
      referente: 'Sig. Esempio', tipi_intervento: ['pulizie', 'custode'], data_inizio: '2019-01-01', note: 'Ditta di fantasia della modalità prova.' }),
    scheda({ id: 'f2', denominazione: 'ASCENSORI DI PROVA S.P.A.', tipi_intervento: ['ascensori'], stato: 'da_verificare',
      telefono_emergenza: '800 000 000', scadenza_contratto: '2027-06-30' }),
    scheda({ id: 'f3', denominazione: 'GAS FINTO S.R.L.', tipi_intervento: ['luce_gas'], data_inizio: '2018-01-01', data_fine: '2025-12-31' }),
    scheda({ id: 'f4', denominazione: 'ASSICURAZIONI ESEMPIO S.P.A.', stato: 'da_recuperare' }),
    scheda({ id: 'f5', denominazione: 'PULITO ESEMPIO SNC', principale_id: 'f1' }),
  ];
  const spesa = (id, esercizio_id, conto_id, descrizione, fornitore_id, importo) =>
    ({ id, esercizio_id, conto_id, protocollo: id.toUpperCase(), descrizione, fornitore_id, numero_fattura: null, data_fattura: null, data_pagamento: null, importo });
  // nei preventivi c'è una riga per voce, con la descrizione uguale al nome della voce
  const nomeVoce = new Map(conti.map((c) => [c.id, c.sottoconto.charAt(0) + c.sottoconto.slice(1).toLowerCase()]));
  const preventivo = (esercizio_id, sigla, voci) => Object.entries(voci).map(([conto_id, importo]) =>
    ({ ...spesa(`${sigla}-${conto_id}`, esercizio_id, conto_id, nomeVoce.get(conto_id), null, importo), protocollo: null }));
  const spese = [
    // 2024: preventivo 11.900,00 — consuntivo 12.376,05
    ...preventivo('es-2024-prev', 'pv24', { c1: '-2300.00', c2: '-500.00', c4: '-1800.00', c3: '-900.00', c5: '-400.00', c6: '-6000.00' }),
    spesa('sp24-1', 'es-2024', 'c1', 'Pulizia scale primo semestre', 'f1', '-1150.00'),
    spesa('sp24-2', 'es-2024', 'c1', 'Pulizia scale secondo semestre', 'f5', '-1180.00'),
    spesa('sp24-3', 'es-2024', 'c2', 'Taglio del prato e potature', null, '-450.00'),
    spesa('sp24-4', 'es-2024', 'c4', 'Polizza globale fabbricati', 'f4', '-1800.00'),
    spesa('sp24-5', 'es-2024', 'c3', 'Canone manutenzione ascensore', 'f2', '-880.00'),
    spesa('sp24-6', 'es-2024', 'c5', 'Energia elettrica ascensore', null, '-465.30'),
    spesa('sp24-7', 'es-2024', 'c6', 'Gas primo semestre', 'f3', '-3100.00'),
    spesa('sp24-8', 'es-2024', 'c6', 'Gas secondo semestre', 'f3', '-3350.75'),
    // 2025: preventivo 12.600,00 — consuntivo 12.346,10
    ...preventivo('es-2025-prev', 'pv25', { c1: '-2400.00', c2: '-500.00', c4: '-1850.00', c3: '-900.00', c5: '-450.00', c6: '-6500.00' }),
    spesa('sp1', 'es-2025', 'c1', 'Pulizia scale primo semestre', 'f1', '-1200.00'),
    spesa('sp2', 'es-2025', 'c1', 'Pulizia scale secondo semestre', 'f1', '-1250.00'),
    spesa('sp3', 'es-2025', 'c2', 'Potatura siepi', null, '-480.50'),
    spesa('sp4', 'es-2025', 'c3', 'Canone manutenzione ascensore', 'f2', '-900.00'),
    spesa('sp7', 'es-2025', 'c4', 'Polizza globale fabbricati', 'f4', '-1875.00'),
    spesa('sp8', 'es-2025', 'c5', 'Energia elettrica ascensore', null, '-430.20'),
    spesa('sp9', 'es-2025', 'c6', 'Gas primo semestre', 'f3', '-3000.00'),
    spesa('sp10', 'es-2025', 'c6', 'Gas secondo semestre', 'f3', '-3210.40'),
    // 2026: solo preventivo, 13.500,00, con una voce nuova (videosorveglianza)
    ...preventivo('es-2026', 'pv26', { c1: '-2500.00', c2: '-500.00', c4: '-1900.00', c7: '-800.00', c3: '-950.00', c5: '-450.00', c6: '-6400.00' }),
  ];

  // Fatture del 2026, che non ha ancora il consuntivo. Nella scheda di f1: tre fatture (una sulla voce unita f5, una con
  // la data dell'anno prima) e una nota di credito, in tutto 2.440,00.
  const fattura = (n, fornitore_id, numero, data, descrizione, imponibile, iva) =>
    ({ id: `fa${n}`, fornitore_id, anno: 2026, protocollo: `FA${n}`, numero, data, descrizione, imponibile, iva });
  const fatture = [
    fattura(1, 'f1', '512', '2025-12-31', 'Pulizia straordinaria delle cantine', '300.00', '66.00'),
    fattura(2, 'f1', '48', '2026-03-31', 'Pulizia scale primo trimestre', '900.00', '198.00'),
    fattura(3, 'f5', '97', '2026-06-30', 'Pulizia scale secondo trimestre', '900.00', '198.00'),
    fattura(4, 'f5', '3/NC', '2026-07-10', 'Nota di credito: due passaggi non fatti', '-100.00', '-22.00'),
    fattura(5, 'f2', 'A/120', '2026-04-15', 'Canone di manutenzione, primo semestre', '430.00', '43.00'),
  ];

  // Archivio dei pagamenti: le stesse spese dei due consuntivi, ognuna con la colonna di millesimi che la paga, poi il 2026
  // finora (3.558,00): le fatture qui sopra, una bolletta divisa tra due colonne e una spesa personale.
  const FORNITURE = { c1: 'Pulizie', c2: 'Giardino', c3: 'Ascensori', c4: 'Assicurazione', c5: 'Energia elettrica', c6: 'Gas metano' };
  const GIORNI = { c1: ['06-30', '12-20'], c2: ['10-15'], c3: ['04-10'], c4: ['03-01'], c5: ['07-20'], c6: ['05-15', '11-15'] };
  const quote_pagamento = [];
  const pagamento = (id, campi, quote) => {
    quote.forEach(([colonna, destinazione, peso], i) => quote_pagamento.push({ id: `q-${id}-${i + 1}`, pagamento_id: id, tabella_id: null, unita_id: null, [colonna]: destinazione, peso }));
    return {
      id, fornitore_id: null, fornitura: null, protocollo: null, numero_fattura: null, data_fattura: null, data_pagamento: null,
      da_confermare: false, note: null, spesa_id: null, fattura_id: null, ...campi,
    };
  };
  const pagamenti = [
    ...[['es-2024', 2024], ['es-2025', 2025]].flatMap(([esercizio_id, anno]) => {
      const usati = {};
      return spese.filter((s) => s.esercizio_id === esercizio_id).map((s) => {
        const n = usati[s.conto_id] ?? 0;
        usati[s.conto_id] = n + 1;
        const giorno = `${anno}-${GIORNI[s.conto_id][n]}`;
        const conFattura = Boolean(s.fornitore_id) && s.conto_id !== 'c4';
        return pagamento(`pag-${s.id}`, {
          anno, fornitore_id: s.fornitore_id, fornitura: FORNITURE[s.conto_id], descrizione: s.descrizione, protocollo: s.protocollo, importo: (-Number(s.importo)).toFixed(2),
          numero_fattura: conFattura ? `F-${s.id}` : null, data_fattura: conFattura ? giorno : null, data_pagamento: giorno, spesa_id: s.id,
        }, [['tabella_id', conti.find((c) => c.id === s.conto_id).tabella_id, 1]]);
      });
    }),
    ...fatture.map((f) => pagamento(`pag-${f.id}`, {
      anno: f.anno, fornitore_id: f.fornitore_id, fornitura: f.fornitore_id === 'f2' ? 'Ascensori' : 'Pulizie', descrizione: f.descrizione, protocollo: f.protocollo,
      numero_fattura: f.numero, data_fattura: f.data, importo: (Number(f.imponibile) + Number(f.iva)).toFixed(2), fattura_id: f.id,
      da_confermare: ['fa1', 'fa5'].includes(f.id), note: f.id === 'fa1' ? 'Le cantine sono di tutti o solo della Torre 1?' : null,
    }, f.id === 'fa1' ? [] : [['tabella_id', f.fornitore_id === 'f2' ? T_SCALA_A : T_GENERALI, 1]])),
    pagamento('pag-luce', { anno: 2026, fornitura: 'Energia elettrica', descrizione: 'Luce delle scale e dell\'ascensore, primo semestre', data_pagamento: '2026-07-20', importo: '610.00' },
      [['tabella_id', T_GENERALI, 70], ['tabella_id', T_SCALA_A, 30]]),
    pagamento('pag-chiavi', { anno: 2026, fornitura: 'Altro', descrizione: 'Copia delle chiavi del portone', data_pagamento: '2026-05-06', importo: '35.00' }, [['unita_id', 'u04', 1]]),
  ];

  // Situazione patrimoniale a fine 2025: attività e passività coincidono (11.230,75).
  const voce = (lato, ordine, nome, importo) => ({ id: `sp-${lato}-${ordine}`, esercizio_id: 'es-2025', lato, ordine, voce: nome, importo });
  const stato_patrimoniale = [
    voce('attivita', 1, 'Banca c/c ordinario', '8450.30'), voce('attivita', 2, 'Cassa contanti', '120.00'),
    voce('attivita', 3, 'Crediti verso condomini', '2310.45'), voce('attivita', 4, 'Crediti verso terzi', '350.00'),
    voce('passivita', 1, 'Debiti verso fornitori', '3980.25'), voce('passivita', 2, 'Fondo di riserva', '5000.00'),
    voce('passivita', 3, 'Debiti verso condomini (saldi a credito)', '1650.50'), voce('passivita', 4, 'Fondo lavori straordinari', '600.00'),
  ];
  // Crediti (350,00) e debiti (3.980,25) verso terzi a fine 2025: gli stessi totali delle voci qui sopra.
  const partita = (n, tipo, controparte, descrizione, importo) =>
    ({ id: `pt-${n}`, esercizio_id: 'es-2025', tipo, controparte, protocollo: controparte ? `PT${n}` : null, descrizione, importo });
  const partite_terzi = [
    partita(1, 'credito', 'ASSICURAZIONI ESEMPIO S.P.A.', 'Rimborso di un sinistro da incassare', '350.00'),
    partita(2, 'debito', 'PULITO ESEMPIO S.N.C.', 'Fattura pulizie di novembre', '625.00'),
    partita(3, 'debito', 'PULITO ESEMPIO S.N.C.', 'Fattura pulizie di dicembre', '625.00'),
    partita(4, 'debito', 'ASCENSORI DI PROVA S.P.A.', 'Canone del quarto trimestre', '450.00'),
    partita(5, 'debito', 'GAS FINTO S.R.L.', 'Conguaglio gas di dicembre', '1980.25'),
    partita(6, 'debito', null, 'Ritenute d\'acconto da versare', '300.00'),
  ];
  return { esercizi, conti, fornitori, spese, fatture, pagamenti, quote_pagamento, stato_patrimoniale, partite_terzi };
}

export function datiProva() {
  const unita = PROPRIETA.map((_, i) => ({ id: `u${dueCifre(i + 1)}`, codice: `A${i + 1}`, tipo: 'appartamento', piano: null, interno: null, note: null }));

  const nomi = ['ALBERI Ada', 'BOSCHI Bruno', 'CAMPI Carla', 'DORIA Dino', 'ELMI Elena', 'FIORI Franco', 'GALLI Gina', ...SINGOLI];
  const soggetti = nomi.map((denominazione, i) => ({ id: `s${dueCifre(i + 1)}`, denominazione, email: null, telefono: null, note: null }));
  soggetti[1].note = 'Comproprietario con CAMPI Carla';

  const titolo = (unita_id, soggetto_id, ruolo = 'proprietario', dal = null, al = null) =>
    ({ id: `tit-${unita_id}-${soggetto_id}-${ruolo}`, unita_id, soggetto_id, ruolo, dal, al });
  const titolarita = [
    titolo('u01', 's01'), titolo('u02', 's01'), // stesso proprietario su due unità: una testa
    titolo('u03', 's02'), titolo('u03', 's03'), // comproprietari: una testa
    titolo('u04', 's04'), titolo('u04', 's05', 'conduttore'), // il conduttore non vota
    titolo('u05', 's06', 'proprietario', null, '2025-06-30'), titolo('u05', 's07', 'proprietario', '2025-07-01'), // cambio di proprietà
    ...SINGOLI.map((_, i) => titolo(`u${dueCifre(i + 6)}`, `s${dueCifre(i + 8)}`)),
  ];

  const tabelle_millesimali = [
    { id: T_GENERALI, nome: '1 - Spese generali', ambito: 'condominio', totale_dichiarato: '1000.000' },
    { id: T_SCALA_A, nome: '2 - Ascensore Scala A', ambito: 'Scala A', totale_dichiarato: '1000.000' },
    { id: T_PROPRIETA, nome: '4 - Proprietà', ambito: 'condominio', totale_dichiarato: '1000.000' },
    { id: T_TORRE_1, nome: '8 - Spese generali Torre 1', ambito: 'Torre 1', totale_dichiarato: '1000.000' },
  ];
  const millesimi = [
    ...unita.flatMap((u, i) => [T_GENERALI, T_PROPRIETA].map((tabella_id) => ({ unita_id: u.id, tabella_id, valore: PROPRIETA[i].toFixed(3) }))),
    ...unita.slice(0, 10).map((u) => ({ unita_id: u.id, tabella_id: T_SCALA_A, valore: '100.000' })),
    ...unita.slice(14).map((u, i) => ({ unita_id: u.id, tabella_id: T_TORRE_1, valore: TORRE_1[i].toFixed(3) })),
  ];

  const posizioni = [
    { id: 'pos1', unita_id: 'u01', esercizio_id: 'es-2025', soggetto_id: 's01', ruolo: 'proprietario', totale_gestione: '-310.20', saldo_precedente: '12.00', rate_versate: '300.00', saldo_finale: '1.80' },
    { id: 'pos2', unita_id: 'u04', esercizio_id: 'es-2025', soggetto_id: 's04', ruolo: 'proprietario', totale_gestione: '-150.00', saldo_precedente: '0.00', rate_versate: '150.00', saldo_finale: '0.00' },
    { id: 'pos3', unita_id: 'u04', esercizio_id: 'es-2025', soggetto_id: 's05', ruolo: 'conduttore', totale_gestione: '-95.40', saldo_precedente: '0.00', rate_versate: '80.00', saldo_finale: '-15.40' },
    { id: 'pos4', unita_id: 'u01', esercizio_id: 'es-2026', soggetto_id: 's01', ruolo: 'proprietario', totale_gestione: '-320.00', saldo_precedente: '1.80', rate_versate: null, saldo_finale: '-318.20' },
  ];
  const rate = [
    { posizione_id: 'pos4', numero: 1, scadenza: '2026-03-31', importo: '-159.10' },
    { posizione_id: 'pos4', numero: 2, scadenza: '2026-09-30', importo: '-159.10' },
  ];

  const consiglieri = [
    { id: 'cons1', soggetto_id: 's01', utente_id: 'utente-prova', carica: 'Presidente', parte_rappresentata: 'Scala A', inizio_mandato: '2025-05-20', fine_mandato: null, assemblea_nomina_id: null },
    { id: 'cons2', soggetto_id: 's20', utente_id: null, carica: 'Consigliere', parte_rappresentata: 'Torre 1', inizio_mandato: '2025-05-20', fine_mandato: null, assemblea_nomina_id: null },
    { id: 'cons3', soggetto_id: 's09', utente_id: null, carica: 'Consigliere', parte_rappresentata: 'Intero condominio', inizio_mandato: '2023-05-10', fine_mandato: '2025-05-19', assemblea_nomina_id: null },
  ];

  // Rappresentanti › Custode: quello in servizio con gli orari della settimana e quello di prima
  const fascia = (giorno, dalle, alle) => ({ giorno, dalle, alle });
  const custodi = [
    { id: 'cust1', nominativo: 'Custode di prova', inizio_rapporto: '2019-03-01', fine_rapporto: null, email: 'portineria@esempio.it',
      telefono: '02 1234 5678', cellulare: '333 123 4567', note: null,
      orari: [...[1, 2, 3, 4, 5].flatMap((g) => [fascia(g, '07:30', '12:30'), fascia(g, '15:00', '19:00')]), fascia(6, '08:00', '12:00')],
      orari_note: 'Chiuso la domenica e nei festivi. Ad agosto lo sostituisce la ditta delle pulizie.' },
    { id: 'cust2', nominativo: 'Custode precedente di prova', inizio_rapporto: '2005-09-01', fine_rapporto: '2019-02-28', email: null,
      telefono: null, cellulare: null, orari: [], orari_note: null, note: 'Andato in pensione.' },
  ];

  // Contabilità › Modalità di pagamento: l'IBAN è quello degli esempi, non di un conto vero
  const coordinate_bancarie = [
    { id: 'coord1', intestatario: 'Condominio di fantasia', iban: 'IT60X0542811101000000123456', banca: 'Banca di prova', causale: 'Numero della rata, unità e cognome', note: null },
  ];

  const anagrafica = { unita, soggetti, titolarita, tabelle_millesimali, millesimi };
  return conPrefisso(nelCondominio({
    ...anagrafica, ...contabilitaProva(), posizioni, rate, consiglieri, custodi, coordinate_bancarie,
    ...assembleeProva(anagrafica, { proprieta: T_PROPRIETA, scalaA: T_SCALA_A }),
  }, CONDOMINIO_PROVA), CONDOMINIO_PROVA);
}
