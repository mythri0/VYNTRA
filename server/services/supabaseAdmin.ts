import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let supabaseAdmin: SupabaseClient | null = null;

if (supabaseUrl && serviceRoleKey) {
  supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  console.info('[VYNTRA Supabase] Server admin client initialized.');
} else {
  console.warn(
    '[VYNTRA Supabase] SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL not set. Using in-memory UserStore fallback.'
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  return supabaseAdmin;
}
