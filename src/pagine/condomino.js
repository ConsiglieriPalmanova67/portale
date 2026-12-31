// Scheda di un condomino (#/condomini/<id del soggetto>), a tutta larghezza: in cima chi è, i contatti e i numeri principali;
// sotto, millesimi e spese (condomino/spese.js) e, a fianco, unità, saldi e assemblee (condomino/assemblee.js).
// Anagrafica e contabilità sono già in memoria; i dati delle assemblee si leggono dal deposito all'apertura.
import { esc, euro, millesimi, data, RUOLI, segno, linkCondomino, linkEmail } from '../ui/html.js';
import { deposito, caricaDati } from '../dati/client.js';
import * as controlla from '../dati/contatti.js';
import { perCodice, costruisciModello } from '../dati/modello.js';
import { TIPI } from './unita.js';
import { sezioneSpese } from './condomino/spese.js';
import { sezioneAssemblee } from './condomino/assemblee.js';
import { tastoApri, SENZA_TASTO, rigaDi, apriChiudi } from './condomino/righe.js';

const etichetta = (testo, classe = '') => `<span class="etichetta ${classe}">${esc(testo)}</span>`;
const somma = (righe, campo) => righe.reduce((t, p) => t + Math.round(Number(p[campo] ?? 0) * 100), 0) / 100;

export function schedaCondomino(stato, contenitore, id) {
  const { modello, dati } = stato;
  const soggetto = modello.soggetti.get(id);
  if (!soggetto) {
    contenitore.innerHTML = `<p>Condomino non trovato. <a href="#/condomini">Torna ai condomini</a></p>`;
    return;
  }

  // titoli del soggetto su ogni unità: in corso, passati, futuri
  const titoli = [];
  for (const u of modello.unita) {
    for (const [elenco, quale] of [[u.proprietari, 'in corso'], [u.altri, 'in corso'], [u.futuri, 'futuro'], [u.storico, 'cessato']]) {
      for (const v of elenco) if (v.soggetto.id === id) titoli.push({ unita: u, ...v, quale });
    }
  }
  const correnti = titoli.filter((t) => t.quale === 'in corso').sort((a, b) => perCodice(a.unita, b.unita));
  const altriTitoli = titoli.filter((t) => t.quale !== 'in corso').sort((a, b) => perCodice(a.unita, b.unita));
  const proprie = correnti.filter((t) => t.ruolo === 'proprietario').map((t) => t.unita);
  const consigliere = dati.consiglieri.find((c) => c.soggetto_id === id && (!c.fine_mandato || c.fine_mandato >= stato.oggi));
  // come vota in assemblea si dice solo se non è ovvio: quando vota con altri o con più teste
  const mieTeste = modello.teste.filter((t) => t.soggetti.some((s) => s.id === id));
  const votaConAltri = mieTeste.length > 1 || mieTeste.some((t) => t.soggetti.length > 1);
  const { anni, ultimo, saldo } = saldiPerAnno(dati, id);

  contenitore.innerHTML = `<div class="condomino-pagina">
    <header class="condomino-testa">
      <div class="chi">
        <a class="nota" href="#/condomini">← Condomini</a>
        <div class="nome"><h1>${esc(soggetto.denominazione)}</h1>${consigliere ? etichetta(`Consigliere${consigliere.carica ? ` — ${consigliere.carica}` : ''}`, 'stato-delega') : ''}</div>
        <div id="condomino-contatti"></div>
        ${votaConAltri ? `<p class="nota">In assemblea vota come ${mieTeste.map((t) => `${esc(t.etichetta)} (${millesimi(t.proprieta)} millesimi)`).join('; ')}</p>` : ''}
        ${soggetto.note ? `<p class="nota">${esc(soggetto.note)}</p>` : ''}
      </div>
      <div class="numeri">
        <div><span class="nota">Millesimi di proprietà</span><span class="valore">${proprie.length ? millesimi(proprie.reduce((s, u) => s + u.proprieta, 0)) : '—'}</span>
          <span class="nota">${proprie.length ? `${proprie.length} unità${proprie.some((u) => u.proprietari.length > 1) ? ', con comproprietà' : ''}` : 'nessuna unità in proprietà'}</span></div>
        <div id="condomino-quota"></div>
        <div><span class="nota">Saldo${ultimo ? ` a fine ${esc(ultimo.anno)}` : ''}</span><span class="valore ${segno(saldo)}">${saldo === null ? '—' : euro(saldo)}</span>
          <span class="nota">${saldo === null ? 'nessun rendiconto' : `${saldo < 0 ? 'da versare' : saldo > 0 ? 'a credito' : 'in pari'}, dal rendiconto`}</span></div>
        <div id="condomino-partecipazione"><span class="nota">Assemblee frequentate</span><span class="valore">…</span></div>
      </div>
    </header>

    <div class="condomino-corpo">
      <section id="condomino-spese"></section>
      <div class="condomino-lato">
        <section>
          <h2>Unità</h2>
          ${elencoUnita(correnti, altriTitoli, id)}
        </section>
        <section id="condomino-saldi">
          <h2>Saldi con l'amministratore</h2>
          ${tabellaSaldi(anni, modello.unita)}
        </section>
        <section>
          <h2>Assemblee</h2>
          <div id="condomino-assemblee"><p class="nota">Caricamento delle assemblee…</p></div>
        </section>
      </div>
    </div>
  </div>`;

  // le zone si prendono adesso: se intanto si apre un altro condomino, la risposta in ritardo non finisce nella sua pagina
  const [contatti, quota, spese, saldi, partecipazione, assemblee] = ['contatti', 'quota', 'spese', 'saldi', 'partecipazione', 'assemblee']
    .map((n) => contenitore.querySelector(`#condomino-${n}`));
  contattiCondomino(stato, contatti, soggetto);
  sezioneSpese(stato, spese, id, (html) => { quota.innerHTML = html; });
  const anniAperti = new Set();
  saldi.onclick = (evento) => {
    const tasto = evento.target.closest('button[data-apri]');
    if (tasto) apriChiudi(saldi, tasto, anniAperti);
  };

  sezioneAssemblee(stato, id).then(({ riepilogo: r, html }) => {
    assemblee.innerHTML = html;
    const come = [[r.persona, 'di persona'], [r.delega, 'per delega']].filter(([n]) => n).map(([n, modo]) => `${n} ${modo}`);
    if (r.votazioni) come.push(`voti ${r.espressi} su ${r.votazioni}`);
    partecipazione.innerHTML = `<span class="nota">Assemblee frequentate</span><span class="valore">${r.assemblee ? `${r.persona + r.delega} su ${r.assemblee}` : '—'}</span>
      <span class="nota">${r.assemblee ? come.join(', ') : 'nessuna presenza registrata'}</span>`;
  }).catch((errore) => {
    assemblee.innerHTML = `<p class="avviso grave" role="alert">Non è stato possibile leggere le assemblee: ${esc(errore.message)}</p>`;
    partecipazione.querySelector('.valore').textContent = '—';
  });
}

// Una riga per unità con il titolo in corso; quelli cessati o futuri si aprono in fondo.
function elencoUnita(correnti, altriTitoli, id) {
  const contitolari = (u, ruolo) => [...u.proprietari, ...u.altri].filter((v) => v.soggetto.id !== id && v.ruolo === ruolo).map((v) => linkCondomino(v.soggetto)).join(', ');
  const riga = (t, dettagli) => `<li><span><a href="#/unita/${encodeURIComponent(t.unita.codice)}"><strong>${esc(t.unita.codice)}</strong></a> ${esc(TIPI[t.unita.tipo] ?? '')}</span>
    <span class="nota">${[RUOLI[t.ruolo], ...dettagli.filter(Boolean)].join(' ')}</span></li>`;
  const inCorso = correnti.map((t) => {
    const altri = contitolari(t.unita, t.ruolo);
    return riga(t, [t.dal && `dal ${data(t.dal)}`, altri && `con ${altri}`]);
  });
  const passati = altriTitoli.map((t) => riga(t, [t.dal && `dal ${data(t.dal)}`, t.al && `al ${data(t.al)}`, t.quale === 'futuro' && '(non ancora iniziato)']));
  return `<div class="scorri">
    <ul class="righe-unita">${inCorso.join('') || '<li class="nota">Nessuna unità con titolo in corso.</li>'}</ul>
    ${passati.length ? `<details><summary>Titoli cessati o futuri (${passati.length})</summary><ul class="righe-unita">${passati.join('')}</ul></details>` : ''}
  </div>`;
}

// → { anni: [{ esercizio, righe (le sue posizioni) }] dal più recente, ultimo: l'ultimo consuntivo, saldo: quello finale di quell'anno }
function saldiPerAnno(dati, id) {
  const posizioni = dati.posizioni.filter((p) => p.soggetto_id === id);
  // il preventivo di un anno vale solo finché non c'è il consuntivo dello stesso anno
  const conPosizioni = dati.esercizi.filter((e) => posizioni.some((p) => p.esercizio_id === e.id));
  const anni = conPosizioni.filter((e) => e.tipo === 'consuntivo' || !conPosizioni.some((c) => c.tipo === 'consuntivo' && c.anno === e.anno))
    .sort((a, b) => b.anno - a.anno).map((esercizio) => ({ esercizio, righe: posizioni.filter((p) => p.esercizio_id === esercizio.id) }));
  const chiuso = anni.find((a) => a.esercizio.tipo === 'consuntivo');
  return { anni, ultimo: chiuso?.esercizio ?? null, saldo: chiuso ? somma(chiuso.righe, 'saldo_finale') : null };
}

// Una riga per anno; con più unità la riga è il totale e si apre unità per unità.
function tabellaSaldi(anni, unita) {
  if (!anni.length) return '<p class="nota">Nessuna posizione contabile intestata.</p>';
  const codici = new Map(unita.map((u) => [u.id, u.codice]));
  const codice = (p) => codici.get(p.unita_id) ?? '';
  const ruolo = (p) => (p.ruolo && p.ruolo !== 'proprietario' ? ` ${etichetta(RUOLI[p.ruolo] ?? p.ruolo)}` : '');
  const chiusi = new Set();
  const importi = (righe, consuntivo) => {
    const [spese, prima, versato, finale] = ['totale_gestione', 'saldo_precedente', 'rate_versate', 'saldo_finale'].map((campo) => somma(righe, campo));
    return `<td class="num ${segno(prima)}">${euro(prima)}</td><td class="num">${euro(spese)}</td><td class="num">${consuntivo ? euro(versato) : ''}</td>
      <td class="num ${segno(finale)}"><strong>${euro(finale)}</strong></td>`;
  };
  const conPiuUnita = anni.some((a) => a.righe.length > 1);
  return `<div class="scorri"><table class="tab-conti">
      <thead><tr><th>Anno</th><th class="num">Saldo prima</th><th class="num">Spese</th><th class="num">Versato</th><th class="num">Saldo finale</th></tr></thead>
      <tbody>${anni.map(({ esercizio: e, righe }) => {
        const consuntivo = e.tipo === 'consuntivo';
        const chiave = String(e.id);
        const tasto = righe.length > 1 ? tastoApri(chiave, `Saldi ${e.anno} unità per unità`, chiusi) : conPiuUnita ? SENZA_TASTO : '';
        return `<tr><td>${tasto} ${esc(e.anno)}${consuntivo ? '' : ' <span class="nota">prev.</span>'}${righe.length === 1 ? ruolo(righe[0]) : ''}</td>${importi(righe, consuntivo)}</tr>
          ${righe.length > 1 ? [...righe].sort((a, b) => codice(a).localeCompare(codice(b), 'it', { numeric: true })).map((p) =>
            `<tr ${rigaDi(chiave, chiusi)}><td class="rientro">${esc(codice(p))}${ruolo(p)}</td>${importi([p], consuntivo)}</tr>`).join('') : ''}`;
      }).join('')}</tbody>
    </table></div>
    <p class="nota">Saldo negativo: da versare. Positivo: a credito.</p>`;
}

// Contatti del condomino, con il modulo per modificarli.
function contattiCondomino(stato, zona, soggetto) {
  const tel = (v) => `<a href="tel:${esc(String(v).replace(/[^\d+]/g, ''))}">${esc(v)}</a>`;
  const mostra = () => {
    const voci = [
      soggetto.email && linkEmail(soggetto.email),
      soggetto.telefono && `tel. ${tel(soggetto.telefono)}`, soggetto.cellulare && `cell. ${tel(soggetto.cellulare)}`,
    ].filter(Boolean);
    zona.innerHTML = `<p>${voci.join(' · ') || '<span class="nota">Nessun contatto registrato.</span>'}
      <button type="button" class="secondario" data-azione="modifica" aria-label="Modifica i contatti">Modifica</button></p>`;
  };
  const modulo = () => {
    zona.innerHTML = `
      <form class="modulo" aria-label="Contatti">
        <label>Email <input name="email" type="text" inputmode="email" placeholder="più indirizzi separati da virgola" value="${esc(soggetto.email ?? '')}"></label>
        <label>Telefono <input name="telefono" type="tel" value="${esc(soggetto.telefono ?? '')}"></label>
        <label>Cellulare <input name="cellulare" type="tel" value="${esc(soggetto.cellulare ?? '')}"></label>
        <p class="errore largo" role="alert"></p>
        <div class="azioni largo"><button type="submit">Salva</button> <button type="button" class="secondario" data-azione="annulla">Annulla</button></div>
      </form>`;
    zona.querySelector('input').focus();
  };
  zona.onclick = (evento) => {
    if (evento.target.dataset.azione === 'modifica') modulo();
    if (evento.target.dataset.azione === 'annulla') mostra();
  };
  zona.onsubmit = async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const errore = form.querySelector('.errore');
    let valori;
    try {
      valori = { email: controlla.email(form.email.value), telefono: controlla.telefono(form.telefono.value), cellulare: controlla.telefono(form.cellulare.value) };
    } catch (e) {
      errore.textContent = e.message;
      return;
    }
    form.querySelector('button[type="submit"]').disabled = true;
    try {
      await deposito.aggiorna('soggetti', { id: soggetto.id }, valori);
      Object.assign(soggetto, valori);
      stato.dati = await caricaDati();
      stato.modello = costruisciModello(stato.dati, stato.oggi);
      mostra();
    } catch (e) {
      errore.textContent = `Non salvato: ${e.message}`;
      form.querySelector('button[type="submit"]').disabled = false;
    }
  };
  mostra();
}
