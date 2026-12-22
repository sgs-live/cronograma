import { createClient } from '@supabase/supabase-js'
import { getEnv } from './env'

const { supabaseUrl, supabaseAnonKey } = getEnv()

/**
 * Cliente único do Supabase (Auth + API).
 * Utiliza apenas a chave pública (anon/publishable); toda escrita é protegida por RLS.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
})
