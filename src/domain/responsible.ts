import { normalizeNames } from './labels'

/**
 * Normaliza o responsável da atividade para o formato aceito pelo banco.
 *
 * O campo "Responsável" virou uma lista de etiquetas (como o "Setor"), então
 * a normalização mora em `src/domain/labels.ts` — que trata os dois campos
 * do mesmo jeito. Este atalho continua disponível para quem só precisa do
 * responsável.
 *
 * O banco exige `NULL` ou um texto de 1 a 500 caracteres
 * (`tasks_responsible_name_check`). String vazia viola a restrição e
 * derruba o salvamento inteiro — inclusive o das dependências, que são
 * gravadas no mesmo ciclo.
 */
export function normalizeResponsibleName(value: string | null | undefined): string | null {
  return normalizeNames(value)
}
