import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { getEnv } from './env'

const { supabaseUrl, supabaseAnonKey } = getEnv()

/**
 * Cliente único do Supabase (Auth + API).
 * - Utiliza apenas a chave pública (anon/publishable); toda escrita é protegida por RLS.
 * - Todas as tabelas da aplicação vivem no schema dedicado "gantt".
 */
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  db: {
    schema: 'gantt',
  },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
})
