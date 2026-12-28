/**
 * Setor e responsável: nomes livres que viram etiquetas (chips).
 *
 * Os dois campos guardam uma lista de nomes no mesmo texto da atividade:
 * cada nome ocupa uma etiqueta e as etiquetas são separadas por ponto e
 * virgula. O separador canonico e o ";" - e o que o campo usa para
 * transformar o texto digitado em etiqueta. A virgula tambem e aceita na
 * leitura, porque as atividades cadastradas antes das etiquetas guardavam
 * os responsaveis separados por virgula ("SGS, SPI, STI 1, Presidencia") e
 * essa leitura os transforma nas etiquetas que o usuario espera ver.
 *
 * A comparacao entre nomes ignora maiusculas e acentos ("Engenharia" e
 * "engenharia" sao o mesmo setor), mas a grafia original e preservada.
 */

/** Separador dos nomes gravados no banco. */
export const NAME_SEPARATOR = ';'

/** Separadores aceitos na leitura do texto gravado. */
const READ_SEPARATORS = /[;,]/

/** Quantidade maxima de etiquetas por campo. */
export const MAX_NAMES = 12

/** Tamanho maximo de um nome. */
export const MAX_NAME_LENGTH = 60

/** Tamanho maximo do texto gravado (o mesmo limite do banco). */
export const MAX_FIELD_LENGTH = 500

/** Chave de comparacao de um nome: sem acentos, sem caixa e sem espacos das pontas. */
export function labelKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

/** Divide o texto gravado nas etiquetas que ele representa. */
export function splitNames(value: string | null | undefined): string[] {
  if (!value) return []
  const names: string[] = []
  const seen = new Set<string>()
  for (const part of value.split(READ_SEPARATORS)) {
    const name = part.trim()
    if (name === '') continue
    const key = labelKey(name)
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

/** Junta as etiquetas no texto que vai para o banco. */
export function joinNames(names: string[]): string {
  return names
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .join(NAME_SEPARATOR)
}

/**
 * Normaliza o texto do campo para o formato aceito pelo banco: NULL quando
 * nao ha nome algum (texto vazio violaria a restricao de tamanho) e os nomes
 * separados por ponto e virgula.
 */
export function normalizeNames(value: string | null | undefined): string | null {
  const joined = joinNames(splitNames(value))
  return joined === '' ? null : joined
}

/** Texto de exibicao dos nomes (virgula, como no quadro). */
export function displayNames(value: string | null | undefined): string {
  return splitNames(value).join(', ')
}

/** O nome ja esta entre as etiquetas? */
export function hasName(names: string[], name: string): boolean {
  const key = labelKey(name)
  return names.some((item) => labelKey(item) === key)
}