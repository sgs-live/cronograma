/**
 * Normaliza o responsável da atividade para o formato aceito pelo banco.
 *
 * O banco exige `NULL` ou um texto de 1 a 200 caracteres
 * (`tasks_responsible_name_check`). String vazia viola a restrição e
 * derruba o salvamento inteiro — inclusive o das dependências, que são
 * gravadas no mesmo ciclo.
 */
export function normalizeResponsibleName(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? null : trimmed
}
