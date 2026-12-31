// Il conto delle spese di un condomino in un anno, centro di costo per centro di costo. Un centro di costo è una colonna di
// millesimi. Parte dal riparto già calcolato (ripartizione.js); funzioni pure, importi in centesimi interi.
// Qui positivo = spesa e negativo = rimborso, qualunque sia il segno del riparto.
const somma = (valori) => valori.reduce((s, v) => s + v, 0);

// La quota di un centro divisa tra le sue causali. Gli importi possono essere negativi (rimborsi): si arrotonda ogni parte e i
// centesimi che mancano vanno a quelle arrotondate peggio, così la somma delle parti è sempre la quota.
function dividiQuota(quota, importi, frazione) {
  const esatte = importi.map((importo) => importo * frazione);
  const parti = esatte.map((e) => Math.round(e) || 0);
  let manca = quota - somma(parti);
  const passo = Math.sign(manca);
  const ordine = esatte.map((e, i) => [passo * (e - parti[i]), i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
  for (let k = 0; manca !== 0; k += 1, manca -= passo) parti[ordine[k % ordine.length]] += passo;
  return parti;
}

// `riparto` = ripartisci(…) o ripartisciPagamenti(…); `unita` = gli id delle unità del condomino.
// → { centri: [{ tabella, totale, millesimi, totaleTabella, percentuale, quota, peso, causali: [{ nome, totale, quota }] }],
//     personali: [{ descrizione, importo, unita_id }], esclusi: [tabelle che non paga], totale, condominio, rendiconto }
// `percentuale` = i suoi millesimi sul totale della colonna; `peso` = quanto quel centro conta nel suo totale (null se è zero);
// `condominio` = tutte le spese dell'anno; `rendiconto` = quanto gli ha addebitato l'amministratore (null se non si sa).
export function contoCondomino(riparto, unita) {
  const verso = riparto.totali.spese < 0 ? -1 : 1;
  const comeSpesa = (centesimi) => centesimi * verso || 0;
  const sue = (valori) => somma(unita.map((id) => valori.get(id) ?? 0));

  const perTabella = new Map();
  const esclusi = new Map();
  for (const g of riparto.gruppi) {
    const { id } = g.tabella;
    if (!unita.some((u) => g.pesi.has(u))) {
      esclusi.set(id, g.tabella);
      continue;
    }
    if (!perTabella.has(id)) {
      perTabella.set(id, { tabella: g.tabella, totale: 0, millesimi: sue(g.pesi), totaleTabella: g.totaleTabella, quota: 0, importi: new Map() });
    }
    const centro = perTabella.get(id);
    centro.totale += comeSpesa(g.totale);
    centro.quota += comeSpesa(sue(g.quote));
    // dai pagamenti ogni colonna ha le sue forniture; dal rendiconto la causale è il gruppo di spesa
    for (const [nome, importo] of g.forniture ?? [[g.nome, g.totale]]) {
      centro.importi.set(nome, (centro.importi.get(nome) ?? 0) + comeSpesa(importo));
    }
  }

  const personali = riparto.personali.filter((p) => unita.includes(p.unita_id)).map((p) => ({ ...p, importo: comeSpesa(p.importo) }));
  const totale = somma([...perTabella.values()].map((c) => c.quota)) + somma(personali.map((p) => p.importo));
  const centri = [...perTabella.values()].map(({ importi, ...centro }) => {
    const voci = [...importi].sort((a, b) => b[1] - a[1]);
    const parti = dividiQuota(centro.quota, voci.map(([, importo]) => importo), centro.millesimi / centro.totaleTabella);
    return {
      ...centro,
      percentuale: (100 * centro.millesimi) / centro.totaleTabella,
      peso: totale ? (100 * centro.quota) / totale : null,
      causali: voci.map(([nome, importo], i) => ({ nome, totale: importo, quota: parti[i] })),
    };
  }).sort((a, b) => b.quota - a.quota || a.tabella.nome.localeCompare(b.tabella.nome, 'it', { numeric: true }));

  return {
    centri, personali, totale,
    esclusi: [...esclusi.values()],
    condominio: comeSpesa(riparto.totali.spese),
    rendiconto: riparto.totali.rendiconto === null ? null : comeSpesa(somma(unita.map((id) => riparto.unita.get(id)?.rendiconto ?? 0))),
  };
}
