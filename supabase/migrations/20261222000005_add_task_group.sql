-- -----------------------------------------------------------------------------
-- tasks: grupo da atividade
--
-- Rotulo livre (texto) que identifica a que grupo a atividade pertence.
-- Aparece na coluna "Grupo" da grade, a esquerda de "Atividade", e nao cria
-- nenhuma linha nem barra extra no grafico.
-- -----------------------------------------------------------------------------
alter table gantt.tasks add column if not exists group_name text;

create index if not exists tasks_project_group_idx on gantt.tasks (project_id, group_name);

notify pgrst, 'reload schema';
