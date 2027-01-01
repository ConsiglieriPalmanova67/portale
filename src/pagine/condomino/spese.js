// Sezione «Millesimi e spese» della scheda di un condomino: una riga per centro di costo (colonna di millesimi) con i suoi
// millesimi, unità per unità, e quanto paga in un anno; aprendo la riga, le causali. Il calcolo sta in dati/conto-condomino.js.
import { esc, data, millesimi } from '../../ui/html.js';
import { costruisciModello } from '../../dati/modello.js';
import { eserciziPerAnno } from '../../dati/contabilita.js';
import { conAnniArchivio, nomeColonna } from '../../dati/pagamenti.js';
import { ripartisci, ripartisciPagamenti } from '../../dati/ripartizione.js';
import { contoCondomino } from '../../dati/conto-condomino.js';
import { soldi, conSegno } from '../contabilita/comuni.js';
import { fontiDellAnno, dataProprietari } from '../contabilita/ripartizione.js';
import { tastoApri, SENZA_TASTO, rigaDi, apriChiudi } from './righe.js';

// Anno, fonte e centri aperti restano scelti passando da un condomino all'altro, così si confrontano facilmente.
const memoria = { anno: null, tipo: null, perUnita: false, aperti: new Set() };
const PERSONALI = 'personali';
const ALTRE = 'altre';
// con più unità di così le loro colonne spingerebbero gli importi fuori dallo schermo: si mostrano a richiesta
const MASSIMO_COLONNE_UNITA = 4;

const quotaPercento = (valore) => (valore === null || valore === undefined ? ''
  : `${valore.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

// → { anni: [{ anno: { anno, consuntivo, preventivo }, fonti }] con le spese voce per voce, senza: [anni che non le hanno] }
function anniConSpese(dati) {
  const tutti = conAnniArchivio(eserciziPerAnno(dati.esercizi), dati.pagamenti).map((anno) => ({
    anno, fonti: fontiDellAnno(dati, anno).filter((f) => f.archivio || dati.spese.some((s) => s.esercizio_id === f.esercizio.id)),
  }));
  return { anni: tutti.filter((a) => a.fonti.length), senza: tutti.filter((a) => !a.fonti.length).map((a) => a.anno.anno) };
}

// le unità di cui è proprietario in quel modello, con chi le ha in comune
function proprieta(modello, id) {
  const teste = modello.teste.filter((t) => t.soggetti.some((s) => s.id === id));
  const ids = new Set(teste.flatMap((t) => t.unita).map((u) => u.id));
  return {
    unita: modello.unita.filter((u) => ids.has(u.id)),
    comproprietari: [...new Set(teste.flatMap((t) => t.soggetti).filter((s) => s.id !== id).map((s) => s.denominazione))],
  };
}

function contoDellAnno(stato, scelto, id) {
  const { dati } = stato;
  const { anno } = scelto.anno;
  const fonte = scelto.fonti.find((f) => f.id === memoria.tipo) ?? scelto.fonti[0];
  const { esercizio, archivio } = fonte;
  const riparto = archivio ? ripartisciPagamenti(dati, anno, esercizio?.id ?? null) : ripartisci(dati, esercizio.id);
  const quando = dataProprietari(anno, esercizio, stato.oggi);
  const { unita, comproprietari } = proprieta(costruisciModello(dati, quando), id);
  return {
    anno, fonte, esercizio, archivio, quando, riparto, unita, comproprietari,
    previsto: fonte.id === 'preventivo', finora: Boolean(archivio && !esercizio),
    conto: contoCondomino(riparto, unita.map((u) => u.id)),
    senzaPosizione: unita.filter((u) => !dati.posizioni.some((p) => p.esercizio_id === esercizio?.id && p.unita_id === u.id)).map((u) => u.codice),
  };
}

function numeroQuota(c) {
  if (!c) return '<span class="nota">Quota di spesa</span><span class="valore">—</span><span class="nota">nessuna spesa registrata</span>';
  const { conto } = c;
  const parte = quotaPercento(conto.condominio ? (100 * conto.totale) / conto.condominio : null);
  return `<span class="nota">Quota di spesa ${esc(c.anno)}${c.previsto ? ' (preventivo)' : c.finora ? ' (finora)' : ''}</span>
    <span class="valore">${c.unita.length ? soldi(conto.totale) : '—'}</span>
    <span class="nota">${c.unita.length ? `${parte} delle spese del condominio` : `non proprietario al ${data(c.quando)}`}</span>`;
}

const scelte = (anni, scelto, fonte) => `
  <label class="interruttore">Anno <select id="spese-anno">${anni.map((a) =>
    `<option value="${esc(a.anno.anno)}" ${a === scelto ? 'selected' : ''}>${esc(a.anno.anno)}</option>`).join('')}</select></label>
  ${scelto.fonti.length > 1
    ? scelto.fonti.map((f) => `<button type="button" class="secondario" data-tipo="${f.id}" aria-pressed="${f === fonte}">${esc(f.nome)}</button>`).join('')
    : `<span class="etichetta">${esc(fonte.nome)}</span>`}`;

// `c` = contoDellAnno, oppure null per mostrare i soli millesimi
function tabellaConto(tabelle, unita, c) {
  const conto = c?.conto;
  const singole = unita.length > 1 && (unita.length <= MASSIMO_COLONNE_UNITA || memoria.perUnita) ? unita : [];
  const vuote = `<td colspan="${singole.length + 2}"></td>`;
  const { aperti } = memoria;
  const peso = (quota) => quotaPercento(conto.totale ? (100 * quota) / conto.totale : null);
  const importi = (totale, quota) => `<td class="num inizio">${soldi(totale)}</td><td class="num">${quota}</td>`;
  const dettaglio = (chiave, nome, totale, quota) => `<tr ${rigaDi(chiave, aperti)}><td class="voce rientro">${nome}</td>${vuote}${importi(totale, soldi(quota))}<td class="num">${peso(quota)}</td></tr>`;

  const rigaTabella = (tabella, centro) => {
    const nome = nomeColonna(tabella);
    const suoi = unita.reduce((s, u) => s + (u.millesimi[tabella.id] ?? 0), 0);
    const totale = Number(centro?.totaleTabella ?? tabella.totale_dichiarato) || 0;
    const percentuale = centro?.percentuale ?? (totale ? (100 * suoi) / totale : null);
    return `<tr><td class="voce">${centro ? tastoApri(tabella.id, `Causali di ${nome}`, aperti) : SENZA_TASTO} <a href="#/millesimi/${encodeURIComponent(tabella.id)}">${esc(nome)}</a></td>
      ${singole.map((u) => `<td class="num">${u.millesimi[tabella.id] ? millesimi(u.millesimi[tabella.id]) : ''}</td>`).join('')}
      <td class="num">${millesimi(suoi)}${Math.round(totale * 1000) === 1000000 ? '' : ` <span class="nota">su ${millesimi(totale)}</span>`}</td>
      <td class="num">${quotaPercento(percentuale)}</td>
      ${!conto ? '' : centro ? `${importi(centro.totale, `<strong>${soldi(centro.quota)}</strong>`)}<td class="num">${peso(centro.quota)}</td>`
        : '<td class="num inizio spento">—</td><td class="num spento">—</td><td></td>'}</tr>
      ${(centro?.causali ?? []).map((v) => dettaglio(tabella.id, esc(v.nome), v.totale, v.quota)).join('')}`;
  };

  const centri = conto?.centri ?? [];
  const righe = centri.map((centro) => rigaTabella(centro.tabella, centro))
    .concat(tabelle.filter((t) => !centri.some((centro) => centro.tabella.id === t.id)).map((t) => rigaTabella(t, null)));
  let fondo = '';
  if (conto) {
    const codice = new Map(unita.map((u) => [u.id, u.codice]));
    const personali = conto.personali.reduce((s, p) => s + p.importo, 0);
    if (conto.personali.length) {
      righe.push(`<tr><td class="voce">${tastoApri(PERSONALI, 'Elenco delle spese personali', aperti)} Spese personali</td>${vuote}${importi(personali, `<strong>${soldi(personali)}</strong>`)}<td class="num">${peso(personali)}</td></tr>
        ${conto.personali.map((p) => dettaglio(PERSONALI, `${esc(p.descrizione)} <span class="nota">unità ${esc(codice.get(p.unita_id))}</span>`, p.importo, p.importo)).join('')}`);
    }
    const altre = conto.condominio - personali - centri.reduce((s, centro) => s + centro.totale, 0);
    if (altre) {
      righe.push(`<tr class="spento"><td class="voce">${conto.esclusi.length ? tastoApri(ALTRE, 'Centri di costo a cui non partecipa', aperti) : SENZA_TASTO} Spese a cui non partecipa</td>${vuote}${importi(altre, soldi(0))}<td></td></tr>
        ${conto.esclusi.map((t) => `<tr class="spento" ${rigaDi(ALTRE, aperti)}><td class="voce rientro">${esc(nomeColonna(t))}</td>${vuote}<td class="inizio"></td><td></td><td></td></tr>`).join('')}`);
    }
    const differenza = conto.rendiconto === null ? 0 : conto.rendiconto - conto.totale;
    // il confronto con l'amministratore ha senso solo se nel riparto ci sono tutte le sue unità
    const confronto = conto.rendiconto === null || c.senzaPosizione.length ? '' : `<tr class="confronto"><td class="voce">${SENZA_TASTO} Addebitato dall'amministratore</td>${vuote}<td class="inizio"></td>
      <td class="num">${soldi(conto.rendiconto)}</td><td class="num nota">${differenza ? conSegno(differenza) : 'uguale'}</td></tr>`;
    fondo = `<tfoot><tr><td class="voce">${SENZA_TASTO} Totale</td>${vuote}${importi(conto.condominio, soldi(conto.totale))}<td></td></tr>${confronto}</tfoot>`;
  }

  return `<div class="scorri"><table class="tab-conti tab-conto">
    <thead>
      <tr><th class="voce" rowspan="2">Centro di costo</th><th class="gruppo" colspan="${singole.length + 2}">Millesimi</th>
        ${conto ? `<th class="gruppo inizio" colspan="3">Spese ${esc(c.anno)}${c.previsto ? ' previste' : c.finora ? ' finora' : ''}</th>` : ''}</tr>
      <tr>${singole.map((u) => `<th class="num">${esc(u.codice)}</th>`).join('')}<th class="num">${unita.length === 1 ? esc(unita[0].codice) : `Totale${singole.length ? '' : ` ${unita.length} unità`}`}</th><th class="num">Quota</th>
        ${conto ? '<th class="num inizio">Condominio</th><th class="num">Sua parte</th><th class="num">% sul suo totale</th>' : ''}</tr>
    </thead>
    <tbody>${righe.join('') || `<tr><td colspan="${singole.length + 3}" class="nota">Nessun millesimo registrato per le sue unità.</td></tr>`}</tbody>${fondo}
  </table></div>`;
}

function avvisi({ riparto, anno, archivio, finora }) {
  const testi = [];
  if (finora) testi.push(`Il ${esc(anno)} non è completo: qui ci sono solo i pagamenti registrati finora.`);
  if (riparto.nonRipartite.length) {
    testi.push(`Spese non ancora divise: ${soldi(Math.abs(riparto.totali.nonRipartite))}. Manca chi le paga, quindi non sono nella sua parte.${
      archivio ? ` Si sistemano nella <a href="#/contabilita/${esc(anno)}/spese">Contabilità</a>.` : ''}`);
  }
  return testi.length ? `<p class="avviso">${testi.join(' ')}</p>` : '';
}

function note(c, diOggi, senza) {
  const testi = [];
  if (!c) testi.push('Non ci sono ancora spese da dividere.');
  else if (!c.unita.length) {
    testi.push(diOggi.unita.length
      ? `Al ${data(c.quando)} non risulta proprietario di nessuna unità, quindi non ha spese del ${esc(c.anno)}: i millesimi sono quelli delle sue unità di oggi.`
      : 'Non è proprietario di nessuna unità: millesimi e spese sono dei proprietari.');
  } else {
    testi.push(`Millesimi di oggi, su 1.000 dove non è indicato; proprietà al ${data(c.quando)}.`);
    if (c.comproprietari.length) testi.push(`Gli importi sono delle unità intere, anche quelle in comproprietà con ${esc(c.comproprietari.join(', '))}.`);
    if (c.conto.rendiconto !== null && c.senzaPosizione.length) {
      testi.push(`Confronto con l'amministratore non possibile: nel ${c.previsto ? 'preventivo' : 'rendiconto'} manca ${esc(c.senzaPosizione.join(', '))}.`);
    }
  }
  if (senza.length) testi.push(`Senza le spese voce per voce: ${esc(senza.join(', '))}.`);
  return `<p class="nota">${testi.join(' ')}</p>`;
}

// `mostraQuota(html)` riempie il numero in cima alla pagina quando si sceglie un altro anno.
export function sezioneSpese(stato, zona, id, mostraQuota) {
  const { anni, senza } = anniConSpese(stato.dati);
  const diOggi = proprieta(stato.modello, id);

  const disegna = () => {
    const scelto = anni.find((a) => a.anno.anno === memoria.anno) ?? anni.findLast((a) => a.anno.consuntivo) ?? anni.at(-1);
    const c = scelto ? contoDellAnno(stato, scelto, id) : null;
    const conSpese = Boolean(c?.unita.length);
    const { unita } = conSpese ? c : diOggi;
    const tabelle = stato.modello.tabelle.filter((t) => unita.some((u) => u.millesimi[t.id] > 0));
    mostraQuota(numeroQuota(c));
    zona.innerHTML = `
      <div class="conto-testa"><h2>Millesimi e spese</h2>${scelto ? scelte(anni, scelto, c.fonte) : ''}
        ${unita.length > MASSIMO_COLONNE_UNITA ? `<button type="button" class="secondario" data-unita aria-pressed="${memoria.perUnita}">Unità per unità</button>` : ''}</div>
      ${conSpese ? avvisi(c) : ''}
      ${unita.length ? tabellaConto(tabelle, unita, conSpese ? c : null) : ''}
      ${note(c, diOggi, senza)}`;
  };

  zona.onchange = (evento) => {
    if (evento.target.id !== 'spese-anno') return;
    memoria.anno = Number(evento.target.value);
    disegna();
    zona.querySelector('#spese-anno').focus();
  };
  zona.onclick = (evento) => {
    const tasto = evento.target.closest('button');
    if (tasto?.dataset.tipo) {
      memoria.tipo = tasto.dataset.tipo;
      disegna();
      zona.querySelector(`[data-tipo="${memoria.tipo}"]`)?.focus();
    } else if (tasto?.dataset.unita !== undefined) {
      memoria.perUnita = !memoria.perUnita;
      disegna();
      zona.querySelector('[data-unita]')?.focus();
    } else if (tasto?.dataset.apri !== undefined) apriChiudi(zona, tasto, memoria.aperti);
  };
  disegna();
}
