# Arquitetura da Plataforma de Cronogramas Gantt

## Visão geral

A aplicação é uma **SPA** (React + TypeScript + Vite) publicada como site estático no **GitHub Pages** sob o subdiretório `/cronograma/`. Não há servidor próprio: todo o acesso a dados é feito diretamente do frontend para o **Supabase** (Auth + PostgREST), com autorização garantida no PostgreSQL por **Row Level Security (RLS)**.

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
| `src/features/dashboard/` | Dashboard unificado de cronogramas e composições. |
| `src/features/compositions/` | `CompositionPage` (visualização + painel de configuração), `CompositionCreateDialog`, `CompositionShareDialog`. |
| `src/features/gantt/board/` | Quadro do editor: `TimelineBoard` (coluna de atividades com número e coluna "Após" + linha do tempo em SVG, com a linha da tarefa, as barras e as linhas de dependência). |
| `src/features/schedules/` | `SchedulePage` (editor), `useAutosave` (fila de alterações com debounce), `TaskDialog` (criar/editar/visualizar), `DependencyField` (campo "Depende de"), `TaskDetailsModal` (detalhes e anotações da atividade), `ProjectFormDialog`, `ShareDialog`, `DeleteTasksDialog`. |
| `src/features/gantt/svar/` | SVAR restrito à composição: `CompositionGantt` + `compositionMapping.ts` + `mapping.ts` + `columns.ts`. |
| `src/domain/tasks.ts` | Subárvore, próxima posição, descendência, ordenação pais-primeiro, `applyMoveTask`, `applyIndentTask`, `applyReparentTask` (mover para outro pai), `applyMovePeriod`/`applyResizePeriod` (mover e redimensionar no tempo), `listParentCandidates`, `planTaskDeletion` (excluir em cascata ou promover subtarefas). |
| `src/domain/timeline.ts` | Regras puras da linha do tempo: linhas (tarefa e subtarefas), escala em meses com quatro semanas, conversões data↔posição, tom claro da cor, número exibido (só as atividades reais: os agrupamentos são pulados), linha que representa cada atividade (grupo recolhido) e traçado das linhas de dependência. |
| `src/domain/colors.ts` | Paleta de cores das atividades, cor neutra, `withAlpha` e o CSS das barras da composição. |
| `src/domain/dependencies.ts` | Duplicidade e detecção de ciclos em dependências, cadeia (predecessoras e sucessoras diretas e indiretas), candidatas do campo "Depende de" e conflito de datas. |
| `src/domain/responsible.ts` | Normalização do responsável (`NULL` quando vazio), compatível com a restrição do banco. |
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

O uso de **HashRouter** garante funcionamento no GitHub Pages sem regras de reescrita (recarregar em qualquer rota continua funcionando). O `base` do Vite é `/cronograma/` (configurável por `VITE_BASE_PATH`).

## Autenticação e sessão

- `@supabase/supabase-js` com `persistSession`, `autoRefreshToken`, `detectSessionInUrl` e `flowType: 'pkce'`.
- `AuthProvider` centraliza `session`, `user`, `profile`, `isLoading`, `isRecovery` e ações (`signIn`, `signOut`, `requestPasswordReset`, `updatePassword`).
- O perfil é carregado de `gantt.profiles` sempre que o usuário autenticado muda (com guarda para não exibir perfil de outro usuário após troca de sessão).
- **Recuperação de senha**: `resetPasswordForEmail` com `redirectTo = origin + base + '#/reset-password'`. O Supabase acrescenta `?code=...` antes do fragmento (`https://sgs-live.github.io/cronograma/?code=...` + `#/reset-password`); o `auth-js` lê os parâmetros da query, troca o código pela sessão (PKCE) usando o `code_verifier` salvo no armazenamento local. A página `ResetPasswordPage` exibe o formulário quando há sessão de recuperação, atualiza a senha (`updateUser`), encerra a sessão e orienta novo login; sem sessão, mostra “Link inválido ou expirado” com orientação de solicitar novo link no mesmo navegador.
- Erros comuns do Auth são traduzidos em `auth-errors.ts`.
- A conta já existente no projeto compartilhado tem `disable_signup = true`; não há tela de cadastro.

## Fluxo de dados — Editor do Cronograma

1. **Carga**: `getProject` → `fetchProjectRole` (proprietário ou RPC `is_project_editor`) → `listTasks` + `listDependencies` + `listGroups` em paralelo.
2. **Linha do tempo**: o quadro tem **uma única visualização**, no formato do desenho de referência, montada em `src/domain/timeline.ts`:

   | Elemento | Desenho |
   |---|---|
   | Coluna de atividades | à esquerda, com o cabeçalho fixo “Tarefas/Subtarefas” (o mesmo em todos os cronogramas, centralizado); cada tarefa em negrito e as subtarefas recuadas e em tom apagado |
   | Escala | meses que dividem a largura disponível, com quatro semanas cada (W1..W4) |
   | Linha da atividade | uma linha horizontal que atravessa a faixa inteira em **todas** as linhas (tarefa e subtarefa); a barra da tarefa em cima, com o **responsável** escrito sobre o início da barra, encostado nela (a distância não muda com a altura da linha) |
   | Subtarefas | linhas abaixo da tarefa, com a barra no tom claro da cor da tarefa; a tarefa ocupa duas unidades de altura e a subtarefa uma |
   | Dependências | elos em cotovelo ligando o fim de uma barra ao início da outra |

   - As linhas são produzidas por `buildTimelineRows`; a escala por `buildTimelineScale`; as dependências visíveis por `buildVisibleLinks`.
   - **Dimensionamento dinâmico:** o quadro mede a área disponível (`ResizeObserver`) e ocupa a tela inteira. A **largura medida vem do quadro** (`.cg-board-inner`, que ocupa a largura do quadro e não a do conteúdo) e não da linha do tempo: medir o elemento que rola faria a barra vertical mudar a largura medida, que mudaria o conteúdo, que mudaria a barra — a “sanfona”. A barra vertical do gráfico fica sempre reservada (`scrollbar-gutter: stable`), o que torna a largura estável. Na horizontal cabem até `MAX_VISIBLE_MONTHS` (8) meses; menos meses dividem a largura equitativamente e mais meses ativam a rolagem horizontal. Na vertical cabem até `MAX_VISIBLE_UNITS` (25) linhas — a tarefa conta como duas unidades e a subtarefa como uma; menos linhas crescem até preencher a altura e mais linhas ativam a rolagem vertical (`fitTimelineRows`).
   - **Respiro nas bordas:** a linha do tempo reserva `TIMELINE_RIGHT_PADDING` (24 px) à direita, para que a barra que termina na última coluna e o ponto de dependência não fiquem cortados; o SVG desenha fora dos seus limites à esquerda (`overflow: visible`), onde ficam os punhos de redimensionamento.
   - **Rolagem em duas colunas:** o quadro não rola — nem na horizontal, nem na vertical. A **linha do tempo** tem o seu próprio contêiner (`.cg-board-timeline`, `overflow: auto`): a barra horizontal aparece **só embaixo do gráfico** e a vertical à direita dele, e a coluna de atividades fica parada. A **coluna de atividades** tem a sua barra vertical no **lado esquerdo** (a direção invertida do contêiner, com as linhas em direção normal, é o que a traz para lá) e o mesmo desenho de barra do resto do sistema. As duas rolagens são **independentes**: rolar a coluna não move o gráfico. Ao clicar numa atividade da coluna, o gráfico é alinhado com ela (`alignChartToColumn`: as duas colunas usam a mesma disposição de linhas, então igualar as posições de rolagem põe a atividade escolhida na mesma altura dos dois lados). O caminho inverso também vale: clicar num chip do gráfico alinha a coluna com ele (`alignColumnToChart`).
   - O período exibido na linha é o efetivo (`computeEffectiveRanges`): o prazo próprio da atividade unido ao dos descendentes.
   - **Hierarquia de dois níveis:** atividade → subtarefa. Uma subtarefa não pode receber outra subtarefa (nem pela interface, nem no banco: `prevent_nested_subtasks` no schema `gantt`); assim o resumo do quadro e o período efetivo nunca divergem do que o editor e o modal mostram.
   - O progresso exibido também é o efetivo (`computeEffectiveProgress`): uma atividade com subtarefas é um resumo e mostra a média do progresso delas, de modo que o chip da tarefa acompanhe a conclusão das subtarefas.
   - A cor pertence à tarefa: cada atividade tem a sua cor e a subtarefa usa o **tom claro** da tarefa.
3. **Desenho**: `TimelineBoard` desenha a coluna de atividades e a linha do tempo em SVG, com cabeçalho de meses e semanas, grade vertical, linha da tarefa, barras e elos.
4. **Interações** (eventos de ponteiro no SVG):
   - arrastar a barra move a atividade (`applyMovePeriod`: a subárvore inteira desliza, preservando os intervalos internos); o **desenho** do chip e a sua **área de clique** são separados: a área (`.cg-bar-hit`, transparente) tem no mínimo 18 px de largura, centrada no chip — sem ela, uma tarefa de um dia (um chip de ~10 px) era quase impossível de acertar. Nos chips curtos, os punhos de redimensionamento encolhem (no máximo um terço da barra), para não cobri-la;
   - arrastar as bordas redimensiona a subtarefa (`applyResizePeriod`); a barra da tarefa é o resumo do conjunto e não tem punho de redimensionamento;
   - arrastar o círculo branco sobre a barra até outra barra cria uma dependência FS (duplicidade e ciclo são recusados); o alvo aceita o dropped perto da barra, para que atividades de poucos dias também possam ser ligadas; **o círculo só existe com o botão “Dependências” ativo** (ver abaixo);
   - clicar no chip (sem arrasto) **alinha a coluna de atividades com o chip** e seleciona a atividade, sem abrir nada;
   - **dois cliques seguidos no chip abrem a folha de caderno** (`onOpenDetails`); o editor não é mais aberto por duplo clique — ele fica no botão “Editar” da linha de botões;
   - clicar seleciona; a seta ao lado do nome recolhe as subtarefas;
   - **grade ligável:** “Grade” é o **nome de um conjunto de botões** da barra de ferramentas, ao lado do controle de tela cheia e separado dele por uma divisória. São quatro botões, **só de ícones**: **linhas horizontais** (a linha que atravessa a faixa de cada atividade), **linhas verticais** (os separadores de mês), **semanas** (as divisórias dentro do mês) e **linha do dia atual** (a marca tracejada da data de hoje, que é independente das outras três). O estado aparece no próprio botão: **ligado** = botão preenchido na cor de destaque do aplicativo (`bg-primary`) com o ícone escuro; **desligado** = botão liso, só com o contorno e o ícone apagado (`text-muted-foreground`). O botão desabilitado (sem as verticais) fica com o conjunto apagado. Sem essa diferença de fundo, os botões ligados e desligados ficavam com a mesma aparência — no tema escuro o fundo secundário é quase igual ao do cartão — e o conjunto inteiro parecia desligado mesmo com tudo ligado. As semanas dependem das verticais: **sem as verticais o botão das semanas fica desabilitado**, e **desligar as verticais desliga as semanas junto**. Por padrão vêm **desligadas as horizontais**, **ligadas as verticais** e **desligadas as semanas**; a **linha do dia atual** também vem **desligada** e é controlada pelo seu próprio botão. Permanece sempre o cabeçalho de meses/semanas e a linha branca da atividade selecionada.
   - **cabeçalho da coluna:** a caixa “Tarefas/Subtarefas” tem 288 px de largura e fundo próprio (`--cg-surface-raised`, `#1e4a7d`), um tom acima da coluna, para se destacar das linhas de atividades; o título fica à **esquerda**, em **Figtree** (fonte diferente da das atividades, que usam a do sistema), e à direita ficam os botões de expandir/fechar todas.
   - **subtarefas fechadas por padrão:** ao entrar no cronograma, todas vêm fechadas; o estado é derivado (`collapseChoice`): enquanto o usuário não mexe, vale o padrão (todas fechadas), e a escolha dele passa a valer só para o cronograma em edição (trocar de cronograma recomeça). O cabeçalho da coluna tem dois botões — **expandir todas** e **fechar todas** — com tooltip, que ficam desabilitados quando não há o que expandir ou fechar (o botão é nativo, com o atributo `disabled`, para que a cor apagada e o cursor de “não permitido” apareçam igual nos dois casos);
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

- **Uma linha só:** o editor de cronograma não tem cabeçalho próprio — o que era a segunda linha do editor subiu para o cabeçalho do aplicativo.
- **Slots do cabeçalho:** `HeaderSlotsProvider` (`src/components/layout/header-slots.tsx`) guarda três posições — `beforeBrand` (antes do ícone do aplicativo), `afterTitle` (depois do nome do aplicativo) e `beforeUser` (antes do menu do usuário). A tela do editor preenche os três com um efeito; as demais telas não preenchem nenhum.
- **O que fica onde:** a seta de voltar (antes do ícone), o nome do cronograma em edição (depois de “Cronograma”, com divisor e em tipografia menor e apagada, por ser o nome do que está em edição) e os dados do cronograma — proprietário, atualização e situação do salvamento — com as ações (Descrição, Editar dados, Compartilhar), perto do usuário logado.
- **O que saiu do editor:** o texto “Cronogramas” do link de voltar, o chip do papel (Proprietário/Editor/Somente leitura) e a linha inteira do editor.

### Modal de detalhes da atividade (`TaskDetailsModal`)

- **Abertura:** dois cliques seguidos no chip de qualquer tarefa ou subtarefa no quadro (`onOpenDetails`); um clique simples apenas alinha a coluna com o chip e seleciona a atividade.
- **Conteúdo herdado do registro da atividade:** nome, início, fim, responsável, descrição e o **status da execução**, derivado do progresso efetivo (`executionStatus`): 0% → *Não iniciada*, 1–99% → *Em andamento*, 100% → *Concluída*.
- **Anotações:** registros próprios da atividade (`gantt.annotations`), com autor (usuário logado), data e texto. O modal carrega a lista ao abrir (a busca é do próprio modal, com estado de carregamento); a lista vem da mais recente para a mais antiga; salvar, editar ou excluir recarrega a lista sem fechar o modal (soft refresh). A lista exibe cerca de três anotações e o restante rola dentro do componente, sem fazer o modal crescer além da tela. O menu de três pontinhos (só do autor) permite reabrir a edição ou excluir a anotação.
- **Visual:** página de caderno — fundo marfim com a textura `public/assets/notebook/textura-papel.svg`, encadernação lateral com a espiral de arame `espiral-unidade.svg` repetida verticalmente (o arame entra pelo furo perfurado da folha, e a espinha fica por cima da folha), decoração da caneta-tinteiro com a haste dentro do frasco (`caneta-tinteiro.svg`) na coluna à esquerda do conteúdo, ícones sólidos próprios e a mesma tipografia do sistema. O Gantt ao fundo escurece e desfoca (`backdrop-filter`) enquanto o modal está aberto.

### Editor de atividade em formato de prancheta (`TaskDialog`)

- **Abertura:** botão “Editar”, “Nova atividade” e “Subtarefa”. Serve também para a visualização em modo somente leitura (botão “Detalhes”). O duplo clique no chip **não** abre mais o editor: dois cliques seguidos abrem a folha de caderno.
- **Desenho:** uma **prancheta de planejamento** sobre fundo azul-escuro — prancheta `#31517c` (cantos 22 px, largura máxima 1040 px) com prendedor metálico no topo (`public/assets/prancheta/prendedor.svg`), folha de papel `#f8f5ed` (cantos 6 px, margens de 18 px e 40 px no topo) e tipografia **Figtree**. A folha é a cor plana: nenhum arquivo de imagem entra no fundo do formulário.
- **Cabeçalho:** círculo roxo `#6d28d9` com o lápis do kit, título (“Editar atividade”, “Nova atividade”, “Nova subtarefa” ou “Detalhes da atividade”), botão de fechar e linha divisória.
- **Corpo em duas colunas** (40 px de distância): à esquerda, Nome (20 px negrito), Responsável, Atividade pai (com a ajuda “Atividades agrupadas viram um resumo, com as subtarefas logo abaixo.”), Subir/Descer e a Descrição pautada (linhas a cada 34 px, ocupando a altura restante); à direita, Período (Início e Término lado a lado, desabilitados quando há subtarefas, com a explicação “Preservado e expandido para abranger as subtarefas.”), Progresso (controle deslizante e campo numérico sincronizados, de 0 a 100) e Cor da atividade (círculos de 44 px, sete por linha, com anel escuro na selecionada).
- **Rodapé:** linha divisória e as ações “Cancelar” e “Salvar alterações” à direita (em somente leitura, só “Fechar”).
- **Marco não é editável:** o campo “Marco (evento ou entrega pontual, sem duração)” saiu do formulário. O valor já gravado é preservado ao salvar e as atividades novas nascem sem marco.
- **Acessibilidade:** as primitivas de diálogo do Base UI (`Dialog.Root`, `Portal`, `Backdrop`, `Popup`, `Title`, `Close`) dão foco preso, Esc para fechar e papel de diálogo; o foco inicial vai para o campo Nome. Todos os controles têm foco visível, os botões de ícone e de cor têm rótulo acessível (“Fechar”, “Cor azul”…) e, abaixo de 800 px, o corpo vira uma coluna com rolagem dentro da folha.
- **Dados:** `TaskDraft`, as validações (nome obrigatório e limitado a 300 caracteres, datas válidas e em ordem, progresso inteiro de 0 a 100, responsável vazio vira `NULL`) e o salvamento continuam exatamente como antes — o redesenho é só de layout e visual.

### Salvamento automático (`useScheduleAutosave`)

- Fila em memória: `taskUpserts` (Map id→tarefa, mantendo só o último estado), `taskDeletes`, `dependencyUpserts`, `dependencyDeletes`.
- **Debounce de 800 ms** após a última alteração; ao disparar, tira um snapshot da fila e grava em ordem: excluir tarefas → upsert de tarefas (pais antes dos filhos via `sortTasksParentsFirst` → respeita a FK composta) → excluir dependências → upsert de dependências.
- **Duas fases independentes:** atividades e dependências são gravadas em fases separadas. Uma atividade inválida não impede a gravação dos elos de dependência — o erro é reportado, mas o que é válido é persistido.
- **Responsável vazio vira `NULL`:** o banco aceita `NULL` ou um texto de 1 a 200 caracteres (`tasks_responsible_name_check`); string vazia violaria a restrição e derrubaria todo o ciclo de salvamento (`normalizeResponsibleName`, em `src/domain/responsible.ts`).
- Alterações novas durante um salvamento ficam em nova fila e disparam outro ciclo.
- Em erro: snapshot é devolvido à fila (operações idempotentes), status vira `error` com mensagem traduzida e botão “Tentar novamente”.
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
   - cronogramas ocultos ou sem atividades ficam fora da linha do tempo; o intervalo é calculado automaticamente pelo SVAR (`autoScale`).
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
