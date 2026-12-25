/** Utilitários de data sem fuso horário (datas do banco no formato YYYY-MM-DD). */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidISODate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = ISO_DATE_RE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

/** Converte YYYY-MM-DD em Date local (meia-noite). */
export function parseISODate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** Converte Date local em YYYY-MM-DD. */
export function formatISODate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  result.setDate(result.getDate() + days)
  return result
}

export function addDaysISO(value: string, days: number): string {
  return formatISODate(addDays(parseISODate(value), days))
}

export function todayISO(): string {
  return formatISODate(new Date())
}

/** Converte um valor vindo do SVAR (Date ou string) em data ISO local. */
export function svarDateToISO(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatISODate(value)
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return formatISODate(parsed)
    }
  }
  return null
}

/**
 * Data curta dd/mm, sem passar por Date: a string YYYY-MM-DD e recortada,
 * entao nao ha risco de fuso horario mudar o dia exibido.
 */
export function formatDayMonthBR(value: string | null | undefined): string {
  if (!value || !isValidISODate(value)) return '--/--'
  const [, month, day] = value.split('-')
  return day + '/' + month
}

export function formatDateBR(value: string | null | undefined): string {
  if (!value || !isValidISODate(value)) return '—'
  const [year, month, day] = value.split('-')
  return day + '/' + month + '/' + year
}

export function formatDateTimeBR(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
