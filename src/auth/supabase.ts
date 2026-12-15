import { createClient } from '@supabase/supabase-js';

// These are intentionally public client credentials. Database access is protected
// by Supabase Auth and Row Level Security; never put a service_role/secret key here.
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL?.trim() ||
  'https://ddnwyshgthkfebirzxop.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_Ww61TCF49IMpi5DIg4HqMw_olukHCn8';

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
