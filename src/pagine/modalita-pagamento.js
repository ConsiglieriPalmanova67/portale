// Contabilità › Modalità di pagamento (#/modalita-pagamento): dove versare le rate del condominio. Per ora solo il bonifico.
// Le coordinate stanno solo nel database, perché il codice del portale è pubblico. La tabella «coordinate_bancarie» si
// crea con la migrazione 029: finché manca, la pagina lo dice e non offre di aggiungere nulla.
import { esc, data } from '../ui/html.js';
import { deposito } from '../dati/client.js';
import { ibanLeggibile } from '../dati/contatti.js';
import { valoriCoordinate, testoCoordinate } from '../dati/coordinate-bancarie.js';
import { conferma } from './assemblea/comuni.js';
import { campo } from './consiglio.js';

// errori di lettura che vogliono dire «la tabella non c'è ancora» (PostgREST e Postgres)
const TABELLA_MANCANTE = /schema cache|does not exist/i;

function scheda(c) {
  const riga = (nome, valore, classe = '') => (valore ? `<dt>${nome}</dt><dd class="${classe}">${esc(valore)}</dd>` : '');
  const id = esc(c.id);
  return `
    <article class="doc-scheda coordinate">
      <h2>Bonifico bancario</h2>
      <dl>
        ${riga('Beneficiario', c.intestatario)}
        ${riga('IBAN', ibanLeggibile(c.iban), 'iban')}
        ${riga('Banca', c.banca)}
        ${riga('Causale', c.causale)}
        ${riga('Note', c.note)}
      </dl>
      ${c.modificato_il ? `<p class="nota">Ultima modifica: ${esc(data(String(c.modificato_il).slice(0, 10)))}</p>` : ''}
      <div class="azioni">
        <button type="button" data-azione="copia-iban" data-quale="${id}">Copia l'IBAN</button>
        <button type="button" class="secondario" data-azione="copia-tutto" data-quale="${id}">Copia tutti i dati</button>
        <button type="button" class="secondario" data-azione="apri" data-quale="${id}">Modifica</button>
      </div>
    </article>`;
}

// c null = coordinate nuove
function modulo(c) {
  return `
    <form class="modulo" data-id="${esc(c?.id ?? '')}">
      <h3 class="largo">${c ? 'Modifica le coordinate bancarie' : 'Nuove coordinate bancarie'}</h3>
      ${campo('intestatario', 'Beneficiario', c?.intestatario, 'required placeholder="come risulta alla banca"')}
      ${campo('iban', 'IBAN', ibanLeggibile(c?.iban), 'required autocomplete="off" spellcheck="false" placeholder="IT…"')}
      ${campo('banca', 'Banca', c?.banca, 'placeholder="facoltativa"')}
      ${campo('causale', 'Causale da indicare', c?.causale, 'placeholder="per esempio: rata, unità, cognome"')}
      <label class="largo">Note <textarea name="note" rows="2">${esc(c?.note ?? '')}</textarea></label>
      <p class="nota largo">Prima di salvare confronta l'IBAN con un documento della banca o dell'amministratore: chi paga lo copierà da qui.</p>
      <p class="errore largo" role="alert"></p>
      <div class="azioni largo"><button type="submit">Salva</button> <button type="button" class="secondario" data-azione="chiudi">Annulla</button>
        ${c ? `<button type="button" class="secondario" data-azione="elimina" data-quale="${esc(c.id)}">Elimina</button>` : ''}</div>
    </form>`;
}

export function modalitaPagamento(stato, contenitore) {
  // i gestori stanno su un riquadro della pagina, non sul contenitore comune: cambiando pagina spariscono con lui
  contenitore.innerHTML = '<div id="modalita-pagina"><p class="nota">Caricamento…</p></div>';
  const pagina = contenitore.querySelector('#modalita-pagina');
  let coordinate = [];
  let mancaTabella = false;
  let erroreLettura = null;
  let aperto = null; // id delle coordinate in modifica, 'nuovo', oppure null

  // si rilegge solo all'ingresso e dopo un salvataggio: mai mentre un modulo è aperto, così non si perde quel che è scritto
  const carica = async () => {
    try {
      coordinate = (await deposito.leggi('coordinate_bancarie')).sort((a, b) => a.intestatario.localeCompare(b.intestatario, 'it') || a.iban.localeCompare(b.iban));
      mancaTabella = false;
      erroreLettura = null;
    } catch (e) {
      coordinate = [];
      mancaTabella = TABELLA_MANCANTE.test(e.message);
      erroreLettura = mancaTabella ? null : e.message;
    }
    if (pagina.isConnected) disegna();
  };

  function disegna() {
    const intestazione = `<header class="testata"><h1>Modalità di pagamento</h1>
      <p class="nota">Le coordinate bancarie per versare le rate del condominio. Per ora le vede solo il consiglio.</p></header>`;
    if (mancaTabella) {
      pagina.innerHTML = `${intestazione}<p class="avviso">La pagina non è ancora attiva nel database (manca la tabella «coordinate_bancarie», migrazione 029).</p>`;
      return;
    }
    if (erroreLettura) {
      pagina.innerHTML = `${intestazione}<p class="errore">Non lette: ${esc(erroreLettura)}</p>
        <div class="azioni"><button type="button" data-azione="riprova">Riprova</button></div>`;
      return;
    }
    pagina.innerHTML = `${intestazione}
      <p class="nota" role="status" id="modalita-esito"></p>
      ${coordinate.map((c) => (aperto === c.id ? modulo(c) : scheda(c))).join('')
        || (aperto === 'nuovo' ? '' : '<p class="nota">Nessuna coordinata bancaria registrata.</p>')}
      ${aperto === 'nuovo' ? modulo(null)
        : `<div class="azioni"><button type="button" class="${coordinate.length ? 'secondario' : ''}" data-azione="apri" data-quale="nuovo">Aggiungi coordinate bancarie</button></div>`}`;
    pagina.querySelector('form [name]')?.focus();
  }

  const dice = (frase) => { pagina.querySelector('#modalita-esito').textContent = frase; };
  async function copia(testo, fatto) {
    try {
      await navigator.clipboard.writeText(testo);
      dice(fatto);
    } catch {
      dice('Il browser non permette di copiare da solo: seleziona il testo e copialo a mano.');
    }
  }

  pagina.onclick = async (evento) => {
    const bottone = evento.target.closest('[data-azione]');
    if (!bottone) return;
    const { azione, quale } = bottone.dataset;
    const c = coordinate.find((x) => x.id === quale);
    if (azione === 'copia-iban' && c) await copia(c.iban, 'IBAN copiato.');
    if (azione === 'copia-tutto' && c) await copia(testoCoordinate(c), 'Dati per il bonifico copiati.');
    if (azione === 'riprova') {
      bottone.disabled = true;
      await carica();
    }
    if (azione === 'elimina' && c) {
      if (!(await conferma(`Eliminare le coordinate bancarie di «${c.intestatario}»? L'operazione non si può annullare.`, 'Elimina le coordinate'))) return;
      try {
        await deposito.elimina('coordinate_bancarie', { id: quale });
      } catch (e) {
        const errore = pagina.querySelector('form .errore');
        if (errore) errore.textContent = `Non eliminate: ${e.message}`;
        return;
      }
      aperto = null;
      await carica();
    }
    if (azione === 'apri' || azione === 'chiudi') {
      aperto = azione === 'apri' ? quale : null;
      disegna();
    }
  };

  pagina.onsubmit = async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const errore = form.querySelector('.errore');
    const bottone = form.querySelector('button[type="submit"]');
    const id = form.dataset.id || null;
    let valori;
    try {
      valori = valoriCoordinate(Object.fromEntries(['intestatario', 'iban', 'banca', 'causale', 'note'].map((c) => [c, form.elements[c].value])), coordinate, id);
    } catch (e) {
      errore.textContent = e.message;
      return;
    }
    bottone.disabled = true;
    try {
      if (id) await deposito.aggiorna('coordinate_bancarie', { id }, valori);
      else await deposito.inserisci('coordinate_bancarie', [valori]);
    } catch (e) {
      errore.textContent = `Non salvate: ${e.message}`;
      bottone.disabled = false;
      return;
    }
    aperto = null;
    await carica();
    if (pagina.querySelector('#modalita-esito')) dice('Coordinate salvate.');
  };

  carica();
}
