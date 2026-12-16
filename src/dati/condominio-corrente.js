// Il condominio in cui si lavora: scelta all'ingresso e nome mostrato nelle pagine, nei report e nei verbali.

// La scelta si ricorda per la scheda del browser (sessionStorage) con questa chiave.
export const CHIAVE_MEMORIA = 'condominio';

// `elenco`: i condomini in cui si ha accesso ora; `ricordato`: l'id scelto l'ultima volta.
// Un solo condominio → quello; il ricordato vale solo se è ancora nell'elenco; altrimenti null = si chiede.
export function scegliCondominio(elenco, ricordato) {
  const condomini = elenco ?? [];
  if (condomini.length === 1) return condomini[0].id;
  if (ricordato && condomini.some((c) => c.id === ricordato)) return ricordato;
  return null;
}

// In questa tappa nel portale entra solo chi è consigliere: i condomini dell'elenco in cui lo è.
export const condominiDelConsiglio = (elenco) => (elenco ?? []).filter((c) => (c.qualifiche ?? []).includes('consigliere'));

let nome = null;

export function impostaNomeCondominio(valore) {
  if (typeof valore !== 'string' || !valore.trim()) throw new Error('Manca il nome del condominio.');
  nome = valore.trim();
}

// Prima della scelta del condominio non c'è un nome: meglio un errore che un report con il nome sbagliato.
export function nomeCondominio() {
  if (!nome) throw new Error('Nessun condominio scelto.');
  return nome;
}
