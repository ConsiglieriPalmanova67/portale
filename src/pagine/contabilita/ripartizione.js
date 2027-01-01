// Scheda «Per condomino»: le spese dell'anno divise tra i condòmini, con una colonna per ogni centro di costo (tabella di
// millesimi), accanto a quanto il rendiconto dell'amministratore ha addebitato alle stesse unità. I calcoli stanno in
// dati/ripartizione.js; qui le spese si mostrano con il segno più, come nella scheda «Spese».
import { esc, data, euro, millesimi, normalizza, linkCondomino } from '../../ui/html.js';
import { costruisciModello } from '../../dati/modello.js';
import { inCentesimi } from '../../dati/contabilita.js';
import { nomeColonna } from '../../dati/pagamenti.js';
import { ripartisci, ripartisciPagamenti, perCondomino } from '../../dati/ripartizione.js';
import { soldi, conSegno, comeSpesa, coloreSpesa, numero, TIPI_ESERCIZIO } from './comuni.js';

const SENZA_PROPRIETARIO = 'Senza proprietario registrato';
const ORDINI = {
  nome: ['Nome', (a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true })],
  spesa: ['Spesa più alta', (a, b) => Math.abs(b.totale) - Math.abs(a.totale)],
  differenza: ['Differenza più alta', (a, b) => Math.abs(b.differenza ?? 0) - Math.abs(a.differenza ?? 0)],
};
const fmtInteri = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
const somma = (valori) => valori.reduce((s, v) => s + (v ?? 0), 0);

// Da dove si calcola: i pagamenti dell'archivio, se l'anno ne ha; altrimenti le voci del consuntivo. Poi il preventivo.
export function fontiDellAnno(dati, anno) {
  const archivio = dati.pagamenti.some((p) => p.anno === anno.anno);
  const fonti = [];
  if (archivio || anno.consuntivo) fonti.push({ id: 'consuntivo', nome: anno.consuntivo ? TIPI_ESERCIZIO.consuntivo : 'Pagamenti finora', esercizio: anno.consuntivo, archivio });
  if (anno.preventivo) fonti.push({ id: 'preventivo', nome: TIPI_ESERCIZIO.preventivo, esercizio: anno.preventivo, archivio: false });
  return fonti;
}

// I proprietari si guardano alla fine dell'esercizio (oggi, se è ancora aperto).
export function dataProprietari(anno, esercizio, oggi) {
  const fine = esercizio?.fine ?? `${anno}-12-31`;
  return fine < oggi ? fine : oggi;
}

// Le colonne della tabella: una per tabella di millesimi, anche quando nel rendiconto più gruppi usano la stessa.
function centriDi(riparto) {
  const centri = new Map();
  for (const g of riparto.gruppi) {
    if (!centri.has(g.tabella.id)) centri.set(g.tabella.id, { tabella: g.tabella, nome: nomeColonna(g.tabella), gruppi: [] });
    centri.get(g.tabella.id).gruppi.push(g);
  }
  return [...centri.values()];
}

export function schedaPerCondomino(ctx, contenitore) {
  const { stato, dati, anno, memoria } = ctx;
  const fonti = fontiDellAnno(dati, anno);
  const scelta = fonti.find((f) => f.id === memoria.tipo) ?? fonti[0];
  const { esercizio, archivio } = scelta;
  const riparto = archivio ? ripartisciPagamenti(dati, anno.anno, esercizio?.id ?? null) : ripartisci(dati, esercizio.id);
  const { totali } = riparto;
  const conRendiconto = totali.rendiconto !== null;
  const inNegativo = totali.spese < 0;
  const importo = (centesimi) => soldi(comeSpesa(centesimi, inNegativo));
  const fonte = scelta.id === 'preventivo' ? 'preventivo' : 'rendiconto';
  const quando = dataProprietari(anno.anno, esercizio, stato.oggi);
  // l'archivio si può correggere: se non torna più con le voci del rendiconto lo si dice
  const vociRendiconto = archivio && esercizio ? dati.spese.filter((s) => s.esercizio_id === esercizio.id) : [];
  const nelRendiconto = vociRendiconto.reduce((s, v) => s + inCentesimi(v.importo), 0);
  const nonTorna = vociRendiconto.length > 0 && Math.abs(nelRendiconto - totali.spese) > 100;
  const daConfermare = archivio ? dati.pagamenti.filter((p) => p.anno === anno.anno && p.da_confermare).length : 0;
  const linkSpese = `<a href="#/contabilita/${esc(anno.anno)}/spese">Spese</a>`;
  const codice = new Map(dati.unita.map((u) => [u.id, u.codice]));
  const centri = centriDi(riparto);
  const conPersonali = riparto.personali.length > 0;
  const righe = perCondomino(riparto, costruisciModello(dati, quando).teste).map((c) => ({
    ...c, chiave: c.testa?.chiave ?? '', nome: c.testa?.etichetta ?? SENZA_PROPRIETARIO, codici: c.unita.map((id) => codice.get(id)),
    // null: non partecipa a quel centro di costo
    quote: centri.map(({ gruppi }) => (gruppi.some((g) => c.unita.some((id) => g.pesi.has(id))) ? somma(gruppi.flatMap((g) => c.unita.map((id) => g.quote.get(id)))) : null)),
    personali: somma(riparto.personali.filter((p) => c.unita.includes(p.unita_id)).map((p) => p.importo)) || null,
  }));
  const colonne = 2 + centri.length + Number(conPersonali) + (conRendiconto ? 2 : 0);
  memoria.aperti ??= new Set();
  memoria.ordine ??= 'nome';

  // nelle colonne dei centri di costo gli euro interi: così stanno tutte sullo schermo; i centesimi sono nel suggerimento
  const interi = (centesimi, nome) => {
    if (centesimi === null) return '<td></td>';
    const spesa = comeSpesa(centesimi, inNegativo);
    return `<td class="num" title="${esc(nome)}: ${esc(euro(spesa / 100))}">${fmtInteri.format(Math.round(spesa / 100) || 0)}</td>`;
  };
  const quoteDi = (r) => r.quote.map((x, i) => interi(x, centri[i].nome)).join('') + (conPersonali ? interi(r.personali, 'Spese personali') : '');
  const differenza = (centesimi) => {
    const spesa = comeSpesa(centesimi, inNegativo);
    return `<td class="num ${coloreSpesa(spesa)}">${conSegno(spesa)}</td>`;
  };
  const confronto = (r) => (conRendiconto ? `<td class="num">${importo(r.rendiconto)}</td>${differenza(r.differenza)}` : '');
  const titoliConfronto = conRendiconto ? `<th class="num">Nel ${fonte}</th><th class="num">Differenza</th>` : '';

  const tasti = fonti.length > 1
    ? fonti.map((f) => `<button type="button" class="secondario" data-tipo="${f.id}" aria-pressed="${f === scelta}">${f.nome}</button>`).join('')
    : `<span class="etichetta">${esc(scelta.nome)} ${esc(anno.anno)}</span>`;
  contenitore.onclick = (evento) => {
    const tasto = evento.target.closest('button');
    if (tasto?.dataset.tipo) {
      memoria.tipo = tasto.dataset.tipo;
      schedaPerCondomino(ctx, contenitore);
    } else if (tasto?.dataset.apri !== undefined) {
      const { apri } = tasto.dataset;
      if (memoria.aperti.has(apri)) memoria.aperti.delete(apri); else memoria.aperti.add(apri);
      disegna();
      [...contenitore.querySelectorAll('[data-apri]')].find((b) => b.dataset.apri === apri)?.focus({ preventScroll: true });
    }
  };

  if (!totali.spese) {
    ctx.numeri('');
    contenitore.innerHTML = `<div class="filtri">${tasti}</div>
      <p class="avviso">Per il ${esc(anno.anno)} (${esc(scelta.nome.toLowerCase())}) non ci sono le spese voce per voce: la divisione tra i condòmini non si può calcolare.</p>`;
    return;
  }

  const scartoTotale = conRendiconto ? comeSpesa(totali.differenza, inNegativo) : null;
  ctx.numeri(numero(`Spese ${esc(anno.anno)} da dividere`, importo(totali.spese), archivio ? 'dai pagamenti registrati' : `dal ${fonte}`)
    + numero('Divise con i millesimi', importo(totali.ripartite), `${centri.length} centri di costo`)
    + numero('Spese personali', importo(totali.personali), 'di singole unità')
    + (conRendiconto ? numero(`Addebitate nel ${fonte}`, importo(totali.rendiconto), `differenza ${conSegno(scartoTotale)}`) : ''));

  contenitore.innerHTML = `
    <div class="filtri">${tasti}
      <input type="search" id="cerca" placeholder="Cerca condomino o unità" aria-label="Cerca condomino o unità" value="${esc(memoria.testo ?? '')}">
      <label class="interruttore">Ordina per <select id="ordine">${Object.entries(ORDINI).filter(([id]) => conRendiconto || id !== 'differenza')
        .map(([id, [nome]]) => `<option value="${id}" ${id === memoria.ordine ? 'selected' : ''}>${nome}</option>`).join('')}</select></label>
    </div>
    ${archivio && !esercizio ? `<p class="avviso">Il ${esc(anno.anno)} non è completo: qui ci sono solo i pagamenti registrati finora${daConfermare ? `, ${daConfermare} ancora da confermare` : ''}.</p>` : ''}
    ${nonTorna ? `<p class="avviso">I pagamenti dell'archivio (${importo(totali.spese)}) non tornano con le voci del rendiconto (${importo(nelRendiconto)}): controllali nella scheda ${linkSpese}.</p>` : ''}
    ${riparto.nonRipartite.length ? `<div class="avviso"><p>Non è stato possibile dividere ${importo(totali.nonRipartite)}: ${archivio
        ? `manca chi paga. Sceglilo nella scheda ${linkSpese}.` : 'la spesa non ha una tabella con i millesimi e la descrizione non dice di quale unità è.'}</p>
      <ul>${riparto.nonRipartite.map((s) => `<li>${esc(s.gruppo)}: ${esc(s.descrizione)} (${importo(s.importo)})</li>`).join('')}</ul></div>` : ''}
    <div class="scorri"><table class="tab-conti tab-conto tab-riparto">
      <thead><tr><th class="voce">Condomino</th>${centri.map((c) => `<th class="num mill"><a href="#/millesimi/${encodeURIComponent(c.tabella.id)}">${esc(c.nome)}</a></th>`).join('')}
        ${conPersonali ? '<th class="num mill">Spese personali</th>' : ''}<th class="num inizio">Totale</th>${titoliConfronto}</tr></thead>
      <tbody id="condomini"></tbody><tfoot id="condomini-totale"></tfoot>
    </table></div>
    <p class="nota">Importi in euro, senza centesimi nei centri di costo. Millesimi di oggi, proprietari al ${data(quando)}.
      ${archivio ? `Chi paga ogni spesa si sceglie nella scheda ${linkSpese}.` : ''}
      ${conRendiconto ? `Differenza con il +: il ${fonte} addebita più del calcolo.` : ''}</p>`;

  // il conto di un condomino: una riga per gruppo di spesa, poi le spese personali e, se ha più unità, le singole unità
  const dettaglio = (c) => {
    const sommaDi = (valori) => somma(c.unita.map((id) => valori.get(id)));
    const gruppi = riparto.gruppi.filter((g) => c.unita.some((id) => g.pesi.has(id)));
    const personali = riparto.personali.filter((p) => c.unita.includes(p.unita_id));
    return `<div class="a-fianco"><div class="scorri"><table>
        <thead><tr><th>Spesa</th><th class="num">Totale condominio</th><th class="num">Suoi millesimi</th><th class="num">Quota</th></tr></thead>
        <tbody>${gruppi.map((g) => `<tr><td>${g.forniture ? esc([...g.forniture].sort((a, b) => a[1] - b[1]).map(([nome]) => nome).join(', ')) : esc(g.nome)}<br><a class="nota" href="#/millesimi/${encodeURIComponent(g.tabella.id)}">${esc(g.tabella.nome)}</a></td>
            <td class="num">${importo(g.totale)}</td><td class="num">${millesimi(sommaDi(g.pesi))} <span class="nota">su ${millesimi(g.totaleTabella)}</span></td>
            <td class="num">${importo(sommaDi(g.quote))}</td></tr>`).join('')}
          ${personali.map((p) => `<tr><td>${esc(p.descrizione)}<br><span class="nota">spesa personale, unità ${esc(codice.get(p.unita_id))}</span></td><td></td><td></td><td class="num">${importo(p.importo)}</td></tr>`).join('')}
          <tr class="totale"><td colspan="3"><strong>Totale</strong></td><td class="num"><strong>${importo(c.totale)}</strong></td></tr></tbody>
      </table></div>
      ${c.unita.length > 1 ? `<div class="scorri"><table>
        <thead><tr><th>Unità</th><th class="num">Quota calcolata</th>${titoliConfronto}</tr></thead>
        <tbody>${c.unita.map((id) => `<tr><td><a href="#/unita/${encodeURIComponent(codice.get(id))}">${esc(codice.get(id))}</a></td>
          <td class="num">${importo(riparto.unita.get(id).totale)}</td>${confronto(riparto.unita.get(id))}</tr>`).join('')}</tbody>
      </table></div>` : ''}</div>`;
  };

  const disegna = () => {
    const testo = normalizza((memoria.testo ?? '').trim());
    const ordine = conRendiconto || memoria.ordine !== 'differenza' ? memoria.ordine : 'nome';
    const viste = righe.filter((c) => !testo || normalizza(`${c.nome} ${c.codici.join(' ')}`).includes(testo)).sort(ORDINI[ordine][1]);
    const totale = (campo) => somma(viste.map((c) => c[campo]));
    contenitore.querySelector('#condomini').innerHTML = viste.map((c) => {
      const aperto = memoria.aperti.has(c.chiave);
      return `<tr><td class="voce"><button type="button" class="apri-gruppo" data-apri="${esc(c.chiave)}" aria-expanded="${aperto}" title="${aperto ? 'Nascondi' : 'Mostra'} il conto">${aperto ? '▾' : '▸'}</button>
          ${c.testa ? c.testa.soggetti.map(linkCondomino).join(' + ') : esc(SENZA_PROPRIETARIO)}
          <span class="nota">${c.codici.length > 6 ? `${c.codici.length} unità` : esc(c.codici.join(', '))}</span></td>
        ${quoteDi(c)}<td class="num inizio"><strong>${importo(c.totale)}</strong></td>${confronto(c)}</tr>
        ${aperto ? `<tr class="dettaglio"><td colspan="${colonne}">${dettaglio(c)}</td></tr>` : ''}`;
    }).join('') || `<tr><td colspan="${colonne}" class="nota">Nessun condomino corrisponde alla ricerca.</td></tr>`;
    contenitore.querySelector('#condomini-totale').innerHTML = viste.length ? `<tr><td class="voce">${testo ? 'Totale delle righe trovate' : 'Totale'}</td>
      ${quoteDi({ quote: centri.map((_, i) => somma(viste.map((c) => c.quote[i]))), personali: totale('personali') })}<td class="num inizio">${importo(totale('totale'))}</td>
      ${confronto({ rendiconto: totale('rendiconto'), differenza: totale('differenza') })}</tr>` : '';
  };
  contenitore.querySelector('#cerca').addEventListener('input', (evento) => { memoria.testo = evento.target.value; disegna(); });
  contenitore.querySelector('#ordine').addEventListener('change', (evento) => { memoria.ordine = evento.target.value; disegna(); });
  disegna();
}
