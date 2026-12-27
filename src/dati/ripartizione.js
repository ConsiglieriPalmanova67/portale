// Ripartizione delle spese di un esercizio tra le unità e i condòmini. Funzioni pure, senza rete né DOM; importi in
// centesimi interi, come in contabilita.js. Ogni conto porta la tabella millesimale con cui si divide; le spese personali
// non hanno tabella: vanno all'unità il cui codice è scritto nella descrizione.
import { inCentesimi } from './contabilita.js';

const somma = (valori) => valori.reduce((s, v) => s + v, 0);

// Il codice compare nel testo come parola a sé? "A10" non è citato né in "A109" né in "A10.1".
function citato(testo, codice) {
  for (let i = testo.indexOf(codice); i !== -1; i = testo.indexOf(codice, i + 1)) {
    const prima = testo.slice(0, i);
    const dopo = testo.slice(i + codice.length);
    if (!/[\p{L}\p{N}]$/u.test(prima) && !/^(?:[\p{L}\p{N}]|\.\d)/u.test(dopo)) return true;
  }
  return false;
}

// L'unità citata in una descrizione; null se non ce n'è nessuna o se ce n'è più d'una.
export function unitaCitata(descrizione, unita) {
  const testo = String(descrizione ?? '').toUpperCase();
  const trovate = unita.filter((u) => citato(testo, String(u.codice).toUpperCase()));
  return trovate.length === 1 ? trovate[0] : null;
}

// Divide un importo in proporzione ai pesi ([[chiave, peso], …], pesi positivi). I centesimi che avanzano dagli
// arrotondamenti vanno ai resti più grandi: la somma delle quote è sempre l'importo. → Map chiave → centesimi
export function dividi(importo, pesi) {
  const pesoTotale = somma(pesi.map(([, peso]) => peso));
  const daDividere = Math.abs(importo);
  const quote = pesi.map(([chiave, peso]) => {
    const esatta = (daDividere * peso) / pesoTotale;
    return { chiave, centesimi: Math.floor(esatta), resto: esatta - Math.floor(esatta) };
  });
  const avanzo = daDividere - somma(quote.map((q) => q.centesimi));
  for (const q of [...quote].sort((a, b) => b.resto - a.resto).slice(0, avanzo)) q.centesimi += 1;
  return new Map(quote.map((q) => [q.chiave, Math.sign(importo) * q.centesimi || 0]));
}

// Le spese di un esercizio divise tra le unità.
// → { gruppi: [{ nome, tabella, totale, totaleTabella, pesi: Map unità → millesimi, quote: Map unità → centesimi }],
//     personali: [{ descrizione, importo, unita_id }], nonRipartite: [{ gruppo, descrizione, importo }],
//     unita: Map id → { totale, rendiconto, differenza }, totali: { spese, ripartite, personali, nonRipartite, rendiconto, differenza } }
// `rendiconto` è il totale di gestione scritto nel riparto dell'amministratore, `differenza` = rendiconto − calcolo:
// null se l'esercizio non ha il riparto. Si divide per la somma vera della tabella, che non sempre è 1000.
export function ripartisci(dati, esercizioId) {
  const contoPerId = new Map(dati.conti.map((c) => [c.id, c]));
  const tabellaPerId = new Map(dati.tabelle_millesimali.map((t) => [t.id, t]));
  const note = new Set(dati.unita.map((u) => u.id));
  const pesiPerTabella = new Map();
  for (const m of dati.millesimi) {
    const valore = Number(m.valore);
    if (!(valore > 0) || !note.has(m.unita_id) || !tabellaPerId.has(m.tabella_id)) continue;
    if (!pesiPerTabella.has(m.tabella_id)) pesiPerTabella.set(m.tabella_id, new Map());
    pesiPerTabella.get(m.tabella_id).set(m.unita_id, valore);
  }

  const gruppi = new Map();
  const personali = [];
  const nonRipartite = [];
  for (const s of dati.spese) {
    const conto = contoPerId.get(s.conto_id);
    if (s.esercizio_id !== esercizioId || !conto) continue;
    const importo = inCentesimi(s.importo);
    const pesi = pesiPerTabella.get(conto.tabella_id);
    if (pesi) {
      const chiave = `${conto.gruppo}\u0000${conto.tabella_id}`;
      if (!gruppi.has(chiave)) gruppi.set(chiave, { nome: conto.gruppo, tabella: tabellaPerId.get(conto.tabella_id), totale: 0, totaleTabella: somma([...pesi.values()]), pesi });
      gruppi.get(chiave).totale += importo;
      continue;
    }
    const unita = conto.tabella_id ? null : unitaCitata(s.descrizione, dati.unita);
    if (unita) personali.push({ descrizione: s.descrizione, importo, unita_id: unita.id });
    else nonRipartite.push({ gruppo: conto.gruppo, descrizione: s.descrizione, importo });
  }
  const elenco = [...gruppi.values()].map((g) => ({ ...g, quote: dividi(g.totale, [...g.pesi]) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));

  const addebiti = new Map();
  for (const p of dati.posizioni) {
    if (p.esercizio_id === esercizioId) addebiti.set(p.unita_id, (addebiti.get(p.unita_id) ?? 0) + inCentesimi(p.totale_gestione ?? 0));
  }
  const unita = new Map(dati.unita.map((u) => {
    const totale = somma(elenco.map((g) => g.quote.get(u.id) ?? 0)) + somma(personali.filter((p) => p.unita_id === u.id).map((p) => p.importo));
    const rendiconto = addebiti.size ? addebiti.get(u.id) ?? 0 : null;
    return [u.id, { totale, rendiconto, differenza: rendiconto === null ? null : rendiconto - totale }];
  }));

  const ripartite = somma(elenco.map((g) => g.totale));
  const totalePersonali = somma(personali.map((p) => p.importo));
  const totaleNonRipartite = somma(nonRipartite.map((p) => p.importo));
  const rendiconto = addebiti.size ? somma([...addebiti.values()]) : null;
  return {
    gruppi: elenco, personali, nonRipartite, unita,
    totali: {
      spese: ripartite + totalePersonali + totaleNonRipartite, ripartite, personali: totalePersonali, nonRipartite: totaleNonRipartite,
      rendiconto, differenza: rendiconto === null ? null : rendiconto - ripartite - totalePersonali,
    },
  };
}

// Le quote delle unità raccolte per condomino, cioè per "testa" del modello (chi possiede le stesse unità).
// → [{ testa, unita: [id], totale, rendiconto, differenza }]; le unità che non sono di nessuna testa stanno in una riga
// finale con testa null, solo se hanno una quota o un addebito.
export function perCondomino(ripartizione, teste) {
  const raccogli = (testa, id) => {
    const righe = id.map((x) => ripartizione.unita.get(x)).filter(Boolean);
    const conRendiconto = ripartizione.totali.rendiconto !== null;
    return {
      testa, unita: id, totale: somma(righe.map((r) => r.totale)),
      rendiconto: conRendiconto ? somma(righe.map((r) => r.rendiconto)) : null,
      differenza: conRendiconto ? somma(righe.map((r) => r.differenza)) : null,
    };
  };
  const condomini = teste.map((t) => raccogli(t, t.unita.map((u) => u.id)));
  const assegnate = new Set(condomini.flatMap((c) => c.unita));
  const orfane = [...ripartizione.unita].filter(([id, r]) => !assegnate.has(id) && (r.totale || r.rendiconto)).map(([id]) => id);
  return orfane.length ? [...condomini, raccogli(null, orfane)] : condomini;
}
