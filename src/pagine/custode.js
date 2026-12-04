// Rappresentanti › Custode (#/custode): il custode del condominio con contatti e orari di servizio, e chi c'era prima.
// È solo una scheda: il custode non entra nel portale. La tabella «custodi» si crea con la migrazione 022b: finché
// manca, la pagina lo dice e non offre di aggiungere nulla.
import { esc, data } from '../ui/html.js';
import { deposito } from '../dati/client.js';
import { GIORNI, FASCE_PER_GIORNO, orariLeggibili, valoriCustode, inServizio, finito, ordinaCustodi } from '../dati/custodi.js';
import { contatti, campo } from './consiglio.js';

// errori di lettura che vogliono dire «la tabella non c'è ancora» (PostgREST e Postgres)
const TABELLA_MANCANTE = /schema cache|does not exist/i;

// fasce del giorno g già salvate, in ordine d'ora
const fasceDel = (c, g) => (Array.isArray(c?.orari) ? c.orari : []).filter((x) => x?.giorno === g)
  .sort((a, b) => String(a.dalle).localeCompare(String(b.dalle)));

function rapporto(c, oggi) {
  const periodo = c.inizio_rapporto && c.fine_rapporto ? `dal ${data(c.inizio_rapporto)} al ${data(c.fine_rapporto)}`
    : c.inizio_rapporto ? `dal ${data(c.inizio_rapporto)}` : c.fine_rapporto ? `fino al ${data(c.fine_rapporto)}` : '';
  const situazione = inServizio(c, oggi) ? 'in servizio' : finito(c, oggi) ? '' : 'non ancora iniziato';
  return `${periodo}${situazione ? `${periodo ? '<br>' : ''}<span class="nota">${situazione}</span>` : ''}`;
}

function orari(c) {
  const righe = orariLeggibili(c.orari).map(esc).join('<br>') || '<span class="nota">non indicati</span>';
  return `${righe}${c.orari_note ? `<br><span class="nota">${esc(c.orari_note)}</span>` : ''}`;
}

// c null = nuovo custode. Le colonne delle fasce sono almeno FASCE_PER_GIORNO, di più se un giorno salvato ne ha di più:
// così salvando non si perde nulla.
function moduloCustode(c) {
  const colonne = Math.max(FASCE_PER_GIORNO, ...GIORNI.map(([g]) => fasceDel(c, g).length));
  const nomeFascia = (i) => (i === 0 ? 'Prima fascia' : i === 1 ? 'Seconda fascia' : `Fascia ${i + 1}`);
  const righe = GIORNI.map(([g, nome]) => {
    const suoi = fasceDel(c, g);
    return `<tr><th scope="row">${nome}</th>${Array.from({ length: colonne }, (_, i) => `
      <td class="nowrap"><input type="time" name="dalle-${g}-${i}" value="${esc(suoi[i]?.dalle ?? '')}" aria-label="${nome}, ${nomeFascia(i).toLowerCase()}, dalle">
        – <input type="time" name="alle-${g}-${i}" value="${esc(suoi[i]?.alle ?? '')}" aria-label="${nome}, ${nomeFascia(i).toLowerCase()}, alle"></td>`).join('')}</tr>`;
  }).join('');
  return `
    <form class="modulo" data-modulo="custode" data-id="${esc(c?.id ?? '')}" data-fasce="${colonne}">
      <h3 class="largo">${c ? 'Modifica il custode' : 'Nuovo custode'}</h3>
      ${campo('nominativo', 'Nome e cognome', c?.nominativo, 'required')}
      ${campo('inizio_rapporto', 'Inizio rapporto', c?.inizio_rapporto, 'type="date"')}
      ${campo('fine_rapporto', 'Fine rapporto', c?.fine_rapporto, 'type="date"')}
      ${campo('email', 'Email', c?.email, 'inputmode="email"')}
      ${campo('telefono', 'Telefono', c?.telefono, 'type="tel"')}
      ${campo('cellulare', 'Cellulare', c?.cellulare, 'type="tel"')}
      <fieldset class="largo">
        <legend>Orari di servizio</legend>
        <div class="scorri"><table>
          <thead><tr><th>Giorno</th>${Array.from({ length: colonne }, (_, i) => `<th>${nomeFascia(i)} (dalle – alle)</th>`).join('')}</tr></thead>
          <tbody>${righe}</tbody>
        </table></div>
        <p class="nota">Lascia vuoti i giorni di riposo.
          <button type="button" class="secondario piccolo" data-azione="copia-lunedi">Copia il lunedì da martedì a venerdì</button></p>
      </fieldset>
      <label class="largo">Note sugli orari <input name="orari_note" value="${esc(c?.orari_note ?? '')}" placeholder="per esempio festivi, ferie, chi lo sostituisce"></label>
      <label class="largo">Note <textarea name="note" rows="2">${esc(c?.note ?? '')}</textarea></label>
      <p class="errore largo" role="alert"></p>
      <div class="azioni largo"><button type="submit">Salva</button> <button type="button" class="secondario" data-azione="chiudi">Annulla</button>
        ${c ? `<button type="button" class="secondario" data-azione="elimina" data-quale="${esc(c.id)}">Elimina</button>` : ''}</div>
    </form>`;
}

// «Copia il lunedì»: le fasce del lunedì vanno uguali da martedì a venerdì (solo nel modulo, si salva con «Salva»).
function copiaLunedi(form) {
  const colonne = Number(form.dataset.fasce);
  for (let g = 2; g <= 5; g += 1) {
    for (let i = 0; i < colonne; i += 1) {
      form.elements[`dalle-${g}-${i}`].value = form.elements[`dalle-1-${i}`].value;
      form.elements[`alle-${g}-${i}`].value = form.elements[`alle-1-${i}`].value;
    }
  }
}

export function custode(stato, contenitore) {
  // i gestori stanno su un riquadro della pagina, non sul contenitore comune: cambiando pagina spariscono con lui
  contenitore.innerHTML = '<div id="custode-pagina"><p class="nota">Caricamento…</p></div>';
  const pagina = contenitore.querySelector('#custode-pagina');
  let custodi = [];
  let mancaTabella = false;
  let erroreLettura = null;
  let aperto = null; // id del custode in modifica, 'nuovo', oppure null

  // si rilegge solo all'ingresso e dopo un salvataggio: mai mentre un modulo è aperto, così non si perde quel che è scritto
  const carica = async () => {
    try {
      custodi = await deposito.leggi('custodi');
      mancaTabella = false;
      erroreLettura = null;
    } catch (e) {
      custodi = [];
      mancaTabella = TABELLA_MANCANTE.test(e.message);
      erroreLettura = mancaTabella ? null : e.message;
    }
    if (pagina.isConnected) disegna();
  };

  function disegna() {
    const { oggi } = stato;
    const intestazione = `<header class="testata"><h1>Custode</h1>
      <p class="nota">Contatti e orari di servizio del custode. Il custode non entra nel portale: questa è solo la sua scheda.
        Chi ha finito il rapporto resta qui sotto, in grigio.</p></header>`;
    if (mancaTabella) {
      pagina.innerHTML = `${intestazione}<p class="avviso">La scheda del custode non è ancora attiva nel database (manca la tabella «custodi», migrazione 022b).</p>`;
      return;
    }
    if (erroreLettura) {
      pagina.innerHTML = `${intestazione}<p class="errore">Non letti: ${esc(erroreLettura)}</p>
        <div class="azioni"><button type="button" data-azione="riprova">Riprova</button></div>`;
      return;
    }
    pagina.innerHTML = `${intestazione}
      <div class="scorri"><table>
        <thead><tr><th>Custode</th><th>Rapporto</th><th>Contatti</th><th>Orari di servizio</th><th>Note</th><th></th></tr></thead>
        <tbody>${ordinaCustodi(custodi, oggi).map((c) => `
          <tr class="${finito(c, oggi) ? 'spento' : ''}">
            <td><strong>${esc(c.nominativo)}</strong></td>
            <td>${rapporto(c, oggi)}</td>
            <td>${contatti(c)}</td>
            <td>${orari(c)}</td>
            <td>${esc(c.note)}</td>
            <td><button type="button" class="secondario" data-azione="apri" data-quale="${esc(c.id)}">Modifica</button></td>
          </tr>
          ${aperto === c.id ? `<tr><td colspan="6">${moduloCustode(c)}</td></tr>` : ''}`).join('')
          || '<tr><td colspan="6" class="nota">Nessun custode registrato.</td></tr>'}</tbody>
      </table></div>
      ${aperto === 'nuovo' ? moduloCustode(null)
        : '<div class="azioni"><button type="button" data-azione="apri" data-quale="nuovo">Nuovo custode</button></div>'}`;
    pagina.querySelector('form [name]')?.focus();
  }

  pagina.onclick = async (evento) => {
    const bottone = evento.target.closest('[data-azione]');
    if (!bottone) return;
    const { azione, quale } = bottone.dataset;
    if (azione === 'copia-lunedi') {
      copiaLunedi(bottone.form);
      return;
    }
    if (azione === 'riprova') {
      bottone.disabled = true;
      await carica();
      return;
    }
    if (azione === 'elimina') {
      const c = custodi.find((x) => x.id === quale);
      if (!c || !window.confirm(`Togliere ${c.nominativo} dalla scheda del custode?\n\nSe ha solo finito il rapporto, basta indicare la data di fine: resta nello storico.`)) return;
      try {
        await deposito.elimina('custodi', { id: quale });
      } catch (e) {
        window.alert(`Non eliminato: ${e.message}`);
        return;
      }
      aperto = null;
      await carica();
      return;
    }
    if (azione === 'apri') aperto = quale;
    if (azione === 'chiudi') aperto = null;
    if (azione === 'apri' || azione === 'chiudi') disegna();
  };

  pagina.onsubmit = async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const errore = form.querySelector('.errore');
    const bottone = form.querySelector('button[type="submit"]');
    // un orario scritto a metà (solo l'ora, senza i minuti) il browser lo dà vuoto: si ferma qui invece di perderlo
    const aMeta = [...form.querySelectorAll('input[type="time"]')].find((x) => x.validity?.badInput);
    if (aMeta) {
      errore.textContent = `${aMeta.getAttribute('aria-label')}: l’orario è scritto a metà.`;
      aMeta.focus();
      return;
    }
    const v = (nome) => form.elements[nome]?.value ?? '';
    const colonne = Number(form.dataset.fasce);
    let nuovi;
    try {
      nuovi = valoriCustode({
        nominativo: v('nominativo'), inizio_rapporto: v('inizio_rapporto'), fine_rapporto: v('fine_rapporto'),
        email: v('email'), telefono: v('telefono'), cellulare: v('cellulare'), orari_note: v('orari_note'), note: v('note'),
        fasce: GIORNI.flatMap(([g]) => Array.from({ length: colonne }, (_, i) => ({ giorno: g, dalle: v(`dalle-${g}-${i}`), alle: v(`alle-${g}-${i}`) }))),
      });
    } catch (e) {
      errore.textContent = e.message;
      return;
    }
    bottone.disabled = true;
    try {
      if (form.dataset.id) await deposito.aggiorna('custodi', { id: form.dataset.id }, nuovi);
      else await deposito.inserisci('custodi', [nuovi]);
      aperto = null;
      await carica();
    } catch (e) {
      errore.textContent = `Non salvato: ${e.message}`;
      bottone.disabled = false;
    }
  };

  carica();
}
