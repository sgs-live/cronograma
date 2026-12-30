# Proposta — organização das abas "Atividades" e "Linha do tempo"

Data: 30/12/2026. Continuidade da `proposta.md` (tela inicial no padrão browserMate).
Mock de validação: `docs/mock-abas-cronograma.html` — abre pelo servidor de
desenvolvimento em `/cronograma/docs/mock-abas-cronograma.html`. O mock roda com os
**dados reais** dos três cronogramas (114 atividades, 36 dependências).

---

## 1. O problema, medido nos dados

As duas abas foram implementadas como uma lista plana e uma faixa de barras. Com os
dados reais do banco, isso erra em três pontos:

### 1.1 A hierarquia se perde

O cronograma "MLE" tem **10 atividades e 55 subtarefas** (65 linhas). A lista atual
ordena tudo por `position` global: as subtarefas se misturam com as atividades e a
estrutura do cronograma — que é o que o quadro inteiro mostra — desaparece no card.
Para o usuário, as 10 atividades *são* o cronograma; as subtarefas são o detalhe.

### 1.2 O progresso do grupo está errado

O domínio já resolve isso (`computeEffectiveProgress`): uma atividade com subtarefas
é um resumo, e o resumo é a média do progresso efetivo das subtarefas. O card usa o
valor bruto.

Dado real, no MLE:

| | Progresso gravado no pai | Progresso efetivo (média das 9 subtarefas) |
|---|---:|---:|
| "Requisitos" | 0% | **100%** |

O card mostra "Requisitos · 0%" para uma atividade cujas nove subtarefas estão
concluídas. É o número que o quadro desenha na barra, e é o que o usuário lê ali.

### 1.3 O período do grupo é o das subtarefas

`computeEffectiveRanges` faz a mesma coisa com as datas: o período do grupo é a união
do período próprio com o das descendentes. A faixa de barras do card usa a data crua —
e o MLE atravessa a virada do ano (25/09/2026 → 30/06/2027), que a escala de meses
precisa marcar.

### 1.4 O que o banco tem e o card não mostra

| Dado | Onde está | Onde aparece hoje |
|---|---|---|
| Setor (5 etiquetas na atividade "Implantação - Planejamento") | `tasks.sector_name` | só dentro do quadro |
| Responsável (por subtarefa) | `tasks.responsible_name` | só dentro do quadro |
| Dependências (15 no MLE, todas FS) | `dependencies` | só dentro do quadro |
| Marcos | `tasks.is_milestone` | não aparece (o MLE não tem nenhum) |

---

## 2. Princípio

> **O card é uma miniatura fiel do quadro.**

As duas abas passam a usar o **mesmo modelo de linhas** que o quadro já usa
(`buildTimelineRows`): mesma numeração, mesma hierarquia, mesma cor, mesmo tom claro
nas subtarefas, mesmo progresso efetivo, mesmo período efetivo e as mesmas etiquetas
de setor. O card deixa de ser um resumo paralelo do quadro e passa a ser o quadro
encolhido.

---

## 3. Aba "Atividades" — o índice do cronograma

### 3.1 Barra de controle (no topo do painel)

| Controle | Papel |
|---|---|
| Contagem | "10 atividades · 55 subtarefas" |
| Ordenação | select: **Ordem do quadro** (padrão) · **Data de início** · **Progresso** |

**Sem filtros.** Decisão de 30/12/2026: o card não filtra por setor nem por
responsável. O filtro do quadro já existe e é o lugar natural para ele; no card, a
lista cabe em uma caixa de 186 px e o filtro só custaria um popover. Consequência
direta: as variantes de grafia dos nomes (seção 7) deixam de aparecer aqui.

A ordenação acontece **dentro da árvore**: os grupos se ordenam entre si e as
subtarefas dentro do grupo. A hierarquia nunca se desmonta ao trocar a ordenação.

### 3.2 A árvore

**Aba Perfil**: ID, Criado, Responsável, **Progresso** e Permissão. O progresso é o
do cronograma (a média das atividades reais) — a contagem de atividades já está no
subtítulo do card e na barra da aba.

**Estado inicial: as subtarefas vêm recolhidas.** O card abre mostrando as 10
atividades; as subtarefas abrem no triângulo. A lista cabe sem rolagem (10 linhas) e o
rodapé diz "10 de 65 linhas" — quantas estão na tela e quantas o cronograma tem.
Abrir tudo de uma vez seriam 65 linhas numa caixa de 240 px: a lista pareceria
truncada e o card perderia a leitura de "10 atividades".

O painel de cada aba tem **240 px** de altura (era 186 px): as 10 atividades recolhidas
cabem inteiro, e o card fica com a altura próxima dos 400 px do browserMate. As
subtarefas, quando abertas, passam a rolar dentro do painel.

**Linha de atividade (grupo)** — fundo levemente elevado, recolhível:

`[▾] [●] [nº] Nome  [setor][setor][+n]  25/09 → 21/10  ▓▓▓ 100%`

- **nº**: a posição da fase na ordem do quadro (1 a 10), numa etiqueta. É uma
  sequência estável das fases, que não muda quando a ordenação muda.
  **Não é o número do quadro**: lá quem recebe número são as atividades reais
  (as que não têm subtarefas, `buildActivityNumbers`). O card numera as fases
  porque é o que fica visível — as subtarefas é que levam o número do quadro.
- **setor**: até duas etiquetas + "+n" quando a atividade tem mais (o "Implantação -
  Planejamento" tem 5).
- **progresso**: o **efetivo** — a média das subtarefas, como o quadro.
- **triângulo**: recolhe as subtarefas.

**Linha de subtarefa** — recuada 18 px, com o tom claro da cor da atividade:

`[●] Nome  26/10 → 02/10  ▓▓▓ 100%`

- **cor**: o tom claro da cor do grupo (`lightenColor`), como no quadro.

**Sem responsável e sem dependências** (decisão de 30/12/2026): a linha carrega só o
que identifica a atividade — nome, setor, período e progresso. O responsável e o
contador de predecessoras foram retirados: o primeiro ocupa 74 px de um card de 590,
o segundo é informação de vínculo, não de lista.

**Marcos**: losango na barra e na lista, sem faixa de período.

### 3.3 Rodapé do painel

"10 de 65 linhas" à esquerda e "0 sem data" à direita — o contador diz quanto da
lista está fora da tela, porque a lista rola dentro do card.

---

## 4. Aba "Linha do tempo" — a miniatura do quadro

| Elemento | Regra |
|---|---|
| Escala | meses, com o ano onde ele muda: "Set/26 … Jan/27 … Jun". O ano aparece no primeiro mês e em cada janeiro — o MLE vai de 25/09/2026 a 30/06/2027 e a escala precisa mostrar a virada |
| Linha de atividade | barra alta, cor própria da atividade, com a etiqueta do setor sobre a barra |
| Linha de subtarefa | barra fina, tom claro, recuada |
| Hoje | linha vertical âmbar, como o `cg-today` do quadro. O rótulo "hoje" fica **na faixa abaixo dos meses**, para não cobrir nenhum mês da escala |
| Período | o **efetivo**, não o cru |
| Marcos | losango |
| Dependências | não aparecem: nem os elos (ilegíveis em 590 px), nem o contador de predecessoras, nem o marcador de conflito |
| Composição | as linhas são os cronogramas membros como grupos, como na página de composição (`buildTimelineRows` com `taskDepth: 1`), e cada cronograma usa a cor do link |

---

## 5. O que sai

1. A lista plana atual (mistura atividade e subtarefa).
2. O progresso cru do grupo (0% num grupo em 100%).
3. As barras com a data crua, em vez do período efetivo.
4. O mini-Gantt com todas as subtarefas no mesmo peso visual da atividade.
5. O responsável e o contador de predecessoras da linha.
6. O popover de filtros por setor e responsável.

---

## 6. Reuso do domínio

Nada disso exige lógica nova: o card passa a chamar o que o quadro já chama.

| Necessidade | Já existe em |
|---|---|
| Linhas da árvore, numeração, cores, tom claro, setores | `domain/timeline.ts` → `buildTimelineRows` |
| Período efetivo | `domain/tasks.ts` → `computeEffectiveRanges` |
| Progresso efetivo | `domain/tasks.ts` → `computeEffectiveProgress` |
| Etiquetas de setor | `domain/labels.ts` → `splitNames` |
| Período em dias | `domain/tasks.ts` → `differenceInDays` |

O serviço não precisa de nada novo: `listTaskSummaries()` (que já existe) traz nome,
datas, progresso, cor, setor, responsável e a hierarquia — tudo o que as duas abas
mostram.

---

## 7. Dados: o que já existe e o que atrapalha

**Setores** (10 no MLE): COR, PRE, SGP, SGS, SPI, SPr 3.2, STI, STI 1, STI 4, STI 5.
São siglas — cabem em duas etiquetas + "+n".

**Responsáveis**: 23 nomes no MLE, com **variantes do mesmo nome**:

- "Jader Alves Rosa" e "Jader Alvez Rosa"
- "Glaucio Palao" e "Glaucio Palao Silva"
- "Karina" e "Karina Aparecida"
- "Maria Cecilia Abbati" e "Maria Cecília Abbati"

O `labelKey` normaliza acentos e maiúsculas, mas não as grafias diferentes: as duas
entradas de cada par viram opções distintas no filtro do quadro, e o usuário teria de
marcar as duas. **É um problema de cadastro, não de tela.** Decisão de 30/12/2026: as
grafias repetidas **serão excluídas depois**, na origem; o card não exibe filtros, então
a limpeza não bloqueia nada aqui.

---

## 8. Decisões em aberto e resolvidas

1. **Subtarefas abertas ou recolhidas por padrão? — resolvido em 30/12/2026:
   recolhidas.** O card abre nas atividades; as subtarefas abrem no triângulo. A lista
   cabe sem rolagem e o rodapé informa o quanto falta ("10 de 65 linhas").
2. **Responsável na linha — resolvido: não é exibido.** A linha carrega nome, setor,
   período e progresso. O responsável continua visível no quadro e no detalhe da
   atividade.
3. **Dependências na linha e na miniatura — resolvido: não são exibidas.** Nem o
   contador de predecessoras, nem os elos, nem o marcador de conflito de data.
4. **Variantes de grafia dos nomes — resolvido: a limpeza fica para depois.** Serão
   excluídas na origem; o card não exibe filtros, então não bloqueia a tela.
5. **Filtros no card — resolvido: não são necessários.** O filtro do quadro é o lugar
   natural para filtrar por setor e responsável.
6. **Altura do card — resolvido: não aumenta.** O painel das abas fica com os 186 px
   que o código já usa; quando o conteúdo passa disso, a lista rola dentro do card.

---

## 9. Acabamento: rolagem e alinhamento

Três defeitos medidos no mock, corrigidos:

**A barra de rolagem usava as cores do Windows.** Os painéis do card (`.bm-tree`,
`.bm-tl-rows`) recebem agora um punho na paleta browserMate — azul de 32% de opacidade
(`rgba(91,163,245,.32)`), 55% no hover, trilho invisível, 8 px de largura. A regra
global do app (`--scrollbar-thumb`, tom azul-marinho do quadro) continua valendo
para o resto da aplicação.

**A escala dos meses não alinhava com as barras.** A escala ocupava a largura toda do
painel (523 px) enquanto as barras ocupavam só a coluna da direita (408 px): o
primeiro mês ("Out") ficava sobre a coluna de atividades e o último ("Abr") caía
sobre a barra de rolagem. Agora o painel da linha do tempo é uma grade de duas
colunas (92 px + 1fr), a escala ocupa a **mesma** coluna das barras e reserva o
mesmo espaço da barra de rolagem (`scrollbar-gutter: stable` + `padding-right`).

**O rótulo "hoje" cobria o mês.** Ele estava ancorado na mesma faixa dos nomes
dos meses e escrevia por cima do "Dez" (na imagem, o dia 30/12/). Agora ele desce para
a faixa de baixo da escala: os meses ficam na linha de cima, o "hoje" logo abaixo, e
a linha âmbar atravessa as barras.

**A barra de rolagem aparecia sem necessidade.** A linha de "hoje" usava
`top: -2px; bottom: -2px` e estourava a faixa em 2 px: o suficiente para o navegador
mostrar a barra inteira num conteúdo que cabia. Medido antes: `scrollHeight` 95 px
contra `clientHeight` 93 px. Com a linha contida na faixa, os três cronogramas
ficaram sem barra (`scrollHeight` = `clientHeight`) — e ela só aparece quando a
lista realmente passa do limite.

---

## 10. Execução (30/12/2026)

A proposta foi implementada na tela inicial.

| Arquivo | Mudança |
|---|---|
| `src/services/tasks.ts` | `listHomeTasks()`: uma consulta com as atividades de todos os cronogramas, no mesmo formato de linha do quadro (sem a descrição), para o domínio ser reaproveitado sem adaptação |
| `src/features/dashboard/domain/home.ts` | Árvore (`buildActivityGroups`, `sortActivityGroups`, `flattenActivityGroups`), período e progresso do cronograma (`scheduleRange`, `scheduleProgress`), linhas da miniatura (`scheduleTimelineLines`, `visibleTimelineLines`) e escala de meses (`monthTicks`) |
| `src/features/dashboard/components/ActivityTree.tsx` | Aba "Atividades": árvore recolhível, ordenação e rodapé |
| `src/features/dashboard/components/MiniTimeline.tsx` | Aba "Linha do tempo": escala alinhada às barras, linha de hoje, etiquetas de setor e marco em losango |
| `src/features/dashboard/components/ScheduleCard.tsx` | Monta as duas abas; o estado de abertura e a ordenação são do card e valem para as duas abas |
| `src/features/dashboard/components/CompositionCard.tsx` | Linha do tempo com os cronogramas membros como grupos, cada um na cor do seu link |
| `src/index.css` | Classes `bm-tabbar`, `bm-tree`, `bm-row`, `bm-tl` e a scrollbar na paleta browserMate |
| `src/features/dashboard/components/ActivityList.tsx` | Removido (a lista plana deu lugar à árvore) |

**Verificação**

- `npm run lint`: **0 erros**. `npm run build`: **0 erros**.
- No navegador, com os dados reais: o MLE abre com as 10 fases (Requisitos 100%,
  Desenvolvimento 60%, Homologação 37% — o progresso efetivo, não os 0% gravados
  no pai); a lista rola dentro dos 186 px (270 px de conteúdo) e o rodapé diz
  "10 de 65 linhas"; ao abrir uma fase, as subtarefas aparecem com período e
  progresso; a linha do tempo tem a escala alinhada às barras (medido: escala em
  x=225 com 425 px, faixa em x=225 com 423 px), a virada de ano marcada e a linha
  de "hoje"; a composição "MLE e Renajud Restrição" mostra os dois cronogramas
  membros na cor do seu link. Sem erro de console.

**Não verificado**: a composição com mais de dois membros e o cronograma com
marcas — o banco não tem nenhum dos dois casos hoje.

---

## 11. Mock

`docs/mock-abas-cronograma.html`, com os dados reais dos três cronogramas.
URLs: `#activities` (padrão) e `#timeline`.
O mock implementa: árvore recolhível, ordenação, contador do rodapé, barra de rolagem
na paleta browserMate e a miniatura com a escala alinhada às barras, a linha de hoje e
as etiquetas de setor.
