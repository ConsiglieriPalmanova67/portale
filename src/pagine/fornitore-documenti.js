// Fatture e contratti di un fornitore: PDF nell'archivio dei documenti (bucket `documenti`, righe con `fornitore_id`),
// raggruppati per anno di competenza. Si vedono anche in Documenti (le fatture
// nella sezione Fatture, da cui pure si caricano).
import { deposito } from '../dati/client.js';
import { ARCHIVIO_DOCUMENTI, TIPI_DOCUMENTO, TIPI_DEI_FORNITORI, LIMITE_FILE, ePdf, percorsoDocumento, raggruppaPerAnno } from '../dati/documenti.js';
import { esc, data } from '../ui/html.js';
import { estensione } from '../ui/esegui.js';
import { conferma, apriFile } from './assemblea/comuni.js';

const megabyte = (byte) => (byte / (1024 * 1024)).toLocaleString('it-IT', { maximumFractionDigits: 1 });

// documenti: le righe del fornitore; nonLetti: il messaggio se non si sono potute leggere; anno: quello proposto.
export function htmlDocumenti({ documenti, nonLetti, anno }) {
  const gruppi = raggruppaPerAnno(documenti.map((d) => ({ anno: d.anno ?? null, data: d.data_documento ?? null, titolo: d.titolo, doc: d })));
  return `
    <h2>Fatture e contratti</h2>
    ${nonLetti ? `<p class="avviso">${esc(nonLetti)}</p>` : ''}
    ${gruppi.map((g, i) => `
      <details class="gruppo" ${i === 0 ? 'open' : ''}>
        <summary><span>${g.anno ?? 'Senza anno'}</span><span>${g.voci.length} ${g.voci.length === 1 ? 'documento' : 'documenti'}</span></summary>
        <ul>${g.voci.map((v) => `
          <li><button type="button" class="collegamento" data-azione="apri-doc" data-id="${esc(v.doc.id)}" title="Apri il file">${esc(v.titolo)}</button>
            <span class="nota">${esc([TIPI_DOCUMENTO[v.doc.tipo] ?? v.doc.tipo, v.data ? data(v.data) : ''].filter(Boolean).join(' · '))}</span>
            · <button type="button" class="collegamento piccolo" data-azione="elimina-doc" data-id="${esc(v.doc.id)}">elimina</button></li>`).join('')}
        </ul>
      </details>`).join('') || (nonLetti ? '' : '<p class="nota">Nessuna fattura o contratto caricato.</p>')}
    <form class="modulo" id="forn-doc-modulo">
      <label class="largo">File PDF <input type="file" name="file" accept="application/pdf,.pdf" required></label>
      <label>Tipo <select name="tipo">${TIPI_DEI_FORNITORI.map((t) => `<option value="${t}">${esc(TIPI_DOCUMENTO[t])}</option>`).join('')}</select></label>
      <label>Anno di competenza <input type="number" name="anno" min="1900" max="2100" step="1" required value="${esc(anno)}"></label>
      <label class="largo">Titolo <input type="text" name="titolo" required placeholder="Per esempio: Fattura 123 del 15/03/2025"></label>
      <label>Data del documento <input type="date" name="data_documento" min="1900-01-01" max="2100-12-31"></label>
      <p class="errore" role="alert"></p>
      <div class="azioni"><button type="submit">Carica il documento</button></div>
    </form>`;
}

// I clic su «apri» ed «elimina». ctx: { documenti, scrivi, mostra }.
export async function azioneDocumento(bottone, ctx) {
  const doc = ctx.documenti.find((d) => d.id === bottone.dataset.id);
  if (!doc) return;
  if (bottone.dataset.azione === 'apri-doc') {
    try {
      await apriFile(deposito, ARCHIVIO_DOCUMENTI, doc.file_path, bottone);
    } catch (errore) {
      ctx.mostra(`Il file non si apre: ${errore.message}`, () => azioneDocumento(bottone, ctx));
    }
    return;
  }
  if (!(await conferma(`Eliminare «${doc.titolo}»? Viene eliminato anche il file dall'archivio. L'operazione non si può annullare.`, 'Elimina il documento'))) return;
  // riprovando dopo un errore a metà: la riga già tolta non è un problema, il file mancante nemmeno
  ctx.scrivi(async () => {
    await deposito.elimina('documenti', { id: doc.id });
    await deposito.eliminaFile(ARCHIVIO_DOCUMENTI, doc.file_path);
  });
}

// Il modulo di caricamento. ctx: { fornitoreId, scrivi, tentativo } (tentativo: { id, file } del caricamento in corso,
// così riprovando dopo un errore a metà si sovrascrive lo stesso file invece di crearne un doppione).
export async function salvaDocumento(form, ctx) {
  const errore = form.querySelector('.errore');
  const file = form.file.files[0] ?? null;
  const valori = {
    titolo: form.titolo.value.trim(), tipo: form.tipo.value, anno: form.anno.value ? Number(form.anno.value) : null,
    data_documento: form.data_documento.value || null,
  };
  errore.textContent = !file ? 'Scegli il file PDF da caricare.'
    : !ePdf(file) ? 'Si possono caricare solo file PDF.'
      : !valori.titolo ? 'Scrivi il titolo del documento.'
        : !TIPI_DEI_FORNITORI.includes(valori.tipo) ? 'Scegli se è una fattura o un contratto.'
          : !Number.isInteger(valori.anno) || valori.anno < 1900 || valori.anno > 2100 ? 'Scrivi l\'anno di competenza (quattro cifre).'
            : valori.data_documento && !/^(19|20)\d\d-\d\d-\d\d$/.test(valori.data_documento) ? 'La data del documento non è valida: controlla l\'anno (quattro cifre).' : '';
  if (errore.textContent) return;
  if (file.size > LIMITE_FILE
    && !(await conferma(`Il file pesa ${megabyte(file.size)} MB: oltre ${megabyte(LIMITE_FILE)} MB l'archivio può rifiutarlo. Provare comunque a caricarlo?`, 'Carica comunque'))) return;
  const id = ctx.tentativo?.file === file ? ctx.tentativo.id : crypto.randomUUID();
  ctx.tentativo = { id, file };
  ctx.scrivi(async () => {
    const percorso = await deposito.caricaFile(ARCHIVIO_DOCUMENTI, percorsoDocumento(id, valori.anno, estensione(file)), file);
    await deposito.salva('documenti', [{
      id, ...valori, assemblea_id: null, note: null, file_path: percorso, nome_file: file.name || null, fornitore_id: ctx.fornitoreId,
    }], ['id']);
    ctx.tentativo = null;
  });
}
