-- =============================================================================
-- Os responsaveis das atividades eram, na verdade, setores.
--
-- Nas atividades de raiz (sem pai), o texto de "Responsavel" passa a ser o
-- "Setor" e o responsavel fica vazio. As subtarefas mantem o seu
-- responsavel: ele e de cada subtarefa (e nao da atividade inteira).
--
-- A ordem dos nomes e preservada: o setor ja cadastrado vem primeiro, na
-- ordem em que esta, e os responsaveis que ainda nao estao entre os setores
-- vem depois, na ordem original. Nomes repetidos ficam uma vez so.
-- =============================================================================

with base as (
  select t.id, t.sector_name, t.responsible_name
    from gantt.tasks t
   where t.parent_id is null
     and coalesce(btrim(t.responsible_name), '') <> ''
),
itens as (
  -- O setor ja cadastrado (mesma ordem do texto gravado).
  select b.id,
         0 as grupo,
         x.ord as ordem,
         btrim(x.nome) as nome
    from base b
    cross join lateral unnest(
      regexp_split_to_array(coalesce(b.sector_name, ''), '[;,]')
    ) with ordinality as x(nome, ord)
   where btrim(x.nome) <> ''
  union all
  -- Os responsaveis que passam a ser setores.
  select b.id,
         1 as grupo,
         x.ord as ordem,
         btrim(x.nome) as nome
    from base b
    cross join lateral unnest(
      regexp_split_to_array(coalesce(b.responsible_name, ''), '[;,]')
    ) with ordinality as x(nome, ord)
   where btrim(x.nome) <> ''
),
unicos as (
  select id,
         nome,
         min(grupo * 1000000 + ordem) as pos
    from itens
   group by id, nome
),
lista as (
  select id,
         string_agg(nome, ';' order by pos) as nomes
    from unicos
   group by id
)
update gantt.tasks t
   set sector_name = l.nomes,
       responsible_name = null
  from lista l
 where t.id = l.id;

notify pgrest, 'reload schema';
