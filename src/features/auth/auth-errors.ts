/**
 * Traduz as mensagens mais comuns do Supabase Auth para português.
 * Mensagens desconhecidas são preservadas para não esconder informações úteis.
 */
export function translateAuthError(message: string): string {
  const normalized = message.toLowerCase()

  if (normalized.includes('invalid login credentials')) {
    return 'E-mail ou senha inválidos.'
  }
  if (normalized.includes('email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada.'
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.'
  }
  if (normalized.includes('should be at least') || normalized.includes('weak password')) {
    return 'A senha não atende aos requisitos mínimos de segurança.'
  }
  if (normalized.includes('unable to validate email') || normalized.includes('invalid email')) {
    return 'Informe um endereço de e-mail válido.'
  }
  if (normalized.includes('network') || normalized.includes('fetch')) {
    return 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'
  }
  if (normalized.includes('expired') || normalized.includes('invalid token')) {
    return 'O link expirou ou é inválido. Solicite um novo link de recuperação.'
  }
  return message
}
