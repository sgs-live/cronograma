-- -----------------------------------------------------------------------------
-- Repara hierarquias com mais de dois niveis.
--
-- A interface (quadro, editor e modal) trabalha com dois niveis: atividade e
-- subtarefa. Dados antigos podem ter uma subtarea dentro de outra subtarefa
-- (terceiro nivel), o que trava as datas da subtarea pai no editor e faz o
-- quadro e o modal mostrarem periodos diferentes.
--
-- Aqui a subtarea interna sobe um nivel, repetidas vezes, ate que todas as
-- subtarefas fiquem diretamente sob uma atividade de raiz.
-- -----------------------------------------------------------------------------
do $$
declare
  v_moved integer := 0;
  v_rounds integer := 0;
begin
  loop
    update gantt.tasks child
    set parent_id = parent.parent_id
    from gantt.tasks parent
    where child.parent_id = parent.id
      and child.project_id = parent.project_id
      and parent.parent_id is not null;
    get diagnostics v_moved = row_count;
    v_rounds := v_rounds + 1;
    exit when v_moved = 0 or v_rounds > 20;
  end loop;
end $$;

notify pgrest, 'reload schema';
