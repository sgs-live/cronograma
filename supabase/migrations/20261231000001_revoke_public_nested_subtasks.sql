-- =============================================================================
-- Fecha a execução pública da função de gatilho criada na Fase 9.
--
-- A migração `20261224000002_prevent_nested_subtasks.sql` criou a função sem
-- revogar o EXECUTE default para PUBLIC, ao contrário das funções irmãs da
-- Fase 2 (`set_updated_at`, `prevent_owner_change`, `prevent_parent_cycle`,
-- `prevent_dependency_cycle`). A verificação de integridade do catálogo
-- (docs/BANCO_DE_DADOS.md) espera zero funções do schema `gantt` com
-- execução para PUBLIC.
--
-- A função só é chamada pelos gatilhos que a usam: revogar a execução não
-- muda o comportamento — o gatilho continua valendo.
-- =============================================================================
revoke all on function gantt.prevent_nested_subtasks() from public, anon, authenticated;
grant execute on function gantt.prevent_nested_subtasks() to service_role;

notify pgrst, 'reload schema';