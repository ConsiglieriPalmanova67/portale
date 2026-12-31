// Sezione «Assemblee» della scheda di un condomino: una riga per assemblea con come ha partecipato e quante volte ha votato;
// aprendola, presenza, deleghe e voto su ogni punto. I dati si leggono dal deposito all'apertura della pagina.
import { esc, data, ora } from '../../ui/html.js';
import { deposito } from '../../dati/client.js';
import { statoSeduta } from '../../assemblea/seduta.js';
import { modoDiPartecipare, riepilogoPartecipazione } from '../../assemblea/partecipazione.js';

const VOTI = { favorevole: ['Favorevole', 'stato-presente'], contrario: ['Contrario', 'stato-respinto'], astenuto: ['Astenuto', 'stato-avviso'] };
const STATI_ASSEMBLEA = { bozza: 'in preparazione', in_corso: 'in corso', chiusa: 'chiusa' };
const etichetta = (testo, classe = '') => `<span class="etichetta ${classe}">${esc(testo)}</span>`;
const MODI = { persona: etichetta('di persona', 'stato-presente'), delega: etichetta('per delega', 'stato-delega'), assente: etichetta('assente', 'stato-respinto') };

// → { riepilogo (di riepilogoPartecipazione, sulle sole assemblee concluse), html }
export async function sezioneAssemblee(stato, id) {
  const { modello, dati } = stato;
  const [assemblee, teste, presenze, deleghe, punti] = await Promise.all(
    ['assemblee', 'teste_assemblea', 'presenze', 'deleghe', 'punti_odg'].map((t) => deposito.leggi(t)),
  );
  const coinvolte = assemblee.filter((a) => teste.some((t) => t.assemblea_id === a.id && t.soggetti.includes(id)))
    .sort((a, b) => b.data.localeCompare(a.data));
  const puntiDi = (a) => punti.filter((p) => p.assemblea_id === a.id).sort((x, y) => x.ordine - y.ordine);
  const idPunti = coinvolte.flatMap(puntiDi).map((p) => p.id);
  const voti = idPunti.length ? await deposito.leggi('voti', { punto_id: idPunti }) : [];
  const conMillesimi = (testa, tabellaId) => testa.unita.some((u) => dati.millesimi.some((m) => m.unita_id === u && m.tabella_id === tabellaId && Number(m.valore) > 0));

  const schede = coinvolte.map((a) => {
    const seduta = statoSeduta({
      assemblea: a, teste: teste.filter((t) => t.assemblea_id === a.id), presenze: presenze.filter((p) => p.assemblea_id === a.id),
      deleghe: deleghe.filter((d) => d.assemblea_id === a.id), millesimi: dati.millesimi, tabellaProprietaId: modello.tabellaProprieta?.id,
    });
    return { a, seduta, righe: seduta.righe.filter((r) => r.testa.soggetti.includes(id)), punti: puntiDi(a), voti };
  });
  const riepilogo = riepilogoPartecipazione(schede.filter((s) => s.a.stato === 'chiusa'), conMillesimi);
  const senzaPresenze = assemblee.filter((a) => a.stato === 'chiusa' && !teste.some((t) => t.assemblea_id === a.id)).length;
  const elenco = schede.length ? `<div class="scorri">${schede.map((s) => schedaAssemblea(s, conMillesimi)).join('')}</div>`
    : '<p class="nota">Non risulta in nessuna assemblea di cui il portale ha le presenze.</p>';
  return { riepilogo, html: elenco + (senzaPresenze ? `<p class="nota">${senzaPresenze === 1 ? 'Un\'altra assemblea conclusa non conta: le sue presenze non sono'
    : `Altre ${senzaPresenze} assemblee concluse non contano: le loro presenze non sono`} nel portale.</p>` : '') };
}

function schedaAssemblea(scheda, conMillesimi) {
  const { a, seduta, righe, punti, voti } = scheda;
  const suo = riepilogoPartecipazione([scheda], conMillesimi);
  const come = a.stato === 'chiusa' ? MODI[['persona', 'delega', 'assente'].find((m) => suo[m])] : etichetta(STATI_ASSEMBLEA[a.stato] ?? a.stato);
  return `
    <details class="riga-assemblea">
      <summary><span>${data(a.data)} <span class="nota">${esc(a.tipo)}</span></span>
        <span>${suo.votazioni ? `<span class="nota">voti ${suo.espressi} su ${suo.votazioni}</span> ` : ''}${come}</span></summary>
      <div class="scheda-assemblea">
        ${righe.map((r) => schedaTesta(r, seduta, a)).join('')}
        ${punti.length ? `<table>
          <thead><tr><th>Punto all'ordine del giorno</th><th>Suo voto</th><th>Esito</th></tr></thead>
          <tbody>${punti.map((p) => `<tr><td>${p.ordine}. ${esc(p.testo)}</td><td>${righe.map((r) => votoSulPunto(r, p, voti, conMillesimi)).join('<br>')}</td>
            <td>${p.votato_il ? (p.esito?.approvato ? etichetta('approvato', 'stato-presente') : etichetta('respinto', 'stato-respinto')) : ''}</td></tr>`).join('')}</tbody>
        </table>` : '<p class="nota">Nessun punto all\'ordine del giorno registrato.</p>'}
        <p><a href="#/assemblee/${encodeURIComponent(a.id)}">Apri l'assemblea</a></p>
      </div>
    </details>`;
}

// Presenza della testa e deleghe in quella seduta.
function schedaTesta(r, seduta, a) {
  const aperta = a.stato !== 'bozza';
  const condivisa = r.testa.soggetti.length > 1 ? `<p class="nota">Testa condivisa: ${esc(r.testa.etichetta)}</p>` : '';
  let presenza;
  if (!aperta) presenza = etichetta('seduta non ancora aperta');
  else if (r.stato === 'delega') presenza = `${etichetta('rappresentato per delega', 'stato-delega')} da ${esc(r.delegato.nome)}${r.delegato.amministratore ? ' (amministratore)' : ''}`;
  else if (modoDiPartecipare(r) === 'persona') presenza = `${etichetta('presente di persona', 'stato-presente')}${r.oraIngresso ? ` dalle ${ora(r.oraIngresso)}` : ''}${r.stato !== 'presente' && r.oraUscita ? ` alle ${ora(r.oraUscita)}` : ''}`;
  else presenza = etichetta(a.stato === 'chiusa' ? 'assente' : 'non presente', 'stato-respinto');
  const delegaNonValida = r.delegato && !r.delegato.valida && aperta
    ? `<p class="nota">Delega rilasciata a ${esc(r.delegato.nome)}, ma non conta: ${r.stato === 'presente' ? 'è presente di persona' : 'il delegato non è in sala'}.</p>` : '';
  const ricevute = seduta.righe.filter((x) => x.delegato?.testa?.id === r.testa.id);
  return `
    <p>${presenza}</p>${condivisa}${delegaNonValida}
    ${r.delegato ? `<p><strong>Delega rilasciata a:</strong> ${esc(r.delegato.nome)}${r.delegato.esterno ? ' (esterno)' : ''}${r.delegato.delega?.scansione_path ? ' · scansione in archivio' : ''}</p>` : ''}
    ${ricevute.length ? `<p><strong>Deleghe ricevute:</strong> ${ricevute.map((x) => `${esc(x.testa.etichetta)}${x.delegato.valida ? '' : ' <span class="nota">(non valida)</span>'}`).join(', ')}</p>` : ''}`;
}

function votoSulPunto(r, p, voti, conMillesimi) {
  if (p.tabella_id && !conMillesimi(r.testa, p.tabella_id)) return '<span class="nota">non vota (nessun millesimo nella tabella)</span>';
  if (!p.votato_il) return '<span class="nota">non ancora votato</span>';
  if (!(p.presenti_al_voto ?? []).includes(r.testa.id)) return etichetta('assente al voto');
  const voto = voti.find((v) => v.punto_id === p.id && v.testa_id === r.testa.id)?.voto;
  const tramite = r.stato === 'delega' ? ` <span class="nota">tramite ${esc(r.delegato.nome)}</span>` : '';
  return voto ? `${etichetta(VOTI[voto][0], VOTI[voto][1])}${tramite}` : `<span class="nota">voto non espresso</span>${tramite}`;
}
