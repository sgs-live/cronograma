export interface AppEnv {
  supabaseUrl: string
  supabaseAnonKey: string
}

export function getEnv(): AppEnv {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.local (ou nas variáveis do repositório).',
    )
  }

  return { supabaseUrl, supabaseAnonKey }
}

/**
 * URL de retorno do e-mail de recuperação de senha.
 * Usa o roteamento por hash (#/reset-password) para funcionar no GitHub Pages.
 */
export function getPasswordResetUrl(): string {
  const base = import.meta.env.BASE_URL || '/'
  return window.location.origin + base + '#/reset-password'
}
