// Unico file che crea il client di Supabase. Il deposito vero e proprio sta in deposito-remoto.js.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

// Arrivo dal link «password dimenticata»: si legge prima che il client ripulisca l'indirizzo.
export const arrivoDaRecupero = /type=recovery/.test(location.hash);
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export { creaDepositoSupabase } from './deposito-remoto.js';
