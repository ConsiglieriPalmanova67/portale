// La partecipazione di un condomino alle assemblee concluse. Funzioni pure, senza rete né DOM.
const MODI = ['persona', 'delega', 'assente'];

// `riga` = una riga di statoSeduta (seduta.js). Chi è entrato e poi è uscito prima della fine ha comunque partecipato.
export function modoDiPartecipare(riga) {
  if (riga.stato === 'presente' || riga.oraIngresso) return 'persona';
  return riga.stato === 'delega' ? 'delega' : 'assente';
}

// `sedute` = [{ righe (di statoSeduta, solo le sue teste), punti, voti }]; `haDiritto(testa, tabellaId)` = ha millesimi in quella
// tabella. Chi ha più teste nella stessa assemblea (unità sue e altre in comproprietà) conta una volta sola.
// → { assemblee, persona, delega, assente, votazioni (quelle in cui poteva votare), espressi }
export function riepilogoPartecipazione(sedute, haDiritto) {
  const conto = { assemblee: sedute.length, persona: 0, delega: 0, assente: 0, votazioni: 0, espressi: 0 };
  for (const { righe, punti, voti } of sedute) {
    const modi = righe.map(modoDiPartecipare);
    conto[MODI.find((m) => modi.includes(m)) ?? 'assente'] += 1;
    for (const p of punti) {
      const sue = righe.filter((r) => !p.tabella_id || haDiritto(r.testa, p.tabella_id)).map((r) => r.testa.id);
      if (!p.votato_il || !sue.length) continue;
      conto.votazioni += 1;
      if (voti.some((v) => v.punto_id === p.id && sue.includes(v.testa_id))) conto.espressi += 1;
    }
  }
  return conto;
}
