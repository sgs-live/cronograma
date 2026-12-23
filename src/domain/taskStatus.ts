/**
 * Selo de status da execução, derivado do progresso da atividade.
 *
 * - 100% concluída: "Concluída"
 * - entre 1% e 99%: "Em andamento"
 * - 0%: "Não iniciada"
 */
export function executionStatus(progress: number): { label: string; className: string } {
  if (progress >= 100) return { label: 'Concluída', className: 'tdm-status-done' }
  if (progress > 0) return { label: 'Em andamento', className: 'tdm-status-progress' }
  return { label: 'Não iniciada', className: 'tdm-status-idle' }
}
