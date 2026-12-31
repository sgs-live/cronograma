# Gantty — Plataforma de Cronogramas Gantt

SPA para criação, edição, visualização, compartilhamento e composição de cronogramas no formato Gantt.

- **Produção:** https://sgs-live.github.io/gantty/
- **Repositório:** https://github.com/sgs-live/gantty
- **Backend:** Supabase — projeto `rdkvvigjmowtvhxqlrnp` (schema dedicado `gantt`)
- **Status:** Fase 9 (modal de detalhes com anotações + refinamento visual do caderno) implementada

> Documentação detalhada em `docs/`:
> [Arquitetura](docs/ARQUITETURA.md) · [Banco de dados](docs/BANCO_DE_DADOS.md) · [Operação e publicação](docs/OPERACAO_E_PUBLICACAO.md) · [Histórico das fases](docs/HISTORICO_FASES.md)

## Funcionalidades

- **Autenticação (Supabase Auth)**: login por e-mail e senha apenas para usuários já cadastrados (sem cadastro público), sessão persistente, logout e recuperação/redefinição de senha por e-mail.
- **Perfis**: tabela `gantt.profiles` vinculada 1:1 a `auth.users`, com backfill dos usuários existentes e gatilho para novos usuários; nome de exibição no shell e no dashboard.
- **Dashboard**: cronogramas e composições organizados em três vistas no rail — Cronogramas, Composições e Compartilhados comigo (esta última traz só o que outro usuário autorizou a editar); o papel de cada item (Dono, Editor, Visualização) aparece como selo no card; junto vêm o proprietário, a data de atualização e o progresso, com criar, abrir, duplicar, compartilhar e excluir.
- **Editor/visualizador Gantt (quadro próprio em SVG)**: atividades, subtarefas hierárquicas (dois níveis: a subtarefa não recebe subtarefa), marcos, datas, progresso, cores por atividade, setor e responsável em etiquetas (nome novo cadastrado no próprio campo), etiquetas de setor discretas e centralizadas sobre a barra da tarefa, filtros de setor e responsável com cascata entre eles, dependências término-início (FS) com bloqueio de ciclos, arrastar/redimensionar, expandir/recolher, destaque do dia atual, modo somente leitura e salvamento automático com retry/offline.
- **Pontos de dependência sob demanda**: as bolinhas sobre as atividades (o círculo que origina o elo e o ponto que o desfaz) não aparecem por padrão; o botão **Dependências**, na linha de botões do quadro, exibe esses pontos quando se quer criar ou remover uma dependência. Os elos já existentes continuam sempre visíveis.
- **Dimensionamento dinâmico do quadro**: a área do gráfico ocupa todo o espaço do viewport — até 8 meses cabem na largura (acima disso, rolagem horizontal) e até 25 linhas na altura (a tarefa conta como duas unidades e a subtarefa como uma; acima disso, rolagem vertical); com menos conteúdo, meses e linhas se distribuem equitativamente sem sobra.
- **Navegação por níveis no quadro**: o mês e a semana do cabeçalho são clicáveis. Clicar no mês leva aquele mês ao canvas inteiro, com as suas 4 semanas; clicar numa semana (W1..W4) abre os sete dias da semana de calendário, de domingo a sábado. Em cada nível aparecem só as atividades que atravessam a janela — as que começam antes ou terminam depois continuam visíveis, clicáveis e arrastáveis, cortadas na borda. A troca é animada (450 ms, com o movimento do texto preservado) e o **Esc** volta um nível. Ao entrar no mês (ou na semana), as divisórias das semanas se ligam sozinhas — o botão fica pressionado, e quem quiser desligá-las, desliga; ao voltar para a linha do tempo, elas se desligam de novo.
- **Subtarefas fechadas por padrão**: ao abrir um cronograma, todas as subtarefas vêm fechadas; o usuário abre as que quiser pela seta da linha ou pelos botões de expandir/fechar todas no cabeçalho da coluna de atividades.
- **Cabeçalho único**: o editor de cronograma não tem linha própria — a seta de voltar, o nome do cronograma em edição, os dados (proprietário, atualização, situação do salvamento) e as ações (Descrição, Editar dados, Compartilhar) convivem no cabeçalho do aplicativo, perto do usuário logado.
- **Editor de atividade em prancheta**: criar, editar e consultar atividade numa prancheta de planejamento (fundo azul-escuro, prancheta azul, folha de papel creme, prendedor metálico e tipografia Figtree), com o corpo em duas colunas, progresso por controle deslizante e cor em círculos. Mesmo papel e mesmo azul do modal de caderno.
- **Modal de detalhes da atividade**: dois cliques seguidos no chip abrem uma página de caderno (papel texturizado, encadernação metálica e ilustração de pena e tinteiro) com nome, início, fim, responsável, descrição e o status da execução derivado do progresso, além das **anotações** da atividade (autor, data, texto e menu de três pontinhos para editar ou excluir — só o autor pode).
- **Quadro próprio em SVG, no formato do desenho de referência**: coluna de atividades à esquerda (tarefa em negrito, subtarefas recuadas e apagadas) e linha do tempo à direita, com meses e as semanas W1..W4, a linha horizontal da tarefa atravessando a faixa, o **responsável** escrito sobre a barra da tarefa, as subtarefas abaixo no tom claro da cor da tarefa e os elos de dependência entre elas.
- **Compartilhamento de cronogramas**: o proprietário autoriza edição por e-mail (validado no Supabase Auth) e revoga quando quiser; RPCs `grant/revoke/list_project_editor`. Se a revogação acontecer com o cronograma aberto no editor, o editor volta sozinho ao modo somente leitura: a tela confere o papel, descarta o que ficou pendente (nunca gravado) e avisa que a autorização foi revogada.
- **Duplicação de cronograma**: cópia atômica de tarefas, hierarquia e dependências para um novo cronograma do usuário que duplicou (sem herdar editores).
- **Composições**: visualização combinada somente leitura de dois ou mais cronogramas na mesma linha do tempo, com um bloco por cronograma de origem, cores de identificação, ordem, visibilidade (persistida para editores; temporária para leitores), adicionar/remover cronogramas (mínimo 2), compartilhamento próprio e edição sem afetar os cronogramas de origem. O cronograma **aberto** não desenha o seu chip (quem fala são as atividades dele): a linha dele vira uma divisória na cor do cronograma e o nome, na coluna de atividades, ganha essa mesma cor e a fonte de seção.
- **Tema escuro**: todo o sistema em azul-marinho, no tom do desenho de referência.
- **Qualidade**: RLS em todas as tabelas, funções `SECURITY DEFINER` com `search_path` fixo, testes SQL de segurança (104 casos), testes de domínio (`npm test`), Error Boundary global, code splitting das telas e diálogos responsivos.

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 19, TypeScript, Vite 8 |
| Estilo/UI | Tailwind CSS v4, shadcn/ui (Base UI), Lucide React |
| Roteamento | React Router 7 (HashRouter — compatível com GitHub Pages) |
| Gantt | Quadro próprio em SVG (`src/features/gantt/board/`); @svar-ui/react-gantt 2.8.5 (núcleo MIT) apenas na composição (`src/features/gantt/svar/`) |
| Backend | Supabase (PostgreSQL, Auth, PostgREST, RLS) |
| Deploy | GitHub Actions → GitHub Pages |

## Desenvolvimento local

Requisitos: Node.js 22+ e npm.

```bash
npm install
cp .env.example .env.local   # preencha as variáveis locais
npm run dev                  # http://localhost:5173/gantty/
```

### Scripts

| Script | Descrição |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Verificação de tipos (`tsc -b`) + build de produção em `dist/` |
| `npm run preview` | Pré-visualização do build |
| `npm run lint` | ESLint |
| `npm test` | Testes de domínio (datas, hierarquia, ciclos, linha do tempo, progresso, status, composição) via `tsx` |
| `npm run check` | Executa lint + build + testes de domínio |

### Variáveis de ambiente

| Variável | Descrição |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase (`https://rdkvvigjmowtvhxqlrnp.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Chave pública (`anon`/publishable). **Nunca use `service_role` no frontend.** |
| `VITE_BASE_PATH` | Caminho base de publicação (padrão `/gantty/`) |

Localmente use `.env.local` (não versionado). No GitHub Actions, as duas primeiras vêm de *Repository variables* (`vars.VITE_SUPABASE_URL` e `vars.VITE_SUPABASE_ANON_KEY`). Observação: neste projeto a chave no formato legado `anon` foi a que o gateway do projeto aceitou; a chave `sb_publishable_...` retornada pelo CLI foi rejeitada (401) e não é usada.

## Testes e verificação

| Suíte | Arquivo | Resultado |
|---|---|---|
| RLS, RPCs de editores, integridade | `supabase/tests/phase2_rls_test.sql` | 64/64 |
| Duplicação de cronograma | `supabase/tests/phase4_duplicate_project_test.sql` | 17/17 |
| Criação/edição de composições | `supabase/tests/phase5_composition_test.sql` | 23/23 |
| Domínio (datas, mapeamento Gantt/composição, movimentação, ciclos, linha do tempo, progresso e status) | `scripts/check-domain.ts` (`npm test`) | 61/61 grupos |
| Compartilhamento de ponta a ponta (concessão, revogação, papéis, RLS de escrita, duplicação, composições, anotações) | `.test-harness/run.mjs` | 76/76 |

Os testes SQL são executados em transações revertidas (`BEGIN ... ROLLBACK`) com usuários reais existentes, sem persistir dados de teste; o runner (`.test-harness/run-sql-tests.ps1`) usa o token do CLI guardado no Gerenciador de Credenciais do Windows e a API de gerenciamento. A suíte de compartilhamento (`.test-harness/run.mjs`) fala com a API real usando a sessão de cada usuário — a RLS age como em produção. Detalhes de execução em [docs/BANCO_DE_DADOS.md](docs/BANCO_DE_DADOS.md) e [docs/OPERACAO_E_PUBLICACAO.md](docs/OPERACAO_E_PUBLICACAO.md).

## Estrutura do projeto

```
├─ .github/workflows/deploy.yml     CI/CD: build + deploy no GitHub Pages
├─ docs/                            documentação completa da construção
├─ public/assets/notebook/           kit visual do modal: argola metálica, pena e tinteiro, textura de papel
├─ scripts/check-domain.ts          testes de domínio (npm test)
├─ src/
│  ├─ components/
│  │  ├─ brand/                     identidade visual
│  │  ├─ layout/                    AppShell (com Suspense) e FullScreenLoader
│  │  ├─ ui/                        componentes shadcn/ui
│  │  └─ ErrorBoundary.tsx          captura de erros de renderização
│  ├─ domain/                       regras puras: dependências e tarefas (mover/indentar/ciclos), linha do tempo, cores, etiquetas (setor/responsável), filtros e status
│  ├─ features/
│  │  ├─ auth/                      AuthProvider, guards, login/recuperação/redefinição
│  │  ├─ dashboard/                 dashboard de cronogramas e composições
│  │  ├─ gantt/svar/                adaptadores isolados do SVAR + mapeamentos
│  │  ├─ schedules/                 editor/visualizador, autosave, diálogos e modal de detalhes
│  │  └─ compositions/              página e diálogos de composição
│  ├─ lib/                          env.ts, supabase.ts (cliente único, schema gantt), dates.ts, utils.ts
│  ├─ router/                       HashRouter com rotas lazy
│  ├─ services/                     acesso a dados: profiles, projects, tasks, dependencies, annotations, editors, compositions
│  ├─ types/                        domain.ts e database.types.ts (gerado pelo Supabase CLI)
│  ├─ index.css                     Tailwind + shadcn/ui + estilos do Gantt (destaque do dia atual)
│  └─ App.tsx / main.tsx
├─ supabase/
│  ├─ migrations/                   migrações SQL versionadas (12 arquivos)
│  └─ tests/                        suítes SQL de segurança/integridade
├─ .env.example
└─ README.md
```

## Limitações conhecidas e pontos de atenção

- **Sem cadastro público** (`disable_signup = true` no projeto compartilhado); apenas usuários existentes no Supabase Auth acessam.
- **Dependências**: a interface cria apenas relações término-início (FS); o banco e o mapeamento já aceitam SS, FF e SF para evolução futura. Não há dependências entre cronogramas diferentes em composições.
- **SVAR**: recursos da edição PRO (auto-agendamento, caminho crítico, restrições, baselines, recursos, undo/redo, marcadores verticais nativos, exportação) não são usados. O destaque do dia atual é feito via `highlightTime` + CSS.
- **Recuperação de senha**: fluxo PKCE implementado e URLs configuradas; a entrega real de e-mails depende do SMTP do projeto Supabase e o link deve ser aberto no mesmo navegador em que foi solicitado (o `code_verifier` fica no armazenamento local).
- **Sem testes E2E automatizados em navegador** com credenciais reais; a validação interativa (login, arrastar barras, vínculos, autosave, composição) deve ser feita manualmente em produção.
- **Avisos não bloqueantes**: GitHub Actions sinaliza que algumas actions ainda usam Node 20 (executadas em Node 24); no ambiente local com Node 22.15 há avisos `EBADENGINE` de dependências transitivas de desenvolvimento do ESLint (`hookified`/`hashery` exigem Node ≥ 22.18) — build, lint e testes passam.
- Duplicação cobre cronogramas (não composições). Exclusão de cronograma remove em cascata tarefas, dependências e autorizações.
- Os arquivos `supabase/migrations` são a fonte de verdade do banco. Como o projeto Supabase é compartilhado (o histórico remoto tem centenas de versões de outros sistemas), `supabase db push` só roda se o diretório local espelhar esse histórico: na prática usa-se uma área temporária com um arquivo vazio por versão remota mais a migração nova, e executa-se `supabase db push --workdir <temporário>` (o dry-run confirma que só a migração nova é aplicada). Detalhes em [docs/OPERACAO_E_PUBLICACAO.md](docs/OPERACAO_E_PUBLICACAO.md).

## Referências

- [SVAR React Gantt — produto](https://svar.dev/react/gantt/) e [licenças](https://svar.dev/react/gantt/pricing/)
- [Documentação SVAR React Gantt](https://docs.svar.dev/react/gantt/getting-started/quickstart/)
- [shadcn/ui](https://ui.shadcn.com/) · [Tailwind CSS v4](https://tailwindcss.com/docs) · [Vite](https://vite.dev/) · [Supabase](https://supabase.com/docs)
