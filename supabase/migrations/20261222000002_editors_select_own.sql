-- Fase 3: permite que cada usuário leia as próprias autorizações de edição
-- (necessário para o dashboard identificar "Compartilhados comigo").
-- O proprietário continua vendo todas as autorizações dos seus projetos/composições.

create policy project_editors_select_own on gantt.project_editors
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy composition_editors_select_own on gantt.composition_editors
  for select to authenticated
  using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
