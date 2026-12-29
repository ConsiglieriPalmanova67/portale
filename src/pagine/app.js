import { sessioneCorrente, accedi, esci, mioAccesso, caricaDati, quandoEsce, inProva, chiediNuovaPassword, arrivoDaRecupero, quandoRecupero, impostaPassword, deposito } from '../dati/client.js';
import { scegliCondominio, condominiDelConsiglio, impostaNomeCondominio, CHIAVE_MEMORIA } from '../dati/condominio-corrente.js';
import { NOME_SERVIZIO } from '../config.js';
import { costruisciModello } from '../dati/modello.js';
import { esc } from '../ui/html.js';
import { elencoUnita, dettaglioUnita } from './unita.js';
import { schedaCondomino } from './condomino.js';
import { letturaVerbale } from './lettura-verbale.js';
import { elencoTeste } from './teste.js';
import { contabilita } from './contabilita.js';
import { modalitaPagamento } from './modalita-pagamento.js';
import { rappresentanti } from './consiglio.js';
import { custode } from './custode.js';
import { elencoAssemblee } from './assemblea/elenco.js';
import { dettaglioAssemblea } from './assemblea/dettaglio.js';
import { archivioDeleghe } from './archivio-deleghe.js';
import { verbali } from './verbali.js';
import { todo } from './todo.js';
import { documenti } from './documenti.js';
import { delibere } from './delibere.js';
import { estrazione } from './estrazione/pagina.js';
import { paginaFornitori } from './fornitori.js';
import { schedaFornitore } from './fornitore.js';
import { manutenzioneFile } from './manutenzione-file.js';
import { CATEGORIE_DOCUMENTO } from '../dati/documenti.js';

const $ = (selettore) => document.querySelector(selettore);
// `allUscita`: una pagina può lasciare qui una funzione da chiamare quando si passa a un'altra
// (per esempio per smettere di ascoltare le modifiche).
// `qualifiche`: quelle di chi è entrato nel condominio scelto ('consigliere', 'keyuser', …).
const stato = { dati: null, modello: null, qualifiche: [], oggi: new Date().toISOString().slice(0, 10), allUscita: null };

const PAGINE = {
  // #/unita/<codice>/cambio apre già il modulo del cambio di proprietà
  unita: (c, parametro, scheda) => (parametro ? dettaglioUnita(stato, c, parametro, scheda) : elencoUnita(stato, c)),
  // #/condomini/<id del soggetto>: la scheda di un condomino
  condomini: (c, parametro) => (parametro ? schedaCondomino(stato, c, parametro) : elencoTeste(stato, c)),
  teste: (c) => elencoTeste(stato, c),
  // #/fornitori/<id del fornitore> oppure #/fornitori/nuovo
  fornitori: (c, parametro) => (parametro ? schedaFornitore(stato, c, parametro) : paginaFornitori(stato, c)),
  // #/millesimi/<tabella>: le unità immobiliari che partecipano a quella tabella
  millesimi: (c, parametro) => elencoUnita(stato, c, { tabella: parametro }),
  // #/contabilita/<anno>/<scheda>
  contabilita: (c, parametro, scheda) => contabilita(stato, c, parametro, scheda),
  'modalita-pagamento': (c) => modalitaPagamento(stato, c),
  // #/documenti/<sezione>: solo i documenti di quella sezione (vedi CATEGORIE_DOCUMENTO)
  documenti: (c, parametro) => documenti(stato, c, parametro),
  // #/estrazione/<id dell'estrazione>/<scheda della revisione>
  estrazione: (c, parametro, scheda) => estrazione(stato, c, parametro, scheda),
  amministratore: (c) => rappresentanti(stato, c, 'amministratore'),
  consiglieri: (c) => rappresentanti(stato, c, 'consiglieri'),
  // il vecchio indirizzo della scheda Consiglio (link e segnalibri salvati) porta ai consiglieri
  consiglio: (c) => rappresentanti(stato, c, 'consiglieri'),
  custode: (c) => custode(stato, c),
  // #/lettura-verbale/<id dell'estrazione>: dal verbale a esiti, to-do e nomine
  'lettura-verbale': (c, parametro) => letturaVerbale(stato, c, parametro),
  assemblee: (c, parametro, scheda) => (parametro ? dettaglioAssemblea(stato, c, parametro, scheda) : elencoAssemblee(stato, c)),
  deleghe: (c, parametro) => archivioDeleghe(stato, c, parametro),
  delibere: (c) => delibere(stato, c),
  verbali: (c, parametro) => verbali(stato, c, parametro),
  // #/todo/<assemblea>/<punto>: nuovo to-do a partire da un punto all'ordine del giorno
  todo: (c, parametro, punto) => todo(stato, c, parametro, punto),
  // fuori dal menu, solo per il KeyUser: spostamento dei file sotto la cartella del condominio (finestra di manutenzione)
  'manutenzione-file': (c) => manutenzioneFile(stato, c),
};
// Pagine senza voce propria nel menu: si accende quella da cui si raggiungono.
const VOCE_MENU = { millesimi: 'unita', deleghe: 'assemblee', estrazione: 'documenti', condomini: 'teste', 'lettura-verbale': 'documenti', consiglio: 'consiglieri' };

// Il menu per macrotemi. Ogni voce porta alla sua prima sezione; quando le sezioni sono più d'una compaiono sotto,
// nella seconda riga. Una sezione è [indirizzo dopo "#/", nome].
const MENU = [
  { nome: 'Anagrafica', sezioni: [['unita', 'Unità immobiliari'], ['teste', 'Condomini'], ['fornitori', 'Fornitori']] },
  { nome: 'Contabilità', sezioni: [['contabilita', 'Spese e rendiconti'], ['modalita-pagamento', 'Modalità di pagamento']] },
  { nome: 'Documenti', sezioni: [['documenti', 'Tutti'], ...Object.entries(CATEGORIE_DOCUMENTO).map(([chiave, c]) => [`documenti/${chiave}`, c.nome])] },
  { nome: 'Rappresentanti', sezioni: [['amministratore', 'Amministratore'], ['consiglieri', 'Consiglieri'], ['custode', 'Custode']] },
  { nome: 'Assemblea', sezioni: [['assemblee', 'Storico assemblee'], ['delibere', 'Delibere'], ['verbali', 'Verbali']] },
  { nome: 'Punti aperti', sezioni: [['todo', 'Punti aperti']] },
];

// Accende il macrotema della pagina e, nella seconda riga, la sua sezione.
function disegnaMenu(pagina, parametro) {
  const voce = PAGINE[pagina] ? VOCE_MENU[pagina] ?? pagina : 'unita';
  const indirizzo = pagina === 'documenti' && Object.hasOwn(CATEGORIE_DOCUMENTO, parametro ?? '') ? `documenti/${parametro}` : voce;
  const attivo = MENU.find((m) => m.sezioni.some(([i]) => i === indirizzo));
  $('#menu').innerHTML = MENU.map((m) => `<a href="#/${m.sezioni[0][0]}" aria-current="${m === attivo ? 'page' : 'false'}">${esc(m.nome)}</a>`).join('');
  const sotto = $('#sottomenu');
  sotto.hidden = !attivo || attivo.sezioni.length < 2;
  sotto.innerHTML = sotto.hidden ? '' : attivo.sezioni.map(([i, nome]) => `<a href="#/${i}" aria-current="${i === indirizzo ? 'page' : 'false'}">${esc(nome)}</a>`).join('');
  // sugli schermi stretti i menu scorrono: le voci accese devono restare in vista
  for (const acceso of document.querySelectorAll('#menu a[aria-current="page"], #sottomenu a[aria-current="page"]')) {
    acceso.parentElement.scrollLeft = Math.max(0, acceso.offsetLeft - acceso.parentElement.offsetLeft - 16);
  }
}

// La barra in alto resta ferma mentre la pagina scorre e la sua altezza cambia (seconda riga del menu, fascia della
// prova, schermo stretto): i riquadri fissi (position: sticky) la leggono da --altezza-barra per non finirci sotto.
if (typeof ResizeObserver === 'function') {
  const barra = $('header.barra');
  new ResizeObserver(() => document.documentElement.style.setProperty('--altezza-barra', `${barra.offsetHeight}px`)).observe(barra);
}

// Tema chiaro o scuro, dal selettore in alto a destra. Si parte sempre da quello del sistema: la scelta vale solo
// finché la scheda resta aperta (anche ricaricando la pagina), poi si torna al sistema. «sistema» = nessun attributo,
// e decide prefers-color-scheme in stili.css.
const TEMI = ['sistema', 'chiaro', 'scuro'];
function applicaTema(tema) {
  if (tema === 'sistema') delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = tema;
  for (const bottone of document.querySelectorAll('#tema button[data-tema]')) {
    bottone.setAttribute('aria-pressed', String(bottone.dataset.tema === tema));
  }
}
let temaIniziale = 'sistema';
try {
  const salvato = sessionStorage.getItem('tema');
  if (TEMI.includes(salvato)) temaIniziale = salvato;
} catch { /* senza sessionStorage (navigazione privata bloccata) si resta sul sistema */ }
applicaTema(temaIniziale);
$('#tema').addEventListener('click', (evento) => {
  const bottone = evento.target.closest('button[data-tema]');
  if (!bottone || !TEMI.includes(bottone.dataset.tema)) return;
  applicaTema(bottone.dataset.tema);
  try { sessionStorage.setItem('tema', bottone.dataset.tema); } catch { /* la scelta vale per questa pagina */ }
});

function mostra(vista) {
  for (const id of ['vista-accesso', 'vista-attesa', 'vista-app']) $(`#${id}`).hidden = id !== vista;
}

function naviga() {
  if (!stato.modello) return;
  const [, pagina = 'unita', parametro, scheda] = location.hash.split('/');
  const disegna = PAGINE[pagina] ?? PAGINE.unita;
  disegnaMenu(pagina, parametro ? decodeURIComponent(parametro) : undefined);
  stato.allUscita?.();
  stato.allUscita = null;
  disegna($('#contenuto'), parametro ? decodeURIComponent(parametro) : undefined, scheda ? decodeURIComponent(scheda) : undefined);
  window.scrollTo(0, 0);
}

// Prima dell'accesso si vede il nome del servizio; dopo, quello del condominio scelto.
document.title = `${NOME_SERVIZIO} — Consiglio`;
$('#nome-servizio').textContent = NOME_SERVIZIO;

// Il condominio scelto si ricorda per questa scheda; un id ricordato si usa solo se è ancora nell'elenco.
function ricordato() {
  try { return sessionStorage.getItem(CHIAVE_MEMORIA); } catch { return null; }
}
function ricorda(id) {
  try {
    if (id) sessionStorage.setItem(CHIAVE_MEMORIA, id);
    else sessionStorage.removeItem(CHIAVE_MEMORIA);
  } catch { /* senza sessionStorage si richiede la scelta a ogni ingresso */ }
}

// Più condomini e nessuna scelta valida: si chiede in quale entrare. → Promise dell'id scelto.
function chiediCondominio(condomini) {
  mostra('vista-attesa');
  const riquadro = $('#attesa-testo');
  riquadro.innerHTML = `<span>In quale condominio vuoi entrare?</span><br>${condomini
    .map((c) => `<button type="button" data-condominio="${esc(c.id)}">${esc(c.nome)}</button>`).join(' ')}`;
  return new Promise((risolvi) => {
    riquadro.addEventListener('click', function scelta(evento) {
      const bottone = evento.target.closest('button[data-condominio]');
      if (!bottone) return;
      riquadro.removeEventListener('click', scelta);
      risolvi(bottone.dataset.condominio);
    });
  });
}

// Nome del condominio in alto e nel titolo; con più condomini una tendina per cambiare.
function mostraCondominio(condominio, condomini) {
  document.title = `${condominio.nome} — Consiglio`;
  $('#nome-condominio').textContent = condominio.nome.replace(/^condominio\s+/i, '');
  $('#nome-condominio').hidden = condomini.length > 1;
  const tendina = $('#cambia-condominio');
  tendina.hidden = condomini.length < 2;
  tendina.innerHTML = condomini.map((c) => `<option value="${esc(c.id)}"${c.id === condominio.id ? ' selected' : ''}>${esc(c.nome)}</option>`).join('');
}
// Cambiare condominio ricarica la pagina: in memoria non resta nulla dell'altro.
$('#cambia-condominio').addEventListener('change', (evento) => {
  ricorda(evento.target.value);
  location.reload();
});

async function entra() {
  mostra('vista-attesa');
  $('#attesa-testo').textContent = 'Caricamento dei dati…';
  try {
    const accesso = await mioAccesso();
    const condomini = condominiDelConsiglio(accesso.condomini);
    if (!condomini.length) {
      await esci();
      mostra('vista-accesso');
      $('#accesso-errore').textContent = 'Il tuo account non è abilitato: chiedi al consiglio.';
      return;
    }
    const scelto = scegliCondominio(condomini, ricordato()) ?? await chiediCondominio(condomini);
    const condominio = condomini.find((c) => c.id === scelto);
    deposito.impostaCondominio(condominio.id, accesso.condomini.map((c) => c.id));
    impostaNomeCondominio(condominio.nome);
    stato.qualifiche = condominio.qualifiche;
    ricorda(condominio.id);
    mostraCondominio(condominio, condomini);
    mostra('vista-attesa');
    $('#attesa-testo').textContent = 'Caricamento dei dati…';
    stato.dati = await caricaDati();
    stato.modello = costruisciModello(stato.dati, stato.oggi);
    const sessione = await sessioneCorrente();
    $('#utente').textContent = sessione?.user?.email ?? '';
    $('#fascia-prova').hidden = !inProva;
    // in prova anche i documenti stampati lo dicono (vedi body.prova in stili.css)
    document.body.classList.toggle('prova', inProva);
    $('#esci').hidden = inProva;
    mostra('vista-app');
    naviga();
  } catch (errore) {
    mostra('vista-attesa');
    $('#attesa-testo').innerHTML = `Non è stato possibile caricare i dati: ${esc(errore.message)}. <button type="button" id="riprova">Riprova</button>`;
    $('#riprova').addEventListener('click', entra);
  }
}

$('#modulo-accesso').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const bottone = $('#modulo-accesso button');
  $('#accesso-errore').textContent = '';
  bottone.disabled = true;
  try {
    await accedi($('#email').value.trim(), $('#password').value);
    $('#password').value = '';
    await entra();
  } catch (errore) {
    $('#accesso-errore').textContent = errore.message;
  } finally {
    bottone.disabled = false;
  }
});

// Password dimenticata: il link arriva all'email scritta nel modulo.
$('#password-dimenticata').addEventListener('click', async () => {
  const email = $('#email').value.trim();
  $('#accesso-errore').textContent = '';
  $('#accesso-messaggio').textContent = '';
  if (!$('#email').checkValidity() || !email) {
    $('#accesso-errore').textContent = 'Scrivi prima la tua email, poi premi «Password dimenticata?».';
    $('#email').focus();
    return;
  }
  const bottone = $('#password-dimenticata');
  bottone.disabled = true;
  try {
    await chiediNuovaPassword(email);
    $('#accesso-messaggio').textContent = `Se ${email} è registrata, tra poco ti arriva un'email con il link per scegliere una nuova password. Aprilo da questo computer.`;
  } catch (errore) {
    $('#accesso-errore').textContent = `Email non inviata: ${errore.message}`;
  } finally {
    bottone.disabled = false;
  }
});

// Dal link dell'email: si sceglie la nuova password e si entra.
let inRecupero = false;
function chiediPassword() {
  inRecupero = true;
  mostra('vista-accesso');
  $('#modulo-accesso').hidden = true;
  $('#modulo-nuova-password').hidden = false;
  $('#nuova-password').focus();
}
$('#modulo-nuova-password').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const errore = $('#nuova-password-errore');
  const bottone = $('#modulo-nuova-password button');
  errore.textContent = '';
  if ($('#nuova-password').value !== $('#ripeti-password').value) {
    errore.textContent = 'Le due password non sono uguali.';
    return;
  }
  bottone.disabled = true;
  try {
    await impostaPassword($('#nuova-password').value);
    $('#nuova-password').value = '';
    $('#ripeti-password').value = '';
    $('#modulo-nuova-password').hidden = true;
    $('#modulo-accesso').hidden = false;
    history.replaceState(null, '', location.pathname + location.search);
    inRecupero = false;
    await entra();
  } catch (e) {
    errore.textContent = `Password non salvata: ${e.message}`;
  } finally {
    bottone.disabled = false;
  }
});

$('#esci').addEventListener('click', async () => {
  await esci();
  ricorda(null);
  stato.allUscita?.();
  stato.allUscita = null;
  stato.dati = null;
  stato.modello = null;
  $('#contenuto').innerHTML = '';
  mostra('vista-accesso');
});

// Sessione scaduta o chiusa da un'altra scheda: si torna all'accesso.
quandoEsce(() => {
  if (stato.modello) location.reload();
});

window.addEventListener('hashchange', naviga);

quandoRecupero(chiediPassword);
if (arrivoDaRecupero) chiediPassword();
// con il link di recupero la sessione c'è già, ma prima va scelta la password
else if ((await sessioneCorrente()) && !inRecupero) await entra();
else if (!inRecupero) mostra('vista-accesso');
