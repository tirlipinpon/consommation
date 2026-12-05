import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

const { createClient } = window.supabase;

/** Shared browser client (anon key + RLS). */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
