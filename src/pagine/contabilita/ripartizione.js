// Scheda «Per condomino»: le spese dell'anno divise tra i condòmini con i millesimi di ogni tabella, accanto a quanto il
// rendiconto dell'amministratore ha addebitato alle stesse unità. I calcoli stanno in dati/ripartizione.js.
import { esc, data, millesimi, normalizza, linkCondomino } from '../../ui/html.js';
import { costruisciModello } from '../../dati/modello.js';
import { inCentesimi } from '../../dati/contabilita.js';
import { ripartisci, ripartisciPagamenti, perCondomino } from '../../dati/ripartizione.js';
import { soldi, conSegno, comeSpesa, coloreSpesa, TIPI_ESERCIZIO } from './comuni.js';

const SENZA_PROPRIETARIO = 'Senza proprietario registrato';
const ORDINI = {
  nome: ['Nome', (a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true })],
  spesa: ['Spesa più alta', (a, b) => Math.abs(b.totale) - Math.abs(a.totale)],
  differenza: ['Differenza più alta', (a, b) => Math.abs(b.differenza ?? 0) - Math.abs(a.differenza ?? 0)],
};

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

export function schedaPerCondomino(ctx, contenitore) {
  const { stato, dati, anno, memoria } = ctx;
  const fonti = fontiDellAnno(dati, anno);
  const scelta = fonti.find((f) => f.id === memoria.tipo) ?? fonti[0];
  const { esercizio, archivio } = scelta;
  const riparto = archivio ? ripartisciPagamenti(dati, anno.anno, esercizio?.id ?? null) : ripartisci(dati, esercizio.id);
  const { totali } = riparto;
  const conRendiconto = totali.rendiconto !== null;
  const inNegativo = totali.spese < 0;
  const fonte = scelta.id === 'preventivo' ? 'preventivo' : 'rendiconto';
  const quando = dataProprietari(anno.anno, esercizio, stato.oggi);
  // l'archivio si può correggere: se non torna più con le voci del rendiconto lo si dice
  const vociRendiconto = archivio && esercizio ? dati.spese.filter((s) => s.esercizio_id === esercizio.id) : [];
  const nelRendiconto = vociRendiconto.reduce((s, v) => s + inCentesimi(v.importo), 0);
  const nonTorna = vociRendiconto.length > 0 && Math.abs(nelRendiconto - totali.spese) > 100;
  const daConfermare = archivio ? dati.pagamenti.filter((p) => p.anno === anno.anno && p.da_confermare).length : 0;
  const linkPagamenti = `<a href="#/contabilita/${esc(anno.anno)}/pagamenti">Pagamenti</a>`;
  const codice = new Map(dati.unita.map((u) => [u.id, u.codice]));
  const righe = perCondomino(riparto, costruisciModello(dati, quando).teste).map((c) => ({
    ...c, chiave: c.testa?.chiave ?? '', nome: c.testa?.etichetta ?? SENZA_PROPRIETARIO, codici: c.unita.map((id) => codice.get(id)),
  }));
  memoria.aperti ??= new Set();
  memoria.ordine ??= 'nome';

  const differenza = (centesimi) => {
    const spesa = comeSpesa(centesimi, inNegativo);
    return `<td class="num ${coloreSpesa(spesa)}">${conSegno(spesa)}</td>`;
  };
  const confronto = (r) => (conRendiconto ? `<td class="num">${soldi(r.rendiconto)}</td>${differenza(r.differenza)}` : '');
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
    }
  };

  if (!totali.spese) {
    contenitore.innerHTML = `<div class="filtri">${tasti}</div>
      <p class="avviso">Per il ${esc(anno.anno)} (${esc(scelta.nome.toLowerCase())}) non ci sono le spese voce per voce: la divisione tra i condòmini non si può calcolare.</p>`;
    return;
  }

  contenitore.innerHTML = `
    <div class="filtri">${tasti}
      <input type="search" id="cerca" placeholder="Cerca condomino o unità" aria-label="Cerca condomino o unità" value="${esc(memoria.testo ?? '')}">
      <label class="interruttore">Ordina per <select id="ordine">${Object.entries(ORDINI).filter(([id]) => conRendiconto || id !== 'differenza')
        .map(([id, [nome]]) => `<option value="${id}" ${id === memoria.ordine ? 'selected' : ''}>${nome}</option>`).join('')}</select></label>
    </div>
    <div class="riquadri">
      <div class="riquadro"><span class="valore">${soldi(totali.ripartite)}</span><span class="nota">divise con i millesimi</span></div>
      <div class="riquadro"><span class="valore">${soldi(totali.personali)}</span><span class="nota">spese personali di singole unità</span></div>
      ${conRendiconto ? `<div class="riquadro"><span class="valore">${soldi(totali.rendiconto)}</span><span class="nota">addebitate nel ${fonte}</span></div>` : ''}
    </div>
    <p class="nota">${archivio
      ? `Ogni pagamento è diviso in proporzione ai millesimi delle colonne scelte per lui nella scheda ${linkPagamenti}: se le cambi, le quote si aggiornano.`
      : 'Ogni gruppo di spesa è diviso in proporzione ai millesimi della sua tabella; una spesa personale va all\'unità scritta nella sua descrizione.'}
      I millesimi sono quelli registrati oggi nel portale, i proprietari quelli al ${data(quando)}.</p>
    ${archivio && !esercizio ? `<p class="avviso">Il ${esc(anno.anno)} non è completo: qui ci sono solo i pagamenti registrati finora${daConfermare ? `, ${daConfermare} ancora da confermare` : ''}.</p>` : ''}
    ${nonTorna ? `<p class="avviso">I pagamenti dell'archivio (${soldi(totali.spese)}) non tornano con le voci del rendiconto (${soldi(nelRendiconto)}): controllali nella scheda ${linkPagamenti}.</p>` : ''}
    ${conRendiconto ? `<p class="nota">«Nel ${fonte}» è il totale gestione scritto dall'amministratore. La differenza ha il segno + quando il ${fonte} addebita più del
      calcolo: se i millesimi sono stati corretti dopo, dice quanto cambia la quota con le tabelle di oggi.</p>` : ''}
    ${riparto.nonRipartite.length ? `<div class="avviso"><p>Non è stato possibile dividere ${soldi(totali.nonRipartite)}: ${archivio
        ? `manca chi paga. Sceglilo nella scheda ${linkPagamenti}.` : 'la spesa non ha una tabella con i millesimi e la descrizione non dice di quale unità è.'}</p>
      <ul>${riparto.nonRipartite.map((s) => `<li>${esc(s.gruppo)}: ${esc(s.descrizione)} (${soldi(s.importo)})</li>`).join('')}</ul></div>` : ''}
    <div class="scorri"><table>
      <thead><tr><th>Condomino</th><th>Unità</th><th class="num">Quota calcolata</th>${titoliConfronto}</tr></thead>
      <tbody id="condomini"></tbody>
    </table></div>`;

  // il conto di un condomino: una riga per gruppo di spesa, poi le spese personali e, se ha più unità, le singole unità
  const dettaglio = (c) => {
    const sommaDi = (valori) => c.unita.reduce((s, id) => s + (valori.get(id) ?? 0), 0);
    const gruppi = riparto.gruppi.filter((g) => c.unita.some((id) => g.pesi.has(id)));
    const personali = riparto.personali.filter((p) => c.unita.includes(p.unita_id));
    return `<div class="scorri"><table>
        <thead><tr><th>Spesa</th><th class="num">Totale condominio</th><th class="num">Suoi millesimi</th><th class="num">Quota</th></tr></thead>
        <tbody>${gruppi.map((g) => `<tr><td>${g.forniture ? esc([...g.forniture].sort((a, b) => a[1] - b[1]).map(([nome]) => nome).join(', ')) : esc(g.nome)}<br><a class="nota" href="#/millesimi/${encodeURIComponent(g.tabella.id)}">${esc(g.tabella.nome)}</a></td>
            <td class="num">${soldi(g.totale)}</td><td class="num">${millesimi(sommaDi(g.pesi))} <span class="nota">su ${millesimi(g.totaleTabella)}</span></td>
            <td class="num">${soldi(sommaDi(g.quote))}</td></tr>`).join('')}
          ${personali.map((p) => `<tr><td>${esc(p.descrizione)}<br><span class="nota">spesa personale, unità ${esc(codice.get(p.unita_id))}</span></td><td></td><td></td><td class="num">${soldi(p.importo)}</td></tr>`).join('')}
          <tr class="totale"><td colspan="3"><strong>Totale</strong></td><td class="num"><strong>${soldi(c.totale)}</strong></td></tr></tbody>
      </table></div>
      ${c.unita.length > 1 ? `<p class="nota">Unità per unità</p><div class="scorri"><table>
        <thead><tr><th>Unità</th><th class="num">Quota calcolata</th>${titoliConfronto}</tr></thead>
        <tbody>${c.unita.map((id) => `<tr><td><a href="#/unita/${encodeURIComponent(codice.get(id))}">${esc(codice.get(id))}</a></td>
          <td class="num">${soldi(riparto.unita.get(id).totale)}</td>${confronto(riparto.unita.get(id))}</tr>`).join('')}</tbody>
      </table></div>` : ''}`;
  };

  const disegna = () => {
    const testo = normalizza((memoria.testo ?? '').trim());
    const ordine = conRendiconto || memoria.ordine !== 'differenza' ? memoria.ordine : 'nome';
    const viste = righe.filter((c) => !testo || normalizza(`${c.nome} ${c.codici.join(' ')}`).includes(testo)).sort(ORDINI[ordine][1]);
    const totale = (campo) => viste.reduce((s, c) => s + c[campo], 0);
    contenitore.querySelector('#condomini').innerHTML = viste.map((c) => {
      const aperto = memoria.aperti.has(c.chiave);
      return `<tr><td><button type="button" class="apri-gruppo" data-apri="${esc(c.chiave)}" aria-expanded="${aperto}" title="${aperto ? 'Nascondi' : 'Mostra'} il conto">${aperto ? '▾' : '▸'}</button>
          ${c.testa ? c.testa.soggetti.map(linkCondomino).join(' + ') : esc(SENZA_PROPRIETARIO)}</td>
        <td>${c.codici.length > 6 ? `${c.codici.length} unità` : esc(c.codici.join(', '))}</td><td class="num">${soldi(c.totale)}</td>${confronto(c)}</tr>
        ${aperto ? `<tr class="dettaglio"><td colspan="${conRendiconto ? 5 : 3}">${dettaglio(c)}</td></tr>` : ''}`;
    }).join('') + (viste.length
      ? `<tr class="totale"><td colspan="2"><strong>${testo ? 'Totale delle righe trovate' : 'Totale'}</strong></td><td class="num"><strong>${soldi(totale('totale'))}</strong></td>
        ${confronto({ rendiconto: totale('rendiconto'), differenza: totale('differenza') })}</tr>`
      : `<tr><td colspan="${conRendiconto ? 5 : 3}" class="nota">Nessun condomino corrisponde alla ricerca.</td></tr>`);
  };
  contenitore.querySelector('#cerca').addEventListener('input', (evento) => { memoria.testo = evento.target.value; disegna(); });
  contenitore.querySelector('#ordine').addEventListener('change', (evento) => { memoria.ordine = evento.target.value; disegna(); });
  disegna();
}
