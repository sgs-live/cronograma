# Proposta — tela inicial no padrão browserMate

Data: 30/12/2026.
Referência: `https://app.browsermate.io/processes` (browserMate — "Meus Agentes de Processo"),
medida ao vivo no Chrome em 30/12/2026, viewport 1920 x 911.
Mock de validação: `docs/mock-tela-inicial-browsermate.html` (abre pelo servidor de
desenvolvimento em `/cronograma/docs/mock-tela-inicial-browsermate.html`).
Antecedente: o projeto `E:\Projetos\elfio` já aplicou o mesmo modelo ao Elfio Studio
(`docs/ux/estudo-tela-inicial-browsermate.md`), com as medidas conferidas abaixo.

---

## 1. Diagnóstico da tela atual

A home atual (`src/features/dashboard/DashboardPage.tsx`) tem problema de **volume de texto**,
não de layout. A contagem do fonte:

| Bloco | Quantidade | Texto |
|---|---:|---|
| Títulos de seção | 8 | 1 `h1` + 4 `h2` + 3 `h3` |
| Parágrafos descritivos | 8 | 1 de 32 palavras + 7 de 10 a 30 palavras |
| Frases de estado vazio | 7 | "Você ainda não criou nenhum cronograma.", "Nenhum cronograma foi compartilhado com você para edição.", ... |
| Estado vazio global | 3 | título + parágrafo de 28 palavras + botão |
| Placeholder da busca | 1 | "Buscar por nome, descrição ou proprietário" |
| Linhas por card | 2 | "Proprietário: dpestilli", "Atualizado em 24/12/2026" |

O problema estrutural: **6 seções quase idênticas** ("Meus cronogramas", "Compartilhados comigo",
"Demais cronogramas disponíveis" e as três equivalentes de composição). Cada uma repete o par
título + descrição, cada uma tem seu próprio estado vazio, e a distinção entre elas é feita por
texto — quando na verdade é um atributo (o papel do usuário) que cabe em um selo.

Segundo problema: a hierarquia não é navegável. O BrowserMate resolve isso com um **rail de ícones**
que troca a seção; a home atual força a rolagem por tudo.

Terceiro problema: as ações estão espalhadas em botões de ícone sem rótulo (compartilhar,
duplicar, excluir), o que exige decodificar o pictograma a cada card.

## 2. A referência, em números

Medidas tiradas da página real (confirmadas com `getComputedStyle` e com o estudo do elfio):

| Elemento | browserMate | Nota |
|---|---|---|
| Fundo | `#10141D` + 3 radiais + grade 40 px a 3% | `background-attachment: fixed` |
| Navbar | 51 px, `rgba(5,8,14,.98)`, borda `rgba(47,137,252,.12)` | sombra `0 1px 32px rgba(0,0,0,.7)` |
| Marca | bloco 40 x 40, raio 11, anel cônico animado azul -> roxo -> ciano | nome em gradiente `#fff -> #93C5FD -> #C4B5FD` |
| CTA | 174 x 37, raio 22, gradiente `#2F89FC -> #7C3AED 60% -> #06B6D4` | |
| Rail | 80 px, `#070B14`, borda `rgba(255,255,255,.05)` | item 63 x 38, raio 10; ativo `rgba(47,137,252,.1)` |
| Título | Inter 24 / 800, `letter-spacing:-.8px`, gradiente | |
| Pílulas | 32 px, raio 20, borda **tracejada** 1 px, 12 / 700, maiúsculas | roxa `#A78BFA` e azul `#6A8FAE` |
| Card | `#111C2E`, borda `rgba(255,255,255,.08)`, raio 16 | acento de 2 px no topo no hover |
| Abas | 44 px, fundo `#0C1628`, ativa `#6DB3F8` + sublinhado 2 px | 3 abas de 33% |
| Metadados | `rgba(0,0,0,.28)`, raio 10, 11,5 px | rótulo em negrito `#7090B0`, ícone 10,5 px a 45% |
| Ações | 33 px, raio 8, 12 / 600 | primária gradiente `#1358B8 -> #3090FF`; destrutiva `rgba(220,38,38,.12)` |
| Grade | 3 colunas, gutter 15 px | card de ~578 px em 1920 |

O BrowserMate não tem **nenhuma frase** na tela: tudo é ícone + rótulo curto + valor.

## 3. Mapa de tradução

| browserMate | Cronograma | Observação |
|---|---|---|
| Navbar + anel + wordmark | Marca `BrandMark` no anel cônico animado, nome "Cronograma" em gradiente | o `BrandMark` atual (quadrado azul) passa a ficar dentro do anel |
| Botão redondo "?" | **(removido)** | ver seção 7 |
| CTA "Criar Novo Agente" | **(removido)** | a criação de cronograma mora no rail |
| Rail 80 px | Cronogramas / Composições / Compartilhados / (separador) / Novo cronograma / Nova composição | o avatar do rodapé foi para a navbar |
| Título "Meus Agentes de Processo" | "Meus Cronogramas" (muda por vista) | |
| Busca do cabeçalho | **(removida)** | ver seção 7 |
| Pílula roxa tracejada "IMPORTAR" | **(removida)** | a nova composição é um botão do rail |
| Pílula azul tracejada "NOVA PASTA" | **(removida)** | ver seção 7 |
| Pílula de status | **(removida)** | a contagem não acrescenta nada à grade |
| Avatar no rodapé do rail | Avatar na navbar, à direita | com o nome, o e-mail e a saída |
| Card "Profile / Action Flow / Release Timeline" | **Perfil / Atividades / Linha do tempo** | |
| Bloco de 5 metadados | ID / Criado / Responsável / Atividades / Permissão | |
| RUN / EDIT / DEL | **ABRIR / COMPARTILHAR / DUPLICAR / EXCLUIR** | como no elfio (ABRIR / PASTA / COPIAR / REMOVER) |
| Faixa de 4 ícones no rodapé | (não existe) | as ações viraram botões com rótulo |

### Decisões que fecham a redução de texto

1. **As 6 seções viram 3 vistas de rail.** "Meus / Compartilhados / Demais disponíveis" saem:
   todos os cronogramas ficam na vista "Cronogramas" (os meus primeiro), e o **selo de permissão**
   no bloco de metadados diz o papel — Dono, Editor, Visualização. "Demais disponíveis" é apenas
   um cronograma cujo selo diz "Visualização".
2. **Composições deixam de ser uma seção.** Viram outro tipo de card (ícone de camadas, aba
   "Cronogramas" no lugar de "Atividades") na mesma grade, acessadas pelo rail.
3. **A descrição sai do card.** Vira `title` (tooltip) no nome, e fica na aba Perfil em uma
   linha só quando existir.
4. **Cada aba do card faz um trabalho diferente**, como na referência: Perfil (fatos),
   Atividades (inventário das atividades com datas e progresso), Linha do tempo (miniatura do Gantt).
   A miniatura usa o mesmo cálculo de posição do quadro principal, não uma decoração.
5. **Busca continua**, mas compacta: 210 px no cabeçalho, placeholder "Buscar".
6. **O cabeçalho fica com uma pílula tracejada só** ("NOVA COMPOSIÇÃO"). A segunda pílula da
   referência era "IMPORTAR", que exigiria um contrato de formato novo (seção 7).
7. **Os botões de ajuda saem**: o botão redondo "?" da navbar e o item "Ajuda" do rail. Não há
   seção de ajuda nem de atalhos no plano, então seriam controles sem destino — o mesmo princípio
   que tirou do elfio a documentação e a pasta de projetos do rail.

## 4. Orçamento de texto

| | Antes | Depois |
|---|---|---|
| Blocos de texto na home | 27 | 0 frases (só rótulos) |
| Seções | 6 | 3 vistas de rail |
| Palavras em prosa | ~300 | 0 |
| Texto por card | 6 blocos | 1 nome + 1 linha + 5 pares rótulo/valor + 4 botões |

## 5. Plano de implementação

### 5.1 Tokens e base

- `src/index.css`: novo bloco `--bm-*` com os tokens da seção 2 (fundo, navbar, rail, card,
  abas, metadados, ações, pílulas). Ficam **separados** dos tokens atuais (`--background`,
  `--card`, ...) porque o quadro Gantt e os modais continuam no azul-marinho atual — a home
  usa a paleta browserMate fixa, como o elfio fez com o Studio.
- O fundo com grade de 40 px e os 3 brilhos radiais entram como `background` do container da home.

### 5.2 Layout

- A home precisa de **navbar de 51 px + rail de 80 px** próprios, diferentes do `AppShell`
  atual (que usa header de 56 px sem rail). Duas saídas:
  - **(recomendado)** rota `/` com um layout próprio `HomeLayout`, e `AppShell` preservado
    para `/projects/:id`, `/compositions/:id` e demais telas. É o que o elfio fez.
  - alternativa: encolher o `AppShell` e adicionar o rail em todas as telas — mais invasivo e
    mexe no editor Gantt, que já ocupa 100% da viewport.
- `src/router/AppRouter.tsx`: `/` passa a renderizar `HomePage` dentro de `HomeLayout`.

### 5.3 Componentes

| Arquivo | Responsabilidade |
|---|---|
| `features/dashboard/HomePage.tsx` | orquestra vista, busca e dados |
| `features/dashboard/components/HomeRail.tsx` | rail de 80 px + avatar no rodapé |
| `features/dashboard/components/HomeHeader.tsx` | título, busca, pílulas tracejadas, pílula de status |
| `features/dashboard/components/ScheduleCard.tsx` | card de cronograma (3 abas) + ações |
| `features/dashboard/components/CompositionCard.tsx` | card de composição (3 abas) + ações |
| `features/dashboard/components/CardMeta.tsx` | bloco de 5 metadados |
| `features/dashboard/components/MiniTimeline.tsx` | miniatura do Gantt (posições reais) |
| `features/dashboard/hooks/useHomeData.ts` | carga, escopo (vista), busca, abas ativas |
| `features/dashboard/components/EmptyState.tsx` | estado vazio em card tracejado |

### 5.4 Dados — lacunas a fechar

Hoje `listProjects()` traz `id, owner_id, name, description, settings, created_at, updated_at`
e o dono. O card precisa de mais dois fatos:

- **Atividades** (contagem) e **Período** (início e fim): vêm de `tasks.start_date`,
  `tasks.end_date`, `tasks.is_milestone`.
- Uma consulta agregada resolve sem custo por card:
  `select project_id, count(*), min(start_date), max(end_date) from tasks group by project_id`
  — a criar em `src/services/projects.ts` (`listProjectStats`), junto com
  `listCompositionStats` em `src/services/compositions.ts`.
- **Escopo do papel**: hoje o papel é calculado na página (`owner_id === userId` +
  `listSharedProjectIds`). Com as vistas novas, um `map id -> papel` continua valendo e serve
  tanto para o selo quanto para habilitar/desabilitar COMPARTILHAR e EXCLUIR.

### 5.5 Ordem sugerida

1. Tokens `--bm-*` + fundo com grade.
2. `HomeLayout` (navbar + rail) e `HomeHeader`.
3. `listProjectStats` / `listCompositionStats` no serviço.
4. `ScheduleCard` com a aba Perfil (a que resolve a maior parte da leitura).
5. Abas Atividades e Linha do tempo.
6. `CompositionCard`.
7. Busca, estados vazios e `EmptyState`.
8. Ações: compartilhar, duplicar, excluir reaproveitando `ShareDialog`,
   `ProjectFormDialog`, `CompositionShareDialog` e o diálogo de exclusão já existentes.

## 6. Critérios de aceite

- Em 1920 px: navbar de 51 px, rail de 80 px, título em gradiente, 3 cards por linha.
- Nenhum parágrafo e nenhuma frase na tela: só rótulos curtos e valores.
- Abrir, duplicar, compartilhar e excluir continuam funcionando, com as mesmas permissões.
- O selo de permissão no card substitui as seções "Meus / Compartilhados / Demais".
- Buscar por nome, descrição ou proprietário continua filtrando.
- O quadro Gantt, os modais e o tema atual não mudam.
- Sem item decorativo sem função: a faixa de "arrastar" e a faixa de 4 ícones do card do
  browserMate **não** entram, pelo mesmo motivo do elfio.
- Nenhum botão de ajuda na navbar ou no rail.

## 7. Decisões em aberto e resolvidas

0. **Cabeçalho enxuto (30/12/2026).** O cabeçalho ficou só com o título: a busca, a
   pílula "NOVA COMPOSIÇÃO" e a pílula de contagem saíram. O CTA "Novo cronograma"
   da navbar também saiu, e o menu do usuário (avatar) foi para o lugar dele, à
   direita da marca. A criação de cronograma e a de composição passaram para o
   rail, que é onde ficam as ações da tela — o mesmo caminho que o elfio deu às
   ações do rail.

1. **"IMPORTAR" — resolvido em 30/12/2026: a pílula saiu do cabeçalho.** Importar não é
   um botão: é uma funcionalidade que depende de um modelo de cronograma importável, que
   ainda não existe. Definir esse contrato (quais campos, como mapear para `projects`,
   `tasks` e `dependencies`, como tratar IDs, cores, hierarquia e datas) é um trabalho de
   dados por si só, com validação e tratamento de erro próprios — ultrapassa o escopo desta
   refatoração, que é de tela. Se entrar no roadmap, a pílula tracejada volta exatamente no
   lugar dela e o mesmo cabeçalho a recebe sem nova alteração de layout.
2. **Ajuda e atalhos — resolvido em 30/12/2026: os botões saíram.** O botão redondo "?" da
   navbar e o item "Ajuda" do rail foram removidos, porque não existe uma seção de ajuda ou
   atalhos no plano. Se essa seção entrar no roadmap, o botão da navbar volta no lugar de
   origem e o rail ganha o item de volta — o layout já acomoda os dois.
3. **Escopo da paleta**: a home fica com a paleta browserMate fixa enquanto o resto do app
   continua no azul-marinho. A alternativa é migrar a paleta do app inteiro — escopo maior,
   fora desta proposta.
4. **Aba "Atividades"**: mostra as atividades com período e progresso. Se a lista de um
   cronograma for muito grande, a aba vira uma rolagem interna (como no elfio, `MaxHeight 186`).

---

## 8. Execução (30/12/2026)

A refatoração foi implementada e verificada no navegador.

### 8.1 Arquivos entregues

| Arquivo | Mudança |
|---|---|
| `src/index.css` | Import da Inter + bloco `--bm-*` e as classes `bm-*` (fundo com grade, navbar, rail, card, abas, metadados, ações, pílulas, mini-gantt) |
| `package.json` / `package-lock.json` | Nova dependência `@fontsource-variable/inter` (a referência usa Inter; o projeto usava Geist e Figtree) |
| `src/features/dashboard/HomePage.tsx` | Tela inicial: carga, vista do rail, busca e as ações (abrir, duplicar, compartilhar, excluir) |
| `src/features/dashboard/domain/home.ts` | Rótulos, papel do usuário, período legível, escala de meses e busca normalizada |
| `src/features/dashboard/hooks/useHomeData.ts` | Carga única (cronogramas, composições, compartilhamentos, atividades) e resolução do papel |
| `src/features/dashboard/components/` | `HomeNavbar`, `HomeRail`, `HomeHeader`, `HomeCard`, `ScheduleCard`, `CompositionCard`, `CardMeta`, `ActivityList`, `MiniTimeline`, `HomeEmpty` |
| `src/services/tasks.ts` | `listTaskSummaries()`: uma consulta com todas as atividades, que alimenta contagem, período, aba de atividades e mini-gantt |
| `src/router/AppRouter.tsx` | `/` passa a renderizar `HomePage` (layout próprio); `AppShell` continua em `/projects/:id` e `/compositions/:id` |
| `src/features/dashboard/DashboardPage.tsx` | Removido (substituído pela home nova) |

### 8.2 Desvios do plano

1. **Não houve um `HomeLayout` separado.** A navbar, o rail e o conteúdo são
   montados pela própria `HomePage`: o layout é apresentacional e a página é o
   único dono do estado das vistas. O roteador monta `HomePage` direto em `/`.
2. **Uma consulta de atividades, não uma por cronograma.** `listTaskSummaries()`
   traz tudo de uma vez e a hook agrega por `project_id`. Isso é mais simples que
   a RPC `project_stats` cogitada na seção 5.4 e evita N+1.
3. **Composição não tem Duplicar.** Não existe `duplicate_composition` no banco;
   o botão fica desabilitado com a explicação em `title`, em vez de sumir.
4. **Listas com rolagem interna.** A aba de atividades e o mini-gantt têm altura
   máxima de 186 px: um cronograma com 65 atividades não pode esticar o card nem
   desalinhar a grade (mesma regra do elfio).
5. **A descrição continua fora da tela.** Ela é o `title` do nome do card; a aba
   Perfil mostra só as cinco linhas de metadados.
6. **O menu do usuário foi para o rodapé do rail**, como na referência — ali
   ficaram o nome, o e-mail e a saída. Não há botão de ajuda em lugar nenhum.

### 8.3 Verificação

- `npm run lint`: **0 erros**.
- `npm run build` (`tsc -b && vite build`): **0 erros**; 2.711 módulos, build em ~1 s.
- `npm test` (`scripts/check-domain.ts`): **61/61 grupos de testes de domínio passaram**.
- No navegador (conta real, dados do Supabase):
  - vista "Meus Cronogramas": 3 cards com período e contagem de atividades reais
    (MLE 65 atividades 25/09 → 30/06, PROJECT MANAGEMENT 17, Renajud Restrição 32);
  - abas trocam de painel; o mini-gantt posiciona as barras pela data real da
    atividade e a escala de meses confere com o período;
  - vista "Composições": a composição "MLE e Renajud Restrição" com 2 cronogramas;
  - vista "Compartilhados comigo": estado vazio em card tracejado;
  - busca por "renajud" filtra a grade e a pílula de status acompanha a contagem;
  - "Abrir" leva ao quadro Gantt, que continua no azul-marinho original e
    inalterado; nenhuma regressão de console.

### 8.4 Não verificado

- A exclusão e o compartilhamento **não foram exercitados de ponta a ponta**
  (exigem escrita no banco); os diálogos são os mesmos da tela anterior, com o
  `reload` da home depois da ação.
- A responsividade abaixo de 900 px foi implementada por grade (`repeat(2)` /
  `repeat(1)`), mas só foi conferida em 1920 px.
- A duplicação de composição continua indisponível.
