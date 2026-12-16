// #/manutenzione-file: sposta i file del condominio salvati prima dei più condomini sotto il suo prefisso
// («<id del condominio>/…»). Fuori dal menu, solo per il KeyUser del condominio corrente. Si usa una volta,
// nella finestra di manutenzione; dopo, la migrazione 026 controlla che non resti nulla e toglie la regola provvisoria.
import { deposito } from '../dati/client.js';
import { fileDaSpostare, spostaTutti } from '../dati/file-da-spostare.js';
import { esc } from '../ui/html.js';

const TABELLE = ['documenti', 'verbali', 'assemblee', 'deleghe', 'registrazioni'];

export async function manutenzioneFile(stato, contenitore) {
  contenitore.innerHTML = `
    <header class="testata">
      <h1>Manutenzione dei file</h1>
      <p class="nota">Porta i file dell'archivio salvati prima dei più condomini sotto la cartella di questo condominio.
        Ogni file si copia, si controlla che il nuovo si apra, si aggiorna il documento che lo usa e solo alla fine si cancella il vecchio.
        Si può ripetere: i file già spostati non si toccano.</p>
    </header>
    <div id="manutenzione"></div>`;
  const zona = contenitore.querySelector('#manutenzione');

  if (!(stato.qualifiche ?? []).includes('keyuser')) {
    zona.innerHTML = '<p class="avviso grave" role="alert">Questa pagina è riservata al KeyUser del condominio.</p>';
    return;
  }

  let elenco;
  try {
    const righe = Object.fromEntries(await Promise.all(TABELLE.map(async (t) => [t, await deposito.leggi(t)])));
    elenco = fileDaSpostare(righe, deposito.condominioCorrente());
  } catch (errore) {
    zona.innerHTML = `<p class="avviso grave" role="alert">Non è stato possibile preparare l'elenco: ${esc(errore.message)}</p>`;
    return;
  }

  if (!elenco.length) {
    zona.innerHTML = '<p role="status">Nessun file da spostare: sono già tutti nella cartella del condominio.</p>';
    return;
  }
  zona.innerHTML = `
    <p role="status" id="manutenzione-stato">${elenco.length} file da spostare.</p>
    <button type="button" id="sposta-file">Sposta i file</button>
    <div id="manutenzione-esito"></div>`;
  const statoTesto = zona.querySelector('#manutenzione-stato');
  const bottone = zona.querySelector('#sposta-file');
  bottone.addEventListener('click', async () => {
    bottone.disabled = true;
    const { spostati, errori } = await spostaTutti(deposito, elenco, (fatti, totale) => {
      statoTesto.textContent = `Spostamento in corso: ${fatti} di ${totale}…`;
    });
    statoTesto.textContent = `Spostati ${spostati} file su ${elenco.length}.`;
    zona.querySelector('#manutenzione-esito').innerHTML = errori.length
      ? `<p class="avviso grave" role="alert">${errori.length} ${errori.length === 1 ? 'file non spostato' : 'file non spostati'}: il vecchio resta dov'era. Ricarica la pagina per riprovare.</p>
         <ul>${errori.map((e) => `<li><code>${esc(e.percorso)}</code>: ${esc(e.messaggio)}</li>`).join('')}</ul>`
      : '<p>Tutti i file sono nella cartella del condominio.</p>';
  });
}
