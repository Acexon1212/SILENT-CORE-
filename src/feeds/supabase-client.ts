import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const projectUrl = import.meta.env.VITE_SUPABASE_URL ??
  'https://ddnwyshgthkfebirzxop.supabase.co';
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  'sb_publishable_Ww61TCF49IMpi5DIg4HqMw_olukHCn8';

export const supabaseClient = createClient<Database>(projectUrl, publishableKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    persistSession: true,
    storageKey: 'silent-core-auth',
  },
});
