# Arquitetura da Plataforma de Cronogramas Gantt

## Visão geral

A aplicação é uma **SPA** (React + TypeScript + Vite) publicada como site estático no **GitHub Pages** sob o subdiretório `/gantty/`. Não há servidor próprio: todo o acesso a dados é feito diretamente do frontend para o **Supabase** (Auth + PostgREST), com autorização garantida no PostgreSQL por **Row Level Security (RLS)**.

Decisões arquiteturais centrais:

1. **Segurança no banco, não na interface**: toda regra de escrita é aplicada por políticas RLS e funções `SECURITY DEFINER`; a UI apenas reflete o papel calculado.
2. **Schema dedicado `gantt`**: o projeto Supabase é compartilhado com outros sistemas (219 tabelas em `public`). Todas as tabelas da plataforma ficam no schema `gantt`, exposto no PostgREST (`db_schema` inclui `gantt`), sem colidir com tabelas existentes.
3. **Entidades independentes**: cronogramas e composições têm proprietário, editores e permissões próprios. Editar uma composição nunca concede edição sobre os cronogramas de origem.
4. **Quadro próprio no editor**: o editor de cronograma desenha o quadro inteiro em SVG (`src/features/gantt/board/`), sem biblioteca de Gantt; o SVAR permanece apenas na visualização de composição (`src/features/gantt/svar/*`), única parte que importa `@svar-ui/react-gantt`.
5. **Regras puras testáveis**: datas, hierarquia, ciclos, a linha do tempo e o mapeamento para o SVAR vivem em `src/domain/` e `src/features/gantt/svar/*Mapping.ts`, sem dependência de React/Supabase, cobertos por `scripts/check-domain.ts`.

## Diagrama de camadas

```
┌──────────────────────────── Páginas / Features (React) ─────────────────────────────┐
│ auth · dashboard · schedules (editor) · compositions                                │
└──────────────┬─────────────────────────────┬─────────────────────┬──────────────────┘
               │                             │                     │
        ┌──────▼──────┐              ┌───────▼────────┐    ┌───────▼─────────────┐
        │  services/  │              │   domain/      │    │ features/gantt/      │
        │ (Supabase)  │              │ regras puras   │    │ board (editor) + svar │
        └──────┬──────┘              └────────────────┘    └─────────────────────┘
               │
        ┌──────▼───────────────────────────────────────────────────────────────┐
        │ Supabase JS (cliente único tipado: Database, db.schema = 'gantt')    │
        └──────┬───────────────────────────────────────────────────────────────┘
               │ HTTPS
        ┌──────▼───────────────────────────────────────────────────────────────┐
        │ Supabase: Auth (JWT) + PostgREST (Accept-Profile: gantt) + RLS      │
        │ PostgreSQL: schema gantt (tabelas, funções, gatilhos, políticas)    │
        └──────────────────────────────────────────────────────────────────────┘
```

## Estrutura de pastas (detalhada)

| Caminho | Responsabilidade |
|---|---|
| `src/lib/env.ts` | Leitura das variáveis `VITE_*`, validação de presença e montagem da URL de retorno da recuperação de senha. |
| `src/lib/supabase.ts` | Cliente Supabase único, tipado com `Database`, schema `gantt`, PKCE e sessão persistente. |
| `src/lib/dates.ts` | Datas sem fuso no formato `YYYY-MM-DD` (parse/format local, soma de dias, conversão de valores do SVAR e índice de dia). |
| `src/types/database.types.ts` | Tipos gerados do banco (`supabase gen types typescript --schema gantt`). |
| `src/types/domain.ts` | Aliases e tipos de domínio (ProjectWithOwner, TaskRow, CompositionWithOwner, papéis etc.). |
| `src/services/profiles.ts` | Leitura/atualização do perfil do usuário autenticado. |
| `src/services/projects.ts` | Listar/obter/criar/atualizar/excluir cronogramas, projetos compartilhados comigo, papel do usuário e `duplicateProject`. |
| `src/services/tasks.ts` / `dependencies.ts` | Listar e persistir em lote (upsert/delete) tarefas e dependências. |
| `src/services/editors.ts` | RPCs de editores de cronograma e de composição + tradução de erros. |
| `src/services/compositions.ts` | CRUD de composições e vínculos (ordem, cor, visibilidade), `createComposition`, papel e tradução de erros. |
| `src/features/auth/` | `AuthProvider` (sessão + perfil + recuperação/redefinição), `RequireAuth`, `GuestOnly`, `AuthLayout` e páginas de login/recuperação/redefinição. |
| `src/features/dashboard/` | Dashboard unificado de cronogramas e composições: rail com as vistas Cronogramas / Composições / Compartilhados comigo (esta última só com o papel de editor). |
| `src/features/compositions/` | `CompositionPage` (visualização + painel de configuração), `CompositionCreateDialog`, `CompositionShareDialog`. |
| `src/features/gantt/board/` | Quadro do editor: `TimelineBoard` (coluna de atividades com número e coluna "Após" + linha do tempo em SVG, com a linha da tarefa, as barras e as linhas de dependência). |
| `src/features/schedules/` | `SchedulePage` (editor), `useAutosave` (fila de alterações com debounce), `TaskDialog` (criar/editar/visualizar), `DependencyField` (campo "Depende de"), `NameChipField` (campos "Setor" e "Responsável", com etiquetas), `FilterSelect` (filtros da linha de controles), `TaskDetailsModal` (detalhes e anotações da atividade), `ProjectFormDialog`, `ShareDialog`, `DeleteTasksDialog`. |
| `src/features/gantt/svar/` | SVAR restrito à composição: `CompositionGantt` + `compositionMapping.ts` + `mapping.ts` + `columns.ts`. |
| `src/domain/tasks.ts` | Subárvore, próxima posição, descendência, ordenação pais-primeiro, `applyMoveTask`, `applyIndentTask`, `applyReparentTask` (mover para outro pai), `applyMovePeriod`/`applyResizePeriod` (mover e redimensionar no tempo), `listParentCandidates`, `planTaskDeletion` (excluir em cascata ou promover subtarefas). |
| `src/domain/timeline.ts` | Regras puras da linha do tempo: linhas (tarefa e subtarefas), escala em meses com as semanas de calendário que os atravessam, conversões data↔posição, tom claro da cor, número exibido (só as atividades reais: os agrupamentos são pulados), linha que representa cada atividade (grupo recolhido) e traçado das linhas de dependência. |
| `src/domain/colors.ts` | Paleta de cores das atividades, cor neutra, `withAlpha` e o CSS das barras da composição. |
| `src/domain/dependencies.ts` | Duplicidade e detecção de ciclos em dependências, cadeia (predecessoras e sucessoras diretas e indiretas), candidatas do campo "Depende de" e conflito de datas. |
| `src/domain/labels.ts` | Etiquetas de nome: divisão do texto em nomes (ponto e vírgula; vírgula por herança), junção, normalização (`NULL` quando vazio) e chave de comparação sem caixa nem acento. |
| `src/domain/filters.ts` | Filtros de setor e responsável: contexto das atividades (raiz + subtarefas), nomes cadastrados no cronograma, correspondência (setor da atividade, responsável de cada uma), recorte em cascata das opções, ids visíveis e grupos a abrir. |
| `src/domain/responsible.ts` | Atalho de compatibilidade para a normalização do responsável (a regra mora em `labels.ts`). |
| `src/domain/taskStatus.ts` | Selo de status da execução derivado do progresso (não iniciada, em andamento, concluída). |
| `src/services/annotations.ts` | Leitura e gravação das anotações das atividades (criar, editar, excluir). |
| `public/assets/notebook/` | Kit visual do modal: `espiral-unidade.svg` (uma volta da espiral de arame, 120×48, repetida verticalmente), `caneta-tinteiro.svg` (pena com a haste dentro do tinteiro) e `textura-papel.svg` (papel marfim com grão, tile 320×320). |
| `src/router/AppRouter.tsx` | HashRouter, rotas protegidas e lazy loading das telas do cronograma e da composição. |
| `src/components/` | `ErrorBoundary`, `AppShell` (header, menu do usuário, Suspense), `BrandMark`, `FullScreenLoader`, UI shadcn. |
| `scripts/check-domain.ts` | Testes de domínio executados por `npm test`. |
| `supabase/migrations/` | Migrações SQL versionadas. |
| `supabase/tests/` | Suítes SQL de segurança/integridade. |
| `docs/` | Documentação da construção. |

## Rotas

| Rota (Hash) | Acesso | Descrição |
|---|---|---|
| `#/login` | Visitante | Login (redireciona autenticados para o dashboard). |
| `#/forgot-password` | Visitante | Solicitação de link de recuperação. |
| `#/reset-password` | Sessão de recuperação | Definição de nova senha; trata link inválido/expirado. |
| `#/` | Autenticado | Dashboard de cronogramas e composições. |
| `#/projects/:projectId` | Autenticado | Editor (proprietário/editor) ou visualizador (somente leitura). Lazy-loaded. |
| `#/compositions/:compositionId` | Autenticado | Visualização integrada + painel de configuração (editores). Lazy-loaded. |
| `*` | Qualquer | Redireciona para `#/`. |

O uso de **HashRouter** garante funcionamento no GitHub Pages sem regras de reescrita (recarregar em qualquer rota continua funcionando). O `base` do Vite é `/gantty/` (configurável por `VITE_BASE_PATH`).

## Autenticação e sessão

- `@supabase/supabase-js` com `persistSession`, `autoRefreshToken`, `detectSessionInUrl` e `flowType: 'pkce'`.
- `AuthProvider` centraliza `session`, `user`, `profile`, `isLoading`, `isRecovery` e ações (`signIn`, `signOut`, `requestPasswordReset`, `updatePassword`).
- O perfil é carregado de `gantt.profiles` sempre que o usuário autenticado muda (com guarda para não exibir perfil de outro usuário após troca de sessão).
- **Recuperação de senha**: `resetPasswordForEmail` com `redirectTo = origin + base + '#/reset-password'`. O Supabase acrescenta `?code=...` antes do fragmento (`https://sgs-live.github.io/gantty/?code=...` + `#/reset-password`); o `auth-js` lê os parâmetros da query, troca o código pela sessão (PKCE) usando o `code_verifier` salvo no armazenamento local. A página `ResetPasswordPage` exibe o formulário quando há sessão de recuperação, atualiza a senha (`updateUser`), encerra a sessão e orienta novo login; sem sessão, mostra “Link inválido ou expirado” com orientação de solicitar novo link no mesmo navegador.
- Erros comuns do Auth são traduzidos em `auth-errors.ts`.
- A conta já existente no projeto compartilhado tem `disable_signup = true`; não há tela de cadastro.

## Fluxo de dados — Editor do Cronograma

1. **Carga**: `getProject` → `fetchProjectRole` (proprietário ou RPC `is_project_editor`) → `listTasks` + `listDependencies` + `listGroups` em paralelo.
2. **Linha do tempo**: o quadro tem **uma visualização por nível** (a linha do tempo inteira, um mês, uma semana), no formato do desenho de referência, montada em `src/domain/timeline.ts`:

   | Elemento | Desenho |
   |---|---|
   | Coluna de atividades | à esquerda, com o cabeçalho fixo “Tarefas/Subtarefas” (o mesmo em todos os cronogramas, centralizado); cada tarefa em negrito e as subtarefas recuadas e em tom apagado |
   | Escala | meses que dividem a largura disponível, cada um com as semanas de calendário que o atravessa (de 4 a 6: W1..W4 ou mais) |
   | Linha da atividade | uma linha horizontal que atravessa a faixa inteira em **todas** as linhas (tarefa e subtarefa); a barra da tarefa em cima, com as **etiquetas de setor** sobre ela, discretas e centralizadas no meio do chip (a distância não muda com a altura da linha); a etiqueta é ancorada na barra inteira, e não no pedaço que a janela deixa visível, para que aponte para a mesma data em qualquer visão |
   | Subtarefas | linhas abaixo da tarefa, com a barra no tom claro da cor da tarefa; a tarefa ocupa duas unidades de altura e a subtarefa uma |
   | Dependências | elos em cotovelo ligando o fim de uma barra ao início da outra |

   - As linhas são produzidas por `buildTimelineRows`; a escala por `buildTimelineScale`; as dependências visíveis por `buildVisibleLinks`.
   - **Dimensionamento dinâmico:** o quadro mede a área disponível (`ResizeObserver`) e ocupa a tela inteira. A **largura medida vem do quadro** (`.cg-board-inner`, que ocupa a largura do quadro e não a do conteúdo) e não da linha do tempo: medir o elemento que rola faria a barra vertical mudar a largura medida, que mudaria o conteúdo, que mudaria a barra — a “sanfona”. A barra vertical do gráfico fica sempre reservada (`scrollbar-gutter: stable`), o que torna a largura estável. Na horizontal cabem até `MAX_VISIBLE_MONTHS` (8) meses; menos meses dividem a largura equitativamente e mais meses ativam a rolagem horizontal. Na vertical cabem até `MAX_VISIBLE_UNITS` (25) linhas — a tarefa conta como duas unidades e a subtarefa como uma; menos linhas crescem até preencher a altura e mais linhas ativam a rolagem vertical (`fitTimelineRows`).
   - **Navegação por níveis:** o cabeçalho tem três níveis — a linha do tempo inteira, um mês e uma semana. O mês e as semanas (as colunas W1..Wn de cada mês) são clicáveis, e a troca de nível é uma **câmera** sobre a escala dos meses: `timelineCamera` devolve o pedaço da base que vai para o x = 0 do conteúdo, o fator de escala e o recorte (as barras são cortadas nas bordas da janela). Como a base é sempre a mesma escala, a animação é apenas a interpolação da câmera (`cameraBetween`), e o mesmo mecanismo serve para mês → mês, mês → semana e volta. As atividades visíveis são as que atravessam a janela (`rowsInWindow`); as que começam antes ou terminam depois continuam na tela, cortadas na borda. A pilha de janelas é o caminho de volta (Esc). O quadro avisa a página da mudança de nível (`onLevelChange`), e a página liga sozinha as divisórias das semanas ao entrar no mês ou na semana (e as desliga ao voltar para a linha do tempo) — o botão da grade continua valendo para quem quiser desligá-las. A coluna da semana é a de **calendário** (domingo a sábado): o mês é dividido nas semanas que o atravessam — a primeira e a última podem ter só um ou dois dias dentro do mês — e clicar na coluna abre exatamente essa semana, a mesma que a visão por dia mostra. Todo dia do mês cai em uma coluna, e nenhum dia fica fora do alcance de um clique. A geometria da coluna sai das datas (`calendarWeeksOfMonth` + `xOfDate`), e não de uma fração da largura do mês: a divisória cai no dia exato.
   - **Respiro nas bordas:** a linha do tempo reserva `TIMELINE_RIGHT_PADDING` (24 px) à direita, para que a barra que termina na última coluna e o ponto de dependência não fiquem cortados; o SVG desenha fora dos seus limites à esquerda (`overflow: visible`), onde ficam os punhos de redimensionamento.
   - **Rolagem em duas colunas:** o quadro não rola — nem na horizontal, nem na vertical. A **linha do tempo** tem o seu próprio contêiner (`.cg-board-timeline`, `overflow: auto`): a barra horizontal aparece **só embaixo do gráfico** e a vertical à direita dele, e a coluna de atividades fica parada. A **coluna de atividades** tem a sua barra vertical no **lado esquerdo** (a direção invertida do contêiner, com as linhas em direção normal, é o que a traz para lá) e o mesmo desenho de barra do resto do sistema. As duas rolagens são **independentes**: rolar a coluna não move o gráfico. Ao clicar numa atividade da coluna, o gráfico é alinhado com ela (`alignChartToColumn`: as duas colunas usam a mesma disposição de linhas, então igualar as posições de rolagem põe a atividade escolhida na mesma altura dos dois lados). O caminho inverso também vale: clicar num chip do gráfico alinha a coluna com ele (`alignColumnToChart`).
   - O período exibido na linha é o efetivo (`computeEffectiveRanges`): o prazo próprio da atividade unido ao dos descendentes.
   - **Hierarquia de dois níveis:** atividade → subtarefa. Uma subtarefa não pode receber outra subtarefa (nem pela interface, nem no banco: `prevent_nested_subtasks` no schema `gantt`); assim o resumo do quadro e o período efetivo nunca divergem do que o editor e o modal mostram.
   - O progresso exibido também é o efetivo (`computeEffectiveProgress`): uma atividade com subtarefas é um resumo e mostra a média do progresso delas, de modo que o chip da tarefa acompanhe a conclusão das subtarefas.
   - A cor pertence à tarefa: cada atividade tem a sua cor e a subtarefa usa o **tom claro** da tarefa.
3. **Desenho**: `TimelineBoard` desenha a coluna de atividades e a linha do tempo em SVG, com cabeçalho de meses e semanas, grade vertical, linha da tarefa, barras e elos.
4. **Interações** (eventos de ponteiro no SVG):
   - arrastar a barra move a atividade (`applyMovePeriod`: a subárvore inteira desliza, preservando os intervalos internos); o **desenho** do chip e a sua **área de clique** são separados: a área (`.cg-bar-hit`, transparente) tem no mínimo 18 px de largura, centrada no chip — sem ela, uma tarefa de um dia (um chip de ~10 px) era quase impossível de acertar. Nos chips curtos, os punhos de redimensionamento encolhem (no máximo um terço da barra), para não cobri-la;
   - arrastar as bordas redimensiona a subtarefa (`applyResizePeriod`);
   - **modo de edição de datas (quadro armado):** segurar o chip (200 ms) mostra as linhas-guia de data — as etiquetas do início e do fim no cabeçalho, com linhas tracejadas até a barra — e **arma** o chip. O estado **sobrevive ao `mouseup`**: enquanto ele valer, o quadro se comporta como um overlay, em que só as pontas do chip armado respondem ao ponteiro (os outros chips, a lista de atividades, o vazio do quadro e os punhos de redimensionamento ficam de fora) e o **`Esc` desarma**. Arrastar a etiqueta do **início** mexe só no começo, a do **fim** só no fim (`applyAdjustEdgePeriod`); arrastar o **corpo** do chip continua levando as duas datas juntas (`applyMovePeriod`). A ponta ajustada pertence a quem a define no período efetivo (a própria atividade ou a descendente que a segura), nunca passa da atividade vizinha mais próxima da subárvore e não vira um período invertido; a barra da tarefa é o resumo do conjunto e não tem punho de redimensionamento;
   - arrastar o círculo branco sobre a barra até outra barra cria uma dependência FS (duplicidade e ciclo são recusados); o alvo aceita o dropped perto da barra, para que atividades de poucos dias também possam ser ligadas; **o círculo só existe com o botão “Dependências” ativo** (ver abaixo);
   - clicar no chip (sem arrasto) **alinha a coluna de atividades com o chip** e seleciona a atividade, sem abrir nada;
   - **dois cliques seguidos no chip abrem a folha de caderno** (`onOpenDetails`); o editor não é mais aberto por duplo clique — ele fica no botão “Editar” da linha de botões;
   - clicar seleciona; a seta ao lado do nome recolhe as subtarefas;
   - **grade ligável:** “Grade” é o **nome de um conjunto de botões** da barra de ferramentas. São três botões, **só de ícones**: **linhas horizontais** (a linha que atravessa a faixa de cada atividade), **linhas verticais** (os separadores de mês) e **semanas** (as divisórias dentro do mês). O estado aparece no próprio botão: **ligado** = botão preenchido na cor de destaque do aplicativo (`bg-primary`) com o ícone escuro; **desligado** = botão liso, só com o contorno e o ícone apagado (`text-muted-foreground`). O botão desabilitado (sem as verticais) fica com o conjunto apagado. Sem essa diferença de fundo, os botões ligados e desligados ficavam com a mesma aparência — no tema escuro o fundo secundário é quase igual ao do cartão — e o conjunto inteiro parecia desligado mesmo com tudo ligado. As semanas dependem das verticais: **sem as verticais o botão das semanas fica desabilitado**, e **desligar as verticais desliga as semanas junto**. Por padrão vêm **desligadas as horizontais**, **ligadas as verticais** e **desligadas as semanas**. A **linha do dia atual** saiu do conjunto e virou o botão “Hoje” da barra (ícone de linha vertical), **desligado** por padrão. Permanece sempre o cabeçalho de meses/semanas e a linha branca da atividade selecionada.
   - **cabeçalho da coluna:** a caixa “Tarefas/Subtarefas” tem 288 px de largura e fundo próprio (`--cg-surface-raised`, `#1e4a7d`), um tom acima da coluna, para se destacar das linhas de atividades. São **três zonas** — o título à esquerda (em **Figtree**), o vão livre com o par de botões de expandir/recolher e a zona “APÓS” à direita, com a mesma largura fixa da coluna de etiquetas (`--cg-after-width`). O par de botões fica **centrado no vão livre**, com 24 px de folga do título e da zona “APÓS”; o “APÓS” é centralizado exatamente sobre as etiquetas (mesma divisoria e mesmo recuo das linhas).
   - **cabeçalho e rolagem:** o cabeçalho da coluna rola **junto** com as linhas (preso no topo, dentro do contêiner de rolagem): dividindo a largura com elas, a barra de rolagem não o desalinha do “APÓS”.
   - **subtarefas fechadas por padrão:** ao entrar no cronograma, todas vêm fechadas; o estado é derivado (`collapseChoice`): enquanto o usuário não mexe, vale o padrão (todas fechadas), e a escolha dele passa a valer só para o cronograma em edição (trocar de cronograma recomeça). O **vão livre do cabeçalho da coluna** tem os dois botões — **expandir todas** e **fechar todas** — com tooltip, que ficam desabilitados quando não há o que expandir ou fechar; eles não existem na barra de ferramentas (nada fica duplicado);
   - **clicar no vazio desmarca:** um clique fora das atividades (grade, linhas da faixa ou espaço vazio da coluna de atividades) remove a seleção — o contorno branco do chip desaparece e os botões que dependem dela (Editar, Excluir) voltam a ficar desabilitados. O SVG identifica o alvo com `closest('.cg-bar-group, .cg-link-group')`: as peças da atividade (barra, rótulo do responsável, punhos e pontos de elo) preservam a seleção;
   - desfazer uma dependência: clicar no ponto redondo da origem do cotovelo (área de clique maior que o ponto, desenhada acima das barras); o ponto cresce e fica vermelho ao passar o mouse, e a exclusão é salva automaticamente.
   - **Pontos de dependência sob demanda:** as bolinhas sobre as atividades — o círculo branco que origina o elo e o ponto redondo que o desfaz — ficam ocultas por padrão. O botão “Dependências” (na linha de botões, depois de “Excluir”) as exibe e oculta (aria-pressed); o quadro recebe a flag showLinkHandles. Os elos já existentes permanecem visíveis em qualquer situação.
5. **Mutação**: as alterações atualizam o estado local e enfileiram no autosave; a ordenação entre irmãs passa pelo diálogo (`applyMoveTask`).
6. **Persistência**: `useAutosave` agrupa upserts/deletes de tarefas e dependências e grava no Supabase (ver abaixo).
   - **Segundo clique desmarca:** um clique na atividade seleciona a linha; um segundo clique na mesma atividade, fora da janela de duplo clique (500 ms), retira a seleção. Na lista de atividades o clique apenas alterna a seleção; no chip, o segundo clique desmarca sem abrir nada. O duplo clique (dentro da janela) abre a folha de caderno e não desmarca nada.
   - **Linha selecionada:** além do contorno branco no chip, a linha da faixa fica branca (`.cg-row-line-selected`, 2 px) e percorre toda a linha do tempo — mas é **interrompida na largura do chip**, para não cortá-lo (a barra translúcida deixaria a linha branca aparecendo por baixo). Na coluna de atividades, o nome da atividade selecionada mantém o fundo translúcido que já existia.
7. **Aparência**: a barra é pintada em duas camadas — a parte **concluída**, sólida, e a parte **pendente**, na mesma cor com `PENDING_BAR_OPACITY` (0,45), deixando o fundo aparecer por baixo (100% concluída = sólida; 0% = totalmente translúcida). O chip da tarefa é mais grosso que o das subtarefas (16 px contra 9 px). O dia atual é destacado pela linha `cg-today-line`. Os campos numéricos (progresso) aparecem sem as setas de incremento do navegador: o valor é digitado (`input[type='number']` sem spinners em `src/index.css`).

> A visualização de composição permanece no SVAR (`src/features/gantt/svar/`), em modo somente leitura.

### Cabeçalho do quadro (`AppShell` + `header-slots`)

- **Duas linhas:** a linha 1 é a **informação do cronograma** (cabeçalho do aplicativo) e a linha 2 é a **barra de ferramentas**, dentro do cartão do quadro.
- **Linha 1 — informação:** à esquerda, a seta de voltar, o **nome do cronograma em destaque** (dinâmico, no lugar da marca “Gantty”, que fica nas demais telas) e o **status de salvamento com a data**. À direita, as ações (Descrição, Editar dados e **Compartilhar**, o único botão em destaque) e o usuário logado — avatar, nome e o rótulo **“Proprietário”**, só quando o usuário é o dono do cronograma.
- **Linha 2 — barra de ferramentas**, nesta ordem: **criar e editar** (“Nova atividade”, “Subtarefa” e o grupo da seleção: número, nome, “Editar” e “Excluir”); **filtrar** (“Setor” e “Responsável”, com caixas de seleção, contador de marcados e “Limpar filtros” só quando há algo marcado); e, alinhados à direita, **visualizar** (“Dependências”, “Mostrar todas”, “Hoje”, os três botões da grade e o botão único de tela cheia).
- **Grupo da seleção:** sem seleção, o grupo mostra “Nenhuma atividade selecionada” e desativa “Subtarefa”, “Editar” e “Excluir”. Com uma atividade (ou subtarefa) selecionada, mostra o número (quando há) e o nome, e “Editar” abre o editor da atividade escolhida.
- **Slots do cabeçalho:** `HeaderSlotsProvider` (`src/components/layout/header-slots.tsx`) guarda quatro posições — `beforeBrand` (a seta de voltar), `replaceBrand` (o nome do cronograma, que substitui a marca do aplicativo), `beforeUser` (as ações) e `underUserName` (o papel, sob o nome do usuário). A tela do editor preenche as quatro com um efeito; as demais telas não preenchem nenhuma.
- **Tela cheia:** um único botão que entra e sai (`Maximize2`/`Minimize2`); não existe zoom. O pedido de tela cheia nativa vai para o **documento inteiro**, e não para o quadro: os modais são montados no corpo da página (portal) e, fora do elemento em tela cheia, eles deixavam de ser pintados — o modal de detalhes (folha de caderno) abria por trás do quadro em tela cheia. O overlay fixo (`fixed inset-0 z-50`) continua escondendo o cabeçalho do aplicativo, e os modais (`z-index: 60`) ficam por cima dele.

### Modal de detalhes da atividade (`TaskDetailsModal`)

- **Abertura:** dois cliques seguidos no chip de qualquer tarefa ou subtarefa no quadro (`onOpenDetails`); um clique simples apenas alinha a coluna com o chip e seleciona a atividade.
- **Conteúdo herdado do registro da atividade:** nome, início, fim, responsável, descrição e o **status da execução**, derivado do progresso efetivo (`executionStatus`): 0% → *Não iniciada*, 1–99% → *Em andamento*, 100% → *Concluída*.
- **Anotações:** registros próprios da atividade (`gantt.annotations`), com autor (usuário logado), data e texto. O modal carrega a lista ao abrir (a busca é do próprio modal, com estado de carregamento); a lista vem da mais recente para a mais antiga; salvar, editar ou excluir recarrega a lista sem fechar o modal (soft refresh). A lista exibe cerca de três anotações e o restante rola dentro do componente, sem fazer o modal crescer além da tela. O menu de três pontinhos (só do autor) permite reabrir a edição ou excluir a anotação.
- **Visual:** página de caderno — fundo marfim com a textura `public/assets/notebook/textura-papel.svg`, encadernação lateral com a espiral de arame `espiral-unidade.svg` repetida verticalmente (o arame entra pelo furo perfurado da folha, e a espinha fica por cima da folha), decoração da caneta-tinteiro com a haste dentro do frasco (`caneta-tinteiro.svg`) na coluna à esquerda do conteúdo, ícones sólidos próprios e a mesma tipografia do sistema. O Gantt ao fundo escurece e desfoca (`backdrop-filter`) enquanto o modal está aberto.

### Editor de atividade em formato de prancheta (`TaskDialog`)

- **Abertura:** botão “Editar”, “Nova atividade” e “Subtarefa”. Serve também para a visualização em modo somente leitura (botão “Detalhes”). O duplo clique no chip **não** abre mais o editor: dois cliques seguidos abrem a folha de caderno.
- **Desenho:** uma **prancheta de planejamento** sobre fundo azul-escuro — prancheta `#31517c` (cantos 22 px, largura máxima 1040 px) com prendedor metálico no topo (`public/assets/prancheta/prendedor.svg`), folha de papel `#f8f5ed` (cantos 6 px, margens de 18 px e 40 px no topo) e tipografia **Figtree**. A folha é a cor plana: nenhum arquivo de imagem entra no fundo do formulário.
- **Cabeçalho:** círculo roxo `#6d28d9` com o lápis do kit, título (“Editar atividade”, “Nova atividade”, “Nova subtarefa” ou “Detalhes da atividade”), botão de fechar e linha divisória.
- **Corpo em duas colunas** (32 px de distância) e a Descrição embaixo, em largura total: à esquerda, Nome (20 px negrito), **Setor**, **Responsável** (os dois com etiquetas), Atividade pai (com a ajuda “Atividades agrupadas viram um resumo, com as subtarefas logo abaixo.”) e a linha Subir/Descer (com a posição entre as irmãs ao lado, no mesmo bloco); à direita, Período (Início e Término lado a lado, desabilitados quando há subtarefas, com a explicação “Preservado e expandido para abranger as subtarefas.”), Depende de, Progresso (controle deslizante e campo numérico sincronizados, de 0 a 100) e Cor da atividade (círculos de 44 px, sete por linha, com anel escuro na selecionada). A **Descrição** é uma faixa de largura total no rodapé do corpo (grade com duas linhas: as colunas e a descrição), com as linhas pautadas a cada 34 px.
- **Cor só na atividade de raiz:** a cor pertence à tarefa — a subtarefa usa o tom claro dela. Por isso o seletor de cor aparece **apenas na atividade de raiz**; na subtarefa, o lugar dele fica um aviso curto (“Esta é uma subtarefa: a cor vem da atividade pai, no tom claro dela.”). O seletor acompanha a atividade: promover uma subtarefa a raiz (ou rebaixar uma raiz) troca o controle conforme o campo “Atividade pai”.
- **Sem rolagem:** a prancheta ocupa a altura disponível (`height: calc(100dvh - 24px)`) e a folha (`flex: 1`) cresce com o conteúdo; a caixa da descrição é a parte que absorve a sobra (`flex: 1`), com um piso de duas linhas pautadas. O conteúdo fixo cabe a partir de **758 px** de altura de viewport — abaixo disso a folha rola, como antes. A caixa da descrição termina acima do rodapé (com folga), sem encostar na borda da folha.
- **Rodapé:** linha divisória e as ações “Cancelar” e “Salvar alterações” à direita (em somente leitura, só “Fechar”).
- **Marco não é editável:** o campo “Marco (evento ou entrega pontual, sem duração)” saiu do formulário. O valor já gravado é preservado ao salvar e as atividades novas nascem sem marco.
- **Acessibilidade:** as primitivas de diálogo do Base UI (`Dialog.Root`, `Portal`, `Backdrop`, `Popup`, `Title`, `Close`) dão foco preso, Esc para fechar e papel de diálogo; o foco inicial vai para o campo Nome. Todos os controles têm foco visível, os botões de ícone e de cor têm rótulo acessível (“Fechar”, “Cor azul”…) e, abaixo de 800 px, o corpo vira uma coluna com rolagem dentro da folha.
- **Dados:** `TaskDraft`, as validações (nome obrigatório e limitado a 300 caracteres, datas válidas e em ordem, progresso inteiro de 0 a 100, setor e responsável vazios viram `NULL`) e o salvamento continuam exatamente como antes — o redesenho é só de layout e visual.
- **Setor e responsável:** os dois campos vêm antes de “Atividade pai” e são etiquetas (`NameChipField`), como o “Depende de”. Clicar no campo lista os nomes já cadastrados no cronograma (autocompletar); um nome novo nasce no próprio campo, digitando o nome e fechando com **ponto e vírgula** (o Enter faz o mesmo). Os nomes são gravados no mesmo texto da atividade, separados por `;`; a vírgula das atividades antigas é aceita na leitura e vira etiquetas separadas.

### Setor, responsável e filtros do quadro

- **Etiquetas (chips):** "Setor" e "Responsável" guardam uma lista de nomes no mesmo texto da atividade, separados por ponto e vírgula (`src/domain/labels.ts`). A leitura também aceita a vírgula, porque as atividades cadastradas antes das etiquetas guardavam os responsáveis separados por vírgula.
- **Cada campo pertence a um nível:** o **setor pertence à atividade** (a tarefa de raiz) — vale para a atividade inteira, tarefa e subtarefas. O **responsável pertence a cada atividade**: cada subtarefa tem o seu. Essa é a leitura que a migração de dados deixou (o "responsável" das tarefas era, na verdade, o setor).
- **Cadastro no próprio campo:** o nome novo nasce enquanto se digita: fechar com `;` (ou Enter) transforma o texto em etiqueta. O campo lista os nomes já cadastrados no cronograma e filtra conforme se digita.
- **Escopo do cadastro:** os nomes são do cronograma — nascem das etiquetas usadas pelas atividades do próprio cronograma (`collectLabelOptions`).
- **No quadro:** sobre a barra da tarefa ficam os **setores**, um por etiqueta (`SectorChips` no `TimelineBoard`): pílulas discretas na cor da atividade, **centralizadas sobre o chip** (não encostadas na ponta). Quando a barra sai da tela (a linha do tempo rola), o grupo de etiquetas entra pela borda visível em vez de sumir fora dela. A subtarefa não mostra etiqueta: o responsável é dela, e não do quadro.
- **Filtros na linha de controles:** dois `FilterSelect`, antes do botão "Dependências" — "Setor" e "Responsável". Cada um marca vários nomes ao mesmo tempo; o botão mostra a quantidade marcada.
- **O que o filtro faz:** o filtro de setor alcança a atividade inteira (é o setor da raiz); o de responsável alcança a atividade que tem o nome. Marcados os dois, a atividade precisa atender aos dois. A atividade que respondeu ao filtro traz os pais como contexto, para a árvore do quadro continuar inteira (`visibleTaskIds`).
- **Grupos abertos pelo filtro:** com o filtro de responsável, o grupo que tem uma subtarefa marcada é aberto (`groupsToExpand`); do contrário, a atividade que respondeu ao filtro ficaria escondida dentro do resumo fechado. O filtro de setor não mexe no recolhimento — a atividade aparece fechada, como o usuário deixou.
- **Cascata entre os filtros:** com um setor marcado, a lista de responsáveis traz só quem trabalha na atividade que tem aquele setor (o vínculo vem das atividades que trazem o setor e os responsáveis juntos) — e o inverso vale para o filtro de setor (`availableLabelOptions`).

### Salvamento automático (`useScheduleAutosave`)

- Fila em memória: `taskUpserts` (Map id→tarefa, mantendo só o último estado), `taskDeletes`, `dependencyUpserts`, `dependencyDeletes`.
- **Debounce de 800 ms** após a última alteração; ao disparar, tira um snapshot da fila e grava em ordem: excluir tarefas → upsert de tarefas (pais antes dos filhos via `sortTasksParentsFirst` → respeita a FK composta) → excluir dependências → upsert de dependências.
- **Duas fases independentes:** atividades e dependências são gravadas em fases separadas. Uma atividade inválida não impede a gravação dos elos de dependência — o erro é reportado, mas o que é válido é persistido.
- **Setor e responsável vazios viram `NULL`:** o banco aceita `NULL` ou um texto de 1 a 500 caracteres (`tasks_responsible_name_check` e `tasks_sector_name_check`); string vazia violaria a restrição e derrubaria todo o ciclo de salvamento (`normalizeNames`, em `src/domain/labels.ts`).
- Alterações novas durante um salvamento ficam em nova fila e disparam outro ciclo.
- Em erro: snapshot é devolvido à fila (operações idempotentes), status vira `error` com mensagem traduzida e botão “Tentar novamente”.
- **Permissão revogada durante a sessão:** o proprietário pode revogar a autorização com o cronograma aberto no editor. A recusa do banco (`row-level security`) é reconhecida (`isPermissionError`); o autosave avisa a página pelo registro `onPermissionDenied`, que refaz a consulta de papel (`fetchProjectRole`). Perdeu o papel, a tela passa para somente leitura, **descarta a fila pendente** (`discard`) e recarrega atividades e dependências do servidor — o que não chegou a ser gravado some da tela, em vez de ficar ali como se tivesse sido salvo.
- Eventos do navegador: `online` reenvia pendências; `beforeunload` alerta se houver algo pendente/salvando; ao desmontar (troca de rota) tenta concluir pendências.
- Status exibido no cabeçalho: pendentes, salvando, salvo ou erro.

## Fluxo de dados — Composições

1. **Criação**: diálogo no dashboard seleciona ordenadamente ≥ 2 cronogramas; RPC `create_composition` cria composição + vínculos atomicamente (com paleta inicial).
2. **Carga**: `getComposition` (com proprietário, vínculos e cronogramas embutidos) → papel (`is_composition_editor`) → tarefas e dependências de cada cronograma participante em paralelo.
3. **Montagem**: `buildCompositionDataset(sources, collapsedNodeIds)` gera o dataset somente leitura:
   - grupo virtual `group:<projectId>` (tarefa resumo) por cronograma visível com atividades;
   - atividades com ID `<projectId>:<taskId>` e `parent` interno ou o grupo;
   - dependências apenas do próprio cronograma, com IDs prefixados;
   - cores: o grupo virtual (cronograma) usa a cor do vínculo na composição; as atividades usam a cor da própria atividade e, sem cor, a cor do cronograma (CSS dinâmico);
   - **períodos:** as atividades e os agrupamentos mantêm os períodos reais do cronograma — nada é esticado até a borda da semana. A comparação acontece na mesma escala, e as colunas de semana do quadro são a grade de leitura;
   - **folha de caderno:** dois cliques no chip ou no nome da atividade (na coluna de atividades) abrem a folha de caderno da atividade de **origem** — é lá que as anotações moram. A composição só lê, então a anotação não pode ser escrita a partir dela; o agrupamento (o cronograma) não tem folha;
   - cronogramas ocultos ou sem atividades ficam fora da linha do tempo; o intervalo é calculado automaticamente pelo SVAR (`autoScale`).
   - o cronograma **aberto** (com as atividades dele na tela) não desenha o seu chip de resumo: a linha dele vira uma divisória — uma faixa e um fio na cor do cronograma — e o nome, na coluna de atividades, ganha essa mesma cor e a fonte de seção. O quadro recebe os cronogramas pela propriedade `groupIds`.
4. **Interação**: `CompositionGantt` usa o SVAR com `readonly`; apenas `open-task` é ouvido para preservar expandir/recolher entre re-renderizações; zoom via API.
5. **Configuração** (somente proprietário/editores da composição): reordenar, cor, ocultar/exibir, remover (bloqueado quando restam ≤ 2), adicionar cronogramas existentes, editar nome/descrição e compartilhar. Cada operação usa `withConfig` (estado “Salvando configuração...”, erro traduzido e recarga da composição para reverter estado otimista em caso de falha).
6. Para leitores, a ocultação é apenas local (não persiste).

## Modelo de segurança (resumo)

- **Papéis**: `owner` (`owner_id = auth.uid()`), `editor` (linha ativa em `project_editors`/`composition_editors`), `viewer` (demais autenticados).
- **RLS** em todas as tabelas; funções auxiliares `is_project_editor`/`is_composition_editor` são `SECURITY DEFINER` para evitar recursão de políticas.
- **Escrita de editores apenas via RPC** `grant_*_editor` / `revoke_*_editor` (SECURITY DEFINER) que validam proprietário, normalizam o e-mail, consultam `auth.users` internamente, rejeitam auto-concessão/duplicidade/inexistente e registram `revoked_at`/`revoked_by`.
- **`owner_id` imutável** por gatilho; exclusão do cronograma/composição apenas pelo proprietário.
- **Integridade**: FKs compostas garantem tarefas/dependências do mesmo cronograma; gatilhos impedem ciclos de hierarquia e de dependências; checks de datas/marcos/progresso/nome; `updated_at` por gatilho.
- **Privilégios mínimos**: `anon` sem grants e sem uso do schema; `PUBLIC` sem execução de funções; `authenticated` só o necessário; `service_role` apenas para administração fora do frontend.
- **Frontend** usa somente a chave pública `anon`; `service_role` nunca é embutida no bundle.

Detalhes completos de tabelas, funções, políticas e privilégios em [BANCO_DE_DADOS.md](BANCO_DE_DADOS.md).

## Tratamento de erros e resiliência

- `ErrorBoundary` global com mensagem amigável e recarga.
- Páginas tratam carregamento, “não encontrado”, falha de carregamento e ações inválidas com `Alert` em português.
- Serviços traduzem erros conhecidos (e-mail não cadastrado, auto-concessão, duplicidade, RLS, mínimo de cronogramas, projeto/composição inexistente etc.).
- Autosave mantém alterações em memória em caso de falha, com retry manual e automático ao voltar a conexão.
- Requisições de rede: falhas de conexão são identificadas no autosave; nas demais operações exibem mensagem genérica com orientação de tentar novamente.

## Desempenho

- **Code splitting por rota**: `SchedulePage` (quadro próprio) e `CompositionPage` (que carrega o SVAR e seu CSS) são `React.lazy`; o bundle inicial contém apenas login/dashboard e o núcleo React/Supabase/shadcn. O `AppShell` envolve o `Outlet` em `Suspense` com fallback local.
- CSS do SVAR (`all.css`, ~162 kB) só é baixado na tela de composição; o editor usa apenas o CSS do quadro (`.cg-board*`).
- Tema escuro em todo o sistema (`:root` e `.dark` com a mesma paleta azul-marinho do quadro); o `<html>` já nasce com a classe `dark`.
- Memoização do quadro (`useMemo` por `tasks`/`collapsedIds`) e do mapeamento para o SVAR; adaptadores atualizam `handlersRef` em efeito para registrar eventos uma única vez.
- Composição carrega dados dos cronogramas em paralelo; salvamento agrupado por debounce evita chamadas durante arrastar/redimensionar (eventos `inProgress` são ignorados).
- Nenhuma dependência de Realtime; alterações de origem aparecem na próxima abertura/recarga.

## Acessibilidade e responsividade

- Rótulos `aria-label`/`title` em botões icônicos, foco visível (ring) nos componentes shadcn, textos alternativos e `role="status"` em indicadores de salvamento/carregamento.
- Layout responsivo: grids do dashboard em 1/2/3 colunas; página de composição em duas colunas a partir de `xl` (painel vai para baixo em telas menores); cabeçalhos e toolbars com quebra de linha; diálogos com largura máxima e rolagem vertical (`max-h-[calc(100svh-2rem)] overflow-y-auto`).
- O quadro tem rolagem própria (a coluna de atividades fica fixa à esquerda enquanto a linha do tempo rola); a composição usa o modo compacto nativo do SVAR.
