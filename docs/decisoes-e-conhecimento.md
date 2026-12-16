# Decisões e conhecimento do projeto — Produto Hub (KMM4/KMM5)

Este documento consolida o contexto de negócio, as decisões de arquitetura e o estado atual da
implementação, para qualquer pessoa (ou agente) que entre neste repositório depois. Complementa o
`README.md` (que foca em "como rodar"); aqui o foco é "por que decidimos isso" e "o que já existe".

---

## 1. Objetivo do projeto

Aplicação web para consolidar informações, alertas e controles hoje feitos manualmente por
PM/Product Ops/POs do time de Produto da nstech. O time cuida de dois produtos — **KMM4** e
**KMM5** — com o mesmo fluxo e as mesmas ferramentas de rotina.

Requisitos funcionais originais (definidos pelo Heder, Head de Produto):
- Solução web publicada para o time interno, com acesso liberado por autenticação
- **API-first e agentizada** — outras aplicações e agentes devem conseguir consumir os mesmos dados
- Consumir dados do **Azure DevOps** do time
- Indicadores, relatórios, exportação de **OPR em PDF** e **alertas por e-mail**
- Código-fonte versionado no **GitHub**

## 2. Contexto de negócio e fontes de conhecimento

- Torre de Produto MG cuida de KMM4, KMM5 e produtos adjacentes (LTL, Cabotagem, Torre de
  Controle, Ecossistema/TNS), com ritos periódicos de OKR (FUP de Objetivos) documentados em:
  - OneDrive/SharePoint: site `kmm.ProdutoMG` → *Documentos Compartilhados/FUP Objetivos*
    (contém uma pasta `memoria/` já estruturada com índice de OKRs, decisões e riscos)
  - OneDrive pessoal do Heder: *Fluxos NS Tech/Produto/SH e Objetivos/FUP - Estrategia Produto (VP)*
- Esses FUPs são a fonte de "objetivos/OKRs" do time; este app cobre a camada de **indicadores
  operacionais de backlog/aging**, que é um recorte diferente e mais granular.

## 3. Ativos existentes reaproveitados

| Ativo | O que é | O que foi feito |
| --- | --- | --- |
| `painel-indicadores-kmm.jsx` | Artifact React do Heder com o painel real de indicadores KMM4/KMM5 (aging por categoria, fluxo de demandas, backlog em esteira, snapshots, entrada manual, CSV, geração de OPR em PDF client-side) | Portado quase 1:1 para `components/PainelIndicadores.jsx` neste repo — única mudança foi a persistência (ver decisão de dados compartilhados abaixo) |
| `roadmap-panel` (repo anterior do Heder) | FastAPI + React/Vite + Docker + AWS ECS, com integração Azure DevOps (WIQL) | **Não reaproveitado** — decisão explícita de começar repositório novo (ver decisões abaixo). Serviu de referência para o cliente Azure DevOps (`lib/devops-client.ts`) |

## 4. Decisões de arquitetura

| Decisão | Escolha | Motivo / contexto |
| --- | --- | --- |
| Repositório | Novo, do zero (`produto-hub`) | Evitar dívida técnica herdada do `roadmap-panel` |
| Framework | Next.js 14 (App Router) + TypeScript | Frontend e API routes no mesmo repo; deploy nativo no Vercel |
| Hospedagem | **Vercel** | Heder pediu algo mais barato que AWS ECS para uma ferramenta interna |
| Banco + Auth | **Supabase** (Postgres + Auth) | Free tier generoso; Auth já suporta e-mail/senha hoje e provider Azure AD nativamente no futuro |
| Autenticação — fase 1 | **Allowlist de e-mail** | Simples de operar agora, decisão explícita do Heder |
| Autenticação — fase 2 (futura) | **Azure AD / Entra ID** via Supabase Auth | Heder confirmou que é o destino, quando o time de TI liberar o app registration |
| PDF do OPR | `@react-pdf/renderer` (rota `/api/opr`, layout ainda placeholder) **+** geração client-side já existente no painel portado (html2canvas+jsPDF) | O painel original já resolvia isso no navegador; mantido como está. `/api/opr` é um segundo caminho server-side para relatórios fora do painel |
| E-mail de alertas | **Resend** | Barato, boa entrega; trocável por Microsoft Graph se migrar para M365 |
| Origem de dados operacional | Azure DevOps REST API (WIQL) via PAT | Mesmo requisito de escopo (Work Items → Read) já identificado no `roadmap-panel` |
| Agentização | Servidor MCP em `/api/mcp` (`@modelcontextprotocol/sdk`), chamando as mesmas funções de `lib/` usadas pelas rotas REST | Evita duplicar lógica de negócio entre "app humano" e "agente" |
| **Persistência dos indicadores reais** | Trocada do storage do Artifact (isolado por navegador/usuário) para `PainelEstado` — uma linha compartilhada no Postgres, servida por `/api/painel-state` (GET/PUT) | Era o maior limite do artifact original: cada pessoa via só os próprios números. Isso é literalmente o problema que o projeto se propõe a resolver |
| **Motor de alertas — fonte de dados** | Suporta **as duas fontes, com regras separadas** (`AlertaConfig.fonte`: `PAINEL_MANUAL` ou `DEVOPS_AUTO`) | Os indicadores manuais do painel (`PainelEstado`) e o agregado automático do DevOps (`/api/indicadores`) são modelos de dado diferentes; decisão explícita do Heder foi suportar os dois |

| **Redesenho de navegação (2026-09-15)** | Sidebar com 3 módulos (Gestão de clientes, Roadmap e entregas, Alertas e avisos) + home "Gestão de indicadores"; seletor global KMM4/KMM5/Ambos no header | Heder trouxe 4 telas de referência com uma IA mais executiva (KPIs + tabela) do que a ferramenta de edição densa que já existia |
| **Gestão de clientes — fonte de dado** | Entrada manual, com **importação em lote via planilha Excel** (`/api/clientes/import`) | Decisão explícita do Heder — não existe integração com CRM ainda |
| **Roadmap e entregas — fonte de dado** | **Extraído do Azure DevOps** (Epics/Features), progresso estimado pela proporção de itens-filho concluídos | Decisão explícita do Heder |
| **Tela de indicadores — edição vs. resumo** | As duas coisas coexistem: `/` é um resumo executivo (KPIs + tabela por categoria, somente leitura) e `/indicadores/editar` continua sendo o editor completo (`PainelIndicadores.jsx`, inalterado) | Decisão explícita do Heder: "manter a edição completa, essa tela é só um resumo por cima" |

## 5. Estado atual da implementação

```
app/
  page.tsx                        # renderiza components/PainelIndicadores.jsx
  api/
    painel-state/route.ts         # GET/PUT do estado compartilhado do painel (PainelEstado)
    devops/workitems/route.ts     # proxy WIQL para o Azure DevOps
    indicadores/route.ts          # agregado automático de aging/backlog via DevOps
    opr/route.ts                  # geração de OPR em PDF server-side (placeholder de layout)
    alerts/check/route.ts         # motor de alertas — lê PAINEL_MANUAL e/ou DEVOPS_AUTO conforme a regra
    mcp/route.ts                  # servidor MCP (tools: get_indicadores, listar_alertas_disparados)
components/
  PainelIndicadores.jsx           # painel real portado do artifact do Heder (client component)
lib/
  devops-client.ts, supabase.ts, auth-allowlist.ts, email.ts
middleware.ts                     # exige sessão Supabase (allowlist checada nas API routes)
prisma/schema.prisma              # PainelEstado, IndicadorSnapshot, AlertaConfig, AlertaDisparado, AllowedUser
```

**Ainda não implementado / placeholder:**
- `AREA_PATH_POR_PRODUTO` duplicado em `app/api/indicadores/route.ts` e `app/api/roadmap/route.ts` usa placeholders (`SeuProjeto\KMM4` / `SeuProjeto\KMM5`) — precisa do Area Path real do projeto Azure DevOps
- Layout do PDF em `/api/opr` é funcional mas não segue o branding KMM (Barlow, laranja FF3D03)
- Nenhuma UI de administração para `AlertaConfig` ainda — hoje seria gerenciada direto no banco (Supabase Studio) até existir uma tela própria
- "Aging médio" no resumo de indicadores (`/`) é uma **estimativa** a partir do ponto médio de cada faixa de aging (o painel guarda contagem de itens por faixa, não o valor bruto de cada item) — documentado no código, mas vale confirmar com o Heder se essa aproximação é aceitável ou se vale a pena passar a guardar os valores brutos
- Progresso do roadmap é calculado por proporção simples de itens-filho concluídos — não usa Story Points/Effort (ver TODO em `lib/devops-client.ts`)

## 6. Pendências / acessos necessários do Heder

- [x] PAT do Azure DevOps criado e testado com sucesso via `scripts/test-devops.mjs` (KMM4: 2132 work items ativos; KMM5: 7122) — org, PAT, projetos e Area Paths confirmados corretos
- [x] Projeto Supabase criado e configurado (URL + chaves no `.env`); migração aplicada; login (magic link) testado de ponta a ponta em 2026-09-19 — app roda localmente sem erros (home, menu lateral e `/indicadores/editar`)
- [ ] Conta Resend (ou domínio verificado para envio de e-mail)
- [x] Repositório GitHub de destino definido: `nstech/produto-hub`. Git local inicializado e remote `origin` configurado — **primeiro commit ainda não feito**, a pedido do Heder (aguardando sinal para commitar)
- [x] Area Paths reais de KMM4 e KMM5 confirmados por Heder e implementados em `lib/devops-projetos.ts` (ver changelog 2026-09-19)
- [ ] Lista inicial de e-mails para a allowlist de acesso

## 7. Histórico de decisões

### Schema de snapshots + decisão de agendamento do JOB (mapeamento de conteúdo do PRD F01.01)

Com o bug de cross-project corrigido e re-verificado (KMM4 → item #16804, KMM5 → item #43894,
cada um com `System.TeamProject` correto) e os mapeamentos de campo confirmados, avançamos para
a modelagem de dados dos indicadores.

**Schema Prisma adicionado** (`prisma/schema.prisma`, ainda **sem migração aplicada**):

- `DemandaSnapshot`: granularidade por item (não agregada), uma linha por Product Backlog Item
  por captura. Campos: `produto`, `workItemId`, `cliente` (Custom.Cliente), `squad`
  (System.AreaPath), `state` (System.State), `dataAberturaProduto` (Custom.DataAberturaProduto),
  `createdDate` (System.CreatedDate), `closedDate` (Microsoft.VSTS.Common.ClosedDate — **ainda não
  confirmado contra um item fechado real**), `agingDias` (calculado na captura: hoje −
  dataAberturaProduto, só quando `state = Backlog`), `capturadoEm`, `origem`
  ("azure-devops-job" | "manual"). Índices por `[produto, capturadoEm]`, `[workItemId,
  capturadoEm]` e `[produto, state, capturadoEm]`.
- `JobExecucao`: log de cada rodada do JOB (status, itens capturados, erro).
- `JobConfig`: registro único (id "default") com `frequencia`, `horario`, `ativo`,
  `atualizadoEm`.

**Decisão de arquitetura — agendamento do JOB (REQ01.04):** Heder escolheu **cron fixo diário
simples**. O Vercel Cron continua definido em `vercel.json` com horário fixo (mudar o horário
real exige editar o arquivo e fazer redeploy). A interface de controle do JOB (AC-3) vai:
- Exibir `frequencia`/`horario` de `JobConfig` em modo **somente leitura** (não edita o cron de
  fato).
- Permitir alternar `ativo` (kill-switch real, verificado pelo JOB antes de rodar — isso não
  depende de redeploy).
- Ter um botão "Executar agora" que chama a mesma rotina do JOB sob demanda, independente do
  cron.

**Pendências decorrentes:**
- Rodar `npx prisma migrate dev --name add-demanda-snapshot` (o ambiente de device bridge não
  tem rede liberada para o CDN de binários do Prisma nem para o Supabase — precisa ser rodado
  localmente por Heder, como já era o padrão estabelecido).
- Confirmar `Microsoft.VSTS.Common.ClosedDate` contra um item realmente fechado.
- Implementar o JOB de captura (rota + lógica de agregação/aging), a rota/lógica de "Executar
  agora", a UI de controle do JOB, a UI de entrada manual de histórico, e os três painéis
  (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade) com os filtros
  Data/Cliente/Squad.
 (changelog)

- **2026-09-15** — Kickoff do projeto. Levantado o contexto (time, produtos, fontes FUP no
  OneDrive/SharePoint) e identificados os ativos existentes (`painel-indicadores-kmm`,
  `roadmap-panel`). Proposta inicial de arquitetura apresentada.
- **2026-09-15** — Heder decide: repositório novo (não reaproveitar `roadmap-panel`); autenticação
  fase 1 por allowlist de e-mail (Azure AD fica para depois); hospedagem em Vercel (mais barato que
  AWS). Scaffold inicial gerado com Next.js + Supabase + Resend + MCP.
- **2026-09-15** — Heder envia o código real do artifact `painel-indicadores-kmm.jsx`. Componente
  portado para `components/PainelIndicadores.jsx`, trocando a persistência por navegador por
  `PainelEstado` compartilhado no Postgres.
- **2026-09-15** — Heder decide: o motor de alertas deve suportar as duas fontes de indicador
  (painel manual e agregado automático do DevOps), com regras separadas. Implementado o campo
  `AlertaConfig.fonte` e a lógica de resolução por fonte em `/api/alerts/check`.
- **2026-09-15** — Implementada a tela de login (`/login`): magic link (passwordless) via
  Supabase Auth, com envio condicionado à checagem da allowlist (`isEmailAllowed`) — mesma
  resposta ao usuário exista ou não o e-mail cadastrado, para não vazar quem tem acesso.
  Adicionado o callback do link (`/auth/callback`) e liberadas essas rotas no `middleware.ts`.
  Isso desbloqueia rodar a aplicação localmente de ponta a ponta.
- **2026-09-15** — Heder trouxe 4 telas de referência com um redesenho de navegação (sidebar +
  seletor global de produto KMM4/KMM5/Ambos) e dois módulos novos. Decisões: Gestão de clientes é
  manual com importação por Excel; Roadmap e entregas vem do Azure DevOps (Epics/Features); a tela
  de indicadores atual (edição completa) é mantida, e a nova home (`/`) vira um resumo executivo
  por cima dela. Implementado: `AppShell`/`ProdutoContext` (shell e seletor de produto),
  `app/(app)/page.tsx` (resumo de indicadores), módulo de clientes completo (model `Cliente`,
  CRUD, importação Excel via `xlsx`), módulo de roadmap (`getRoadmapItems` no cliente DevOps,
  progresso estimado por itens-filho concluídos), e o feed unificado `/api/avisos` (alertas
  disparados + informativos de roadmap) consumido pela tela "Alertas e avisos" reformulada com
  severidade (Crítico/Atenção/Informativo) — novo campo `AlertaConfig.severidade`.

- **2026-09-19** — Continuidade do projeto retomada após troca de conta. Reconferido o estado real
  da pasta local (`C:\Projetos\produto-hub`): o código do scaffold e a portagem do painel estão
  todos presentes, mas o repositório **ainda não tinha sido inicializado com git** e **não existia
  `.gitignore`** — divergência em relação ao changelog anterior (que registrava essa correção),
  possivelmente perdida na troca de conta. Criado `.gitignore` agora (ignora `node_modules/`,
  `.next/`, `.env*`, etc.) antes de qualquer `git init`/`git add`, já que `.env`/`.env.local` têm
  chaves reais do Supabase. Git ainda não inicializado — aguardando definição de nome/organização
  do repositório GitHub de destino.

- **2026-09-19** — Heder define o destino do repositório: `nstech/produto-hub`. Executado `git init
  -b main` e `git remote add origin https://github.com/nstech/produto-hub.git` na pasta local.
  A pedido explícito do Heder, **nenhum commit foi feito ainda** — apenas init + remote
  configurados, working tree com todos os arquivos untracked.

- **2026-09-19** — Heder cadastrou seu e-mail em `AllowedUser` pelo Supabase Studio e pediu para
  confirmarmos a tabela. Não foi possível consultar o Postgres/REST do Supabase a partir do shell
  local (sem acesso de rede geral — só os registries de npm/pip são alcançáveis daqui; DNS para
  `*.pooler.supabase.com` e `*.supabase.co` falha). Como verificação alternativa, rodado `npx tsc
  --noEmit` no projeto inteiro, que revelou e permitiu corrigir 3 bugs reais antes do primeiro teste
  local: (1) `app/api/opr/route.ts` continha JSX mas tinha extensão `.ts` — renomeado para
  `route.tsx`; (2) `middleware.ts` (exatamente o código que roda no fluxo de login) tinha os
  callbacks `get/set/remove` de cookies sem tipagem — anotados com `CookieOptions` de
  `@supabase/ssr`; (3) `NextResponse` em `/api/opr` recebia um `Buffer` do Node diretamente — trocado
  por `new Uint8Array(pdfBuffer)`. `npx tsc --noEmit` está limpo agora. Lembrete registrado para o
  teste do login: `lib/auth-allowlist.ts` compara `email.toLowerCase()`, então o e-mail salvo em
  `AllowedUser` precisa estar em minúsculas para bater.

- **2026-09-19** — Heder rodou `npm run dev` e testou o login com sucesso (o cadastro em
  `AllowedUser` funcionou), mas a tela inicial (`/`, via `AppShell`) quebrou com um React hydration
  error ("Text content does not match server-rendered HTML"), mostrando no diff o CSS de `FONTS`
  (import do Google Fonts + classes `.kmm-*`) com aspas escapadas como `&#x27;`. Causa: `FONTS` (em
  `lib/kmm-theme.ts`, duplicado em `components/PainelIndicadores.jsx`) é injetado como
  `<style>{FONTS}</style>` — como `<style>` é um elemento de "raw text" no HTML, o navegador não
  decodifica entidades no seu conteúdo, mas o React escapa `{FONTS}` como texto normal ao gerar o
  HTML no servidor; no cliente, ele compara com a string original (sem escapar) e o hydration falha.
  Corrigido nos 3 pontos onde isso acontecia — `components/AppShell.tsx` e as duas ocorrências em
  `components/PainelIndicadores.jsx` (estado de loading e o root) — trocando para
  `<style dangerouslySetInnerHTML={{ __html: FONTS }} />`. `npx tsc --noEmit` seguiu limpo depois da
  mudança. Padrão a observar: qualquer novo `<style>{algumaString}</style>` no projeto deve usar
  `dangerouslySetInnerHTML` pelo mesmo motivo.

- **2026-09-19** — Heder confirmou: rodou `npm run dev` de novo após a correção do hydration error e a tela inicial carregou sem o erro.

- **2026-09-19** — Heder confirmou que todas as abas (home, Gestão de clientes, Roadmap, Alertas, `/indicadores/editar`) abrem sem erro. Ambiente local considerado funcional de ponta a ponta. Próxima frente: configurar o PAT do Azure DevOps.

- **2026-09-19** — Heder informou os dados reais do Azure DevOps para configurar o PAT:
  organização `kmmbynstech` (https://dev.azure.com/kmmbynstech/). **Descoberta importante**:
  KMM4 e KMM5 são **dois projetos separados** dentro dessa organização (não um projeto único com
  dois Area Paths, como `AREA_PATH_POR_PRODUTO` assumia em `app/api/indicadores/route.ts` e
  `app/api/roadmap/route.ts`, e como `app/api/mcp/route.ts` também assumia com o mesmo placeholder
  `SeuProjeto\\KMM4`/`SeuProjeto\\KMM5`). Além disso, dentro de cada projeto existem vários
  times/Area Paths, e só uma parte interessa ao Hub:
  - **KMM4** (projeto `KMM4`): `KMM4\\TMS - Rangers`, `KMM4\\TMS - BeeSharp`,
    `KMM4\\TMS - Debitos Tecnicos`, `KMM4\\TMS - Melhorias`, `KMM4\\TMS - DreamTeam`,
    `KMM4\\TMS - Roadmap`, `KMM4\\TMS - EDI e Fast Track`
  - **KMM5** (projeto `KMM5`): `KMM5\\TMS - Dedicada Maroni`, `KMM5\\TMS - Dedicada Transben`,
    `KMM5\\TMS - Ecossistema`, `KMM5\\TMS - Melhorias`, `KMM5\\TMS - Migracao`,
    `KMM5\\TMS - Obrigacoes Legais e Financeiras`, `KMM5\\TMS - Projetos de Implantacao`,
    `KMM5\\TMS - Serviços da Carteira`

  Refatorado para refletir isso: criado `lib/devops-projetos.ts` com esse mapeamento produto →
  {project, areaPaths[]}; `lib/devops-client.ts` não lê mais `AZURE_DEVOPS_PROJECT` do ambiente —
  `queryWorkItems`/`getBacklogAtivo`/`getRoadmapItems` agora recebem o projeto como parâmetro
  explícito, e a filtragem por múltiplos Area Paths virou uma cláusula WIQL com OR
  (`([System.AreaPath] UNDER 'A' OR ... )`); `app/api/indicadores/route.ts`,
  `app/api/roadmap/route.ts` e `app/api/mcp/route.ts` atualizados para usar `DEVOPS_PROJETOS` em
  vez do placeholder `SeuProjeto\\KMM4`/`KMM5`; `app/api/devops/workitems/route.ts` (endpoint de
  debug WIQL ad-hoc) passou a exigir `project` no corpo da requisição, já que não há mais projeto
  único implícito; `.env.example` perdeu `AZURE_DEVOPS_PROJECT` (só `AZURE_DEVOPS_ORG` e
  `AZURE_DEVOPS_PAT` continuam necessários). `npx tsc --noEmit` limpo depois da mudança. PAT ainda
  não criado/preenchido no `.env` — próximo passo.

- **2026-09-19** — Heder criou o PAT do Azure DevOps (organização `kmmbynstech`, escopo Work Items →
  Read) e enviou o token. Preenchidos `AZURE_DEVOPS_ORG` e `AZURE_DEVOPS_PAT` em `.env` e
  `.env.local` (removida também a variável `AZURE_DEVOPS_PROJECT`, órfã desde a refatoração para
  `lib/devops-projetos.ts`). De passagem, encontrada e corrigida uma divergência entre os dois
  arquivos de ambiente: `.env` tinha `DIRECT_URL` apontando para o **session pooler**
  (`aws-0-us-west-2.pooler.supabase.com:5432`), enquanto `.env.local` ainda tinha a conexão
  **direta** antiga (`db.<ref>.supabase.co:5432`, que exige IPv6 — o mesmo problema de
  IPv6/Session pooler que o Heder tinha mencionado). Como a migração do Prisma já tinha rodado com
  sucesso usando `.env` (o Prisma CLI só lê `.env`, nunca `.env.local`), o valor de `.env` é o que
  funciona de fato — sincronizado para os dois arquivos.

  Não foi possível testar a conexão real com o Azure DevOps a partir do shell local (mesma
  limitação de rede já registrada para o Supabase — `dev.azure.com` também não resolve/conecta
  daqui). Criado `scripts/test-devops.mjs`, um diagnóstico standalone (roda com
  `node --env-file=.env scripts/test-devops.mjs`, sem precisar do Next.js) que consulta o total de
  work items ativos por produto usando os Area Paths de `lib/devops-projetos.ts` — serve pra
  confirmar de uma vez que ORG, PAT, nomes dos projetos e Area Paths estão todos corretos antes de
  usar isso nas telas reais. Pedido ao Heder rodar esse script e reportar o resultado.

- **2026-09-19** — Heder rodou `scripts/test-devops.mjs`: KMM4 (projeto "KMM4", 7 area paths) = 2132
  work items ativos; KMM5 (projeto "KMM5", 8 area paths) = 7122 work items ativos. PAT, organização,
  nomes de projeto e Area Paths confirmados corretos de ponta a ponta. Integração com Azure DevOps
  considerada configurada e funcional. Próxima frente: mapear o conteúdo/indicadores que devem ser
  exibidos em cada tela.

- **2026-09-19** — Heder enviou a PRD "F01.01 - Painel Indicadores" (documento de requisitos
  formal, não o template de PRD criado no Claude Docs). Resumo do escopo pedido:
  - **Pipeline de dados**: uma JOB diária (sem interação manual, mas com horário/frequência
    configurável via interface) que busca work items do tipo `Product Backlog Item` no Azure
    DevOps (KMM4 e KMM5) e persiste snapshots no Postgres, identificando a origem (KMM4/KMM5).
    Essa base local (não consulta ao vivo) passa a alimentar o painel principal. Também precisa de
    uma interface para entrada manual de dados históricos.
  - **Painel "Fluxo de demandas"**: gráfico de linha com Demandas Abertas/Encerradas/Canceladas ao
    longo do tempo (snapshot a snapshot), com toggle para ver cada série isolada e opção de agregar
    Encerradas+Canceladas. Data-base: Abertas usa `Created Date`; Encerradas e Canceladas usam
    `Closed Date`.
  - **Painel "Aging de viabilidade"**: `Aging` não existe no DevOps — calculado a cada carga como
    hoje − "Data Abertura Produto", recalculado só para itens com `State PBI` = "Backlog", exibido
    em dias (inteiro).
  - **Painel "Backlog de viabilidade"**: contagem de itens com `State PBI` = "Backlog" por mês,
    usando sempre o snapshot mais recente daquele mês (não soma nem faz média).
  - **Filtros da seção de indicadores operacionais**: Data (`Created Date`), Cliente, Squad
    (`Area Path` — já mapeado em `lib/devops-projetos.ts`).
  - **DoD/critérios de aceite**: dashboard com mais métricas além dessas 3 (Fluxo de demandas –
    Times dedicados, Backlog em esteira, Lead Time – EDI, Demandas prontas há mais de 30 dias, Lead
    Time de Entregas) e aging por 4 etapas (Viabilidade, Execução, Delivery, Comercial/CS) — ainda
    não detalhados na PRD, prováveis próximas seções/versões do documento.

  **Bloqueio identificado antes de implementar**: a PRD usa "Cliente", "State PBI" e "Data Abertura
  Produto" como campos do work item, mas não sabemos se são campos padrão do Azure DevOps ou
  customizados do projeto KMM4/KMM5, nem seus reference names técnicos (necessários pra WIQL/API).
  Criado `scripts/inspect-devops-fields.mjs` (roda com `node --env-file=.env
  scripts/inspect-devops-fields.mjs`) que lista TODOS os campos de um `Product Backlog Item` real
  de cada projeto, pra identificar os nomes técnicos corretos antes de desenhar o schema/queries.
  Pedido ao Heder rodar e reportar a saída antes de seguir com a implementação.

- **2026-09-19** — Heder confirmou dois pontos sobre a PRD F01.01: (1) "State PBI" deve usar o
  campo padrão `System.State`, não `Custom.Etapa` — simplifica, é campo nativo do Azure DevOps,
  sem precisar de custom field; (2) confirmou que o work item #43894 pertence só ao projeto KMM5 e
  **não deveria** ter aparecido na consulta contra o projeto KMM4 — ou seja, o achado anterior era
  real, não um engano meu.

  **Causa raiz confirmada**: uma WIQL sem filtro de Area Path (só tipo de work item + projeto na
  URL) pode vazar item de outro projeto neste org do Azure DevOps — a URL por si só não garante o
  escopo. Corrigido em `lib/devops-client.ts`: `getBacklogAtivo` e `getRoadmapItems` agora incluem
  `[System.TeamProject] = '<project>'` explícito na WHERE, além da cláusula de Area Path que já
  existia (essas funções nunca tinham essa vulnerabilidade de verdade, porque sempre filtravam por
  Area Path — o vazamento só apareceu no script de diagnóstico avulso, que consultava só por tipo).
  `scripts/inspect-devops-fields.mjs` também corrigido para filtrar por `TeamProject` + Area Path.
  `npx tsc --noEmit` limpo. **Regra gravada para qualquer WIQL futura neste projeto: nunca confiar
  só na URL do projeto — sempre incluir `[System.TeamProject]` e/ou Area Path explícito na WHERE.**

  Mapeamento de campos da PRD confirmado:
  - Cliente → `Custom.Cliente`
  - Data Abertura Produto → `Custom.DataAberturaProduto`
  - State PBI → `System.State` (não é campo customizado)
  - Squad → `System.AreaPath` (já usado em `lib/devops-projetos.ts`)
  - Data (filtro geral) → `System.CreatedDate`

- **2026-09-19** — Reexecutado `scripts/inspect-devops-fields.mjs` já com o filtro de
  `TeamProject` + Area Path: agora cada projeto retorna um item que realmente pertence a ele (KMM4
  → item #16804, `System.TeamProject = KMM4`; KMM5 → item #43894, `System.TeamProject = KMM5`) —
  confirma que a correção do vazamento entre projetos funcionou. Heder decidiu: **"State PBI" usa o
  campo padrão `System.State`, não `Custom.Etapa`** (os dois existem e têm valores diferentes no
  item de exemplo — `System.State = "Execução"` vs `Custom.Etapa = "Validação interna"` — mas
  `System.State` é o campo certo). Mapeamento de campos da PRD F01.01 fechado:
  - Cliente → `Custom.Cliente`
  - Data Abertura Produto → `Custom.DataAberturaProduto`
  - State PBI → `System.State` (valores observados no org: "Backlog", "Execução"; DoD lista também
    "Viabilidade", "Delivery", "Comercial/CS" como etapas de aging)
  - Squad → `System.AreaPath`
  - Data (filtro geral / "Demandas Abertas") → `System.CreatedDate`
  - Closed Date ("Demandas Encerradas/Canceladas", RN02.05/06) → assumido `Microsoft.VSTS.Common.ClosedDate`
    (campo padrão do Azure DevOps) — **ainda não confirmado visualmente**, porque nenhum dos dois
    itens de exemplo estava fechado; verificar quando tivermos um item fechado à mão.

  **Nota**: o DoD da PRD cita mais métricas do que a seção 4 detalha até agora ('Fluxo de Demandas –
  Serviços', 'Fluxo de demandas – Times dedicados', 'Lead Time – EDI', 'Demandas prontas com mais
  de 30 dias', 'Lead Time de Entregas', aging por 4 etapas) — só 'Fluxo de demandas' (genérico),
  'Aging de viabilidade' e 'Backlog de viabilidade' estão especificados com requisito/regra de
  negócio até aqui. Presumindo que essas seções ainda vêm em versão futura da PRD.
### JOB de captura diária implementado (backend) + bug crítico encontrado no middleware

Migração `add_demanda_snapshot` aplicada com sucesso (confirmado por Heder via print do
`npx prisma migrate dev`). Implementado o backend do JOB de captura:

- `lib/devops-client.ts`: nova função `fetchPbisParaSnapshot(project, areaPaths)` — busca TODOS
  os "Product Backlog Item" de um produto (sem filtro de estado, histórico completo), via
  `wit/workitemsbatch` (POST) em lotes de 200 ids (limite da API), pedindo só os campos
  necessários (`System.State`, `System.AreaPath`, `System.CreatedDate`, `Custom.Cliente`,
  `Custom.DataAberturaProduto`, `Microsoft.VSTS.Common.ClosedDate`). Retorna também
  `possivelTruncamento: boolean` — true se a WIQL bateu no limite padrão de 20000 resultados da
  organização (ainda não confirmado se algum produto passa disso; o job registra aviso na
  execução se acontecer, sem falhar).
- `lib/job-captura.ts` (novo): `executarCaptura(origem)` — para cada produto em
  `DEVOPS_PROJETOS`, busca os PBIs, calcula `agingDias` (hoje − dataAberturaProduto, só quando
  `state = "Backlog"`) e grava em `DemandaSnapshot` via Supabase client (service role), em lotes
  de 500. Não decide sozinho se deve rodar — quem chama decide (kill-switch).
- `app/api/jobs/captura/route.ts` (novo): `GET` protegido por `CRON_SECRET` (chamado pelo Vercel
  Cron), checa `JobConfig.ativo` antes de rodar (pula se desativado). `POST` é o "Executar agora"
  da futura UI de controle — protegido pela sessão do middleware, ignora o kill-switch de
  propósito. Ambos registram início/fim em `JobExecucao` (status, itens capturados, erro).
- `vercel.json`: adicionado `{ "path": "/api/jobs/captura", "schedule": "0 11 * * *" }` — roda
  todo dia às 11:00 UTC (08:00 BRT), antes do cron de alertas (12:00 UTC / 09:00 BRT weekdays),
  para os painéis já lerem dado fresco quando os alertas rodarem.

**Bug crítico encontrado e corrigido:** o `middleware.ts` aplicava a checagem de sessão Supabase
em **todas** as rotas não listadas em `PUBLIC_PATHS` — incluindo `/api/alerts/check`, que já
existia e é chamada pelo Vercel Cron (sem sessão de usuário, só o header `Authorization: Bearer
CRON_SECRET`). Isso significa que o middleware redirecionava a chamada do Cron para `/login`
**antes** dela chegar na checagem de `CRON_SECRET` da própria rota — ou seja, o cron de alertas
nunca executava de fato. Corrigido adicionando `CRON_GET_PATHS` no middleware: só o método `GET`
nessas rotas específicas (`/api/alerts/check`, `/api/jobs/captura`) pula a checagem de sessão;
`POST` nelas continua exigindo sessão válida normalmente (usado pelo botão "Executar agora").

`npx tsc --noEmit` rodou limpo depois de todas essas mudanças.

**Pendências decorrentes:**
- Confirmar no Vercel se o plano atual permite 2 cron jobs diários (não verificado — busca na
  web bloqueada neste ambiente).
- Garantir que `CRON_SECRET` esteja configurado nas env vars do projeto no Vercel (não só
  local) — sem isso o cron de produção recebe 401 tanto em `/api/alerts/check` quanto no novo
  `/api/jobs/captura`.
- Rodar a primeira captura manualmente (via `POST /api/jobs/captura`, ainda sem UI) pra validar
  o fluxo ponta a ponta e conferir se `possivelTruncamento` acontece em algum produto.
- Construir a UI de controle do JOB (AC-3: histórico de `JobExecucao`, toggle de
  `JobConfig.ativo`, botão "Executar agora").
- Construir a UI de entrada manual de histórico (REQ01.06).
- Implementar os três painéis (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade)
  e os filtros Data/Cliente/Squad, consumindo `DemandaSnapshot`.

### UI de controle do JOB (AC-3) + 2º bug encontrado (atualizadoEm sem default no banco)

Implementada a interface de controle do JOB, pulando o teste manual isolado (Heder optou por ir
direto pra UI):

- `app/api/jobs/config/route.ts` (novo): GET/PUT de `JobConfig`. Só o campo `ativo`
  (kill-switch) é de fato editável — `horario`/`frequencia` continuam informativos (decisão de
  cron fixo simples).
- `app/api/jobs/execucoes/route.ts` (novo): GET das últimas 20 linhas de `JobExecucao`, mais
  recente primeiro.
- `app/(app)/job/page.tsx` (novo): tela "JOB de captura" — mostra o agendamento fixo (todo dia
  08:00 BRT, com nota de que mudar exige redeploy), toggle de ativar/desativar (liga em
  `JobConfig.ativo`), botão "Executar agora" (chama `POST /api/jobs/captura`, ignora o
  kill-switch de propósito) e histórico de execuções com status/itens capturados/erro.
- `components/AppShell.tsx`: item de menu novo "JOB de captura" (ícone RefreshCw).
- `lib/kmm-theme.ts`: adicionado `.kmm-spin` (keyframe de rotação) pro ícone do botão "Executar
  agora" durante o carregamento.

**2º bug encontrado (mesma categoria do bug do middleware — código que não passa pelo Prisma
Client):** `atualizadoEm` é `@updatedAt` no schema Prisma, mas isso é um recurso só do Prisma
Client (setado em memória antes do INSERT/UPDATE) — **não existe DEFAULT nem trigger no banco**
para essa coluna (confirmado lendo o SQL das migrations: `"atualizadoEm" TIMESTAMP(3) NOT NULL`,
sem `DEFAULT`). Como `app/api/painel-state/route.ts` grava via Supabase client direto (não via
Prisma), o `PUT` que faz upsert da linha "default" de `PainelEstado` omitia `atualizadoEm` — na
1ª gravação (linha ainda não existente) isso quebra por violação de NOT NULL. Corrigido: o
upsert agora sempre passa `atualizadoEm: new Date().toISOString()` explicitamente. Apliquei o
mesmo cuidado desde já no upsert de `JobConfig`. Vale revisar se aparecer outro upsert
Supabase-direto de uma tabela com `@updatedAt` no futuro.

`npx tsc --noEmit` limpo depois de tudo isso.

**Pendências decorrentes (sem mudança em relação à entrada anterior, ainda de pé):**
- Confirmar `CRON_SECRET` nas env vars de produção do Vercel (Heder disse que ainda não
  configurou — bloqueia os dois crons em produção até isso ser feito).
- Confirmar limite de cron jobs do plano Vercel atual (2 crons diários) — não verificado.
- Rodar a 1ª captura real (agora dá pra fazer clicando em "Executar agora" na tela `/job`) e
  conferir se algum produto aciona o aviso de possível truncamento (>= 19999 itens).
- UI de entrada manual de histórico (REQ01.06) — ainda não iniciada.
- Os três painéis (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade) e os filtros
  Data/Cliente/Squad, consumindo `DemandaSnapshot` — ainda não iniciados.

### 3º bug (sistêmico): `@default(uuid())` não gera default no banco — "Executar agora" quebrou

Heder testou o botão "Executar agora" e recebeu: `null value in column "id" of relation
"JobExecucao" violates not-null constraint`.

**Causa raiz:** `id String @id @default(uuid())` no Prisma só gera o UUID dentro do Prisma
Client (em memória, antes do INSERT) — **não existe DEFAULT no Postgres** pra essa coluna
(confirmado no SQL: `"id" TEXT NOT NULL`, sem `DEFAULT`, em toda tabela exceto `JobConfig`
que usa `@default("default")`, um literal fixo). Como o projeto inteiro grava via Supabase
client direto (não via Prisma Client — decisão já documentada, ver `app/api/painel-state`), todo
`.insert()` que não passa `id` explicitamente quebra do mesmo jeito. Isso é a mesma categoria do
bug do `atualizadoEm` (2ª entrada acima) — recursos "automáticos" do Prisma que só existem se
quem grava é o Prisma Client.

**Varredura completa do código** achou 6 pontos afetados, todos corrigidos com
`id: randomUUID()` (de `crypto`, nativo do Node):
- `app/api/jobs/captura/route.ts` — insert em `JobExecucao` (o que gerou o erro reportado).
- `lib/job-captura.ts` — insert em `DemandaSnapshot` (ainda não tinha sido exercitado; teria
  quebrado na primeira captura real).
- `app/api/alerts/check/route.ts` — insert em `AlertaDisparado` (só ia quebrar quando o cron de
  alertas finalmente disparasse de verdade, depois do fix do middleware — não reportado ainda
  porque nenhum alerta dessa versão chegou a disparar).
- `app/api/clientes/route.ts` — insert de `Cliente` (cadastro manual de cliente).
- `app/api/indicadores/route.ts` — insert em `IndicadorSnapshot` (tirar "foto" dos indicadores).
- `app/api/clientes/import/route.ts` — upsert em lote de `Cliente` (importação via planilha).
  Nota: como o `id` agora é enviado em toda linha (necessário pro caminho de INSERT), um
  re-import de um cliente já existente também troca o `id` dele no `ON CONFLICT DO UPDATE` (nada
  hoje referencia `Cliente.id` como FK, então não quebra nada, mas vale saber).

`npx tsc --noEmit` limpo depois da correção. Heder ainda não confirmou se o "Executar agora"
funcionou após esse fix — próximo passo é ele testar de novo.

**Pendências decorrentes (sem mudança):**
- Confirmar `CRON_SECRET` nas env vars de produção do Vercel.
- Confirmar limite de cron jobs do plano Vercel atual.
- Reconfirmar o teste do "Executar agora" após este fix.
- UI de entrada manual de histórico (REQ01.06).
- Os três painéis (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade) e os filtros
  Data/Cliente/Squad.

### Primeira captura real confirmada com sucesso

Heder rodou "Executar agora" de novo após o fix do `randomUUID()` e funcionou:
20/09/2026 18:32:36 · **1692 itens** · Sucesso, sem aviso de truncamento (bem abaixo do limite
de 20000 da WIQL).

Nota para referência futura: 1692 é a contagem de "Product Backlog Item" (KMM4+KMM5, todos os
estados). É bem menor que os ~9254 itens "ativos" que `test-devops.mjs`/`getBacklogAtivo`
contavam antes — porque aquela função conta **qualquer tipo de work item ativo** (Task, Bug,
Epic, etc.), sem filtrar por `WorkItemType`, enquanto a captura de snapshot filtra
especificamente `[System.WorkItemType] = 'Product Backlog Item'` (o escopo do PRD F01.01). Os
dois números medem coisas diferentes de propósito — não é inconsistência.

**Pipeline de captura (REQ01.02/03/04, AC-3) considerado concluído e validado ponta a ponta.**
Próximos itens do PRD, ainda não iniciados: UI de entrada manual de histórico (REQ01.06) e os
três painéis (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade) com os filtros
Data/Cliente/Squad.

### Painéis do dashboard implementados (Fluxo de demandas, Aging de Viabilidade, Backlog de Viabilidade)

Reli a seção 4 do PRD F01.01 na íntegra (protótipos + RN02.01 a RN02.11) antes de implementar.
Decisões tomadas:

- **Onde mora o dashboard:** Heder escolheu **substituir a home (`/`)**. O painel manual antigo
  (Viabilidade/Execução/Teste/Comercial, `PainelEstado`) continua existindo, só mudou de
  endereço visível: saiu da home e ganhou um item de menu próprio "Indicadores manuais"
  (`/indicadores/editar`, já existia como rota, só não tinha link no menu).
- **Granularidade dos 3 painéis: mensal**, consistente com o protótipo e com REQ02.07 (que já
  exige mês explicitamente pro Backlog de Viabilidade).
- **Fluxo de demandas (REQ02.02-06):** `lib/demandas-agregacao.ts` → `calcularFluxoDemandas`.
  "Abertas" conta por mês de `Created Date`; "Encerradas"/"Canceladas" por mês de `Closed Date`,
  usando o **último snapshot conhecido de cada item** (createdDate/closedDate não mudam depois
  de definidos, não precisa de histórico mês a mês pra isso). Página nova em
  `app/(app)/page.tsx`: gráfico de linha com chips pra isolar cada série (REQ02.03) e checkbox
  "Agregar Encerradas + Canceladas" (REQ02.04).
  **PROVISÓRIO:** a função `classificarEncerramento()` usa heurística por nome de estado
  (contém "cancel"/"remov" → cancelada; "closed"/"conclu"/"encerrad" → encerrada) até Heder
  rodar `scripts/inspect-devops-states.mjs` (pedido a ele, resposta pendente) e eu trocar isso
  pelas categorias reais (`Completed`/`Removed`) que a Azure DevOps atribui a cada estado
  customizado de KMM4/KMM5. Um estado não reconhecido fica de fora das duas séries (falha
  seguro: não classifica errado, só deixa de contar).
- **Aging de Viabilidade (REQ02.03-05/RN02.07-09):** `calcularAgingViabilidade` — média de
  `agingDias` por mês, só dos itens com `State = "Backlog"` no último snapshot daquele mês
  (aqui sim precisa do histórico mês a mês, porque o estado do item pode mudar ao longo do
  tempo). Exibido em dias inteiros (REQ02.05).
- **Backlog de Viabilidade (REQ02.06-08/RN02.10-11):** `calcularBacklogViabilidade` — contagem
  de itens `State = "Backlog"` no último snapshot de cada mês (implementa literalmente o
  exemplo do REQ02.08: se tem duas capturas no mesmo mês, só a mais recente conta).
- **Filtros operacionais (REQ02.01-03):** Data (intervalo, filtra por `Created Date`), Cliente e
  Squad — dropdowns alimentados pelos valores distintos já existentes em `DemandaSnapshot`
  (para o produto selecionado no switcher global KMM4/KMM5/Ambos).

**Nova rota `GET /api/demandas`** — devolve filtros (opções de cliente/squad), totais (Abertas/
Encerradas/Canceladas/Aging atual/Backlog atual) e as 3 séries mensais, tudo calculado a partir
de `DemandaSnapshot`.

**Risco de escalabilidade sinalizado (não resolvido ainda):** a agregação hoje é feita em
memória na própria rota (busca as linhas cruas do Supabase e reduz em JS), com um teto de
segurança de 50000 linhas. Com a captura diária gerando ~1700 linhas/dia, esse teto será
atingido em ~1 mês. Quando isso acontece, a API retorna `avisoVolume: true` e a tela mostra um
banner de aviso — não falha silenciosamente, mas os dados ficam incompletos (histórico mais
antigo cortado). **Antes de ~1 mês de captura acumulada, migrar a agregação pra dentro do
banco** (ex.: `SELECT DISTINCT ON (workItemId) ... ORDER BY workItemId, capturadoEm DESC`
exposta como função/view do Postgres, chamada via `supabase.rpc(...)`), que não tem esse teto.

`npx tsc --noEmit` limpo depois de tudo isso.

**Pendências decorrentes:**
- Heder rodar `scripts/inspect-devops-states.mjs` e eu trocar `classificarEncerramento()` pela
  categoria real de cada estado (ainda usando heurística provisória).
- Testar o dashboard novo no navegador (`npm run dev`, abrir `/`) — ainda não validado
  visualmente por Heder.
- Migrar a agregação pra SQL antes de ~1 mês de captura acumulada (risco de escalabilidade
  acima).
- UI de entrada manual de histórico (REQ01.06) — ainda não iniciada.
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano — ainda
  pendentes de confirmação por Heder.

### Ajustes pedidos por Heder após revisar os registros: origem, agingDias, campo Etapa, Detalhes

Heder olhou os dados gravados e pediu 4 mudanças:

1. **`origem` estava errado.** Guardava se a captura foi manual/automática ("manual" pra tudo,
   já que só rodamos via "Executar agora" até agora) — mas REQ01.06 pede que essa coluna
   identifique o **projeto de origem** (KMM4/KMM5). Corrigido: `lib/job-captura.ts` agora grava
   `origem: produto` (mesmo valor de `produto`, redundante de propósito, é o que foi pedido). A
   distinção manual/cron que existia em `origem` foi realocada pra
   `JobExecucao.tipo` (`captura-devops` vs `captura-devops-manual`) em
   `app/api/jobs/captura/route.ts`, pra não perder essa informação.
   **Dados já gravados (1692 linhas de 20/09) ficaram com `origem = "manual"` — não foram
   corrigidos automaticamente.** Pra arrumar os registros existentes, rodar no SQL Editor do
   Supabase: `UPDATE "DemandaSnapshot" SET origem = produto::text;`
2. **Regra de `agingDias` mudou.** Antes, item sem `dataAberturaProduto` ficava de fora do
   cálculo (aging = null). Agora: `SE dataAberturaProduto = nulo → agingDias = hoje −
   createdDate; SENÃO → hoje − dataAberturaProduto` (continua só pra `state = "Backlog"`).
   Atualizado em `calcularAgingDias()` (`lib/job-captura.ts`), que agora recebe `createdDate`
   como parâmetro extra.
3. **Campo novo `etapa`** (`Custom.Etapa` no Azure DevOps) adicionado em `DemandaSnapshot`
   (schema Prisma) e no JOB de captura: `CAMPOS_SNAPSHOT` (`lib/devops-client.ts`) e o mapeamento
   de linha (`lib/job-captura.ts`). **Migração ainda não aplicada** — falta Heder rodar
   `npx prisma migrate dev --name add_etapa_snapshot`.
4. **Botão "Detalhes" no painel Aging de Viabilidade.** Nova rota `GET
   /api/demandas/aging-detalhe` (mesmos filtros de Data/Cliente/Squad da tela) retorna os itens
   `State = "Backlog"` do snapshot mais recente de cada um — a mesma seleção usada pro "ATUAL" do
   painel — com workItemId, produto, cliente, squad, etapa e agingDias. O botão abre um modal com
   essa lista em tabela.

`npx tsc --noEmit` limpo depois de tudo isso.

**Pendências decorrentes:**
- Heder rodar `npx prisma migrate dev --name add_etapa_snapshot` (schema mudou, precisa
  migração).
- Heder rodar o `UPDATE` acima no Supabase pra corrigir o `origem` das 1692 linhas já
  capturadas (opcional — a próxima captura diária já vai gravar certo; é só pra não conviver
  com dado velho errado).
- Rodar "Executar agora" de novo depois da migração pra já vir com `etapa` preenchido.
- Confirmar visualmente o modal de Detalhes no navegador.
- Heder ainda não rodou `scripts/inspect-devops-states.mjs` (classificação de
  Encerrada/Cancelada segue provisória).
- Migrar a agregação de `/api/demandas` pra SQL antes de ~1 mês de captura acumulada.
- UI de entrada manual de histórico (REQ01.06).
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano.

### Filtro de Squad virou multi-seleção

Heder pediu (via print do dropdown de Squad) pra poder selecionar mais de um squad de uma vez —
faz sentido, várias combinações de squads da mesma área (ex.: "KMM4\\TMS - Rangers" +
"KMM4\\TMS - BeeSharp") podem precisar ser vistas juntas.

- `app/(app)/page.tsx`: `squad: string` virou `squads: string[]`; o `<select>` nativo virou um
  componente novo `MultiSelectSquad` (checkbox list num dropdown customizado, fecha ao clicar
  fora) — Cliente continua single-select por enquanto (não foi pedido pra ele).
- `app/api/demandas/route.ts` e `app/api/demandas/aging-detalhe/route.ts`: o filtro de squad
  passou de `?squad=X` (um valor) pra `?squad=X&squad=Y` (múltiplos, lidos com
  `params.getAll("squad")`) e a query no Supabase trocou de `.eq("squad", ...)` pra
  `.in("squad", squadsFiltro)`.

`npx tsc --noEmit` limpo.

**Pendências (sem mudança desde a entrada anterior):**
- Heder rodar `npx prisma migrate dev --name add_etapa_snapshot`.
- Rodar o `UPDATE` de correção do `origem` das 1692 linhas antigas (opcional).
- Rodar "Executar agora" de novo depois da migração.
- Confirmar visualmente o modal de Detalhes e o multi-select de Squad no navegador.
- Heder ainda não rodou `scripts/inspect-devops-states.mjs`.
- Migrar a agregação de `/api/demandas` pra SQL antes de ~1 mês de captura acumulada.
- UI de entrada manual de histórico (REQ01.06).
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano.

### Rearquitetura de leitura (DemandaAtual + DemandaMensal) + ajustes finos pedidos por Heder

Heder pediu 5 coisas na mesma mensagem; a #5 (performance) foi a mais estrutural e mudou como
os outros 4 itens foram implementados.

**1. Título do painel:** "Aging de Viabilidade" → "**Agging de Viabilidade**" (grafia do PRD),
no card e no título do modal de Detalhes. Só o texto de tela mudou — nomes internos de
função/campo (`calcularAgingViabilidade`, `agingDias`, etc.) continuam com "aging" mesmo, não
faz sentido levar o typo pro código.

**2. Cliente "KMM (INTERNO)" excluído do painel Agging de Viabilidade** (só desse painel — Fluxo
de Demandas e Backlog de Viabilidade continuam contando esse cliente normalmente). Constante
`CLIENTE_EXCLUIDO_AGING` em `lib/demandas-agregacao.ts`, aplicada em `calcularAgingViabilidade`
e nas rotas (`/api/demandas` pro "ATUAL", `/api/demandas/aging-detalhe` pro modal de Detalhes).
Cuidado técnico: a exclusão é feita em memória (filtro JS), não com `.neq()` no Supabase — um
`.neq()` no Postgres também exclui linhas com `cliente` nulo (`NULL <> 'x'` não é verdadeiro em
SQL), o que apagaria itens sem cliente preenchido.

**3. Botão "Salvar Filtros"** ao lado de "Limpar filtros". Salva cliente/squads/data numa linha
única compartilhada (`FiltroPainelIndicadores`, id "default" — mesmo padrão de
PainelEstado/JobConfig): rota nova `GET/PUT /api/demandas/filtro`. Ao abrir a tela, os filtros
salvos viram o ponto de partida (mesmo padrão pra todo o time, não é por usuário/navegador).

**4. Campos novos `descricao` (System.Title) e `classificacao` (Custom.Classificacao)** — este
último **assumido pelo padrão dos outros campos custom do org** (Cliente→Custom.Cliente,
Etapa→Custom.Etapa, todos "Custom.NomeSemAcento"), ainda não confirmado contra um item real.
Adicionados em `CAMPOS_SNAPSHOT` (`lib/devops-client.ts`) e nas 3 tabelas que o JOB grava.
`descricao` e `classificacao` também aparecem agora no modal de Detalhes do painel Agging.

**5. Rearquitetura de performance (o pedido mais substancial):** Heder relatou carga lenta na
tela e apontou que preencher retroativo não é viável do jeito atual. Causa raiz: `/api/demandas`
lia TODO o histórico bruto de `DemandaSnapshot` (que cresce ~1700 linhas/dia) e reduzia
"último snapshot por item" em memória a cada requisição — ia ficando mais lento a cada dia,
sem limite.

**Decisão: 2 tabelas de rollup novas, mantendo `DemandaSnapshot` como log bruto intocado**
(exatamente como Heder pediu: "mantenha a JOB... em DemandaSnapshot, mas crie uma rotina a mais
pra alimentar essa nova tabela"). Análise de 1 tabela vs. mais de 1:

- `DemandaAtual` — **1 linha por item** (upsert, chave = workItemId). Serve o painel **Fluxo de
  Demandas** por inteiro (histórico completo incluído: createdDate/closedDate de um item não
  mudam depois de definidos, então não precisa de nada "mês a mês" aqui) e as figuras "ATUAL" +
  o modal de Detalhes dos painéis de Agging/Backlog de Viabilidade.
- `DemandaMensal` — **1 linha por item + mês** (upsert, chave = workItemId+mes), só reescrita
  enquanto o mês corrente não vira. Serve o **histórico mensal** de Agging/Backlog de
  Viabilidade, que precisa saber "como estava o backlog naquele mês" — informação que
  `DemandaAtual` sozinha não tem, porque o estado de um item muda com o tempo.

Uma tabela só não dava pra cobrir os dois formatos sem redundância (Fluxo não precisa de
histórico mês a mês; Agging/Backlog precisam). Duas tabelas, cada uma do tamanho da sua real
necessidade: `DemandaAtual` fica sempre do tamanho da quantidade de itens (~1700, não cresce com
o tempo), `DemandaMensal` cresce ~1700 linhas/**mês** (30x mais devagar que o log diário atual).

`lib/job-captura.ts` foi reescrito: pra cada item capturado, grava 1 linha em `DemandaSnapshot`
(insert, como sempre), 1 upsert em `DemandaAtual` (chave workItemId) e 1 upsert em
`DemandaMensal` (chave workItemId+mês corrente). `lib/demandas-agregacao.ts` foi simplificado
(as funções de "pegar o mais recente" — `ultimoSnapshotPorItem`/`ultimoSnapshotPorItemEMes` —
saíram, porque as tabelas novas já vêm reduzidas por construção). `/api/demandas` e
`/api/demandas/aging-detalhe` foram reescritas pra ler das tabelas novas — o teto de segurança e
o aviso de truncamento (`avisoVolume`) da versão anterior **foram removidos**, porque não fazem
mais sentido: essas tabelas não crescem sem limite do mesmo jeito.

Sobre backfill retroativo: como observado por Heder, não tem como reconstruir `DemandaMensal`
pra meses passados a partir do Azure DevOps sem consultar o histórico de revisões de cada work
item (caro, não faz parte deste JOB). A tabela só começa a acumular histórico mensal a partir de
hoje em diante — preencher dados anteriores continua sendo o papel da interface de entrada
manual de histórico (REQ01.06, ainda não construída).

`npx tsc --noEmit` limpo depois de tudo isso.

**IMPORTANTE — migração pendente e acumulada:** o schema agora tem, sem migração aplicada ainda:
`etapa`/`descricao`/`classificacao` em `DemandaSnapshot`, os models `DemandaAtual`,
`DemandaMensal` e `FiltroPainelIndicadores`. Uma única rodada de
`npx prisma migrate dev --name rollup_e_ajustes_20260920` aplica tudo de uma vez.

**Pendências decorrentes:**
- Heder rodar a migração acima.
- Depois da migração, rodar "Executar agora" pra popular `DemandaAtual`/`DemandaMensal` pela
  primeira vez (o dashboard fica vazio até isso acontecer, já que não lê mais de
  `DemandaSnapshot`).
- Confirmar `Custom.Classificacao` contra um item real (assumido pelo padrão, não confirmado).
- Confirmar visualmente: título renomeado, exclusão do cliente interno no painel Agging, botão
  Salvar Filtros, colunas novas no modal de Detalhes.
- Heder ainda não rodou `scripts/inspect-devops-states.mjs` (classificação de
  Encerrada/Cancelada no Fluxo de Demandas segue provisória).
- UI de entrada manual de histórico (REQ01.06) — ainda o único caminho real pra dado retroativo.
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano.



## 2026-09-20 (cont.) — Diagnóstico do "sem dados" + Administração + entrada manual de verdade (REQ01.06)

Heder reportou 3 coisas na mesma mensagem: (1) a home ficou sem nenhum dado depois da
rearquitetura anterior; (2) a tela "Indicadores manuais" criada antes não atende o que ele pediu;
(3) 4 pedidos novos — aba de Administração, coluna `tipo` em usuário com acesso restrito, mover
JOB de captura pra dentro de Administração, e uma aba de entrada manual com sub-aba por painel
mensal.

**1. Diagnóstico do "sem dados":** conferido no disco (`prisma/migrations/`) que a migração
`20260920215424_rollup_e_ajustes_20260920` **já existe e está completa** (contém `DemandaAtual`,
`DemandaMensal`, `FiltroPainelIndicadores` e as colunas novas de `DemandaSnapshot`) — ou seja,
Heder rodou `npx prisma migrate dev` localmente depois da minha última mensagem. Não deu pra
confirmar via `prisma migrate status` nem via REST direto (`device_bash` não tem rota de rede
liberada pro binário do Prisma nem pra API do Supabase — só os proxies de npm/pip), então a
confirmação ficou só pela presença do arquivo de migração no disco. **Causa mais provável do
"sem dados": `DemandaAtual`/`DemandaMensal` nasceram vazias com a migração** — só passam a ter
linha depois de rodar "Executar agora" (ou o cron das 08:00) pela primeira vez após a migração.
**Ação pra Heder confirmar: abrir Administração → JOB de captura (novo caminho, ver item 3) e
clicar "Executar agora" de novo, se ainda não fez isso depois da migração.**

**2. Coluna `AllowedUser.tipo` + seção Administração:**
- `AllowedUser` ganhou `tipo String @default("user")` (valores esperados: `"adm"` | `"user"`).
- `lib/auth-server.ts` (novo): `getUsuarioAtual()` lê a sessão (via `getRouteClient`) e cruza
  com `AllowedUser.tipo` (via service client) — usado tanto no layout quanto nas rotas de API.
  `ehAdmin()` é o atalho booleano.
- `app/api/auth/me/route.ts` (novo): expõe `{ email, tipo }` do usuário logado, só pra a UI (
  `components/AppShell.tsx`) decidir se mostra o link "Administração" na navegação.
- `app/(app)/admin/layout.tsx` (novo): guarda de servidor — quem não é `tipo = "adm"` é
  redirecionado pra `/` mesmo digitando a URL direto (defesa em profundidade; esconder o link no
  menu sozinho não bloquearia acesso direto).
- `app/(app)/admin/page.tsx` (novo): landing da seção, hoje só lista "JOB de captura", preparada
  pra crescer.
- **JOB de captura mudou de rota:** `/job` → `/admin/job` (pasta antiga removida). As rotas
  `app/api/jobs/config` (GET/PUT), `app/api/jobs/execucoes` (GET) e `app/api/jobs/captura`
  (só o POST — o GET do cron continua liberado só por `CRON_SECRET`, sem sessão) agora exigem
  `ehAdmin()` — sem isso, esconder o link no menu não impediria alguém logado de chamar a API
  direto.
- `components/AppShell.tsx`: busca `/api/auth/me` ao montar; só renderiza a seção
  "Administração" (com o link pro `/admin`) quando `tipo === "adm"`. "Indicadores manuais"
  continua visível pra todo mundo (não é um recurso de administração, é dado de produto).

**IMPORTANTE — passo manual obrigatório:** o default de `tipo` é `"user"`. Depois de rodar a
migração, **ninguém** (nem o Heder) vai ver "Administração" até alguém marcar manualmente pelo
menos uma linha como admin direto no banco (Supabase Table Editor ou SQL):
`UPDATE "AllowedUser" SET tipo = 'adm' WHERE email = 'heder.martins@nstech.com.br';`

**3. Entrada manual de verdade (REQ01.06) — reescrita do zero:** a versão anterior de
`/indicadores/editar` (que reusava `components/PainelIndicadores.jsx`, o painel manual do
produto original) foi **substituída por completo** — não era o que Heder pediu. Nova página com
3 sub-abas, uma por painel do dashboard automático (Fluxo de Demandas / Agging de Viabilidade /
Backlog de Viabilidade), cada uma com formulário (mês + campos do painel + observação) e tabela
de lançamentos já feitos (editar/excluir).

Modelo de dados — **1 tabela única** `IndicadorManual` (campo `painel` como discriminador),
diferente da decisão de `DemandaAtual`/`DemandaMensal` (que são tabelas separadas): aqui o volume
é baixo por natureza (lançamento manual, poucas dezenas de linhas por produto/painel), então
3 tabelas quase idênticas só trocando o nome da coluna numérica não se justificam. Sem
granularidade de Cliente/Squad (dado histórico anterior ao rastreio por item) — decisão
explícita, documentada no schema.

- `app/api/indicadores-manuais/route.ts` (novo): GET (lista por produto+painel), POST (cria,
  upsert por `[produto,painel,mes]`), PUT (edita por id), DELETE (por id). Aberta a qualquer
  usuário logado (não é admin-only — é dado de produto).
- `lib/demandas-agregacao.ts`: novas `mesclarFluxoComManual`/`mesclarValorComManual` — mês com
  valor manual **sobrescreve** o automático nesse mês (o valor foi digitado de propósito).
- `app/api/demandas/route.ts`: busca `IndicadorManual` e aplica a mesclagem **só quando não há
  filtro de Cliente/Squad ativo** (dado manual não tem essa granularidade — misturar daria número
  errado num recorte). Com produto = "AMBOS", soma os dois produtos (contagens) ou tira a média
  das médias (aging) — aproximação aceitável pra dado histórico grosso, documentada no código.
  Os totais de Fluxo de Demandas passaram a ser somados **depois** da mesclagem (senão um mês só
  manual ficaria fora do total); "Aging/Backlog ATUAL" continuam vindo do snapshot vivo, sem
  influência do manual (que é só histórico).

**Nova migração pendente (ainda não rodada por Heder):** `AllowedUser.tipo`, enum
`PainelIndicador`, model `IndicadorManual` — tudo já no `schema.prisma`, falta
`npx prisma migrate dev --name administracao_e_manual_20260920`.

**Órfão, não removido:** `components/PainelIndicadores.jsx` e `app/api/painel-state/route.ts`
(o painel manual do produto original) não são mais referenciados por nenhuma tela — deixados no
código porque `AlertaConfig.fonte = PAINEL_MANUAL` ainda pode apontar pra lá (não confirmado se
algum alerta configurado usa essa fonte). Seguro de remover depois, quando confirmado que nada
mais usa.

`npx tsc --noEmit` limpo depois de tudo isso.

**Pendências decorrentes (atualizadas):**
- Heder rodar a migração `administracao_e_manual_20260920`.
- Marcar manualmente `tipo = 'adm'` pro(s) e-mail(s) que devem ver Administração (nenhum e-mail
  fica admin por padrão).
- Rodar "Executar agora" (em Administração → JOB de captura) se ainda não fez depois da migração
  anterior — é a causa mais provável do "sem dados" na home.
- Confirmar `Custom.Classificacao` contra um item real (ainda assumido).
- Heder ainda não rodou `scripts/inspect-devops-states.mjs`.
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano.


## 2026-09-20 (cont.) — Bug: `Custom.Classificacao` não existe, JOB parava com erro 400

Heder rodou "Executar agora" (Administração → JOB de captura) e a captura falhou por completo:
`TF51535: Cannot find field Custom.Classificacao` (erro 400 na chamada `wit/workitemsbatch`).
Confirma a suspeita que eu já tinha sinalizado como não confirmada: `Custom.Classificacao` era
uma suposição minha (padrão de nomenclatura dos outros campos custom deste org), nunca validada
contra um item real — e estava errada. Como o Azure DevOps rejeita o LOTE INTEIRO quando um único
campo pedido não existe, isso derrubava a captura dos ~1700 itens de uma vez, não só o campo
"Classificação".

**Correção aplicada:** removido `"Custom.Classificacao"` de `CAMPOS_SNAPSHOT` em
`lib/devops-client.ts` (comentado, com nota do motivo). O código que lê esse campo em
`lib/job-captura.ts` já tratava ausência com `?? null`, então não precisou de mudança — a coluna
`classificacao` simplesmente fica `null` até o campo certo ser confirmado e reincluído.

**Próximo passo pra achar o nome certo:** já existe `scripts/inspect-devops-fields.mjs` (lista
todos os campos de um item real de KMM4 e KMM5) — Heder ainda não rodou. Rodar
`node --env-file=.env scripts/inspect-devops-fields.mjs` e procurar na saída um campo que pareça
"Classificação" (provavelmente ainda `Custom.*`, mas com sufixo diferente do esperado). Assim que
confirmado, reincluir em `CAMPOS_SNAPSHOT` e no comentário do schema.

Esse mesmo script serve pra confirmar em definitivo o mapeamento dos outros campos custom
(Cliente, DataAberturaProduto, Etapa) — vale rodar mesmo já "funcionando", já que a suposição do
padrão de nomenclatura acabou de se provar não confiável.


## 2026-09-20 (cont.) — Confirmado: JOB rodando e dashboard exibindo dados

Heder confirmou: depois do fix do `id` faltante em `DemandaMensal` (bug sistêmico do
`randomUUID()`, ver entrada acima), "Executar agora" rodou com sucesso e a home já mostra os
indicadores (Fluxo de Demandas, Agging de Viabilidade, Backlog de Viabilidade) — ou seja, o
"sem dados" reportado no início desta sessão de trabalho estava mesmo ligado à captura que não
tinha rodado (e depois travava) desde a rearquitetura de `DemandaAtual`/`DemandaMensal`.

**Estado atual, consolidado:**
- Migração `20260920215424_rollup_e_ajustes_20260920` aplicada.
- Migração `administracao_e_manual_20260920` (AllowedUser.tipo, PainelIndicador,
  IndicadorManual) — Heder precisa confirmar se já rodou; sem ela, a seção Administração e a
  entrada manual não funcionam.
- JOB de captura funcionando (rodando sem `Custom.Classificacao`, campo removido por não
  existir — ver entrada de erro acima).
- Dashboard automático (home) exibindo dados reais pela primeira vez.

**Pendências que continuam em aberto (não confirmadas ainda por Heder):**
- Marcar `tipo = 'adm'` pro e-mail dele em `AllowedUser` (senão não vê a seção Administração,
  mesmo com a migração aplicada).
- Rodar `node --env-file=.env scripts/inspect-devops-fields.mjs` pra achar o reference name real
  do campo "Classificação" (e revalidar de quebra Cliente/DataAberturaProduto/Etapa, já que a
  suposição de padrão de nomenclatura se provou não confiável nesse caso).
- Rodar `scripts/inspect-devops-states.mjs` (classificação Encerrada/Cancelada no Fluxo de
  Demandas segue heurística provisória).
- Confirmar `CRON_SECRET` em produção no Vercel e limite de cron jobs do plano.


## 2026-09-20 (cont.) — 5 ajustes finos pós-entrega: filtro, layout, produto no manual, regra de mesclagem e mover pra Administração

**1. Exclusão de "KMM (INTERNO)" estendida ao Backlog de Viabilidade:** antes só o painel Agging
excluía esse cliente. Renomeei a constante `CLIENTE_EXCLUIDO_AGING` → `CLIENTE_EXCLUIDO_VIABILIDADE`
(escopo maior) e apliquei em `calcularBacklogViabilidade` e no `backlogAtual`/`agingAtual` de
`app/api/demandas/route.ts`. Fluxo de Demandas continua sem excluir (nunca foi pedido lá).

**2. Layout — 3 painéis numa linha só:** `app/(app)/page.tsx` tinha o Fluxo de Demandas em card
cheio, com Agging/Backlog num grid 2 colunas abaixo. Virou um único grid de 3 colunas
(`gridTemplateColumns: "1.6fr 1fr 1fr"`), Fluxo mais largo que os outros dois, todos na mesma
linha.

**3 e 5. Indicadores manuais — produto explícito + mudou pra dentro de Administração:** a tela
tinha um seletor de Produto, mas discreto (canto direito, sem rótulo) — reposicionei como campo
"Produto" com label, no topo, mesmo padrão visual dos outros filtros do sistema. Ao mesmo tempo,
por pedido de Heder, a tela **saiu de `/indicadores/editar` (livre pra qualquer logado) e virou
`/admin/indicadores-manuais`** — card novo na landing de Administração, ao lado do JOB de
captura. A API (`app/api/indicadores-manuais/route.ts`) agora exige `ehAdmin()` nos 4 métodos —
antes era aberta a qualquer sessão válida.

**4. Regra de mesclagem do manual mudou — não respeita mais Cliente/Squad, só Data:** Heder
reportou que um lançamento manual não refletiu no painel, e pediu explicitamente que o dado
manual ignore o filtro de Cliente/Squad (esse dado nunca teve essa granularidade mesmo) e passe a
respeitar SÓ o filtro de Data. Antes, a mesclagem em `app/api/demandas/route.ts` só rodava quando
`!cliente && squads.length === 0` — ficou sempre ligada agora, e o que filtra é comparar o "mes"
manual (`YYYY-MM`) com o intervalo `dataInicio`/`dataFim` (também truncado pra `YYYY-MM`) antes de
mesclar. `lib/demandas-agregacao.ts` teve o comentário da seção de mesclagem atualizado pra
refletir essa regra nova.

`npx tsc --noEmit` limpo depois de tudo (precisou de `rm -rf .next` no meio — cache antigo
apontando pra rota `/indicadores/editar` removida, resolvido).

**Pendências que continuam as mesmas de antes** (migração `administracao_e_manual_20260920`,
marcar `tipo='adm'`, rodar `inspect-devops-fields.mjs`/`inspect-devops-states.mjs`, confirmar
`CRON_SECRET`).


## 2026-09-20 (cont.) — Slider de Data, bug crítico no acesso a /admin corrigido

**Bug: tela de Administração quebrada (erro ao abrir /admin ou /admin/job).** Causa raiz: o
guard de servidor `app/(app)/admin/layout.tsx` chama `getUsuarioAtual()`, que usa
`getRouteClient()` (`lib/supabase-server.ts`) pra ler a sessão. Essa função foi escrita
originalmente só pra Route Handlers, onde escrever cookie é permitido — mas o `@supabase/ssr`
tenta re-gravar/rotacionar o cookie de sessão internamente sempre que chama `auth.getUser()`, e
`cookieStore.set(...)` sem proteção **estoura exceção** quando chamado de dentro de um Server
Component comum (não Route Handler nem Server Action) — que é exatamente o caso do layout.
Resultado: toda vez que um usuário abria `/admin/**`, a checagem de admin quebrava a página
inteira (erro 500), admin ou não.

**Correção:** os callbacks `set`/`remove` de `getRouteClient()` agora envolvem a gravação em
try/catch (silenciam o erro em vez de propagar) — é o padrão recomendado pelo próprio Supabase
pra uso em Server Components no App Router; o middleware já garante que a sessão é renovada a
cada request, então esse set/remove aqui nunca precisou de fato funcionar fora de um Route
Handler. Não muda nada pro uso já existente em rotas de API (onde o cookie realmente é
gravável e continua sendo gravado normalmente).

**Slider de intervalo no filtro de Data:** Heder mandou print de referência (slicer "Created
Date" do Power BI: 2 caixas de data + barra com dois cursores). Não havia lib de slider no
projeto — implementado do zero (`SliderData`, componente novo em `app/(app)/page.tsx`) com dois
handles arrastáveis via mouse. Os limites do slider (`min`/`max`) vêm de `filtros.dataMin` e
`filtros.dataMax`, novos campos calculados em `app/api/demandas/route.ts` a partir do menor/maior
`createdDate` de `DemandaAtual` pro produto selecionado (ignora cliente/squad de propósito, senão
os limites do slider ficariam mudando conforme esses outros filtros). Os dois inputs de data
(de/até) foram reagrupados num card próprio "CREATED DATE" com botão de limpar (borracha) e
recolher (chevron), acima da linha de filtros de Cliente/Squad.

`npx tsc --noEmit` limpo (o `rm -rf .next` de praxe não rodou dessa vez porque o Heder tinha
`npm run dev` ativo escrevendo no cache — sem problema, não precisou limpar porque nenhuma rota
foi removida nesta rodada).


## 2026-09-20 (cont.) — Números de destaque passam a ser "só o último mês em tela"

Heder pediu, depois de eu detalhar como os números 270/105/1 do Fluxo de Demandas eram
calculados: mostrar só o valor do ÚLTIMO MÊS visível no gráfico nos números de destaque, não mais
a soma do período inteiro selecionado.

Mudança em `app/api/demandas/route.ts`: `totais.abertas/encerradas/canceladas` deixaram de ser
`reduce` (soma de todos os meses da série) e passaram a ler só o último índice de
`fluxoComManual` (a série já com o manual mesclado). `totais.agingAtual`/`backlogAtual` também
mudaram de fonte: antes vinham de um cálculo "ao vivo" separado sobre `itensAtuais`
(`DemandaAtual` filtrado, sem olhar pra série mensal) — podiam divergir do que o próprio gráfico
desenhava no último ponto. Agora leem o último valor de `agingViabilidade`/`backlogViabilidade`
(as séries mensais, já mescladas com manual), garantindo que o número de destaque sempre bate
com o ponto mais à direita da linha/coluna.

Efeito colateral positivo: o código ficou mais simples (removida a computação separada de
`backlogAtual`/`agingsAtuais`/`agingAtual` a partir de `itensAtuais`) e mais consistente (só uma
fonte de verdade por painel, a série mensal, em vez de duas fontes que podiam discordar).

`npx tsc --noEmit` limpo.


## 2026-09-20 (cont.) — Heder reportou divergência nos números de setembro, script de comparação criado

Heder mandou 2 listas exportadas do Azure DevOps (abertas em setembro = 26, encerradas = 22) que
não batem com o painel. Sem acesso de rede a produção a partir daqui (`device_bash` não alcança
Azure DevOps nem Supabase), não dá pra fazer o diff linha a linha diretamente — criei
`scripts/comparar-mes.mjs` pra isso: reproduz exatamente a mesma WIQL/campos da captura de
produção (KMM4+KMM5, `Product Backlog Item`, mesma `classificarEncerramento`) e lista os itens
"abertos"/"encerrados-cancelados" de um mês, com a data em UTC e convertida pra BRT lado a lado.
Uso: `node --env-file=.env scripts/comparar-mes.mjs 2026-09`.

**Hipóteses levantadas (nenhuma confirmada ainda — dependem do Heder rodar o script e/ou o
`inspect-devops-fields.mjs`, que também segue pendente):**

1. **Fuso horário na contagem por mês.** `chaveMes()` (`lib/demandas-agregacao.ts`) agrupa por
   mês usando UTC (`getUTCMonth`). Um item criado perto da meia-noite em horário de Brasília
   (UTC-3) pode cair no mês seguinte em UTC — o script novo mostra as duas contagens lado a lado
   pra confirmar se é isso.
2. **Campo de "Data" de fechamento pode não ser `Microsoft.VSTS.Common.ClosedDate`.** A lista de
   "encerradas" que Heder mandou tem colunas que a captura atual nem busca (Classificação,
   Entrega, Data Produto, Data proposta Aceita) — a coluna "Data" que ele usa como referência de
   fechamento pode ser um campo custom diferente do que assumimos (mapeamento de
   `Microsoft.VSTS.Common.ClosedDate` pra "Closed Date" nunca foi confirmado — mesma situação que
   já pegou `Custom.Classificacao` antes). Reforça a necessidade de rodar
   `scripts/inspect-devops-fields.mjs`.
3. **Escopo de Area Path.** A captura só olha os 7 Area Paths configurados por produto em
   `lib/devops-projetos.ts` — se a exportação do Heder não tiver esse mesmo filtro (por exemplo,
   vier de uma área/board fora dessa lista), item apareceria na lista dele e não no painel.

Nenhuma dessas foi confirmada — só são as explicações mais prováveis dado o que já sabemos do
código. Próximo passo real depende do Heder rodar o script novo (e, se possível, o de campos)
e mandar a saída.

## 2026-09-20 (cont.) — Divergência de setembro: causa raiz confirmada (Area Path "Arquitetura" fora do escopo) + RN02.10 documentada

Heder rodou `scripts/comparar-mes.mjs 2026-09` e colou a saída completa: **110 abertas** (KMM4+KMM5)
e **86 encerradas / 0 canceladas**, com contagem UTC e BRT idênticas (110=110) — **hipótese 1
(fuso horário) descartada**, não há item mudando de mês por causa de UTC vs BRT-3.

Heder também confirmou explicitamente que o campo de fechamento usado na exportação dele É o
Closed Date (`Microsoft.VSTS.Common.ClosedDate`) — **hipótese 2 (campo errado) descartada**.

Comparando o print original do Heder (24 linhas visíveis, ele afirmou 26 no total, só KMM4) com a
saída do script (19 itens KMM4 no mês), sobraram 6 itens no print dele sem correspondência no
script: "Ajustes Mapas", "Criar lista de requisições Shopee", "Versionamento Meli Letsara",
"Versionar backend gzip" (os 4 sem Cliente preenchido), "Cancelar MDFe no Pcargas" (CONFIANCA) e
"Melhoria no aplicativo do checklist [ERS-PLATINUM]" (ERS, State=Cancelado).

Heder esclareceu duas coisas na resposta:

1. **Sobre o item ERS (cancelado):** mesmo cancelada, uma demanda deve continuar contando em
   "abertas" no mês em que foi criada — pediu pra isso virar regra explícita do indicador.
   Verificação no código (`calcularFluxoDemandas`, `lib/demandas-agregacao.ts`): a contagem de
   "abertas" **já não tem nenhum filtro por `state`** — todo item com `createdDate` no mês conta,
   cancelado ou não. Ou seja, **não havia bug**, o comportamento pedido já era o comportamento
   real. Mesmo assim, documentei isso como **RN02.10** com um comentário explícito no código,
   bem em cima do bloco que conta "abertas", pra deixar claro que a ausência de filtro de state
   ali é intencional e não deve ser "corrigida" no futuro por engano.

2. **Sobre os demais itens do print:** são de uma squad/Area Path chamada **"Arquitetura"**, que
   o filtro de captura **não cobre de propósito** (não é um dos 7 Area Paths configurados pra
   KMM4 em `lib/devops-projetos.ts`: Rangers, BeeSharp, Debitos Tecnicos, Melhorias, DreamTeam,
   Roadmap, EDI e Fast Track). Ou seja, **hipótese 3 (escopo de Area Path) confirmada como causa
   raiz** — não é bug, é escopo intencional. Heder confirmou o número correto de abertura de
   setembro é **22**.

**Reconciliação (aritmética minha, ainda não 100% fechada com Heder):** 26 (total do print) − 4
itens sem Cliente (os mais prováveis de serem "Arquitetura", por serem tarefas técnicas/infra sem
cliente associado) = 22, batendo exatamente com o número confirmado por Heder. Isso deixaria os
outros 2 itens flagados — "Cancelar MDFe no Pcargas" (CONFIANCA) e "Melhoria no aplicativo do
checklist [ERS-PLATINUM]" (ERS) — como possivelmente FORA da squad Arquitetura (já que têm
cliente real associado), o que deixaria uma lacuna de 3 entre o que o script captura (19) e o
alvo confirmado (22) mesmo somando esses 2 (19+2=21, ainda falta 1). Perguntei a Heder se esses 2
itens também são da squad Arquitetura ou se representam uma lacuna real de captura ainda não
explicada — resposta pendente.

**Nenhuma mudança de escopo foi feita** em `lib/devops-projetos.ts` — a exclusão da Arquitetura é
intencional segundo o próprio Heder, não deve ser adicionada à lista de Area Paths capturados.

`npx tsc --noEmit` limpo após o comentário de RN02.10 em `lib/demandas-agregacao.ts`.

## 2026-09-20 (cont.) — Contagem de abertas ainda abaixo do esperado (19 vs 22); filtro "Sem cliente" adicionado; script de diagnóstico item a item criado

Heder reportou que o painel ainda mostra 19 abertas em setembro, deveria ser 22, e apontou 3 itens
específicos que deveriam contar e (segundo ele) não estão: "Melhoria no aplicativo do checklist
[ERS-PLATINUM]" (cancelada) e dois itens "[Contra CT-e] - ..." sem Cliente preenchido.

**Verificação de código (não achei filtro que explique a exclusão):**
- `calcularFluxoDemandas` (RN02.10, já documentada) não filtra por `state` — cancelada já conta.
- A captura (`fetchPbisParaSnapshot`, `executarCaptura`) não filtra por `state` nem por `cliente`
  vazio — grava qualquer PBI dentro dos Area Paths configurados, cliente nulo incluso (coluna é
  `String?`, sem constraint).
- `/api/demandas` só filtra por Cliente/Squad quando o usuário efetivamente seleciona algo no
  dropdown — sem filtro nenhum (`cliente=""`, `squads=[]`), todo item do produto deveria contar.

Ou seja, o código não tem um filtro óbvio de state/cliente causando a exclusão — as duas hipóteses
que o Heder levantou (cancelada não conta, sem-cliente não conta) **não bateram** com o que o
código realmente faz. Isso deixa duas explicações mais prováveis, que só dá pra confirmar com
acesso direto a produção (que não tenho daqui): (a) esses itens específicos simplesmente ainda não
foram capturados pro Supabase (ex.: criados/alterados depois da última execução bem-sucedida do
JOB — o CRON_SECRET em produção ainda não foi confirmado, ver pendências), ou (b) algum filtro de
Cliente/Squad salvo (`Salvar Filtros`) está ativo na tela do Heder reduzindo o total sem ele notar.

**O que foi feito nesta rodada:**
1. Implementado o pedido concreto de normalizar cliente vazio: novo `SEM_CLIENTE = "Sem cliente"`
   em `lib/demandas-agregacao.ts`. O dropdown de Cliente (`filtros.clientes` em
   `app/api/demandas/route.ts`) agora inclui a opção "Sem cliente" quando existe pelo menos 1 item
   sem `Custom.Cliente` preenchido; selecioná-la filtra por `cliente IS NULL` em vez de igualdade
   de string. Aplicado nos 3 pontos que filtram por cliente: `/api/demandas` (queryAtual e
   queryMensal) e `/api/demandas/aging-detalhe`. Importante: isso é só o FILTRO — sem filtro de
   cliente selecionado, itens sem cliente já contavam normalmente nos totais antes desta mudança
   também (não era isso que causava o 19 vs 22).
2. Criado `scripts/checar-captura.mjs`: dado um termo de busca (trecho do título), busca o item na
   Azure DevOps (sem filtro de Area Path/State, pra não esconder nada) e cruza com o que está
   gravado em DemandaAtual no Supabase — mostra se o item está DENTRO/FORA do escopo de Area Path
   configurado, se já foi capturado, e se os dados gravados batem com a Azure DevOps agora. Uso:
   `node --env-file=.env scripts/checar-captura.mjs "Contra CT-e" "checklist"`. Pedido ao Heder
   rodar esse script pra decidir entre as hipóteses (a)/(b) acima antes de qualquer mudança de
   código nova — sem isso, qualquer fix seria um chute.

`npx tsc --noEmit` limpo.

## 2026-09-20 (cont.) — Diagnóstico com `checar-captura.mjs`: 2 dos 3 itens já capturados (dado estava desatualizado), ERS-PLATINUM continua fora por Area Path

Heder rodou `scripts/checar-captura.mjs "Contra CT-e" "checklist"`. Resultado:

- **Os 2 itens "[Contra CT-e]" (#43030, #43032):** JÁ ESTÃO em `DemandaAtual`, com os dados
  corretos (Backlog, sem cliente, squad DreamTeam — dentro do escopo configurado), `atualizadoEm`
  bem recente (2026-09-20T22:45). Ou seja, **não são um bug de filtro nem de regra** — o dado
  simplesmente estava desatualizado quando ele checou o painel antes (provavelmente porque esses
  itens foram criados em 14/09 e a captura só pegou eles numa execução mais recente do JOB). Uma
  vez capturados, `calcularFluxoDemandas` já conta os dois normalmente (sem filtro de cliente).
  **Ação: nenhuma mudança de código necessária aqui — só confirmar que o painel reflete o dado
  atual (pode exigir um refresh da tela / nova consulta à API).**

- **"Melhoria no aplicativo do checklist [ERS-PLATINUM]" (#41329):** CONTINUA fora do Supabase.
  Causa raiz confirmada: `System.AreaPath` desse item na Azure DevOps é **`KMM4`** (a raiz do
  projeto, sem nenhum time/squad atribuído) — não é subpath de nenhum dos 7 Area Paths
  configurados em `lib/devops-projetos.ts` (Rangers, BeeSharp, Debitos Tecnicos, Melhorias,
  DreamTeam, Roadmap, EDI e Fast Track). A `clausulaAreaPaths()` usa `UNDER`, que não pega um item
  sentado exatamente na raiz do projeto sem team atribuído. **Isso é diferente do que a explicação
  anterior de "squad Arquitetura" sugeria** — não é uma squad nomeada fora do escopo, é um item
  sem squad nenhuma atribuída. Como Heder pediu explicitamente que esse item conte em "abertas",
  fica uma decisão em aberto pra ele: (a) ampliar o escopo da captura pra também pegar itens sem
  team atribuído (`AreaPath = 'KMM4'` exato, além dos UNDER), o que pode trazer outros itens
  "órfãos" além deste; ou (b) corrigir o item na Azure DevOps atribuindo um team/Area Path válido
  a ele, o que já resolveria sem mudança de código. Pergunta feita ao Heder, nenhuma mudança de
  escopo foi feita ainda.

Achados incidentais (não fazem parte da investigação de setembro, vieram junto na busca por
"checklist"): #7511 (jan/2026, AreaPath fora do escopo) e #6840/#16349 (cancelados,
cliente=KMM (INTERNO), dentro do escopo, já capturados corretamente) — sem ação necessária.

## 2026-09-20 (cont.) — Captura ampliada pra itens sem Area Path, botão "Demandas Abertas" com detalhe, logo oficial

Heder vai corrigir o item ERS-PLATINUM (#41329) direto na Azure DevOps, mas pediu 3 coisas em
paralelo:

1. **Captura de itens sem team/Area Path atribuído.** Novo `clausulaAreaPathsComRaiz(project,
   areaPaths)` em `lib/devops-client.ts` — mesma cláusula UNDER de sempre, mais
   `[System.AreaPath] = '<project>'` (a raiz exata do projeto, sem subpath). Usada só em
   `fetchPbisParaSnapshot` (a captura que alimenta os indicadores) — `getBacklogAtivo` e
   `getRoadmapItems` continuam restritos aos times configurados, ninguém pediu mudar esses.
   Um item pego por essa cláusula extra grava `squad = "KMM4"` (ou "KMM5") em
   DemandaAtual/DemandaMensal — como o dropdown de Squad já lista os valores distintos
   capturados, isso já cria a opção "KMM4" no filtro automaticamente, sem precisar de nenhum
   sentinela/tratamento especial (diferente do que foi feito pra "Sem cliente").

2. **Botão "Demandas Abertas" + modal de detalhe no painel Fluxo de Demandas.** Botão no canto
   inferior direito do card (`app/(app)/page.tsx`), abre modal com a lista de itens que compõem o
   número "ABERTAS" exibido (mesmo mês que o KPI mostra — o último da série
   `fluxoDemandas.meses`). Nova rota `app/api/demandas/abertas-detalhe/route.ts`: aplica os
   mesmos filtros de Produto/Cliente/Squad/Data da tela + filtro de mês (`mes`, obrigatório) via
   `chaveMes(createdDate)`, sem filtro de State (RN02.10 — cancelada no mês continua contando).
   A tabela mostra o State de cada item e marca "CANCELADA" quando `classificarEncerramento`
   classifica como tal, pra deixar visível por que um item cancelado está na lista.
   Reaproveita o padrão de modal já usado no "Detalhes" de Agging de Viabilidade (mesmo estilo,
   mesma estrutura de overlay/tabela).

3. **Logo oficial.** Substituído o "kmm" em texto (Sora, cor laranja, simulando o wordmark) no
   header do Sidebar (`components/AppShell.tsx`) pela arte real enviada por Heder — salva em
   `public/logo-kmm.png`. Ícone `PanelLeft` (que ficava do lado do texto) removido, já que a
   logo real substitui os dois.

`npx tsc --noEmit` limpo depois de todas as mudanças.

## 2026-09-20 (cont.) — "Cancelar MDFe no Pcargas" é o mesmo caso do ERS: item órfão de squad, já coberto pela captura ampliada

Heder checou "Cancelar MDFe no Pcargas" (#43862) com `checar-captura.mjs`: State = "Backlog"
(bateria a regra dos painéis de Viabilidade), Cliente = CONFIANCA (não é o cliente excluído), mas
`AreaPath = "KMM4"` — exatamente a raiz do projeto, sem squad atribuída. Mesmo padrão do
ERS-PLATINUM (#41329) investigado antes: não é bug de regra (State/Cliente corretos), é item
"órfão" que o UNDER dos 7 times configurados nunca pegava.

**Boa notícia: já está coberto.** A mudança feita mais cedo hoje em `lib/devops-client.ts`
(`clausulaAreaPathsComRaiz`, que adiciona `[System.AreaPath] = '<project>'` à captura) resolve
esse caso genericamente — não é uma correção item a item, pega qualquer PBI sentado na raiz do
projeto sem squad, incluindo este. Não precisou de nenhuma mudança de código nova. Só falta uma
execução do JOB de captura pra esse item entrar em DemandaAtual/DemandaMensal e passar a contar
em Backlog/Agging de Viabilidade (state=Backlog, cliente≠KMM (INTERNO), então entra nos dois).

## 2026-09-20 (cont.) — Lote de 9 ajustes de UI no painel de indicadores

Heder pediu 9 ajustes de uma vez no painel de indicadores (`app/(app)/page.tsx`):

1-3. **Modal "Demandas Abertas": largura total, filtro por coluna, ordenado por Criado em.**
Criado um componente genérico `ModalDetalheDemandas` (substitui o modal de abertas que era
hard-coded) — largura `100%` do overlay (que já tem padding:20, então ocupa quase a tela toda),
uma linha de `<input>` de filtro por coluna abaixo do cabeçalho (substring case-insensitive sobre
o texto de cada coluna), e ordenação fixa por uma coluna default (`ordenarPadrao`), decrescente
(mais recente primeiro) — pra abertas, por "Criado em".

4. **Botão "Demandas Encerradas"**, mesmo layout/detalhamento do "Demandas Abertas" — usa o mesmo
`ModalDetalheDemandas`, com `ordenarPadrao="encerradoEm"`. Nova rota
`app/api/demandas/encerradas-detalhe/route.ts`: mesmos filtros de Produto/Cliente/Squad/Data (Data
continua filtrando por Created Date, igual ao resto da tela), filtra por mês de Closed Date +
`classificarEncerramento(state) === "encerrada"` (não inclui canceladas — essas já têm o número
"NEGADAS/CANC." separado). `ItemDetalheAbertas` renomeado pra `ItemFluxoDetalhe` (tipo
compartilhado pelos dois modais, mesmo formato de resposta).

5. **Altura fixa dos 3 painéis** (`ALTURA_PAINEL = 490`): cada card virou flex column com o
gráfico em `flex:1, minHeight:0` (era `height:260`/`height:200` fixo) — a altura extra de cada
card (linha de botão, comentário) é absorvida encolhendo só a área do gráfico, os 3 cards ficam
com a mesma altura total.

6-7. **Comentário "Obs.: Não está sendo considerado demandas internas KMM."** replicado em Agging
de Viabilidade e Backlog de Viabilidade, logo abaixo da descrição do painel — reforça em texto a
regra que já existe em código (`CLIENTE_EXCLUIDO_VIABILIDADE`).

8. **Botão "Detalhes" do Agging de Viabilidade** movido do topo (ao lado do título) pra base do
painel, mesmo padrão visual do botão "Demandas Abertas"/"Demandas Encerradas" no Fluxo.

9. **Barra de filtros (Cliente/Squad) ao lado da barra de Data**, alinhadas horizontalmente — as
duas ficavam empilhadas verticalmente antes; agora estão dentro de um `<div style={{display:flex}}>`
comum.

`npx tsc --noEmit` limpo depois de todas as mudanças.

## 2026-09-21 — Primeiro commit feito; push bloqueado por falta de credencial GitHub neste ambiente

Pedido de Heder: fazer o primeiro commit + push rumo à produção. Antes disso, corrigido um
problema real que ia quebrar o deploy na Vercel: faltava `"postinstall": "prisma generate"` em
`package.json` — sem isso, a Vercel instala dependências mas nunca gera o Prisma Client, e toda
chamada que usa o banco quebraria em runtime. Adicionado.

Removido também um `.git/index.lock` travado que impedia qualquer `git add`/`commit` (pedida e
concedida permissão de exclusão nesta pasta pro Heder, só pra esse arquivo).

Feito: `git config user.name/email` (só neste repo, não global) + `git add .` (conferido que
`.env`, `node_modules` e `.next` não entraram no stage) + commit inicial (70 arquivos, commit
`f88042e`).

**Push bloqueado:** `git push -u origin main` falhou com "could not read Username for
'https://github.com'" — este ambiente (a VM Linux isolada que o `device_bash` usa, montando só as
pastas conectadas) não tem nenhuma credencial de Git/GitHub configurada (nem `.gitconfig` global,
nem credential helper, nem `gh` CLI instalado) — as credenciais reais do Heder (GitHub
Desktop/VS Code/terminal do Windows) não são acessíveis a partir daqui. O commit já está pronto
localmente em `C:\Projetos\produto-hub`; falta só o Heder rodar `git push -u origin main` (ou usar
o GitHub Desktop) a partir do terminal/app real dele, onde a autenticação já existe.

## 2026-09-21 (cont.) — Push concluído (pelo Heder) e projeto criado na Vercel

`git log` mostra o repositório sincronizado com `origin/main` (commit `beb99a2` além do inicial
`f88042e`) — o push que eu não conseguia fazer daqui (sem credencial de GitHub neste ambiente)
foi concluído pelo próprio Heder, a partir do git dele. Projeto já importado na Vercel.

Próximo passo: configurar as variáveis de ambiente no painel da Vercel (Settings → Environment
Variables) e redeploy — nenhuma mudança de código necessária aqui, só configuração no dashboard.

## 2026-09-21 (cont.) — Deploy na Vercel com erro após Redeploy; popover "Vercel user not found" não é a causa

Heder reportou que, mesmo após adicionar as variáveis de ambiente e clicar em "Redeploy", o
deployment continua com status Error. O print enviado mostra de novo o popover "Vercel user not
found" (agora com "Redeployed by: hederlmjr-5310") — esse popover é só a Vercel avisando que não
achou conta Vercel vinculada ao autor do commit; não é a causa do erro de build, e reaparece em
qualquer deploy independente do resultado.

Conferido neste momento (via `git log`/`git status -sb`/`git fetch`): o repositório local tem 2
commits que NUNCA foram enviados ao GitHub (`git status` mostra `ahead 2` mesmo depois de
`git fetch`): `a9ac063` (commit vazio "dispara primeiro deploy") e `828cc03` (doc). O `origin/main`
real está parado em `beb99a2`. Confirmado que `beb99a2` já contém o fix do `postinstall`, então os
2 commits não enviados NÃO são a causa do erro de build atual (não mudam nada de código relevante)
— mas ficam pendentes de push pelo Heder pra manter o repositório em dia.

Sem o texto real do Build Log (Vercel → deployment → aba "Building"/"Logs"), não dá pra diagnosticar
a causa raiz do Error. Próximo passo: pedir esse log ao Heder antes de propor qualquer fix novo.

## 2026-09-21 (cont.) — Causa raiz do Error encontrada: `new Resend()` no topo do módulo quebrava o build

Build log real obtido (etapa "Collecting page data ..."):

```
Error: Missing API key. Pass it to the constructor `new Resend("re_123")`
  at .../api/alerts/check/route.js
Error: Failed to collect page data for /api/alerts/check
```

Causa: `lib/email.ts` instanciava o client do Resend assim que o módulo era carregado
(`const resend = new Resend(process.env.RESEND_API_KEY)`), e a lib do Resend lança exceção
imediatamente se a API key vier vazia/undefined. Como `RESEND_API_KEY` não está configurada na
Vercel (não existe conta Resend criada ainda), a etapa "Collecting page data" do build da Vercel
(que importa estaticamente as rotas, incluindo `app/api/alerts/check/route.ts`) quebrava o build
inteiro — mesmo sem nenhuma chamada de envio de e-mail acontecer de fato.

Fix: instanciação do Resend tornada preguiçosa (`getResendClient()`, só cria o client se
`RESEND_API_KEY` existir) + `enviarAlertaEmail` agora retorna `{ enviado, motivo? }` em vez de
lançar/travar quando a chave não está configurada — só loga um aviso e segue. Ajustado também
`app/api/alerts/check/route.ts` pra gravar `emailEnviado` com o valor real retornado, em vez de
sempre `true`.

Efeito prático: o build volta a funcionar mesmo sem `RESEND_API_KEY` configurada; quando o Heder
criar a conta/API key do Resend e configurar a variável na Vercel, o envio de e-mail passa a
funcionar normalmente sem precisar de nenhuma mudança de código.

`npx tsc --noEmit` limpo depois da mudança.

## 2026-09-21 (cont.) — 2º erro de build: rotas sem `dynamic = "force-dynamic"` sendo prerenderizadas

Push do fix do Resend concluído; novo build (commit `eff9291`) quebrou de novo, com outro erro na
etapa "Generating static pages":

```
Error occurred prerendering page "/api/demandas/filtro"
Error: supabaseUrl is required.
Error occurred prerendering page "/api/painel-state"
Error: supabaseUrl is required.
```

Causa: o App Router do Next.js tenta automaticamente gerar como página ESTÁTICA (no build, sem
nenhuma requisição real) qualquer rota GET que não use nenhuma API "dinâmica" (parâmetro
`request`, `cookies()`, `headers()`, `searchParams`). `app/api/demandas/filtro/route.ts` e
`app/api/painel-state/route.ts` são as únicas 2 rotas GET de toda a aplicação sem nenhum desses —
então o Next tentou "prerenderizar" as duas de verdade no build, chamando `getServiceClient()` →
`createClient(url, key)` fora do contexto de uma requisição real, num momento em que a env var
(pelo motivo que for da fase de "collecting/generating static pages" da Vercel) não estava
disponível igual estaria numa invocação serverless normal. Resultado: build inteiro quebrava de
novo, agora por um motivo diferente do Resend, mas do MESMO tipo de causa raiz (código de
servidor sendo executado durante o BUILD, não durante uma requisição real).

Fix aplicado em TODAS as 22 rotas de `app/api/**/route.ts(x)`: adicionado
`export const dynamic = "force-dynamic";` (com comentário explicando o motivo). Isso desliga a
otimização estática do Next pra essas rotas — elas nunca mais serão executadas em build, só em
runtime, a cada requisição real, que é o comportamento correto pra rotas que leem/gravam estado
compartilhado no Supabase/Azure DevOps. Antes só 5 rotas (as que usam `ehAdmin()`/`cookies()`
internamente) escapavam desse problema por acaso; agora todas escapam por design.

`npx tsc --noEmit` limpo depois da mudança. Build local completo não pôde ser testado neste
ambiente (sem acesso de rede pro binário SWC do Next — `getaddrinfo EAI_AGAIN registry.npmjs.org`,
limitação de rede desta VM isolada, não do código), mas a causa raiz bate exatamente com o
comportamento documentado do Next.js App Router (static optimization automática de route handlers
sem uso de API dinâmica) — validação final será o próprio deploy da Vercel.

## 2026-09-21 (cont.) — Deploy em produção com sucesso (commit 5e82341, status Ready)

Confirmado por print da Vercel: deployment do commit `5e82341` ("fix: força dynamic=force-dynamic
em todas as rotas de API") com status **Ready** (verde), branch `main`, tag **Production**, build
de 1m8s. Os 2 problemas de build (Resend instanciado no topo do módulo + rotas sem
`dynamic=force-dynamic` sendo prerenderizadas) estavam resolvendo o mesmo padrão de causa raiz:
código de servidor executando durante o BUILD em vez de em runtime request-time.

Aplicação está no ar. Pendências que ainda precisam de ação do Heder no painel (não são mudança de
código):
1. Confirmar se `DIRECT_URL` foi mesmo adicionada nas env vars da Vercel (a `DATABASE_URL` já
   estava lá desde antes; a que faltava era a `DIRECT_URL`, usada só pelo Prisma Migrate).
2. Configurar em Supabase → Auth → URL Configuration → Redirect URLs: adicionar o domínio de
   produção da Vercel + `/auth/callback` (senão o magic link de login não redireciona certo).
3. Garantir que pelo menos 1 linha em `AllowedUser` tenha `tipo = 'adm'` (necessário pra seção
   Administração aparecer) — ex.: `UPDATE "AllowedUser" SET tipo = 'adm' WHERE email = '...'`.
4. Conferir em Vercel → Settings → Cron Jobs se os 2 crons do `vercel.json` aparecem ativos.
5. Teste ponta a ponta em produção: login via magic link + rodar "Executar agora" (JOB de captura)
   na tela de Administração, pra confirmar que as credenciais do Azure DevOps/Supabase funcionam
   no ambiente da Vercel.
6. `RESEND_API_KEY` segue sem valor real (sem conta Resend criada ainda) — não bloqueia mais o
   build (fix aplicado), mas o envio de e-mail de alerta só vai funcionar quando essa conta/chave
   existir.

## 2026-09-22 — 3º erro: NEXT_PUBLIC_* marcadas como "Secret" na Vercel (não disponíveis no build/Edge)

Depois do deploy com sucesso (commit `5e82341`), o app em produção (`https://produto-hub-sigma.vercel.app`)
retornava `500 MIDDLEWARE_INVOCATION_FAILED` em toda página — reproduzido diretamente pelo Claude
Browser. Runtime log real:

```
[Error: Your project's URL and Key are required to create a Supabase client!]
```

Causa raiz: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` foram salvas na Vercel com
**Type = Secret** (print confirmou: "You can't reveal this value after saving... this variable
can't be changed to Config"). Variáveis `NEXT_PUBLIC_*` precisam ser inlineadas no código durante
o BUILD (é assim que o valor chega até o browser) — quando marcadas como Secret, a Vercel só libera
o valor pra Serverless Functions em runtime, NUNCA durante o build nem no Edge Middleware. Resultado:
o valor virava `undefined` tanto no bundle quanto no middleware (que roda no Edge), quebrando com
esse erro em toda requisição, mesmo tendo passado no build (o build não usa o middleware, só
compila ele). Não existe ganho de segurança em marcar `NEXT_PUBLIC_*` como Secret — esse valor já
vai parar no JS público do navegador de qualquer forma.

Fix: como a Vercel não permite converter Secret → Config numa variável já salva, é preciso
DELETAR e recriar as duas variáveis com Type = Config (mesmo nome/valor/escopo Production+Preview).
Não foi preciso nenhuma mudança de código — só configuração no painel. Depois de recriadas, precisa
de um novo deploy pra "gravar" o valor certo no build.

**Lição geral pro projeto:** nunca marcar variáveis `NEXT_PUBLIC_*` como Secret/Sensitive na Vercel —
usar sempre Config/Plain pra essas. Reservar Secret só pra variáveis server-only de verdade
(AZURE_DEVOPS_PAT, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL/DIRECT_URL, RESEND_API_KEY, CRON_SECRET).

## 2026-09-22 (cont.) — Login sem erro, mas e-mail do link mágico não chega

Depois de corrigir `SUPABASE_SERVICE_ROLE_KEY`, `/api/auth/request-link` passou a responder
`{ok:true}` sem erro (confirmado por Heder). Mas o e-mail com o link mágico não chegou.

A rota intencionalmente sempre responde `{ok:true}` (por design, pra não vazar quem está na
allowlist), então um `signInWithOtp` que falha silenciosamente (rate limit do Supabase, SMTP
padrão não configurado, etc.) não aparece nem como erro no navegador nem nos logs — o código
não checava o retorno `{ error }` da chamada. Adicionado log server-side (console.error) nesse
caso, e um console.log com o resultado de `isEmailAllowed`, só visível no Runtime Log da Vercel
(nunca na resposta ao cliente).

Suspeitas mais prováveis, a confirmar direto no Supabase:
1. E-mail sem SMTP customizado configurado usa o serviço padrão do Supabase, que tem limite de
   envio bem baixo (poucos e-mails/hora) — pensado só pra teste, não pra uso real.
2. Conferir Supabase → Authentication → Logs, pra ver se o pedido de OTP aparece e se tem erro.
3. Conferir se o e-mail realmente está em `AllowedUser` com o valor em minúsculas batendo (o
   código faz `.eq("email", email.toLowerCase())`).

## 2026-09-22 (cont.) — Causa raiz real de tudo: NEXT_PUBLIC_SUPABASE_URL com "/rest/v1" sobrando

Log do Supabase revelou o problema de fato: `GET .../rest/v1/rest/v1/AllowedUser → 404` — path
duplicado. O valor salvo em `NEXT_PUBLIC_SUPABASE_URL` tinha `/rest/v1` no final (provavelmente
copiado de um exemplo de endpoint REST na tela do Supabase, em vez do campo "Project URL" no topo
da página Settings → API). Como o supabase-js sempre completa a URL com `/rest/v1/...` (pra
tabelas) e `/auth/v1/...` (pro Auth), uma URL base já contendo `/rest/v1` quebra as DUAS coisas —
por isso `isEmailAllowed` sempre retornava `false` (a query pra conferir a allowlist ia pra um path
inexistente, 404), e por isso o link mágico nunca era enviado, mesmo sem erro aparente pro usuário
(a rota responde `{ok:true}` sempre, por design).

Fix: Heder corrigiu o valor na Vercel pra só `https://dcojvfhoskaxqhoxgadh.supabase.co` (sem
sufixo) e redeployou pelo painel. Confirmado por teste direto (Claude Browser): POST
`/api/auth/request-link` voltou 200 e a tela mostrou a mensagem de sucesso — aguardando
confirmação final do recebimento do e-mail na caixa de entrada do Heder.

**Lição pro projeto:** ao copiar a Project URL do Supabase pra qualquer env var, usar sempre o
campo "Project URL" no topo de Settings → API — nunca uma URL de exemplo/endpoint mostrada mais
abaixo na mesma página (essas já vêm com `/rest/v1`, `/auth/v1` etc. no final).

## 2026-09-22 (cont.) — Login em produção confirmado funcionando ponta a ponta

Heder recebeu o e-mail com o link mágico e conseguiu logar em produção
(`https://produto-hub-sigma.vercel.app`). Fecha a sequência de bugs de deploy desta rodada:
Resend instanciado no topo do módulo → rotas sem `dynamic=force-dynamic` sendo prerenderizadas →
`NEXT_PUBLIC_*` marcadas como Secret → `SUPABASE_SERVICE_ROLE_KEY` com valor ruim → `NEXT_PUBLIC_SUPABASE_URL`
com `/rest/v1` sobrando. App está no ar e o fluxo de autenticação funciona.

Próximo passo (retomando a lista de teste ponta a ponta): confirmar se a seção **Administração**
aparece no menu pro e-mail dele (depende do `UPDATE "AllowedUser" SET tipo = 'adm' ...` já ter
sido rodado) e, se sim, testar o botão "Executar agora" em Administração → JOB de captura.

## 2026-09-22 (cont.) — Teste ponta a ponta completo: sucesso

Após corrigir AZURE_DEVOPS_ORG/AZURE_DEVOPS_PAT na Vercel, "Executar agora" (JOB de captura) rodou
com sucesso em produção: 1833 itens capturados, status Sucesso. Login, seção Administração e
captura do Azure DevOps confirmados funcionando ponta a ponta em produção
(`https://produto-hub-sigma.vercel.app`).

Pendências que restam, todas não-bloqueantes (app já está operacional):
- Conferir em Vercel → Settings → Cron Jobs se os 2 crons do `vercel.json` aparecem ativos
  (captura diária 08:00 BRT + alerta 09:00 BRT seg-sex).
- Confirmar se `DIRECT_URL` foi mesmo adicionada (só é usada por `prisma migrate`, não afeta o
  app rodando — só importa se precisar rodar uma migração nova direto contra produção).
- `RESEND_API_KEY` segue sem conta real — e-mails de alerta não vão disparar até isso existir,
  mas não quebra mais nada (fix do 2026-09-21 já cobre isso).
- Conferir se os 3 painéis do dashboard (Fluxo de Demandas, Agging e Backlog de Viabilidade)
  mostram os números certos agora que os 1833 itens foram gravados.

## 2026-09-22 (cont.) — Troca de domínio na Vercel + ajuste do Site URL no Supabase

Heder renomeou o domínio principal na Vercel de `produto-hub-sigma.vercel.app` para
`produto-hub-nstech.vercel.app`. Isso quebrou o redirecionamento do link mágico: o e-mail passou
a levar pro domínio antigo/alternativo `produto-hub-nstech-produtomg.vercel.app` (um alias fixo
que a Vercel sempre mantém por trás do domínio customizado, ligado ao team/projeto).

Causa: o `emailRedirectTo` passado pro Supabase é o domínio certo (calculado via
`request.nextUrl.origin` em `app/api/auth/request-link/route.ts`), mas quando ele não bate com
nada configurado no Supabase, o Auth cai de volta no **Site URL** (campo separado da lista de
Redirect URLs, em Authentication → URL Configuration) — que ainda apontava pro domínio antigo.

Fix (feito por Heder, sem mudança de código): atualizado o campo **Site URL** no Supabase pra
`https://produto-hub-nstech.vercel.app`, e adicionado `https://produto-hub-nstech.vercel.app/auth/callback`
na lista de Redirect URLs. Confirmado corrigido.

**Lição pro projeto:** toda vez que o domínio de produção mudar na Vercel (customização ou domínio
próprio), tem 2 lugares pra atualizar no Supabase: Site URL (o principal, serve de fallback) e
Redirect URLs (lista de destinos permitidos pro `emailRedirectTo`) — os dois, não só um.

## 2026-09-22 (cont.) — Início do desenvolvimento: aba "Roadmap e Entregas" (Gantt por Epic/Feature)

Heder pediu pra refazer a aba "Roadmap e entregas" (que hoje mostra cards agrupados por trimestre,
vindos de `getRoadmapItems()`/`/api/roadmap`) como um Gantt por Epic, no estilo de um mockup que
ele mandou (swimlanes coloridas com sub-linhas, cabeçalho por período, barras horizontais por data).

**Regras de mapeamento definidas por Heder** (Azure DevOps → visual):
- Work item de topo = **Epic** (não PBI/Feature — esses já são usados noutras telas).
- Área/swimlane do Epic = `System.AreaPath`.
- Descrição da swimlane = `System.Description` do Epic (texto veio em HTML — precisa stripar tags).
- Itens dentro do roadmap = **Features filhas do Epic** (relação `System.LinkTypes.Hierarchy-Forward`,
  filtrando só `System.WorkItemType = 'Feature'` entre os filhos — um Epic pode ter outros tipos
  de link, ex. "Related", que não são filhos de verdade).
- Cabeçalho do Gantt = meses do ano (não mais trimestre).
- Datas de posicionamento das barras = `Microsoft.VSTS.Scheduling.StartDate` e `...TargetDate`,
  tanto do Epic quanto de cada Feature.
- Filtro de produto: só entram Epics com `Custom.Produto = 'KMM4'` (regra atual; campo já
  confirmado existir tanto em Epic quanto em Feature via script de diagnóstico).

**Campos confirmados via `scripts/inspect-epic.mjs`** (script novo, rodado pelo próprio Heder —
esse sandbox não tem rede pra `dev.azure.com` — contra o Epic #15057 "Integração SuperApp <=> KMM4
(Onda 3)" e suas 5 Features filhas): `Custom.Produto`, `Microsoft.VSTS.Scheduling.StartDate`,
`Microsoft.VSTS.Scheduling.TargetDate`, `System.Description`, `System.AreaPath`,
`System.LinkTypes.Hierarchy-Forward` (relação pai→filho).

**Decisão de arquitetura — rota nova, não reaproveitar `/api/roadmap`:** `/api/avisos/route.ts`
depende do shape atual de `/api/roadmap` (`{trimestres: {...}}`) — mudar esse contrato quebraria
os avisos. Por isso foi criada uma rota totalmente nova, `/api/roadmap/epicos`, só pro painel novo;
`/api/roadmap` e `getRoadmapItems()` continuam intactos, sem nenhuma mudança.

**O que foi implementado (v1, hardcoded, só pra validar o layout com o Heder):**
- `lib/devops-client.ts`: nova função `getEpicComFeatures(epicId)` — busca o Epic pelo endpoint de
  organização (`/_apis/wit/workitems/{id}?$expand=relations`, sem precisar saber se ele é do
  projeto KMM4 ou KMM5, já que IDs são únicos na org inteira), extrai os IDs dos filhos via
  `Hierarchy-Forward`, busca os dados completos deles em lote (`workitemsbatch`-style via
  `wit/workitems?ids=...&fields=...`) e filtra só os do tipo Feature. Inclui `textoSemHtml()` pra
  limpar o HTML de `System.Description`. Tipos novos: `EpicRoadmap` (com campo `produto`, vindo de
  `Custom.Produto`) e `FeatureRoadmap`.
- `app/api/roadmap/epicos/route.ts` (rota nova): por enquanto usa uma lista fixa
  `EPIC_IDS_V1 = [15057]` — o próximo passo, depois do layout aprovado, é trocar isso por uma WIQL
  `[System.WorkItemType] = 'Epic' AND [Custom.Produto] = '<produto>'` pra trazer todos os Epics do
  produto automaticamente. Filtra o resultado por `?produto=` (KMM4/KMM5/AMBOS) comparando com o
  `Custom.Produto` de cada Epic já carregado.
- `app/(app)/roadmap/page.tsx` (reescrita): novo componente `GanttRoadmap` — cabeçalho com os
  meses do intervalo (calculado a partir do menor Start Date e maior Target Date entre Epic e
  Features, ou um intervalo padrão de 6 meses se não houver nenhuma data); uma swimlane por Epic
  (rótulo = último segmento do Area Path); sub-linha com título + descrição do Epic; uma linha por
  Feature filha, com barra posicionada por `%` corrido de dias entre Start Date e Target Date
  (linhas sem as duas datas mostram um aviso ao invés de barra). Filtro de produto adicionado no
  topo da própria página (não só no seletor do header), no mesmo padrão visual (`kmm-seg`) usado
  no painel principal de indicadores.
- `scripts/inspect-epic.mjs` (novo): script de diagnóstico standalone (`node --env-file=.env
  scripts/inspect-epic.mjs <id> [--filhos]`) que imprime todos os campos de um work item e, opcionalmente,
  de todos os filhos via Hierarchy-Forward — foi assim que os nomes de campo acima foram confirmados.

**Verificado:** `npx tsc --noEmit` limpo depois de todas as mudanças acima (`npm run build` completo
não terminou a tempo neste sandbox — sem sinal de erro até onde rodou; Heder deve conferir o Build
Log da Vercel como sempre, depois do push).

**Pendente (esperado, ciclo iterativo já combinado com Heder):** essa é a v1, propositalmente só
com o Epic #15057, pra refinar o layout visual antes de generalizar pra WIQL por produto (todos os
Epics do KMM4, depois todos do KMM5).

## 2026-09-23 — Backlog registrado: "F02 - Road Map" (documento de requisitos, v1.0, Heder)

Heder mandou um documento de requisitos formal (`F02 - Road Map.pdf`) com o pedido explícito de
só **registrar na fila** por enquanto (não implementar ainda — segue em paralelo com a seção
"Sprints alocadas", que está aguardando o diagnóstico do item 31537). Resumo interpretado do
documento, item por item, pra virar checklist quando chegar a vez:

**Contexto/DoD do documento:** a v1 do roadmap (Epic #15057 fixo) foi só pra validar o layout;
o objetivo final é ter o painel espelhando o planejamento real do Azure DevOps por squad/produto
(KMM4 e KMM5), com carga de dados real (não mais 1 Epic hardcoded).

**1) Filtro de produto duplicado** — o filtro que acabei de adicionar no topo da página (commit
`5ec076e`) duplica o seletor do header (`ProdutoSwitcher` em `AppShell.tsx`). Heder pediu pra
remover a camada de baixo (a da página) e manter só o do header.

**2) Agrupamento por AREA (cor de borda)** — cada Epic deve ter uma cor de borda própria,
correspondente à sua `System.AreaPath`; as Features filhas daquele Epic replicam a mesma cor
(hoje todas as barras são só laranja/preto, sem diferenciação por área). Precisa de uma paleta
fixa (ou hash determinístico da string do Area Path → cor) já que no futuro vão existir vários
Epics/áreas simultâneos, não só 1.

**3) Interações Epic/Feature:**
   - Remover a descrição do Epic da visualização inicial (hoje aparece direto na sub-linha);
     colocar um botão "expandir" na borda superior do bloco do Epic que abre um MODAL com a
     descrição.
   - Permitir colapsar/expandir as Features do Epic (efeito de slide in/out); o bloco do próprio
     Epic deve continuar sempre visível mesmo com as features colapsadas.
   - Cor da barra da Feature conforme o `State`: Done = verde, New = cinza, In Progress = azul
     (hoje toda barra de Feature é laranja fixo, sem diferenciar por status).
   - Criar um filtro de **Area Path** dentro da própria página (esse é filtro novo, diferente do
     de produto do item 1 — este continua).

**4) Identidade visual** — redesenhar a aba pra ficar próxima do protótipo anexado no documento:
cards de estatística no topo (Entregas na visão / Em andamento / Progresso médio / Horizonte),
painel "Plano de entregas" com colunas por mês agrupadas em trimestre (Q3/Q4), barra de progresso
com % concluído dentro da própria barra, chip de responsável, legenda de status com bolinha
colorida (No prazo/Atenção/Atrasado) e rodapé com texto + "Atualizado em".

**Ordem combinada:** primeiro fechar "Sprints alocadas" (aguardando Heder rodar
`node --env-file=.env scripts/inspect-epic.mjs 31537` e colar o resultado), depois entrar nesse
backlog do Road Map na ordem 1→2→3→4 listada acima.

## 2026-09-23 (cont.) — Seção "Sprints alocadas" + alternância de visão (Road Map / Sprints)

Segunda parte do painel "Roadmap e Entregas": uma tabela de Tasks alocadas por sprint, no estilo
do protótipo que o Heder mandou (Sprint como cabeçalho, colunas Resp./Status/Prioridade/SP
Estimados/SP Real, linha de soma no rodapé), com um filtro de visão no topo da página pra alternar
entre "Road Map" (o Gantt já existente) e "Sprints" (a tabela nova) — só uma seção fica visível
por vez.

**Diagnóstico rodado pelo Heder contra a Task #31537** ("Ajuste cadastro de pessoas", KMM5) revelou
duas diferenças importantes em relação ao protótipo original e ao que foi feito pro Epic:
- **Não existe campo "Tipo"** (Recurso/Qualidade/Bug) numa Task desse projeto — não achei
  `Custom.Tipo` nem nada parecido no dump de campos. Decisão do Heder: remover essa coluna da v1
  (não usar Tags nem outro campo por enquanto).
- **Task não tem Story Points** — esse campo existe em Feature/PBI, não em Task. Decisão do Heder:
  usar `Microsoft.VSTS.Scheduling.Effort` como "SP Estimados" e
  `Microsoft.VSTS.Scheduling.CompletedWork` como "SP Real" (#31537 tem Effort=20, CompletedWork=3).
- `produto` da Task vem de `System.TeamProject` (KMM4/KMM5 direto), não de `Custom.Produto` — esse
  campo não veio preenchido pra Task (ao contrário do Epic, que tem `Custom.Produto`).
- Sprint exibido = `System.IterationLevel3` (ex.: "Sprint 8.16"), com fallback pro
  `System.IterationPath` completo se não vier.
- `System.AssignedTo` traz `displayName` + `imageUrl` (avatar) prontos — usado direto no chip do
  responsável.

**Prioridade (`Microsoft.VSTS.Common.Priority`, número 1–4):** mapeado com a convenção padrão do
Azure DevOps (1=Crítica, 2=Alta, 3=Média, 4=Baixa) — **não confirmado explicitamente com o Heder**,
é só a leitura usual desse campo; ajustar se a régua real do time for diferente.

**Implementado:**
- `lib/devops-client.ts`: `getTasksAlocadas(taskIds)` (V1 hardcoded: `[31537]`) + tipo `TaskAlocada`.
- `lib/kmm-theme.ts`: novo helper `corDeEstadoDevOps(state)` — mapeia por palavra-chave (não por
  lista fixa de valores) pra cobrir estados em PT ou EN de squads diferentes. Pensado pra também
  ser reaproveitado no ajuste de cor das barras de Feature no Gantt (pedido no F02 - Road Map,
  seção 3 — ainda não fiz essa parte, só deixei o helper pronto).
- `app/api/roadmap/tarefas/route.ts` (rota nova).
- `app/(app)/roadmap/page.tsx`: filtro de visão (Road Map / Sprints) no topo da página, e o
  componente `SprintsAlocadas`.

**Verificado:** `npx tsc --noEmit` limpo.

**Pendente (esperado, mesmo ciclo iterativo do Gantt):** essa é a v1 só com a Task #31537; depois
de aprovado o layout, trocar a lista fixa de IDs por uma WIQL pela sprint atual + squad. Segue
valendo a ordem combinada: próximo passo depois disso é o backlog do "F02 - Road Map" (registrado
mais acima), 1→4.

## 2026-09-23 (cont.) — F02 - Road Map: refinamento visual implementado (itens 1–4)

Aplicados os 4 blocos registrados no backlog do "F02 - Road Map" (ver entrada acima), todos na
tela de Road Map (visão "roadmap" dentro da aba "Roadmap e entregas"):

**1) Filtro de produto duplicado** — removido o filtro que eu tinha colocado no topo da página
(commit `5ec076e`); agora só existe o seletor de produto do header (`AppShell.tsx`).

**2) Cor de borda por AREA** — `corDaArea(areaPath)` (novo, em `lib/kmm-theme.ts`): hash
determinístico da string do Area Path numa paleta fixa de 10 cores (`PALETA_AREA`) — a mesma área
sempre cai na mesma cor, sem precisar mapear cada uma manualmente. Aplicado como borda esquerda no
bloco do Epic (5px) e replicado em cada Feature filha (4px), como pedido.

**3) Interações Epic/Feature:**
   - Descrição do Epic saiu da visualização inicial; agora tem um botão "Expandir" flutuando na
     borda superior do bloco do Epic que abre um modal (`ModalDescricaoEpic`) com a descrição.
   - Features colapsáveis por Epic (botão "Ocultar/Mostrar N features"), com efeito de slide via
     `grid-template-rows` animado (0fr ↔ 1fr) — sem precisar medir altura em JS. O bloco do Epic
     em si nunca some, só a lista de Features.
   - Barra da Feature agora usa `corDeEstadoDevOps(f.state)` (o mesmo helper criado pra Sprints)
     em vez de laranja fixo — cobre a regra Done=verde/New=cinza/In progress=azul por palavra-chave.
   - Filtro de Area Path novo dentro da página (dropdown, dentro do card "Plano de entregas"),
     junto com a legenda de status.

**4) Identidade visual** — página redesenhada próxima do protótipo novo: 4 tiles de estatística
(Entregas na visão / Em andamento / Progresso médio / Horizonte — todos calculados a partir dos
Epics exibidos, não hardcoded), card "Plano de entregas" com legenda de status (bolinha colorida
No prazo/Atenção/Atrasado) e cabeçalho de 2 níveis (trimestre agrupando os meses), barra do Epic
com "NN% concluído" escrito dentro + marcador circular na ponta, e rodapé com
"Planejamento consolidado de {produto}" + "Atualizado em {data}".

**Métricas calculadas (não são campos nativos do Azure DevOps — heurísticas, documentando a regra):**
- Progresso do Epic = % de Features filhas com State "concluído" (`estadoIndicaConcluido()`, por
  palavra-chave — mesma lógica do `corDeEstadoDevOps`). Sem Features, usa o State do próprio Epic.
- Status de prazo (No prazo/Atenção/Atrasado) = mesma fórmula já usada em `getRoadmapItems()` pro
  roadmap antigo por trimestre (baseada em dias até o Target Date + progresso), reaproveitada aqui
  pra manter os dois painéis consistentes.
- "Em andamento" (tile) = Epics com progresso entre 1% e 99%. "Horizonte" = primeiro e último
  trimestre cobertos pelo período calculado dos Epics exibidos.

**Também:** `getEpicComFeatures()` agora também extrai `responsavel` (System.AssignedTo) do Epic,
usado na sub-linha "{produto} · {responsável}".

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-23 (cont.) — "Sprints KMM5": generalizado de 1 item fixo pra WIQL real (Task + Bug)

Depois de validar o layout da v1 (só a Task #31537), Heder pediu pra trazer TODOS os itens de
verdade: Work Item Type IN ('Task', 'Bug'), só do projeto KMM5, a partir da Sprint 8.16 em diante.
Título da visão mudou de "Sprints" (genérico) pra "Sprints KMM5".

**`getTasksAlocadas(project, sprintMinima)` reescrita** (era `getTasksAlocadas(taskIds: number[])`):
- Agora roda uma WIQL de verdade (`WorkItemType IN ('Task','Bug')`, `TeamProject = 'KMM5'`,
  `State NOT IN ('Removed')`) em vez de buscar uma lista fixa de IDs, e busca os resultados em
  lotes de 200 via `workitemsbatch` (mesmo padrão já usado em `fetchPbisParaSnapshot`).
- **Assunção pra não puxar o histórico inteiro do projeto:** a WIQL restringe
  `[System.IterationPath] UNDER 'KMM5\\2026'` — exclui anos anteriores, que não interessam pra
  "sprint 8.16 em diante". Se um dia precisar enxergar sprint de outro ano, ajustar aqui.
- **Filtro de sprint mínima é numérico, não textual:** "Sprint 8.16" vira `{major:8, minor:16}`
  via regex, e a comparação é `major` primeiro depois `minor` — ordenação por string erraria (ex.:
  "Sprint 8.2" > "Sprint 8.16" alfabeticamente, mas 8.2 é uma sprint ANTERIOR a 8.16). Item cujo
  `IterationLevel3` não bate no formato "N.M" é excluído (tratado como sem sprint aplicável).
- Novo campo `tipo` no retorno (`System.WorkItemType`: "Task" ou "Bug") — com Task e Bug misturados
  na mesma lista, essa coluna volta a fazer sentido (diferente da tentativa anterior de
  "Recurso/Qualidade/Bug", que não tinha campo real por trás).

**Rota `/api/roadmap/tarefas`** não lê mais `?produto=` — fixa em KMM5 (`PROJETO = "KMM5"`,
`SPRINT_MINIMA = {major:8, minor:16}` como constantes no topo do arquivo, fáceis de ajustar depois).
Essa visão agora é independente do seletor de produto do header.

**Página:** título da seção mudou pra "Sprints KMM5" (heading dedicado, antes do card por sprint);
coluna "Tipo" de volta na tabela (chip Task=azul/Bug=vermelho); grupos de sprint ordenados
numericamente (não mais `Array.sort()` alfabético); cada card de sprint agora mostra a contagem de
itens no cabeçalho.

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-28 — Road Map: tira o Epic travado, traz todos; Sprints: filtros, colapso, área, export

**Road Map — generalização do fetch de Epics.** Até aqui o painel só trazia o Epic #15057, fixo
(`EPIC_IDS_V1`), usado pra validar o layout. Heder pediu pra tirar esse trava e trazer TODOS os
Epics que batem com as regras da visão.

- **Nova `getEpicIds(produtos, projetos)`** em `lib/devops-client.ts`: WIQL
  (`WorkItemType = 'Epic'`, `State NOT IN ('Removed')`, `Custom.Produto IN (...)`) rodada uma vez
  por `TeamProject` em `projetos`, em paralelo, resultado deduplicado (`Set`).
  **Por que consultar os dois projetos (KMM4 e KMM5) sempre, e filtrar por `Custom.Produto`
  depois:** um Epic pode ter `Custom.Produto = 'KMM4'` mesmo morando tecnicamente no TeamProject
  KMM5 — quem decide se ele entra na visão de um produto é o campo `Custom.Produto`, não o
  TeamProject onde o item vive. Confiar só em "TeamProject = produto" esconderia Epics.
  **Decisão técnica (minha, não pedida pelo Heder):** cheguei a escrever uma versão chamando o
  endpoint de WIQL no nível de ORGANIZAÇÃO direto (`_apis/wit/wiql` sem `/project/`), mas reverti
  pra reusar o `queryWorkItems(wiql, project)` já testado em produção há meses (project-scoped) —
  esse sandbox não tem rede pra validar uma chamada nova, e o helper existente já é comprovado.
- `app/api/roadmap/epicos/route.ts` reescrita: chama `getEpicIds(produtos, [KMM4, KMM5])` e busca
  `getEpicComFeatures(id)` pra cada Epic encontrado, sem mais filtrar por produto depois (a
  WIQL já filtra).

**Sprints — sete pedidos nesta rodada:**

1. **Filtro de Sprint** (dropdown "Todas as sprints" + lista ordenada numericamente via
   `chaveOrdenacaoSprint`, reaproveitando a mesma lógica de parse major.minor já usada pro filtro
   de sprint mínima).
2. **Colapsar/expandir cada bloco de sprint**: `useState<Record<string,boolean>>` local
   (`abertos`), header do card virou `<button>` com `ChevronUp`/`ChevronDown`, mesmo truque de
   `grid-template-rows` (0fr ↔ 1fr) + `overflow:hidden` já usado nas Features do Epic (Road Map).
3. **Removida a foto/avatar da coluna Resp.** — agora é só o nome (texto simples), sem `<img>`
   nem círculo-placeholder.
4. **Filtro por Área** (dropdown, a partir de `AreaPath` distintos nas tasks carregadas).
5. **Coluna Área no relatório**: nova coluna entre Título e Resp. (`COLUNAS_SPRINT` passou de 7
   pra 8 colunas: `"1fr 150px 160px 140px 110px 90px 110px 110px"`), mostrando só o último
   segmento do AreaPath (`.split("\\").pop()`).
   → Exigiu adicionar `System.AreaPath` em `CAMPOS_SPRINT_TASK` e `areaPath: string` em
   `TaskAlocada` (lib e página), preenchido em `getTasksAlocadas`.
6. **Filtro de produto volta a valer pras Sprints** (reversão explícita de uma decisão da rodada
   anterior, onde a visão tinha sido deliberadamente desacoplada do seletor de produto do header).
   `/api/roadmap/tarefas` volta a aceitar `?produto=` (KMM4/KMM5/AMBOS — AMBOS busca os dois
   projetos em paralelo e junta o resultado); a página volta a incluir `produto` nas deps do
   `useEffect` de fetch. Título da seção agora é dinâmico: "Sprints {produtoLabelFooter}".
   **Risco em aberto, documentado no código:** `SPRINT_MINIMA = {major:8, minor:16}` foi calibrada
   em cima do padrão de sprint do KMM5 ("Sprint 8.16"). Não confirmamos se o KMM4 usa o mesmo
   formato "N.M" — se não usar, `getTasksAlocadas` simplesmente não vai casar nenhum item do KMM4
   (fica vazio, não traz dado errado). Precisa validar com o Heder assim que ele olhar dados reais
   do KMM4 nessa visão.
7. **Botão "Exportar Excel"**: usa o pacote `xlsx` (já era dependência do projeto, só usado antes
   pra IMPORT server-side em `app/api/clientes/import/route.ts`) — agora também client-side, via
   `import("xlsx")` dinâmico dentro do handler de clique (não import estático no topo do arquivo),
   pra não engordar o bundle inicial da página com uma lib pesada que só é carregada se o botão for
   clicado. Exporta exatamente as linhas visíveis (`tarefasExibidas`, já filtradas por sprint/área/
   produto), incluindo a coluna Área, pro arquivo `sprints-{produto}-{data}.xlsx`.

**Verificado:** `npx tsc --noEmit` limpo (sem erros, só aviso de versão do npm).

## 2026-09-28 (cont.) — Road Map: troca a regra de filtro dos Epics (Custom.Produto → "Item de Road Map Estratégico" = Sim)

Heder pediu pra substituir a regra de consulta dos Epics: em vez de olhar `Custom.Produto`, olhar
só o campo de negócio "Item de Road Map Estratégico" marcado como "Sim".

**Campo confirmado por Heder (não dava pra adivinhar):** é um campo do tipo **picklist de
string**, e por isso o nome de referência é um **GUID**, não um nome legível:
`Custom.44b378c0-6c3f-4478-8693-c16e44f9928b`. Guardado como constante
`CAMPO_ITEM_ROADMAP_ESTRATEGICO` no topo de `lib/devops-client.ts`, perto de `getEpicIds`.

**`getEpicIds` reescrita:**
- Assinatura mudou de `(produtos, projetos)` pra só `(projetos)` — não recebe mais lista de
  produtos, porque a regra não depende mais de `Custom.Produto`.
- WIQL agora é: `WorkItemType = 'Epic'`, `State NOT IN ('Removed')`, e
  `[Custom.44b378c0-6c3f-4478-8693-c16e44f9928b] = 'Sim'` — roda por TeamProject em `projetos`,
  igual antes (mesmo padrão `queryWorkItems` já testado, sem WIQL de organização).

**`app/api/roadmap/epicos/route.ts`:** como a regra de negócio (Custom.Produto) saiu da consulta,
o seletor de produto do header (`?produto=`) agora tem outro papel aqui: em vez de filtrar por
`Custom.Produto`, ele restringe **quais TeamProjects são consultados** — "KMM4" só olha o
TeamProject KMM4, "KMM5" só KMM5, "AMBOS" olha os dois. **Decisão minha (não pedida
explicitamente):** o Heder só pediu pra trocar a regra do campo; a escolha de continuar
respeitando o seletor de produto do header (agora via TeamProject em vez de Custom.Produto) foi
pra não quebrar o comportamento existente da tela. Se ele quiser que a aba Road Map ignore o
seletor de produto e sempre traga TUDO que estiver marcado "Sim" (nos dois projetos, sempre),
é só avisar que reverto essa parte.

O campo `produto` (Custom.Produto) continua sendo retornado por `getEpicComFeatures` e exibido
na sub-linha do Epic na tela — só parou de ser critério de filtro, não sumiu do dado.

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-28 (cont. 2) — Painel "Esforço alocado por Sprint" (gráfico de barras por dev)

Heder pediu um botão novo na aba Sprints, ao lado dos filtros, que abre um painel com um gráfico
de esforço alocado por sprint (mandou um rascunho/mockup mostrando o resultado esperado).

**Botão** "Esforço por sprint" (ícone `BarChart3`), ao lado do "Exportar Excel", na mesma barra de
filtros da aba Sprints.

**Painel `PainelEsforcoPorSprint`** (mesmo padrão visual/overlay do `ModalDescricaoEpic` já
existente, clique fora fecha):
- Filtro de Área no canto superior esquerdo do painel (`<select>`), começa vazio ("Selecione uma
  área…"). **O gráfico só é plotado depois que uma área é escolhida** — sem área selecionada,
  mostra um aviso no lugar do gráfico (pedido explícito).
- Usa **todas** as tarefas carregadas pro produto do header (`tarefas`, não `tarefasExibidas`) —
  ou seja, o gráfico sempre mostra todas as sprints de uma vez, igual ao rascunho enviado,
  independente do filtro de Sprint que estiver ativo na tabela por trás do botão.
- Gráfico de barras (recharts `BarChart`), eixo X = Sprint (rótulo sem o prefixo "Sprint ", só o
  número — "8.17" em vez de "Sprint 8.17", pra bater com o rascunho), valor = soma do campo
  Effort (`spEstimados`, mesmo campo já usado como "SP Estimados" na tabela — Task/Bug não tem
  Story Points nativo, decisão de 2026-09-23) por desenvolvedor.
- **Uma `<Bar>` por dev encontrado na área filtrada** — como cada `<Bar>` do recharts já renderiza
  lado a lado (não empilhado) por padrão dentro de cada categoria do eixo X, isso já entrega
  exatamente o pedido ("cada dev dentro da sprint deve ser uma barra, lado a lado, não
  agrupada/empilhada"), sem precisar de configuração especial.
- Sprints ordenadas numericamente (reaproveita `chaveOrdenacaoSprint`, mesma função já usada na
  tabela de Sprints).
- Valor numérico no topo de cada barra (`label` do recharts), igual ao rascunho enviado.

**Cor por dev — `corDoDev()` nova em `lib/kmm-theme.ts`:** mesmo princípio de hash determinístico
do `corDaArea()` já existente (mesmo dev sempre cai na mesma cor, mesmo trocando a Área/quantidade
de devs no gráfico — "a cor segue a identidade, não a posição"), mas usando a paleta categórica
de 8 cores validada pela skill de dataviz (ordem fixa blue/orange/aqua/yellow/magenta/green/
violet/red, escolhida pra distinção sob daltonismo) em vez da paleta de 10 cores já usada pra Área
(`PALETA_AREA`) — são conceitos diferentes (Área vs Dev) e não deveriam compartilhar a paleta.

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-28 (cont. 3) — Nova aba "Comitês" no painel "Roadmap e Entregas"

Heder mandou um print de um dashboard Power BI existente ("Demandas Programadas") e pediu uma
terceira aba, "Comitês", ao lado de "Road Map" e "Sprints", com uma lista parecida.

**Duas perguntas feitas antes de implementar (a frase "com base no campo X" tinha leituras
diferentes possíveis, e o print tinha uma coluna cortada):**
1. Colunas extras além de Data Comitê/Título/Cliente → Heder escolheu **PO, Status e Área**
   (Prioridade ficou de fora).
2. Regra de inclusão do campo de data (`Custom.443622e0-6ab8-4ae5-9371-612b44a8fb1d`) → Heder
   confirmou que é **filtro de inclusão mesmo** (só entra o PBI que já tem essa Data de Comitê
   preenchida), não "todo PBI em aberto, mostrando a data quando tiver" (apesar do print de
   referência ter uma linha em branco — provavelmente uma particularidade do relatório Power BI
   existente, não a regra pedida pra essa tela nova).
3. Confirmado também: excluir PBIs já concluídos/fechados dessa lista.

**`getDemandasComite(projetos)` nova em `lib/devops-client.ts`:**
- WIQL por TeamProject (KMM4 e/ou KMM5, em paralelo): `WorkItemType = 'Product Backlog Item'`
  (mesma convenção de "Demanda" usada no resto do app — `fetchPbisParaSnapshot`), `State NOT IN
  ('Removed')`, e `[Custom.443622e0-6ab8-4ae5-9371-612b44a8fb1d] <> ''` (campo preenchido).
- Depois da WIQL, um filtro em JS remove os já concluídos/fechados, reaproveitando
  `estadoIndicaConcluido()` (mesmo motivo de sempre: não dá pra confiar numa lista fixa de valores
  exatos de State entre squads diferentes).
- Reaproveita `queryWorkItems()` já testado em produção (mesmo padrão de `getEpicIds`).
- Campos trazidos: Título, TeamProject, AreaPath, `Custom.Cliente`, `Custom.PO`, State e o próprio
  campo de Data Comitê.

**`app/api/roadmap/comites/route.ts`** nova: mesmo padrão de `?produto=` (KMM4/KMM5/AMBOS) das
outras rotas do roadmap, restringindo quais TeamProjects são consultados.

**Página (`app/(app)/roadmap/page.tsx`):**
- `Visao` ganhou `"comites"`; `VisaoFiltro` ganhou a opção "Comitês" no segmented control ao lado
  de "Road Map"/"Sprints".
- Filtros da aba: dropdown de Área e dropdown de Cliente (pedido explícito do Heder), aplicados
  client-side sobre os dados já carregados (mesmo padrão das outras abas).
- `DemandasComiteLista`: lista simples (sem agrupamento em blocos, diferente da tabela de
  Sprints), ordenada por Data de Comitê (ordem que já vem da API), colunas Data Comitê / Título /
  Cliente / PO / Status (chip colorido via `corDeEstadoDevOps`) / Área.

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-28 (cont. 4) — Legenda do painel "Esforço alocado por Sprint" agora filtra

Heder pediu pra legenda do gráfico de esforço por sprint (dentro do painel aberto pelo botão
"Esforço por sprint") virar um filtro: clicando num dev, só as barras dele aparecem.

**Comportamento implementado — isolar/limpar, não multi-toggle:** clicar num nome isola ele
(esconde os outros); clicar de novo no MESMO nome já isolado limpa o filtro e volta a mostrar
todos. Não é um toggle independente por item (que exigiria clicar em N-1 devs pra sobrar só um) —
uma única ação já produz exatamente o exemplo que o Heder deu ("deixar selecionado apenas David,
exibir as barras dele"). Isolamento reseta ao trocar de Área (lista de devs muda).

**Troquei a `<Legend>` nativa do recharts por um componente próprio (`LegendaFiltroDev`):** o
`payload` da legenda nativa do recharts só reflete as `<Bar>` que estão de fato renderizadas no
momento — se eu tivesse só filtrado quais `<Bar>` renderizar (pra sumir a barra oculta do
gráfico), o próprio nome também sumiria da legenda, e o Heder não conseguiria clicar de novo pra
voltar a ver todos. `LegendaFiltroDev` sempre lista TODOS os devs da área (com opacidade reduzida
nos que estão ocultos no momento), garantindo que dá pra reverter o isolamento.

**Verificado:** `npx tsc --noEmit` limpo.

## 2026-09-28 (cont. 5) — Fix: aba "Comitês" vazia (limite de 200 ids + bug no campo PO)

Heder reportou a aba "Comitês" sem nenhum dado, mesmo com PBIs no Azure DevOps claramente com a
Data de Comitê preenchida (ex.: #41987 em KMM4). Sem acesso de rede pro Azure DevOps neste
sandbox, pedi pra ele rodar `scripts/checar-comite.mjs 41987` (script novo, commit anterior) —
o resultado mostrou que a WIQL de produção (idêntica à usada em `getDemandasComite`) encontrava
526 PBIs só em KMM4, incluindo o #41987. Ou seja, **a WIQL/regra de negócio estava certa**; o bug
estava na camada seguinte.

**Causa raiz:** `getDemandasComite` reaproveitava `queryWorkItems()`, que busca os detalhes em UMA
chamada GET (`wit/workitems?ids=...`) — a própria função já tinha um comentário avisando que isso
só é seguro pra conjuntos pequenos (o padrão certo pra listas grandes, já usado em
`fetchPbisParaSnapshot`/`getTasksAlocadas`, é paginar em lotes de 200 via `workitemsbatch` POST).
Com 526 ids numa QueryString só, a chamada de detalhes estourava o limite de 200 ids por request
da Azure DevOps REST API e falhava (400) — o erro subia até o `catch` da rota, que devolvia
`{ erro, demandas: [] }`, e a tela caía silenciosamente pra lista vazia.

**Fix:** `getDemandasComite` agora faz a própria paginação (WIQL → ids → lotes de 200 →
`workitemsbatch`), igual ao padrão já estabelecido em `fetchPbisParaSnapshot`/`getTasksAlocadas`,
em vez de reaproveitar `queryWorkItems()`.

**Bug secundário encontrado no mesmo dump:** `Custom.PO` não é texto — é um campo de Identidade
(mesmo formato de `System.AssignedTo`), vem como objeto `{ displayName, imageUrl, ... }`. A v1
fazia `String(w.fields["Custom.PO"])`, que virava o literal `"[object Object]"` na coluna PO da
tabela em vez do nome da pessoa. Corrigido pra extrair `displayName` (reaproveita o tipo
`CampoPessoa` já usado em `getTasksAlocadas`).

**Lição pra próximas queries desse tipo:** `queryWorkItems()` só é segura pra conjuntos que
comprovadamente ficam bem abaixo de 200 itens (como a lista de Epics do Road Map, que é pequena).
Qualquer consulta que possa trazer um volume de PBIs/Tasks/Bugs real (não um punhado de Epics)
deve usar o padrão de paginação em lotes desde o início, não só quando o volume "ficar grande".

**Verificado:** `npx tsc --noEmit` limpo. Correção não pôde ser testada contra o Azure DevOps
real neste sandbox (sem rede) — pedir pro Heder validar a aba "Comitês" depois do deploy.

## 2026-09-28 (cont. 6) — Fix: script de acesso (AllowedUser.id sem DEFAULT no banco)

Heder rodou `scripts/adicionar-acesso.mjs` e bateu em `null value in column "id" ... violates
not-null constraint`. Causa: `prisma/schema.prisma` declara `id String @id @default(uuid())`, mas
a migration real (`prisma/migrations/20260919125654_init/migration.sql`) criou a coluna só como
`"id" TEXT NOT NULL` — **sem** `DEFAULT` no Postgres. O `@default(uuid())` é responsabilidade do
Prisma Client (ele gera o UUID em código antes do INSERT); como o script fala direto com o
Supabase (sem passar pelo Prisma), o `id` chegava vazio e violava o NOT NULL.

**Fix:** o script agora gera o `id` ele mesmo com `randomUUID()` (`node:crypto`) e inclui no
insert. Vale como lição geral: qualquer script novo que insira direto via Supabase (fora do
Prisma) em QUALQUER tabela com `@default(uuid())` no schema precisa gerar o `id` manualmente — os
`@default(...)` do Prisma nunca viram `DEFAULT` real no Postgres a menos que a migration diga isso
explicitamente (não é o caso aqui).

**Não pôde ser testado neste sandbox** (sem rede pro Supabase, `EAI_AGAIN` ao resolver o host) —
Heder precisa rodar de novo pra confirmar.

## 2026-09-28 — Esclarecimento: cadastrar em AllowedUser não envia e-mail sozinho

Heder reportou que Rodrigo (recém-liberado via `adicionar-acesso.mjs`) não recebeu e-mail com
link de acesso. Não é um bug: inserir na tabela `AllowedUser` só libera a PASSAGEM no check de
`isEmailAllowed()` (`lib/auth-allowlist.ts`) — não dispara e-mail nenhum por conta própria. O
e-mail com o link mágico só é enviado quando a própria pessoa acessa a tela de login do app e
digita o e-mail dela lá, disparando `POST /api/auth/request-link` → `supabase.auth.signInWithOtp`
(ver `app/api/auth/request-link/route.ts`).

Ou seja: o passo que faltou não foi técnico, foi de fluxo — Rodrigo (e Natália) precisam ir até
a URL de produção (`https://produto-hub-nstech.vercel.app` — nome atual do domínio, ver entrada
de 2026-09-22 "Troca de domínio na Vercel") e pedir o link de acesso eles mesmos, digitando o
próprio e-mail na tela de login.

Criado `scripts/verificar-acesso.mjs` (só leitura) pra conferir rapidamente se um e-mail está
mesmo cadastrado em `AllowedUser` sem precisar abrir o Supabase manualmente:
```
node --env-file=.env scripts/verificar-acesso.mjs rodrigo.sampaio@nstech.com.br
```

## 2026-10-10 — Cabeçalho único por página: filtros padrão + filtros da página na mesma linha

Pedido de Heder (com mockup da tela Road Map): juntar o seletor padrão KMM4/KMM5/Ambos com os
filtros de cada página, saindo do formato de filtros empilhados (barra global no topo + filtros
da página abaixo do título + filtros dentro de cards). Regra dele: **nenhum filtro removido,
só reposicionado**.

Como ficou:
- `components/ProdutoSwitcher.tsx` (extraído do AppShell) e `components/PageHeader.tsx` (novo):
  título/subtítulo à esquerda; à direita, na mesma linha e com wrap, o seletor de produto +
  os controles da página (`children`). A barra global `<header>` do `AppShell` foi removida.
- Road Map: Visão (Road Map/Sprints/Comitês) + filtros da aba ativa no cabeçalho — Trimestre,
  Área, Expandir/Comprimir (Road Map); Sprints, Áreas, Agrupar por, Exportar Excel, Esforço por
  sprint, Planejar capacidade (Sprints); Data de Comitê (inline, 2 inputs + limpar), Áreas,
  Clientes (Comitês). `LegendaStatus` continua no card do Gantt (é legenda, não filtro).
- Painel de indicadores: Created date (agora popover com os mesmos 2 inputs + slider), Cliente,
  Squad, Salvar/Limpar filtros no cabeçalho.
- Clientes: Importar Excel / Novo cliente no cabeçalho. Alertas, Administração e JOB: só o
  cabeçalho (o seletor de produto continua aparecendo, como antes, mesmo sendo no-op nelas).
- Cadastro de devs e Indicadores manuais: têm seletor de produto PRÓPRIO (estado local,
  independente do global). Ele virou o seletor do cabeçalho e o global foi ocultado
  (`mostrarProduto={false}`) pra não ter 2 seletores de produto na mesma tela.

Único comportamento removido: o botão de recolher/expandir do card de data (Comitês e Painel) —
não faz mais sentido com os controles inline/popover; o filtro em si foi mantido.
Verificado só com `tsc --noEmit` (limpo) + contagem de controles antes/depois; falta olhar no
navegador (larguras estreitas fazem o cabeçalho quebrar em mais de uma linha, por design).

## 2026-10-12 — Aba Comitês: nova regra de consulta, layout agrupado por Data Comitê e coluna Agging

Pedido de Heder (com rascunho visual): refazer a aba "Comitês" do "Roadmap e Entregas".

**Regra de consulta** (`getDemandasComite`, `lib/devops-client.ts`): Work Item Type = Product Backlog
Item, State = `Backlog`, Etapa (`Custom.Etapa`) = `Comitê` e Data Comitê preenchida
(`Custom.443622e0-6ab8-4ae5-9371-612b44a8fb1d <> ''`). `Custom.Etapa = "Comitê"` e
`System.State = "Backlog"` conferidos no dump real do #41987. O filtro em JS de "concluídos"
(`estadoIndicaConcluido`) saiu — ficou redundante. Passou a buscar também `System.CreatedDate`.

**Layout** (`DemandasComiteLista`, `app/(app)/roadmap/page.tsx`):
- Itens agrupados pela Data Comitê; cada data é uma seção que expande/comprime (botão redondo ">"
  + selo com a data; padrão = todas abertas).
- Seção **"Atrasados"** (vermelha, sempre a primeira): Data Comitê **anterior a hoje**. O pedido
  dizia "posterior à data atual", mas pelo rascunho (Atrasados em vermelho, datas futuras em verde)
  o sentido é anterior — implementado assim. O dia de hoje NÃO é atrasado.
- Cada PBI = uma linha: Título (`#id · título`), Cliente, PO, Área e **Agging**. Coluna Status saiu
  (todos são Backlog); o ponto colorido à esquerda indica atrasado (laranja/vermelho) × no prazo (verde).
- Dias calculados pelo fuso de Brasília (`chaveDia`) — o mesmo dia que o Azure DevOps mostra. A Data
  Comitê do #41987 vem como `2026-09-25T03:00:00Z` (= meia-noite BRT), então o dia bate.
- Filtros de Data de Comitê/Área/Cliente do cabeçalho continuam valendo.

**Agging** = hoje − `System.CreatedDate`, em dias corridos inteiros (diferença de datas de calendário,
BRT, nunca negativa). Escrita "Agging" como pedido (o resto do app usa "Aging").

**Registro de cor por Área** — `COR_AREA_REGISTRADA` + `corDeAreaTabela()` em `lib/kmm-theme.ts`
(fonte única pra colorir Área em tabela; texto branco/escuro escolhido por luminância). Chave = último
segmento do Area Path, minúsculo e sem acento. Cores do tema do app, não do Power BI:

| Área | Cor | Hex |
|---|---|---|
| Projetos de Implantação | grafite quente | `#3A3632` |
| SWAT | azul (C.blue) | `#3E7CB1` |
| DEDICADA MARONI | âmbar (C.amber) | `#E8920C` |

Área não registrada cai num fallback por hash da `PALETA_AREA` (estável, mas pode repetir cor entre
2 áreas). Pra cor própria, adicionar a área em `COR_AREA_REGISTRADA`. O Gantt do Road Map continua
usando `corDaArea` (hash do Area Path completo) — não foi alterado; dá pra ligá-lo ao registro depois.

Verificação: `tsc --noEmit` limpo + teste das funções de data em Node. NÃO testado contra o Azure
DevOps (sem rede no sandbox) — conferir em produção se a lista traz o esperado.

## 2026-10-13 — Novo panel "Alocação por sprint" (Roadmap e Entregas > Sprints)

Pedido de Heder, a partir de um print de planilha Excel de alocação: botão ao lado de "Planejar
capacidade" que abre um panel com **uma linha por recurso (Dev/QA) e uma coluna por Iteration**.
Antes de desenvolver, analisei o print e fechamos 4 decisões:

**Análise do print (resumo):** cabeçalho com Ambiente (Dev/Hom/Prod) × semanas (segundas), sprint de
2 semanas (8.18 = 05/10–16/10; Hom ≈ Dev−1, Prod ≈ Hom−1, com exceções reais como Prod em 8.13);
linhas "Dev 1..5 (Nome (vínculo))" + "QA (Nome)"; células semanais com IDs separados por "/" — os mesmos
IDs aparecem em Dev e QA, ou seja, são PBIs (pai), não Tasks; cores manuais sem regra clara;
nota "Detalhes Azure DevOps" com `[id] - título - Dev [Xh] / QA [Yh]`.

**Decisões:**
1. **Conteúdo da célula** = PBI pai da Task (título) + as Tasks/Bugs dentro (`#id · nome` + Effort em h).
   (Heder pediu "ID da task / Nome da Task / Nome do PBI pai".)
2. **Papel Dev × QA** vem do Cadastro de devs (Administração > "Função"): função contendo "QA" =
   linha QA; qualquer outra, vazia ou pessoa fora do cadastro = Dev. Hoje o campo está em branco →
   **tudo aparece como Dev até o cadastro ser preenchido**.
3. **Sem as linhas de Ambiente** (Dev/Hom/Prod) nesta versão — não existem no Azure DevOps.
4. **Cor = Área**, pelo registro `corDeAreaTabela` (mesmo da aba Comitês), com legenda no rodapé.

**Implementação:**
- `getTasksAlocadas` agora lê `System.Parent` (`pbiPaiId` em `TaskAlocada`).
- `getTitulosPorIds` (workitemsbatch no nível da organização, aceita KMM4+KMM5) + rota
  `POST /api/roadmap/pais` — títulos dos PBIs pai, buscados só ao abrir o panel.
- `getDatasSprints` (árvore de Iterations via `classificationnodes`) + rota
  `GET /api/roadmap/sprints-datas` — datas no cabeçalho de cada coluna e destaque da sprint "atual".
  Datas de sprint são datas puras (`2026-10-05T00:00:00Z`): lê-se só `slice(0,10)`, sem fuso.
  **Assunção não verificada:** nós de sprint têm o mesmo nome do `System.IterationLevel3` das Tasks.
  Se as datas não vierem, o panel continua funcionando, só sem datas/destaque.
- Panel `PainelAlocacaoPorSprint` (`app/(app)/roadmap/page.tsx`): fontes = Tasks já carregadas na aba
  Sprints (independente do filtro da tabela) + roster `/api/admin/devs`. Linhas = quem tem Task +
  todo o roster quando não há filtro de Área (mostra quem está livre); Devs, depois QAs, depois
  "Sem responsável". Filtros: Área (multi) e "A partir da" sprint (padrão = sprint anterior à atual).
  Extra não pedido: total de horas (Effort) no canto de cada célula.
- A planilha é semanal; aqui cada coluna é uma sprint inteira (2 semanas).

Verificação: `tsc --noEmit` limpo + teste Node da lógica de papel/janela de sprints. NÃO testado contra
o Azure DevOps nem visualmente no navegador (sem rede/browser neste sandbox).

## 2026-10-15 — Login por CÓDIGO (6 dígitos) no lugar do link mágico

**Problema** (Fabiana, 2026-10-15): ao clicar no link do e-mail caía em
`/login#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`.
Não era permissão (o e-mail só é enviado pra quem está em `AllowedUser`). Causa mais provável: scanner
de e-mail corporativo (Microsoft Defender/Safe Links) abre o link antes do usuário; o link é de uso
único, então o clique real chega com o token já consumido. Outras causas possíveis: link com mais de
1h, ou clique num link de um e-mail antigo (cada novo pedido invalida o anterior).

**Correção definitiva:** o usuário digita um código de 6 dígitos na tela de login — scanner não "abre"
um código.
- `app/api/auth/request-link/route.ts`: `signInWithOtp({ email })` **sem** `emailRedirectTo` (e-mail
  leva só o código). Mantém a resposta genérica (não revela quem está na allowlist).
- `app/api/auth/verify-code/route.ts` (novo): `verifyOtp({ email, token, type: "email" })`, grava a
  sessão nos mesmos cookies que o middleware lê; reconfere a allowlist; erro sempre genérico
  ("Código inválido ou expirado."). Aceita 6–8 dígitos (o tamanho é configurável no Supabase).
- `app/login/page.tsx`: 2 passos (e-mail → código), `autoComplete="one-time-code"`, "Reenviar código"
  com espera de 60s (limite do Supabase) e "Usar outro e-mail". Quem cair com `#error=...otp_expired`
  (link antigo) vê um aviso explicando e pedindo o código.
- `app/auth/callback` continua existindo, só pra links antigos ainda na caixa de entrada.

**PASSOS MANUAIS NO SUPABASE (sem isso o e-mail não traz o código!)** — Authentication → Emails →
Templates:
1. Editar **os DOIS** templates: **"Magic Link"** (usuário que já logou antes) e **"Confirm signup"**
   (1º acesso — `signInWithOtp` cria o usuário no Supabase Auth, e quem é novo recebe ESTE template).
2. Colocar `{{ .Token }}` no corpo e **remover `{{ .ConfirmationURL }}`**: o link consome o MESMO token
   do código — se o e-mail tiver o link, o scanner o abre e o código também morre.
   Sugestão de assunto: `Seu código de acesso ao Produto Hub`; corpo:
   ```html
   <h2>Seu código de acesso ao Produto Hub</h2>
   <p>Digite este código na tela de login:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>O código vale por poucos minutos e só pode ser usado uma vez. Se não foi você, ignore este e-mail.</p>
   ```
3. (Recomendado) Authentication → Sign In / Providers → Email: "Email OTP Expiration" = 600 (10 min) e
   "Email OTP Length" = 6.

**Ordem de rollout:** a tela nova e os templates precisam entrar juntos. Template novo + tela antiga =
e-mail com código, mas a tela pede "link"; tela nova + template antigo = e-mail com link, mas a tela
pede "código". Janela curta, sem dano — só confunde quem tentar entrar nesse intervalo.

**Segurança:** código de 6 dígitos com validade curta + rate limit de verificação do próprio Supabase
(por IP/e-mail) + allowlist reconferida no `verify-code`. Verificado só com `tsc --noEmit` (sem rede
neste sandbox): testar ponta a ponta em produção com um e-mail real (primeiro acesso e acesso repetido).

## 2026-10-16 — Login por código depende de SMTP próprio no Supabase: modo híbrido + plano

**Descoberta (Heder):** no painel do Supabase, Authentication → Emails → Templates mostra *"Set up
custom SMTP to edit templates — Emails will be sent using the default templates"*. Ou seja, **sem SMTP
próprio não dá pra editar o corpo dos e-mails**, e os templates padrão trazem só o LINK
(`{{ .ConfirmationURL }}`), não o código (`{{ .Token }}`). A entrada de 2026-10-15 (login só por
código) ficou, portanto, **incompleta sem SMTP próprio**: e-mail com link + tela pedindo código; e,
sem `emailRedirectTo`, o link ainda caía no Site URL e perdia o `code` (middleware manda pra /login).

**Correção imediata (modo HÍBRIDO, `request-link` + `login/page.tsx`):** `emailRedirectTo` voltou
(`/auth/callback`) e a tela diz "digite o código que veio no e-mail — ou, se vier um link, clique
nele". Funciona nos dois cenários: template padrão (link, com o risco de scanner) e template
customizado (só código). `verify-code` continua igual.

**Contorno pra quem está bloqueado agora:** `scripts/gerar-codigo-acesso.mjs <email>` gera um código
de 6 dígitos via `auth.admin.generateLink` SEM mandar e-mail; Heder repassa por Teams/WhatsApp e a
pessoa digita na tela de login. Só gera pra e-mail que está em `AllowedUser`. Roteiro: pessoa pede o
acesso na tela e ignora o e-mail → Heder roda o script (pedido novo invalida o código anterior) →
envia o código. (Não testado contra o Supabase — sem rede neste sandbox.)

**Solução definitiva (pendente, precisa de TI/Heder): configurar SMTP próprio no Supabase**
(Authentication → Emails → SMTP Settings), e só então editar os templates "Magic Link" e "Confirm
signup" com `{{ .Token }}` e sem `{{ .ConfirmationURL }}` (passos na entrada de 2026-10-15). Bônus: o
SMTP padrão do Supabase tem limite de envio muito baixo e não é pra produção (já havia sido suspeita
de "e-mail não chega" em 2026-09-22) — SMTP próprio resolve isso também. Opções:
- **Resend** (já usado em `lib/email.ts`; `RESEND_API_KEY`/`ALERTS_FROM_EMAIL` existem no `.env`, mas a
  conta ainda não foi criada): SMTP `smtp.resend.com`, porta 465, usuário `resend`, senha = API key.
  Exige verificar o domínio remetente (ex. `produto-hub.nstech.com.br`) com registros DNS (SPF/DKIM)
  — pedir à TI da nstech. Plano gratuito cobre o volume deste app.
- **SMTP do Microsoft 365** (`smtp.office365.com:587`) com caixa de serviço: nenhum DNS novo, mas o
  tenant costuma ter SMTP AUTH desativado — depende da TI.
Quando o SMTP estiver ativo e os templates editados, o e-mail passa a trazer só o código e o modo
híbrido da tela continua compatível (nenhuma mudança de código necessária).

## 2026-10-16 — Login com Microsoft (Entra ID) + e-mail como fallback

**Por quê:** a correção definitiva do `otp_expired` (scanner de e-mail consumindo o link) exigia SMTP
próprio → DNS novo. Entra ID elimina o e-mail do fluxo (sem SMTP, sem DNS, sem link de uso único).

**Código:** `app/api/auth/microsoft/route.ts` (GET → `signInWithOAuth({provider:"azure", scopes:"email"})`
no servidor, PKCE em cookie, redireciona pra Microsoft); `app/auth/callback/route.ts` agora troca o
`code`, **confere `AllowedUser`** (o middleware só exige sessão, e com SSO qualquer pessoa do tenant
teria sessão) e, se não liberado, faz `signOut` e volta pra `/login?erro=nao_liberado`; erros
(`oauth`, `sessao`, `microsoft_indisponivel`) viram mensagem na tela de login. O botão "Entrar com
Microsoft" só aparece com `NEXT_PUBLIC_LOGIN_MICROSOFT=true` (build-time → exige redeploy). O login por
e-mail/código (modo híbrido) segue intacto como fallback, e a allowlist também vale pro link de e-mail.

**Passo a passo pra ativar (depende do TI criar o App Registration):**
1. Entra ID → App registrations → New registration: single tenant; Redirect URI (Web)
   `https://dcojvfhoskaxqhoxgadh.supabase.co/auth/v1/callback`.
2. Token configuration → Add optional claim (ID token): `email`. API permissions: `openid`, `profile`,
   `email`, `User.Read` (delegadas); "Grant admin consent" só se o tenant bloquear consentimento de usuário.
3. Certificates & secrets → New client secret (anotar a data de expiração — máx. 24 meses; renovar antes
   senão o login Microsoft cai).
4. Supabase → Authentication → Providers → Azure: ligar; Client ID, Secret e Azure Tenant URL
   `https://login.microsoftonline.com/<tenant-id>/v2.0`. Em URL Configuration, garantir
   `https://produto-hub-nstech.vercel.app/auth/callback` nas Redirect URLs.
5. Vercel → `NEXT_PUBLIC_LOGIN_MICROSOFT=true` → redeploy. Testar com um e-mail liberado e um NÃO liberado.

**Atenção:** o e-mail devolvido pela Microsoft precisa ser o mesmo cadastrado em `AllowedUser`
(UPN vs e-mail/alias pode divergir — se alguém for barrado indevidamente, conferir o log
`[auth/callback] e-mail fora da allowlist` na Vercel). Mesmo e-mail já usado por OTP é vinculado à
mesma conta pelo Supabase (account linking automático).

## 2026-10-17 — Gestão de clientes vira lista de PBIs do Azure (formato da planilha de acompanhamento)

**Pedido (Heder):** trocar a tabela (vazia) por PBIs do Azure DevOps no formato da planilha: Chamado =
"ID Externo", Tarefa = título do PBI, PBI = id, Status no board = State, **Etapa** (nova, `Custom.Etapa`),
PO, Esteira = Area Path (nome curto), Observação = último comentário. Só Product Backlog Item. Filtro
de Cliente (multi, `Custom.Cliente`) e o seletor global KMM4/KMM5/Ambos refletem na visão.

**Escopo:** PBIs com State em Backlog, Orçamento, Execução, **Teste Aceite Usuário**, Aguardando Deploy
(lista em `ESTADOS_GESTAO_CLIENTES`, `lib/gestao-clientes.ts`), nas áreas de `DEVOPS_PROJETOS` + raiz do
projeto (mesmo escopo da captura dos indicadores, pra o Agging bater com a tela principal). Uma WIQL por
status/projeto com `allSettled`: nome de status inexistente num projeto vira AVISO na tela, não erro.
Linhas "Não encontrado" da planilha original não existem no Azure (sem PBI) e Bugs ficam de fora.

**Indicadores (sobre a visão já filtrada por produto/cliente):**
1. *Demandas em backlog* = State Backlog **e** Etapa ∈ {Backlog, Análise, Comitê}.
2. *Demandas em etapa comercial* = State Orçamento **+** State Backlog com Etapa = Relacionamento Comercial.
3. *Agging de Viabilidade* = mesma regra do painel da tela principal: só State Backlog, hoje − Data
   Abertura Produto (se vazia, Created Date), dias inteiros (floor), média arredondada, **excluindo o cliente
   "KMM (INTERNO)"**. Comparação de State/Etapa é sem acento/caixa (`norm`).

**Chamado (ID Externo):** o reference name NÃO é conhecido — é descoberto em runtime pela lista de campos
da organização (`/_apis/wit/fields`, casando o nome exibido "ID Externo"), cache de 1h; override por
`AZURE_DEVOPS_CAMPO_ID_EXTERNO`. Motivo: reference name chutado derruba o lote inteiro (TF51535, 2026-09-20).

**Observação (último comentário):** API de comentários é 1 chamada por PBI
(`/_apis/wit/workItems/{id}/comments?$top=1&order=desc`, api 7.1-preview.4). Estratégia: a tabela carrega
primeiro; depois a tela busca em lotes de 40 (3 lotes em paralelo, 8 chamadas simultâneas no servidor) SÓ
dos PBIs com `System.CommentCount > 0`; HTML → texto (`htmlParaTexto`). Rotas: `GET /api/clientes/pbis`,
`POST /api/clientes/pbis/comentarios` (valida id inteiro e projeto KMM4/KMM5).

**O que ficou de fora/removido da tela:** botões "Novo cliente"/"Importar Excel" e os cards antigos. A
tabela `Cliente` do banco e as APIs `/api/clientes` (+import, [id]) permanecem intactas.
`components/MultiSelectFiltro.tsx` é cópia do filtro do Road Map (que ainda tem a versão local).

**Não testado contra o Azure** (sem rede no sandbox): conferir 1) coluna Chamado preenchida, 2) se algum
aviso de status aparece, 3) Observação carregando, 4) comparar o card de Agging com o da tela principal.

## 2026-10-19 — Road Map: cores fixas das barras, filtro de status do Epic, sem % e sem "Progresso médio"

Pedido (Heder), aba Road Map e Entregas > Road Map:
- **Barra do Epic** = laranja NS TECH (`C.orange`, #FC4C02) como PADRÃO — constante `COR_BARRA_EPIC` em
  `lib/kmm-theme.ts` (antes era `C.orangeDark`). **Barra da Feature** = mesmo laranja ~30% mais claro
  (`COR_BARRA_FEATURE` = #FD824E); antes variava pelo State da Feature. As duas são fixas (não variam por Área/status).
- **Filtro "Status do Epic"** (multi-seleção, `epic.state`; opções = valores distintos dos Epics carregados;
  nada marcado = todos), no header ao lado do filtro de Área. Combina (E) com trimestre e área.
- Removidos o **percentual** dentro da barra do Epic (a bolinha branca da ponta ficou) e o card **"Progresso médio"**.
  `progressoDoEpic` continua existindo: alimenta o card "Em andamento" e o status de prazo (No prazo/Atenção/Atrasado).

## 2026-10-19 — Backlog > Priorização GUT (débitos técnicos da área SWAT)

**Origem:** planilha `Priorizacao_GUT_Debitos_Tecnicos.xlsx` (3 abas) recriada como 2ª sub-visão do Backlog
(botão "Priorização GUT" ao lado de "Esteiras Clientes"; `components/PriorizacaoGut.tsx`, regras em `lib/priorizacao-gut.ts`).

**Interpretação da planilha:**
- *Priorização GUT* (30 PBIs, todos State Backlog): colunas A–K vêm do Azure (ID, Title, Work Item Type, Assigned To,
  State, Tags, Cliente, Board Column, Classificação, Data Comitê, Data Abertura Produto); L–N = notas G/U/T inteiras
  1–5; O = `SE(3 notas; G×U×T; vazio)`; P = faixa (≥80 P1 Crítica, ≥40 P2 Alta, ≥15 P3 Média, senão P4 Baixa; vazia sem
  pontuação), com cores por faixa; Q Justificativa, R Ação recomendada, S Status (Pendente de avaliação / Em avaliação /
  Avaliado). Legenda: cinza = Azure, amarelo = squad, azul = calculado.
- *Critérios GUT* (oculta): faixas editáveis, escalas 1–5 de G/U/T e orientações → botão "Critérios GUT" (modal).
- *Resumo*: total, avaliados (3 notas), pendentes (= total − avaliados), % avaliado, contagem por prioridade e por status
  → cartões e chips no topo da tela.

**Decisões do Heder:** itens = PBIs com State Backlog da área SWAT; **só KMM5** (com KMM4 selecionado a tela avisa);
**só administradores editam** (todos veem); **faixas fixas no código** (80/40/15/1).

**Área SWAT:** não está em `DEVOPS_PROJETOS` — é descoberta na árvore de áreas do KMM5 (`getPbisSwat`, nó cujo nome é a
palavra "SWAT", ex. "TMS - SWAT", qualquer profundidade; Area Path inexistente na WIQL daria TF51011).

**Persistência:** tabela nova `PriorizacaoGut` (1 linha por work item: gravidade, urgencia, tendencia, justificativa,
acao, status, atualizadoPor, atualizadoEm). Pontuação e prioridade NÃO são gravadas (calculadas). Rotas:
`GET /api/priorizacao-gut` (itens + avaliações + `podeEditar`), `POST /api/priorizacao-gut/avaliacao` (admin; valida
nota 1–5, status, ≤4000 caracteres). Selects gravam na hora; justificativa/ação gravam ao sair do campo.
**PRECISA RODAR A MIGRATION** `prisma/migrations/20261019120000_priorizacao_gut` (`npx prisma migrate deploy`, ou colar o
SQL no Supabase). Sem ela a tela abre, mostra os itens e avisa que não salva (leitura/edição desligadas).

**Não testado contra o Azure/Supabase** (sem rede no sandbox): conferir se a área SWAT é encontrada, se as colunas vêm
preenchidas (Board Column, Classificação, Data Comitê) e se salvar/recarregar mantém as notas.

## 2026-11-03 — Roadmap e Entregas > Upstream > Kanban (etapas iniciais do fluxo de demandas da carteira)

**O que é:** botão "Kanban" (mesmo estilo de "Ordenar por prioridade"; `kmm-btn` + laranja quando ativo) no topo da seção
Upstream, visível nas 4 sub-abas (Backlog Carteira, Priorização SWAT, Comitê, Refinamento Tech). Ativado, substitui o
conteúdo da sub-aba pelo quadro (`components/KanbanUpstream.tsx`); clicar em uma sub-aba sai do Kanban.

**Dados:** `getKanbanUpstream` (`lib/devops-client.ts`) → `GET /api/roadmap/kanban-upstream`. Só PBIs, só KMM5 (com KMM4
selecionado a tela avisa). Áreas (filtro de seleção única, uma por vez): Dedicada Maroni, Dedicada Transben, Projetos de
Implantação, Serviços da Carteira, SWAT — descobertas na árvore de áreas do KMM5 (nome normalizado; SWAT por palavra).
Área inexistente vira aviso, não erro (TF51011). Uma WIQL por State (Backlog, Orçamento); classificação em código
(`colunaDoPbi`, `lib/kanban-upstream.ts`).

**Colunas:** Backlog Produto (Backlog+Etapa Backlog) · Comitê (Backlog+Etapa Comitê) · Em Análise Tech (Backlog+Etapa
Análise+tag "Pronto para refinamento tech") · Orçamento (State Orçamento+Etapa Relacionamento/Comercial). Painel
informativo recolhível "Regras do fluxo" com "Quando a demanda avança" por coluna.

**Card:** #ID (link Azure), prioridade, título, cliente, Data Comitê (só na coluna Comitê), PO e idade em dias
(vermelho > 30). Ordem: prioridade → data de criação → ID.

**Suposições / não testado contra o Azure (sem rede no sandbox):** Etapa de Orçamento comparada de forma tolerante
("Relacionamento/Comercial" ou "Relacionamento Comercial"); State "Orçamento" precisa existir no KMM5; idade = dias desde
Created Date.

## 2026-11-20 — Fluxo do PO (novo menu Upstream/Downstream): decisões da Fase 1

Decisões completas, regras por etapa (1.1, 1.2, 2.1), o que grava no Azure DevOps, permissões e premissas técnicas estão em
`docs/fluxo-po-decisoes.md`. Prompt de continuidade para a sessão de código: `docs/fluxo-po-prompt-sessao-codigo.md`.
Resumo: Triagem fora do painel; coluna derivada dos campos do PBI; 1.1→1.2 exige Area ≠ KMM5 + Classificação + Cliente +
Data Abertura Produto; 1.2→2.1 exige Data Comitê, Etapa Backlog→Comitê e replica a data nos Assesment filhos (todos);
2.1→3.1/3.2 por Etapa Análise (3.1 com tag "Pronto para refinamento tech"); PM e PO movem e podem voltar; checklist na
plataforma; comentário no PBI ao mudar de etapa; só KMM5; 3.1/3.2/4.1 só exibição na Fase 1.

## 2026-11-20 — Fluxo do PO · T01: campos reais do Azure (KMM5), lidos com `scripts/azure-campos.mjs`

Script somente leitura (`node --use-system-ca --env-file=.env scripts/azure-campos.mjs [PROJETO]`). Nomes técnicos
centralizados em `lib/fluxo-po-campos.ts`. Confirmado:
- **PBI** (`Product Backlog Item`): Etapa `Custom.Etapa`; Classificação `Custom.67a95862-58a3-47f7-8f7c-285ec4d13106`;
  Cliente `Custom.Cliente`; PO `Custom.PO`; Data Abertura Produto `Custom.DataAberturaProduto`; Data Comitê
  `Custom.443622e0-6ab8-4ae5-9371-612b44a8fb1d`; tags `System.Tags` (plainText); descrição `System.Description` (html);
  prioridade `Microsoft.VSTS.Common.Priority`. Todos existem.
- **Status (System.State):** Aguardando Deploy, Backlog, Cancelado, Execução, Finalizado, Orçamento, Teste Aceite Usuário.
- **Etapa (12):** Aguardando Priorização, Análise, Backlog, Cancelado, Comitê, Delivery, Execução, Finalizado, Impedimento,
  Negado, Relacionamento/Comercial, Validação Interna.
- **Classificação (12):** Customização Produto, Débito Técnico, E-Commerce, Ecossistema, EDI, Fast Track, Integração Padrão,
  Nota Técnica, Prefeitura/Banco, Reprocessamento, Tarefa Tech, Versionamento.
- **Assesment:** o tipo se chama exatamente `Assesment` e tem o campo **Data Comitê com o mesmo reference name do PBI**
  (`Custom.443622e0-…`; é `dateTime`). Não tem Etapa. Estado de exemplo: "Refinamento".
- **Relação:** o normal é PBI pai → Assesment filho (`System.LinkTypes.Hierarchy-Forward`, ~199 pares só nas primeiras 200
  linhas lidas). Existe pelo menos um caso invertido (Assesment 24008 pai do PBI 21878): ao replicar a Data Comitê usar
  apenas filhos do PBI e ignorar o sentido inverso.
- **Area Path:** raiz `KMM5` com 16 áreas filhas (TMS - Sustentacao, Ecossistema, Migracao, Dedicada Maroni, Dedicada
  Transben, Serviços da Carteira, Projetos de Implantacao, Torre de Controle, Melhorias, Obrigacoes Legais e Financeiras,
  Cabotagem - Maersk, SWAT, Sustentacao N3, além de `Services`, `Suporte de Implantacao`, `Migracoes - Upstream` e
  `Migracoes - Downstream`, sem filhas). 1.1 = Area Path exatamente `KMM5`.
- Observação: "Aguardando Alocação" continua não existindo; a etapa é "Aguardando Priorização".

## 2026-11-20 — Fluxo do PO · T02: escrita no Azure confirmada (`scripts/azure-testar-escrita.mjs`)

Rodado contra o PBI de teste 46766 (KMM5, Backlog/Backlog, Area Projetos de Implantacao). O PAT atual **tem escrita**:
- `PATCH /wit/workitems/{id}` (json-patch com `test /rev` + `add System.Tags`) funcionou; a reversão (`remove` de
  `System.Tags`, pois estava vazia) também. O `test /rev` serve de controle de concorrência — usar o mesmo na gravação real.
- Comentário: `POST /wit/workItems/{id}/comments?api-version=7.1-preview.4` cria; `DELETE .../comments/{id}` apaga (conferido).
  O autor do comentário é o dono do PAT ("Heder Luiz Martins Junior"), **não** o usuário logado no painel: por isso o
  texto do comentário de transição precisa trazer o usuário e a data (origem, destino, usuário, data), como decidido.
- Cada gravação sobe a revisão do PBI (9 → 10 → 11 no teste); o histórico do PBI fica com essas revisões de teste.
- Não foi testada a escrita da Data Comitê nos Assesments (só será exercitada na T de transição 1.2 → 2.1, em PBI de teste).

## 2026-11-20 — Fluxo do PO · T03: regras puras em `lib/fluxo-po.ts` (31 testes: `npm run test:fluxo-po`)

Módulo sem fetch/banco/React; a rota de gravação do servidor deve chamar `avaliarMovimento` com o PBI recém-lido do Azure.
Testes rodam no Node direto (`scripts/registrar-ts.mjs` resolve imports sem extensão); não há Jest/Vitest no projeto.
Decisões de implementação (além de `docs/fluxo-po-decisoes.md`):
- **Derivação:** Backlog+Etapa Backlog → 1.1 (Area exatamente `KMM5`) ou 1.2; Backlog+Etapa Comitê → 2.1; Backlog+Etapa
  Análise → 3.1 (com a tag) ou 3.2; Orçamento+Relacionamento/Comercial → 4.1; o resto fica fora do quadro. Comparação sem
  caixa/acento/pontuação.
- **Inconsistência:** só um caso hoje — Etapa Comitê sem Data Comitê. O card fica **na 2.1** (coluna da Etapa), em vermelho,
  com o motivo ("coluna mais próxima" interpretada como a da Etapa). Mudar se o Heder preferir a 1.2.
- **1.1→1.2:** exige Area do KMM5 diferente da raiz, Classificação **da lista do Azure**, Cliente e Data Abertura Produto
  válida; só grava os campos que mudaram. **1.2→2.1:** exige Data Comitê; grava Etapa Comitê (+ data se mudou) e sinaliza a
  replicação nos Assesments filhos. **2.1→3.1/3.2:** exige Data Comitê; grava Etapa Análise e adiciona/remove a tag
  preservando as demais tags.
- **Volta (PROPOSTA, `proposta: true`, com aviso):** 2.1→1.2 = Etapa Comitê→Backlog mantendo a Data Comitê; 1.2→1.1 = Area
  Path→`KMM5`. 3.x/4.1 não voltam nem avançam na Fase 1. Aguarda validação do Heder antes de liberar na tela.
- **Aging:** dias de calendário (hoje − Data Abertura Produto; fallback Created Date), vermelho **> 30**. Atraso da Data
  Comitê = antes de hoje.
- **Permissão:** `podeMovimentar(papel)` aceita `pm`, `po`, `product manager`, `product owner` (sem caixa/acento; aceita
  vários papéis separados por `, ; / | e`). **`adm` não entra** por si só e GPM/Product Ops também não — pendente confirmar.
- **Gravação:** `paraJsonPatch` começa com `test /rev` (concorrência, validado na T02). `comentarioDeTransicao` gera HTML
  com origem, destino, usuário e data (fuso de Brasília) e escapa o nome do usuário.
- Datas gravadas vão como o usuário informou (ex.: "2026-12-10"); a normalização para o formato do Azure fica para a
  tarefa de gravação.

## 2026-11-20 — Fluxo do PO · T04: leitura dos PBIs da esteira (somente leitura) + permissão ajustada

**Permissão (decisão do Heder):** PM, PO, **GPM e Product Ops** movimentam cards, e **usuários com tipo `adm`** também
(`podeMovimentar(papel, tipo)` em `lib/fluxo-po.ts`). `getUsuarioAtual()` passou a devolver também `papel`
(AllowedUser.papel). Os demais perfis só visualizam.

**Leitura:** `getFluxoPoUpstream(esteira?)` (`lib/devops-client.ts`) → `GET /api/fluxo-po/upstream[?projeto=KMM5][&esteira=<Area Path>]`.
Resposta: `{ cards, esteiras, avisos, podeMovimentar }`; `cards` já vêm em `CardFluxo` (etapa derivada, inconsistência,
prontidão) e ordenados por `montarCards` (prioridade → mais antigo → ID; igual ao Kanban do Upstream).
- **Consulta:** uma WIQL só — PBI do KMM5 com (Status Backlog e Etapa em Backlog/Comitê/Análise) OU (Status Orçamento e
  Etapa Relacionamento/Comercial). Valores confirmados na T01, então vão direto na WIQL. Campos pedidos ao `workitemsbatch`
  = `CAMPOS_LEITURA_PBI` (todos confirmados; nada de nome inexistente, TF51535).
- **Filtro de esteira:** é o Area Path de uma área filha do KMM5 (lista vem da árvore de áreas, `esteiras`). A esteira
  escolhida vem **junto com os cards da raiz KMM5** (etapa 1.1 ainda não tem esteira; PM/PO classifica a partir dali para
  qualquer uma). Valor fora da árvore é ignorado com aviso (evita TF51011). Ajuda no piloto "uma esteira".
- **Projeto:** `?projeto=` diferente de KMM5 volta vazio com o aviso de que o fluxo existe só no KMM5. Rota exige sessão (401).
- **Conferido com dados reais (2026-11-20):** 172 cards = 17 em 1.1, 122 em 1.2, 13 em 2.1 (2 inconsistentes: Etapa Comitê
  sem Data Comitê), 8 em 3.1, 1 em 3.2, 11 em 4.1 — bate com as contagens independentes por State/Etapa (139+13+9+11).
  Esteira Serviços da Carteira: 58 (31 do Backlog + 17 da raiz + 10 do Orçamento); Dedicada Maroni: 0 no Backlog, só a raiz.
  14 cards da 1.2 e 11 da 2.1 já estão "prontos para mover".
- **Não testado:** a chamada HTTP da rota autenticada (a função de leitura foi exercida direto contra o Azure).

## 2026-11-20 — Fluxo do PO · T05: gravação do movimento com controle de revisão

**Peças:** `lib/fluxo-po-servidor.ts` (`moverPbiFluxoPo`, `lerPbiFluxoPoAtual`, `aplicarPatchPbi`, `ErroFluxoPo`) e rota
`POST /api/fluxo-po/mover` (corpo `{ id, destino, entrada? }`). Regras continuam em `lib/fluxo-po.ts` (puras, 42 testes).
**Ordem:** sessão (401) → `podeMovimentar` (403) → entrada válida (`lerEntradaMovimento`: só Area Path, Classificação,
Cliente, Data Abertura Produto e Data Comitê, como texto; 422) → lê o PBI AGORA no Azure com a revisão e confere que é PBI
do KMM5 (422 se não) → `avaliarMovimento` (422 com `faltas`, nada gravado) → PATCH `test /rev` + campos → relê e devolve o
`card` atualizado + `avisos`. Resposta: 200 / 401 / 403 / 404 / 409 (PBI mudou) / 422 / 502.

**Formato de data (conferido nos dados reais):** a Data Comitê guardada pelo Azure é sempre `AAAA-MM-DDT03:00:00Z` (meia-noite
de Brasília; 11 de 11 PBIs). Data Abertura Produto é um instante real (`...T13:36:59.03Z`). Decisão: data informada como
`AAAA-MM-DD` é gravada como `AAAA-MM-DDT03:00:00Z` (`normalizarDataAzure`); um instante completo é mantido. Informar o MESMO dia
já gravado não gera gravação (`diferencaData`). `chaveDia` e o "hoje" do aging passaram a usar o fuso de Brasília
(`America/Sao_Paulo`), igual a `lib/datas.ts` — antes liam os 10 primeiros caracteres (UTC), o que erra 1 dia para instantes
entre 21h e 24h de Brasília. Datas inexistentes (31/02), inclusive em ISO com hora, são rejeitadas.

**Erros do Azure (formatos reais, testados no PBI 46766 sem gravar):** revisão desatualizada = HTTP **412**
`TestPatchOperationFailedException` ("value 13 was not equal to test value 12"); valor fora da lista = HTTP **400**
`RuleValidationException`. `traduzirErroAzure` converte para português sem URL nem credencial: 412/409 → 409 "atualize o
quadro"; regra → 422 com a mensagem do Azure limpa; 401/203 → PAT inválido; 403 → sem permissão de escrita; 404; 429/5xx →
indisponível. Corpo cru do Azure só vai para `console.error`, nunca para o usuário.

**Validação:** `scripts/azure-testar-mover.mjs` (só aceita o PBI de teste 46766): passos sem gravar (403, destino inválido,
campo não permitido, data inválida, Data Comitê ausente, movimento não previsto, conflito 409) e, gravando, 1.2 → 2.1 → 1.2
com restauração do estado original (Etapa e Data Comitê) em `finally`.

## 2026-11-20 — Fluxo do PO · T06: comentário padrão ao mudar de etapa

Depois do PATCH bem-sucedido, `moverPbiFluxoPo` publica o texto de `comentarioDeTransicao` (origem, destino, usuário, data em
Brasília; "avançou"/"voltou") em `POST /_apis/wit/workItems/{id}/comments?api-version=7.1-preview.4`
(`publicarComentarioPbi`). O autor no Azure é o dono do PAT, então o usuário logado vai no texto: `AllowedUser.nome`, ou o
e-mail se não houver nome (`getUsuarioAtual()` passou a devolver `nome`). **Falha do comentário NÃO desfaz o movimento:** a
resposta traz `comentario: { publicado: false, erro }` e um aviso, e o erro vai para `console.error` (e para o log da T09).
Sem alteração gravada (nada a mudar) não há comentário. `moverPbiFluxoPo` aceita `publicador` só para testes (simular falha).
`scripts/azure-testar-mover.mjs` agora confere o comentário (origem/destino/usuário), simula a falha na volta 2.1 → 1.2 e
apaga os comentários criados (`apagarComentarioPbi`, uso restrito a scripts de teste).

## 2026-11-20 — Fluxo do PO · T07: replicar a Data Comitê nos Assesments filhos

**Quando:** depois de mover (e reler) o PBI, sempre que o movimento é 1.2 → 2.1 (`replicarDataComiteAssesments`) ou grava a
Data Comitê. Replica o valor **lido do PBI** (mesmo reference name `Custom.443622e0-…` nos dois tipos) em **todos** os filhos.
**Quais filhos:** relação `System.LinkTypes.Hierarchy-Forward` do PBI (`idsFilhosDeRelacoes`) e tipo `Assesment`
(conferido por `workitemsbatch`). `Hierarchy-Reverse` (caso invertido, Assesment pai de PBI) é ignorado; testado.
**Comportamento:** Assesment que já tem o mesmo **dia** não é regravado (`jaIguais`); cada Assesment é independente — falha de
um não impede os outros e vai em `assesments.falhas` + aviso com a lista (`avisosDaReplicacao`) + `console.error` (log da
T09 depois). PBI sem Assesment filho: aviso "PBI sem Assesment filho: a Data Comitê não foi replicada." e segue. Nada
reverte o PBI. A resposta de `/api/fluxo-po/mover` ganhou `assesments` (`{ total, atualizados, jaIguais, falhas }` ou `null`
quando o movimento não mexe na Data Comitê). Escrita no Assesment: PATCH em nível de organização, só o campo Data Comitê.
**Achado:** o PBI de teste 46766 JÁ TEM um Assesment filho (46767, Status Backlog, criado 3 s depois do PBI — automação do
Azure), então o teste da T07 usa o próprio PBI de teste; o script grava e restaura a Data Comitê desse Assesment.
`scripts/azure-testar-mover.mjs` cobre T05+T06+T07 (falha parcial simulada, replicação real, restauração do PBI, do Assesment e
exclusão dos comentários). `moverPbiFluxoPo` aceita `gravadorAssesment` só para testes.

## 2026-11-20 — Fluxo do PO · T08: leitura de descrição, comentários, anexos e histórico (somente leitura)

**Rotas** (qualquer usuário logado; 401 sem sessão): `GET /api/fluxo-po/pbi/{id}/descricao | comentarios | anexos | historico`
(`app/api/fluxo-po/pbi/[id]/[parte]/route.ts` → `lib/fluxo-po-detalhe-servidor.ts`). Cada parte é uma chamada, para a falha de uma
não derrubar a tela. Item que não é PBI do KMM5 → 422; inexistente → 404; erro do Azure → mensagem em português.
- **Descrição:** `System.Description` (HTML) → `sanitizarHtml` → `{ html, vazia, truncada }`.
- **Comentários:** API de comentários 7.1-preview.4, mais recentes primeiro, até 100 (páginas de 50 com `continuationToken`),
  `{ total, comentarios: [{ id, autor, quando, editadoEm, html }], truncado }`; texto sanitizado.
- **Anexos:** relações `AttachedFile` (nome, `resourceSize`, link do Azure). O Azure NÃO informa o autor na relação: autor e
  data vêm da revisão (`/updates`) em que o anexo foi adicionado (`relations.added`); sem revisão → `autor: null`.
  O link abre com a sessão do próprio usuário no Azure DevOps (a plataforma não repassa o PAT nem faz proxy do arquivo).
- **Histórico:** `GET /workItems/{id}/updates` (só o que mudou em cada revisão; até 500 em páginas de 200), reduzido a campos
  relevantes (`ROTULOS_HISTORICO`: Título, Status, Etapa, Area Path, Tags, Cliente, Classificação, Data Abertura Produto,
  Data Comitê, Prioridade, PO, Responsável, Sprint) + anexos adicionados/removidos; mais recente primeiro; datas em dia (Brasília).
  Revisões sem mudança relevante (só `Rev`/`ChangedDate`) são omitidas. As revisões de teste da T02/T05 aparecem no histórico do 46766.
- **Sanitização (`lib/html-seguro.ts`, sem dependências — o projeto não tem DOMPurify):** lista de permissão de tags
  (parágrafos, listas, tabelas, negrito/itálico, links...); atributos só `href` (http/https/mailto, com `rel="noopener noreferrer"`)
  e `colspan/rowspan`; `script/style/iframe/svg/...` somem com o conteúdo; imagens viram "[imagem]" (as do Azure exigem login no
  domínio dele); texto sempre escapado; tags abertas são fechadas. Montado só de peças permitidas (nada do HTML de entrada é
  copiado como veio). Limite de entrada de 200 mil caracteres (`truncada`). 11 testes, incluindo ataques clássicos de XSS.
- **Conferido com dados reais:** PBI 46766 (descrição, 3 comentários, 1 anexo com autor/data, histórico de 6 entradas).
  `npm run test:fluxo-po` agora roda os 3 arquivos de teste (61 testes). Script de leitura: `scripts/azure-ler-detalhe.mjs <id>`.

## 2026-11-20 — Fluxo do PO · T09: modelo de dados do checklist e do log de movimentos

**Tabelas** (models no `prisma/schema.prisma`; SQL escrito à mão em `prisma/migrations/20261120120000_fluxo_po/migration.sql`,
idêntico ao que `prisma migrate diff` gera; **aplicar no Supabase**):
- `FluxoPoChecklist` — 1 linha por (PBI, etapa, item), único `(workItemId, etapa, itemId)`: `marcado`, `marcadoPor`, `marcadoEm`
  (nulos ao desmarcar), `atualizadoEm`. `itemId` é chave estável (`CHECKLIST_POR_ETAPA` em `lib/fluxo-po.ts`: 1.1 com 3 itens,
  1.2 com 2, 2.1 com 5 — doc §6), não o texto, para poder ajustar o texto sem perder marcações. Rotas de marcar ficam para a tarefa
  da tela de detalhe (validar com `itemDeChecklistValido`).
- `FluxoPoMovimento` — log: PBI, origem, destino, direção, `proposta`, usuário (e-mail e nome), `resultado`, `motivo`, `alteracoes`
  (JSON), `avisos` (JSON), `comentarioPublicado/Id/Erro`, `assesments` (JSON: total, atualizados, já iguais, falhas), `revisaoAntes`,
  `criadoEm`. Índices por (PBI, data), data e usuário.
- **RLS ligado sem política** nas duas tabelas (desvio consciente do padrão das tabelas antigas, que não têm RLS): só o servidor
  (service role, que ignora RLS) lê e grava; a chave pública (anon) do Supabase não enxerga o log nem o checklist.

**Log ligado em `moverPbiFluxoPo`** (vale para a rota e para os scripts): TODA tentativa vira uma linha — `sucesso`; `parcial`
(PBI movido mas comentário ou Assesment falhou); `bloqueado` (regra, entrada inválida ou fora do escopo); `sem_permissao`;
`conflito` (revisão mudou); `erro` (Azure fora, etc.). `lib/fluxo-po-log.ts` monta a linha (pura, testada). **Falha ao gravar o
log nunca desfaz nem impede o movimento:** vira `console.error` e um aviso na resposta ("...não foi possível registrá-lo no log").
Enquanto a migration não estiver aplicada, os movimentos funcionam e só esse aviso aparece. Tentativa com ID inválido (não numérico)
não gera linha (não há PBI a que atribuir). O corpo cru de erros do Azure não entra no log, só a mensagem já traduzida.
`scripts/azure-testar-mover.mjs` agora confere o log (todas as tentativas registradas, tipos de resultado, motivo/usuário) e apaga
as linhas de teste (`script-teste@local` e `visitante@local`); se a tabela não existir ainda, só avisa. `npm run test:fluxo-po`: 67 testes.

**2026-11-20 — T09, achado ao aplicar a migration:** `@default(uuid())` do Prisma NÃO cria default no banco (a coluna `id` fica
`TEXT NOT NULL` sem default); como o servidor grava pelo Supabase/PostgREST, o `id` precisa ser enviado. `registrarMovimentoNoLog`
passou a gerar `randomUUID()`. **Regra para as próximas gravações em `FluxoPoChecklist` (e em qualquer tabela nova com `id` uuid):
enviar o `id` no insert/upsert.** A migration não foi alterada.

## 2026-11-20 — Fluxo do PO · T12: menu "Fluxo do PO" com abas Upstream e Downstream

**Menu:** novo item "Fluxo do PO" (ícone `Workflow`) em `components/AppShell.tsx`, logo depois de "Roadmap e entregas", visível a todos
os usuários logados. O item fica ativo também nas subrotas (`pathname.startsWith(href + "/")`), para o detalhe futuro (`/fluxo-po/<id>`).
**Página:** `app/(app)/fluxo-po/page.tsx` — `PageHeader` + `AbasVisao` (mesmo padrão e ícones de Upstream/Downstream do Roadmap), aba padrão
Upstream. **Upstream** (`components/FluxoPoUpstream.tsx`): por ora só a estrutura da esteira (as 6 etapas de `ETAPAS_FLUXO`, as de só exibição
marcadas); com **KMM4** selecionado no filtro Produto mostra o aviso "O Fluxo do PO existe só no KMM5" (mesmo padrão do Kanban do Upstream);
com Ambos avisa que o fluxo usa só o KMM5. O quadro com cards é a T13. **Downstream** (`components/FluxoPoDownstream.tsx`): aviso "Downstream
em construção". Sem leitura de dados nesta tarefa. Conferido no navegador (servidor local): item ativo no menu, as duas abas, aviso do KMM4.
**Para registrar:** na planilha de decisões, a linha "Identificar PM e PO — Vamos considerar todos como PO nesse momento" convive com a linha
posterior "Quem movimenta (ajuste na T04): PM, PO, GPM, Product Ops e tipo adm". Estamos seguindo a mais recente (a T11 formaliza).

## 2026-11-20 — Fluxo do PO · T13: tela da esteira (colunas e cards)

**Tela:** aba Upstream (`components/FluxoPoUpstream.tsx`) lê `GET /api/fluxo-po/upstream` e mostra 6 colunas (1.1, 1.2, 2.1, 3.1, 3.2, 4.1 — sem
Triagem; as 3 últimas marcadas "Somente exibição"), com contador por coluna e rolagem horizontal. Com KMM4 selecionado, aviso de que o fluxo
existe só no KMM5.
**Campos do card (docs/fluxo-po-decisoes.md §5):** número (link `urlPbiAzure`, abre o PBI no Azure DevOps), título, cliente em todas;
Area Path (sem o prefixo `KMM5\`; a raiz aparece como "KMM5 (sem esteira)") e prioridade (só 1–4; 0/vazia não mostra) da 1.2 em diante;
**aging** (hoje − Data Abertura Produto, fallback Created Date) só em 1.1 e 1.2, **vermelho acima de 30 dias**; **Data Comitê** só na 2.1, com o
indicativo vermelho "Atrasada" quando já passou (e "Sem Data Comitê" quando falta). Ordem: a da API (prioridade → mais antigo → ID), exceto a
2.1, que vai pela Data Comitê mais próxima/vencida primeiro. Cards inconsistentes em destaque e prontidão ficam para a T14.
**Filtros (no cliente: ~170 cards):** *Esteira* = uma área filha do KMM5 **mais os cards da raiz KMM5** (1.1, ainda sem esteira, são de quem
classifica); *Meus itens* = PBIs em que o usuário é o **PO** (`Custom.PO`, texto) ou o **responsável** (`System.AssignedTo`: e-mail ou nome).
Casamento de nomes (`nomesCompativeis`): igualdade sem caixa/acento ou nome mais curto (≥ 2 palavras) contido no mais longo — "Heder Martins"
casa "Heder Luiz Martins Junior". Para isso `PbiFluxo` ganhou `po`, `responsavel` e `responsavelEmail`, `CAMPOS_LEITURA_PBI` ganhou
`System.AssignedTo`, e a rota devolve `eu` ({ email, nome } do `AllowedUser`). **Limite:** usuário sem `nome` nem e-mail casável no cadastro não
terá "meus itens" (o botão avisa em dica); vale preencher o nome no cadastro de acesso.
Um selo à direita mostra se o perfil pode movimentar ou só visualizar (a movimentação é da T15).
**Conferido (servidor local, dados reais, 172 cards):** 17/122/13/8/1/11 por coluna; filtro Serviços da Carteira = 58 (17/21/8/2/0/10, igual à
contagem independente da T04); "Meus itens" com a Fabiana Napoli = 26 (igual à conta feita à parte); com o Heder = 0 (não há PBI no nome dele);
aging vermelho e "Atrasada" aparecem; rota respondeu por HTTP. Login e usuário foram simulados só no servidor de teste (revertido); a rota com
sessão real do Supabase continua sem teste ponta a ponta. `npm run test:fluxo-po`: 69 testes.

## 2026-11-20 — Fluxo do PO · T14: prontidão, bloqueios e contadores

**Card:** nas etapas com movimento (1.1, 1.2, 2.1) mostra **"Pronto para mover"** (verde) ou **"Falta: …"** (âmbar) com o que falta em texto curto
(`resumirFalta`: "Esteira (Area Path)", "Classificação", "Cliente", "Data Abertura Produto", "Data Comitê"; o texto completo fica na dica do
card). 3.1, 3.2 e 4.1 não mostram prontidão (só exibição na Fase 1). **Card inconsistente** (hoje, só Etapa Comitê sem Data Comitê, na 2.1):
borda e fundo vermelhos e faixa "Inconsistente: <motivo>" no lugar da prontidão (o motivo já diz o que falta).
**Contadores:** no cabeçalho de cada coluna com movimento, "N prontos" (verde) e "M bloqueados" (âmbar), calculados com `contarPorEtapa` sobre os
cards que passam nos filtros de esteira e "Meus itens". **"Somente bloqueados (N)":** mostra só os cards com movimento que ainda não cumprem
a regra (inclui os inconsistentes); as colunas só de exibição ficam vazias; os contadores de prontos NÃO zeram com o filtro ligado.
"Bloqueado" aqui = não cumpre a regra do PRÓXIMO movimento (para a 2.1, a regra de ir à 3.1/3.2); a volta não conta como bloqueio.
**Conferido (servidor local, 172 cards reais):** 1.1 = 0 prontos/17 bloqueados; 1.2 = 14/108; 2.1 = 11/2 com 2 inconsistentes — idêntico à conta
feita à parte sobre a resposta da API; com "Somente bloqueados" = 127 cards (17+108+2), nenhum "Pronto para mover" visível; os 2 cards
inconsistentes aparecem em vermelho (#38790 e #40933, Etapa Comitê sem Data Comitê, MARONI). Dado para o Heder: 108 dos 122 cards da 1.2 estão
bloqueados por falta de Data Comitê — é o esperado, pois ainda ninguém definiu o comitê deles. `npm run test:fluxo-po`: 71 testes.

## 2026-11-20 — Fluxo do PO · T11: permissões do fluxo

**Regra (já valia no servidor desde a T04/T05; aqui fica formalizada):** o papel do **cadastro de acesso** (`AllowedUser.papel`, texto livre) define
quem movimenta: **PM, PO, GPM, Product Ops** (e as grafias "Product Manager/Owner/Operations"), comparados sem caixa/acento e aceitando mais de
um papel no campo ("PM/PO"); **usuários `tipo = adm` também**. Os demais perfis só visualizam. Quem não tem papel cadastrado só visualiza.
O movimento só acontece a partir das etapas 1.1, 1.2 e 2.1 (3.1, 3.2 e 4.1 são só exibição).
**Verificação no servidor, em toda gravação:** `exigirPermissaoMovimento(usuario)` (`lib/fluxo-po-servidor.ts`) é a porta de entrada de toda escrita do
fluxo — `moverPbiFluxoPo` já a usa e a API do checklist (T10) deve chamá-la antes de gravar. Negação = 403 com o motivo
(`permissaoDoFluxo`): "Seu papel no cadastro de acesso é "CS", então você só visualiza o Fluxo do PO. Movimentam: PM, PO, GPM, Product Ops e
administradores. Peça ao administrador para ajustar o seu papel." (ou "não tem papel"). A leitura (quadro e detalhe) segue aberta a qualquer usuário logado.
**Tela:** o selo "Somente visualização" passou a mostrar esse motivo na dica; a rota `/api/fluxo-po/upstream` devolve `permissao: { pode, motivo }`.
**Como cadastrar o papel e o nome:** não existe tela para isso (o cadastro é por script), então `scripts/adicionar-acesso.mjs` ganhou `--nome="..."` e
`--papel=...` (ex.: `--nome="Fulano de Tal" --papel=PO`). O nome alimenta o filtro "Meus itens" e a assinatura do comentário no PBI e deve se parecer com
o do Azure DevOps. **Correção no mesmo script:** rodar sem `--tipo` num e-mail já cadastrado como `adm` o rebaixava para `user` (o código não seguia o
próprio comentário); agora só muda o que for passado. Tela de gestão de acessos na Administração fica como melhoria futura (não pedida). `npm run test:fluxo-po`: 73 testes.

## 2026-11-20 — Fluxo do PO · T15: mover cards com validação e confirmação

**Como se move:** só quem pode movimentar (selo "Você pode movimentar") e só cards das etapas 1.1, 1.2 e 2.1. Duas formas: **arrastar** o card (enquanto
arrasta, as colunas de destino possíveis se destacam com borda tracejada e as demais esmaecem; soltar numa coluna não permitida nem é aceito pelo
navegador) ou o botão **"Mover"** no card (menu com os destinos possíveis: avançar, avançar para 3.1/3.2 na 2.1, voltar). O botão serve também em tela
de toque, onde não há arrastar. Ambos abrem a mesma confirmação (`components/FluxoPoMoverDialog.tsx`).
**Confirmação:** mostra o destino (rádio com todos os destinos possíveis — na 2.1 dá para escolher **3.1 ou 3.2**, ou a volta marcada "proposta"), e:
se a regra é cumprida, o quadro **"Ao avançar, grava no PBI"** (campo, valor atual → novo; 3.1 mostra Etapa + tag, 3.2 só a Etapa), mais as notas (Status
continua Backlog, comentário e log, cópia da Data Comitê nos Assesments, aviso de proposta na volta); se NÃO é cumprida, o motivo ("Ainda não dá para mover
este card" + as faltas), o botão de confirmar fica desabilitado, **nada é gravado e o card continua onde está**, com link para completar o PBI no Azure.
Esc, "Cancelar" ou clique fora fecham. A regra é avaliada no navegador só para orientar (`avaliarMovimento` do módulo puro); **o servidor refaz tudo**.
**Gravação:** `POST /api/fluxo-po/mover { id, destino }` (T05–T09). Em sucesso a tela troca o card pelo devolvido (recalcula coluna e ordem com `montarCards`),
atualiza contadores e mostra um aviso verde com o resultado (comentário registrado, Assesments atualizados e qualquer aviso: proposta de volta, falha de comentário,
falha de Assesment, falha do log). Erros: 422 (a regra deixou de valer no Azure desde que a tela carregou) → o diálogo continua aberto com a mensagem e as faltas
do servidor; 409 (PBI mudou durante a gravação) → mensagem + botão "Atualizar o quadro", que recarrega; 403/502 → mensagem do servidor.
**Esclarecimento do conflito de revisão:** o servidor lê o PBI no instante de gravar e usa ESSA revisão no `test /rev`, então uma alteração feita por outra pessoa
depois que a TELA carregou não gera 409 — o movimento é reavaliado com o estado atual do Azure (passa se a regra ainda vale, 422 se não). O 409 só ocorre numa
corrida dentro da janela entre a leitura e o PATCH do servidor.
**Conferido no navegador (servidor local, dados reais; gravações só no PBI de teste 46766, depois restaurado):** diálogo de bloqueio num card real (#11991, falta Data
Comitê; confirmar desabilitado); arrastar 1.2 → 2.1 (alvos 1.1 e 2.1 destacados, 3.1 recusa, 2.1 abre a confirmação); 46766 com Data Comitê preparada: avançar 1.2 → 2.1
(card passou à coluna 2.1 com 31/12/2031, comentário publicado, Data Comitê copiada para o Assesment 46767), voltar 2.1 → 1.2, e de novo avançar; 3.1/3.2 trocáveis
dentro do diálogo; Data Comitê removida no Azure com o diálogo aberto → 422 mostrado no diálogo, nada gravado. Limpeza: comentários, Assesment, PBI e 4 linhas de log do teste
removidos; estado final igual ao inicial. Login e usuário simulados só no servidor de teste (revertido). A tela com sessão real do Supabase segue sem teste ponta a ponta.
**Limite conhecido:** a confirmação não permite preencher campos faltantes (Data Comitê, Classificação...): isso é a T16 (informações editáveis no detalhe). Hoje 108 dos 122 cards
da 1.2 só avançam depois de alguém preencher a Data Comitê no PBI.

## 2026-11-20 — Fluxo do PO · T10: API do checklist

`GET /api/fluxo-po/pbi/{id}/checklist` (qualquer usuário logado vê) devolve `{ checklist }` com TODAS as etapas que têm checklist (1.1 com 3 itens, 1.2 com 2, 2.1 com 5) e, em
cada item, `marcado`, `marcadoPor` e `marcadoEm`. `PUT` no mesmo endereço, corpo `{ etapa, itemId, marcado }`, marca ou desmarca: **só quem pode movimentar** (403 com o motivo, via
`exigirPermissaoMovimento`, refeito no servidor em toda gravação). Ordem: permissão → entrada (422 se a etapa ou o item não existem no checklist; `marcado` precisa ser booleano) →
confere no Azure que é um PBI do KMM5 (404/422) → grava. Marcar grava **quem** (nome do cadastro de acesso; sem nome, o e-mail) e **quando**; desmarcar limpa os dois e mantém a
mesma linha. 1 linha por (PBI, etapa, item): marcar de novo atualiza em vez de duplicar, e duas marcações simultâneas do mesmo item terminam as duas com 1 linha (o índice único
vira atualização). Código: `lib/fluxo-po-checklist.ts` (montagem pura, testada), `lib/fluxo-po-checklist-servidor.ts` (banco), `scripts/azure-testar-checklist.mjs` (validação).
**Achado (vale para qualquer coluna de data/hora nossa):** colunas `TIMESTAMP(3)` (sem fuso) voltam do PostgREST sem o "Z" ("2026-11-20T23:47:54.857") embora guardem hora UTC; o
navegador leria como hora LOCAL e erraria o horário. `instanteUtc` acrescenta o "Z" na leitura do checklist. **O mesmo vale para `FluxoPoMovimento.criadoEm`** quando o histórico de
movimentos for exibido (T17): normalizar antes de mostrar.
**Conferido no banco real (PBI de teste 46766, linhas apagadas ao final):** 18 verificações — 403 para CS, 422 para item inexistente/etapa 3.1/valor não booleano/ID inválido/Assesment,
404 para PBI inexistente, nada gravado nas recusas, marcar com nome e com e-mail, leitura, remarcar sem duplicar, desmarcar limpando, corrida de duas marcações. `npm run test:fluxo-po`: 78 testes.

## 2026-11-20 — Fluxo do PO · T16: detalhe do card (abas por etapa, faixa de prontidão e informações editáveis)

**Tela:** `/fluxo-po/<id>` (`components/FluxoPoDetalhe.tsx`), aberta pelo botão **"Detalhes"** que agora existe em todos os cards do quadro (inclusive 3.1, 3.2 e 4.1, só leitura).
Cabeçalho (número com link para o Azure, título, etapa atual, prioridade, cliente, esteira, aging vermelho acima de 30 dias, Data Comitê com "atrasada"), **uma aba por etapa**
(1.1 Classificação, 1.2 Priorizar e propor solução, 2.1 Comitê / Proposta de solução; a aba aberta é a da etapa atual; concluídas com ✓, atual marcada), **faixa de prontidão** da etapa atual
("Pronto para mover", "Falta: …", "Inconsistente: …" ou "somente exibição", com o botão "Mover card…" que reabre a confirmação da T15) e o quadro **"Informações da etapa"**.
**Campos por aba (doc §6):** 1.1 = Cliente, Classificação, Area Path (esteira), Data Abertura Produto · 1.2 e 2.1 = Cliente, Classificação, Data Comitê. O rascunho é um só para as três abas
(trocar de aba não perde o que foi digitado); "Salvar informações" grava só os campos alterados, "Descartar alterações" volta ao PBI.
**Listas do Azure (`lib/fluxo-po-listas-servidor.ts`, cache de 5 min, só quando completas):** Classificação (12) e **Cliente (273, com busca)** são listas fechadas lidas do Azure; Area Path = esteiras
(áreas filhas do KMM5) + "KMM5 (sem esteira)"; datas por seletor de data. Valor atual fora da lista (legado) continua selecionável. Falha ao ler uma lista não derruba a tela (aviso).
**Gravação (`PATCH /api/fluxo-po/pbi/<id>/informacoes`, `editarInformacoesPbi`):** permissão no servidor (403) → só campos conhecidos como texto (422) → lê o PBI agora → `avaliarEdicao`
(422 com as faltas: Area Path vazio/fora do KMM5, data inexistente; valor fora da lista é recusado pelo Azure e a mensagem dele volta limpa) → PATCH `test /rev` → relê → se a **Data Comitê ganhou valor**,
copia para **todos os Assesments filhos** (falha não reverte; limpar a data NÃO limpa os Assesments e avisa). Texto vazio limpa o campo (exceto Area Path). O PBI precisa estar em alguma etapa do
quadro (fora disso, 422). Mudar o Area Path pode trocar o card entre 1.1 e 1.2 — a tela e o servidor avisam ("passa a aparecer em 1.1/1.2"). Sem comentário no PBI (só troca de etapa comenta).
`GET` no mesmo endereço devolve PBI, card, listas, permissão e quem está vendo (qualquer usuário logado).
**Auditoria das edições:** no histórico do Azure toda edição aparece como feita pelo **dono do PAT**, não pelo usuário. Por isso cada tentativa de edição entra no log `FluxoPoMovimento` com
`direcao = "edicao"` (origem/destino = etapa antes/depois, `alteracoes` com de/para, quem e o resultado; recusas também). "Sem mudanças" não gera linha. (Decisão minha, sem mudança de schema: a
coluna é texto; vale confirmar com o Heder.)
**Somente visualização:** quem não pode movimentar vê os mesmos valores sem controles, com o selo e o motivo ("Seu papel no cadastro de acesso é …"); o servidor recusa PATCH/PUT por HTTP (conferido: 403).
**Conferido (servidor local, dados reais; gravações só no PBI de teste 46766 e no Assesment 46767, restaurados):** `scripts/azure-testar-editar.mjs` — 25 verificações (403, 422 por campo/vazio/fora do KMM5/data
inexistente, valor fora da lista do Azure, "sem mudanças", editar Classificação e Cliente, Area Path para a raiz → card na 1.1 e de volta à 1.2, Data Comitê copiada ao Assesment, limpar, falha de Assesment
sem reverter, log com todas as tentativas, estado final igual ao inicial). No navegador: cabeçalho, 3 abas, faixa ("Falta: Data Comitê" → "Pronto para mover" após salvar a data), edição da Classificação e da
Data Comitê pela tela, botão Mover da faixa, modo CS sem controles, "Detalhes" nos 172 cards. Login e usuário simulados só no servidor de teste (revertido); sessão real do Supabase segue sem teste ponta a ponta.
`npm run test:fluxo-po`: 84 testes. **Para a T17:** checklist (API pronta, T10), descrição, comentários, anexos, histórico (leitura pronta, T08), "Quando avança" e "Ao avançar, grava no PBI".

## 2026-11-20 — Fluxo do PO · T17: detalhe com checklist, descrição, comentários, anexos, histórico e quadros "Quando avança" / "Ao avançar"

Abaixo do quadro de informações (T16), a aba aberta mostra (`components/FluxoPoDetalheBlocos.tsx`, cada bloco carrega sozinho; a falha de um não derruba os outros):
- **Checklist da etapa** (API da T10): caixas de marcar com "feitos de total"; cada item marcado mostra **quem marcou e quando** (fuso de Brasília). Quem só visualiza vê tudo e não marca (a dica explica); marcar é
  otimista e volta atrás se o servidor recusar.
- **Descrição da solicitação** (somente leitura): HTML do campo Descrição já sanitizado (T08), com rolagem e aviso quando muito longa.
- **Comentários:** lista (mais recentes primeiro, autor, data, "editado em", HTML sanitizado) e, para quem pode movimentar, caixa para **publicar comentário novo no PBI**
  (`POST /api/fluxo-po/pbi/<id>/comentarios`, corpo `{ texto }`; `GET` no mesmo endereço lê). Regras: só quem movimenta (403 com o motivo), texto não vazio e até **4000 caracteres** (422), o item precisa
  ser PBI do KMM5. **O autor no Azure é o dono do PAT** (a integração), então o texto sai como "**Nome** · data (via Produto Hub)" + a mensagem, tudo **escapado** (testado: tags viram texto, quebras de linha viram `<br>`).
  Não vai para o log `FluxoPoMovimento` (o próprio comentário já traz o nome e a data).
- **Anexos:** nome (link do Azure), tamanho, autor e data (T08). **Histórico**, com duas visões: "PBI no Azure" (revisões, T08) e **"Movimentos na plataforma"** (novo: `GET /api/fluxo-po/pbi/<id>/movimentos`, até 100 linhas do log
  `FluxoPoMovimento` — quem, quando, de → para, "Concluído/Concluído com aviso/Bloqueado/Sem permissão/Conflito/Erro", motivo, campos gravados e avisos; edições aparecem como "Edição das informações").
- **"Quando avança"** (`QUANDO_AVANCA`) e **"Ao avançar, grava no PBI"** (`AO_AVANCAR`) por aba, com os textos do doc §6 e as regras de movimento; 2.1 lista as duas saídas (3.1 com a tag, 3.2 sem). Um teste garante que os destinos descritos
  são exatamente os avanços que `destinosPossiveis` permite.
**Dois achados nos dados reais (corrigidos):** (1) `GET /workItems/<id>/updates` traz `revisedDate` = **até quando a revisão valeu** (o instante em que a seguinte a substituiu) e, na mais recente, o marcador
`9999-01-01` — a tela chegou a mostrar "31/12/9998". O horário em que a revisão FOI FEITA é `System.ChangedDate`; `instanteDaRevisao` usa esse campo (ignora o marcador). Isso também corrige o horário do histórico e a data dos anexos
desde a T08. (2) as datas do log (`criadoEm`) voltam sem fuso: `montarMovimentos` aplica `instanteUtc` (o aviso da T10 sobre isso se confirmou).
**Conferido (servidor local, PBI de teste 46766, tudo desfeito depois):** os 7 blocos carregam com dados reais; marcar o checklist grava "Marcado por Heder Martins em 20/11/2026 21:12" (e a hora de Brasília bate);
comentário publicado aparece no topo com a assinatura e o texto escapado, e o total sobe de 3 para 4; edição de Classificação aparece em "Movimentos na plataforma"; HTTP: 422 para comentário vazio/não texto/Assesment, 403 para
perfil CS (POST de comentário e PUT de checklist) e leitura aberta (200); modo CS: caixas desabilitadas, sem campo de comentário, mas tudo visível. Comentário, classificação, linha do checklist e linha do log apagados/restaurados ao final.
Login e usuário simulados só no servidor de teste (revertido); sessão real do Supabase segue sem teste ponta a ponta. `npm run test:fluxo-po`: 90 testes.

## 2026-11-20 — Fluxo do PO · T18: botão "Agente de Classificação", sem função

O botão **"Agente de Classificação"** aparece **só na aba 1.1**, no cabeçalho do bloco "Descrição da solicitação" (`components/FluxoPoDetalheBlocos.tsx`), com um selo "em breve" e a dica
"Em breve: o agente que ajuda a classificar a demanda chega em uma fase seguinte". **Não executa nenhuma ação** (Fase 2 do roadmap, `docs/fluxo-po-decisoes.md` §6 e §12): é um `<button type="button">` sem
`onClick`, sem navegação e sem chamada ao servidor. Nas abas 1.2 e 2.1 ele não existe.
**Conferido no navegador:** presente na 1.1 e ausente na 1.2 e na 2.1; ao clicar, não abre diálogo, a URL não muda e nenhuma requisição nova é feita; `type="button"` (não envia formulário).

## 2026-11-20 — Fluxo do PO · T19: atualização do quadro e conflitos

**Quadro (`components/FluxoPoUpstream.tsx`):** botão **"Atualizar"** no topo (gira e vira "Atualizando…" durante a busca) e texto "Atualizado às HH:MM". Atualizar **não esconde o quadro** (só a primeira
carga mostra "Carregando…"). Se a atualização falhar e já havia cards, o quadro **não é esvaziado**: continua com os da última atualização e mostra o aviso. **Ao voltar para a tela** (aba do navegador visível de novo ou janela
em foco) com dados de mais de 30 s, o quadro se atualiza sozinho — menos com a confirmação de movimento aberta ou um card sendo arrastado. Voltar antes de 30 s não busca de novo. (Chegar à tela vindo do detalhe já carrega do zero.)
**Detalhe (`components/FluxoPoDetalhe.tsx`) — aviso de que o PBI mudou:** enquanto a tela está aberta, ela consulta a revisão do PBI (`GET /api/fluxo-po/pbi/<id>/revisao`, leitura leve: revisão, quando e por quem) a cada 45 s e ao voltar
para a janela. Se a revisão for outra, mostra "**Este PBI foi alterado no Azure DevOps por <quem> às <hora>, depois que você abriu a tela**", com **Atualizar** (se houver alterações não salvas, o botão avisa que elas serão descartadas) ou **Ignorar**.
Salvar ou mover reajustam a referência sozinhos.
**Conflito por campo ao salvar (`detectarConflitoDeEdicao`):** o `PATCH .../informacoes` agora aceita `{ entrada, base }` — `base` são os valores que a tela mostrava dos campos editados. Se, no Azure de agora, algum desses campos já não tem o valor visto
(outra pessoa o mudou), o servidor recusa com **409 e a lista** ("Classificação: agora está "Fast Track" (você viu "EDI")") e **nada é gravado**; a tela mantém o rascunho e oferece "Atualizar e descartar minhas alterações" ou "Continuar editando".
Mudança em OUTRO campo do PBI não é conflito (o salvar passa e a tela já mostra o valor novo). Datas comparam pelo dia; o corpo antigo (só os campos) continua aceito, sem a checagem. A tentativa recusada entra no log como "conflito".
Mover cards já era seguro (T15): o servidor reavalia com o PBI atual e usa a revisão lida na hora do PATCH.
**Achados nos dados reais:** (1) **publicar um comentário ALTERA a revisão** do PBI no Azure (81 → 82), e **apagar um comentário também**: por isso, depois de um comentário publicado pela própria tela, ela reajusta a referência (senão se acusaria
sozinha), e scripts de teste que restauram o PBI precisam ler a revisão DEPOIS de apagar comentários (um script de limpeza falhou por isso no teste e foi refeito). (2) Um comentário de outra pessoa no Azure também aparece como "PBI alterado" (é uma revisão nova).
**Conferido (servidor local, dados reais, PBI de teste 46766, restaurado):** `scripts/azure-testar-editar.mjs` agora com 33 verificações (revisão leve, 409 com base desatualizada e lista, base inválida 422, base certa grava, base de campo não editado ignorada, comentário e a revisão).
No navegador: Atualizar com quadro visível (172 cards durante a busca), falha de atualização mantendo os 172, foco/visibilidade antes de 30 s sem busca e depois de 30 s com 1 busca; no detalhe, rascunho + mudança de outro campo no Azure → aviso com "alterações não salvas" e salvar passa sem
falso conflito; mudança do MESMO campo → 409 com a lista, rascunho mantido, Azure intocado, "Atualizar e descartar" traz o valor novo; comentário próprio não dispara o aviso. Login e usuário simulados só no servidor de teste (revertido). `npm run test:fluxo-po`: 93 testes.

## 2026-11-20 — Fluxo do PO · T20: testes das regras e da escrita

**Duas camadas de teste:**
1. **Unitários (sem rede; `npm run test:fluxo-po`, 101 testes):** regras puras (`lib/fluxo-po.ts`: etapa derivada, os 3 movimentos e a volta, edição, conflito, aging, permissão, comentário, replicação, erros do Azure), checklist, log,
   detalhe (anexos, histórico, movimentos) e sanitizador de HTML. **Cobertura medida** (`node --test --experimental-test-coverage`): **100% das linhas** em todos os módulos de regras; **ramos 95,4%** em `fluxo-po.ts`, 98,3% em `html-seguro.ts`,
   89,9% em `fluxo-po-detalhe.ts`, 100% em checklist, log e campos. Os ramos restantes são valores padrão defensivos (`?? ""`) e o caso inalcançável "Status diferente de Backlog" na 2.1 → 3.x (a derivação já garante Backlog). Nesta tarefa entraram
   testes das bordas reais: Area Path vazio na 1.1, Data Comitê inexistente na 1.2, limpar a Data Abertura Produto, relações sem URL, falha de Assesment que não é `Error`, 400 do Azure sem mensagem, nomes em ordem inversa, link do PBI e ordenação sem datas.
2. **Integração (Azure DevOps e Supabase REAIS, só no PBI de teste 46766; `npm run test:fluxo-po:integracao`, 113 verificações em 4 scripts):**
   `azure-testar-mover.mjs` (29: movimento, volta, comentário com falha simulada, Assesment com falha simulada, conflito de revisão, log) · `azure-testar-editar.mjs` (33: edição, listas do Azure, conflito por campo, revisão leve) ·
   `azure-testar-checklist.mjs` (18) · **`azure-testar-fluxo-completo.mjs` (33, novo)**: volta 1.2 → 1.1 (proposta), **1.1 → 1.2**, **1.2 → 2.1 com a Data Comitê copiada para o Assesment**, **2.1 → 3.1 e 2.1 → 3.2** (os dois, em execuções reais),
   bloqueios com motivo sem gravar nada, perfil sem permissão (403), "3.x não se movimenta", comentário de transição (origem, destino e usuário), log de todas as tentativas e uma **corrida real**: dois movimentos ao mesmo tempo no mesmo PBI — passou exatamente
   um e o outro levou **409** de conflito de revisão, sem escrita nem comentário dele (nesta rodada, 3.2 venceu).
   Todos restauram o PBI, o Assesment 46767, os comentários e o log ao estado original (mesmo se um passo falhar) e só aceitam o PBI 46766 (outro ID exige `FLUXO_PO_PERMITIR_OUTRO_ID=1`). **Pré-requisito do fluxo completo:** o PBI de teste em 1.2, sem Data Comitê e sem tags.
   **Como rodar:** na máquina do Heder (usa o PAT e a chave do Supabase do `.env`; `--use-system-ca` por causa do certificado corporativo): `npm run test:fluxo-po:integracao`. Os unitários não precisam de nada.
**Não coberto por teste automatizado (limite conhecido):** as telas (conferidas à mão no navegador em cada tarefa) e a rota HTTP com sessão real do Supabase (login por link mágico) — os testes chamam as mesmas funções das rotas, e as rotas foram conferidas por HTTP com usuário simulado em servidor local.
**Lição registrada:** apagar ou criar comentário sobe a revisão do PBI; todo script que restaura o PBI lê a revisão DEPOIS de apagar os comentários.

## 2026-11-20 — Fluxo do PO · T21: documentação e piloto com PM e PO

Entregues (em `docs/`): **`fluxo-po-guia-de-uso.md`** (guia para PM e PO: quem pode o quê, as etapas e o estado do PBI em cada uma, o quadro, como mover e o que cada movimento grava, o detalhe, avisos e perguntas frequentes),
**`fluxo-po-piloto.md`** (plano do piloto em **todas as esteiras**: pré-requisitos, retrato do quadro em 20/11/2026 — 172 cards, 17/122/13/8/1/11, com 14 prontos e 108 bloqueados na 1.2 —, roteiro de 9 cenários para o ensaio no PBI de teste, consultas SQL sobre o log
`FluxoPoMovimento` para medir bloqueios, motivos e quem movimentou, como registrar ajustes e critérios de encerramento) e **`fluxo-po-ajustes.md`** (22 ajustes priorizados P1/P2/P3 com a evidência de cada um e o esforço).
`docs/fluxo-po-decisoes.md` foi atualizado: volta de etapa marcada como "proposta implementada", permissões com a decisão de 2026-11-20 (PM, PO, GPM, Product Ops e adm), premissas técnicas confirmadas (T01/T02), pendências residuais resolvidas
(identificação por papel e nome, lista de Classificação do Azure, piloto em todas as esteiras) e nova seção 14 com o estado da Fase 1 e as três decisões ainda abertas.
**O piloto em si é com o Heder, PM e PO** (esta tarefa deixa tudo pronto para ele começar). **Pendências P1 que dependem do Heder:** (1) o que cada volta grava; (2) onde fica o card inconsistente; (3) quem recebe papel e nome no cadastro (hoje só 2 de 17 movimentam).
**Melhoria de maior valor identificada para o piloto (ajuste 1):** permitir preencher o que falta (Data Comitê, esteira, classificação...) na própria confirmação do movimento — o servidor já aceita esses valores; falta o formulário.

## 2026-11-20 — Fluxo do PO · T22: publicação

**O que eu consegui verificar daqui (e está ✅ em `docs/fluxo-po-publicacao.md`):** build de produção (`next build`) compila, passa no lint e nos tipos, com as rotas do Fluxo do PO dinâmicas; testes (101 unitários, 113 de integração); e, com o novo
`scripts/verificar-publicacao-fluxo-po.mjs` (somente leitura + uma linha de teste do RLS, apagada na hora): variáveis necessárias presentes (o `.env` aponta para o Supabase `dcojvfhoskaxqhoxgadh` e a organização Azure `kmmbynstech`), tabelas
`FluxoPoChecklist` e `FluxoPoMovimento` existem (migration aplicada), **RLS ligado** (a chave pública não lê nem grava), o PAT lê o KMM5, os **15 campos** do fluxo e o tipo `Assesment` existem no Azure.
**O que só o Heder pode fazer** (checklist com os passos exatos no mesmo documento): confirmar que a **Vercel** tem as mesmas variáveis (mesmo projeto Supabase e o PAT com Work Items Read & write — e anotar a validade do PAT), **cadastrar papel e nome** de quem opera,
fazer o **`git push`** (T10 a T22 estão só commitadas localmente) e o **teste com login real** depois do deploy (roteiro de 6 passos com o PBI 46766). Rollback: promover o deploy anterior na Vercel; a migration só acrescenta tabelas.
**Achado do relatório de acessos (dados reais, sem mexer):** 17 usuários cadastrados, **só 2 movimentam** (as duas administradoras; uma sem nome e a outra com nome de uma palavra só, que não casa no "Meus itens"), 15 só visualizam, 16 sem nome. Dois e-mails parecidos
(`catrini.olkowski`/`catrini.olkwoski`) merecem conferência. Papel e nome são dado de acesso e decisão do Heder: **não alterei o cadastro**; deixei o comando pronto.

## 2026-11-22 — Fluxo do PO · ajustes pós-publicação, grupo 1: nomes das etapas, checklist e "Quando avança"

Pedido do Heder: etapa **1.1** passa a se chamar **"Classificar"** e a **1.2** **"Priorizar - Backlog da Esteira"** (`ETAPAS_FLUXO`; vale para as colunas, abas, avisos, confirmação e o texto dos comentários de transição no PBI — comentários já publicados mantêm o nome antigo);
checklist da 1.2 vira **"Avaliar Solicitação de cliente"** e **"Programar análise para comitê"**; "Quando avança" da 1.2 vira **"Pós validação de requisição pelo PO e alocação para comitê/Análise"**. Os **identificadores internos** dos dois itens do checklist da 1.2 também mudaram
(`avaliar-solicitacao-cliente`, `programar-analise-comite`) para que marcações dos itens antigos (se houvesse) não ganhassem outro significado; o piloto ainda não tinha marcações. Docs vivos (`fluxo-po-decisoes.md`, `fluxo-po-guia-de-uso.md`) atualizados;
este histórico mantém os nomes antigos nas entradas anteriores. Testes unitários e o teste de integração do checklist ajustados e passando.

## 2026-11-22 — Fluxo do PO · ajuste 1 (preencher dados na confirmação) e regra do Cliente em qualquer movimento

**Cliente obrigatório em QUALQUER movimento** (pedido do Heder): `avaliarMovimento` exige o Cliente preenchido em todo avanço e em toda volta (1.1→1.2, 1.2→2.1, 2.1→3.1/3.2, 2.1→1.2, 1.2→1.1); a falta aparece como "Preencher o Cliente." (e "Falta: Cliente" no card e na faixa do detalhe).
O cancelamento de demanda (item 2 do mesmo pedido) NÃO é "movimentação" e não exige Cliente. Efeito nos dados reais do dia: os cards sem Cliente passaram a "bloqueados" (130 bloqueados no quadro; eram 127 na medição de 20/11, sendo 3 a mais por falta de Cliente).
**Ajuste 1 — preencher na confirmação:** `camposParaMover(pbi, destino)` diz o que o card precisa e ainda não tem (esteira, Classificação, Cliente, Data Abertura Produto na 1.1→1.2; Cliente e Data Comitê na 1.2→2.1 e 2.1→3.x; só o Cliente nas voltas). A confirmação (`FluxoPoMoverDialog`)
mostra "Falta preencher para mover" com **só esses campos**, usando o mesmo editor do detalhe (`components/FluxoPoCampo.tsx`, extraído do detalhe) com as listas do Azure (`GET /api/fluxo-po/listas`, cache de 5 min; Cliente com busca; a esteira não oferece a raiz KMM5). O botão só habilita quando tudo cumpre a regra; o quadro
"Ao avançar, grava no PBI" já mostra o que foi digitado; os valores seguem em `entrada` no `POST /api/fluxo-po/mover` e são gravados **junto com o movimento** (1 PATCH, `test /rev`). Todas as alterações do movimento (inclusive Cliente e Data Comitê) entram no log.
**Listas do Azure na validação (ajuste 6):** `avaliarMovimento` ganhou o 4º parâmetro `{ classificacoes, clientes }`; o servidor busca as listas de agora quando a confirmação traz Classificação ou Cliente e confere o que foi informado (fora da lista = 422 "não existe na lista do Azure"); um Cliente que já está no PBI (legado) não é reconferido. Sem as listas, vale a lista fixa do código.
**Conferido:** 105 testes unitários (novos: Cliente em todos os movimentos, entrada de Cliente/Data Comitê, listas do Azure, `camposParaMover`); integração `azure-testar-fluxo-completo.mjs` agora com 40 verificações (Cliente barrando 1.2→2.1 e a volta, Cliente e Classificação fora da lista, volta e 1.1→1.2 com campos informados na confirmação); no navegador, num card sem Cliente nem Data Comitê:
o formulário apareceu só com esses dois campos, o botão ficou desabilitado até preencher (Cliente pela lista pesquisável e a data), mostrou "Cliente: vazio → FSJ TRANSP · Etapa · Data Comitê", e o movimento gravou tudo, comentou e copiou a data para o Assesment.
**Dois achados:** (1) o filtro de hora dos testes de integração usava o relógio da máquina contra o `criadoEm` do banco; com diferença de poucos segundos as primeiras linhas do log ficavam fora da conferência — agora há uma folga de 30 s. (2) O teste do checklist agora guarda e devolve marcações que já existam no PBI de teste (o teste real do Heder em produção deixou duas) em vez de recusar rodar.

## 2026-11-22 — Fluxo do PO · filtro de várias esteiras, filtros guardados na sessão e PO nos cards e no detalhe

**Esteiras (várias):** o filtro "Esteira" do quadro virou seleção múltipla com busca (`MultiSelectFiltro`; "Todas as esteiras" quando nada está marcado, "N selecionados" no botão). Continua mostrando **os cards da raiz KMM5 (1.1) junto** com as esteiras escolhidas; o resumo diz "em X" (uma esteira) ou "em N esteiras".
**Filtros na sessão:** esteiras, "Meus itens" e "Somente bloqueados" (e a aba Upstream/Downstream da página) ficam em `sessionStorage` (`fluxo-po:filtros:v1`, `fluxo-po:aba:v1`): abrir o detalhe e voltar, ou recarregar a página, mantém tudo; fechar a aba do navegador limpa. Tudo em `try/catch` (armazenamento
bloqueado = funciona sem lembrar). Esteira guardada que deixou de existir no Azure sai do filtro sozinha; os filtros só são gravados depois de restaurados (não sobrescrevem o guardado com os valores iniciais).
**PO:** os cards das etapas 1.2, 2.1, 3.1, 3.2 e 4.1 mostram "PO: <nome>" (ou "PO: sem PO", em cinza, quando o campo está vazio); a 1.1 não mostra, como pedido ("a partir da 1.2"). O cabeçalho do detalhe mostra o PO em **todo** card, em qualquer etapa.
**Conferido (servidor local, dados reais):** com Serviços da Carteira + SWAT marcadas o quadro mostrou 88 cards (17/44/9/8/10), igual à conta independente sobre a resposta da API; com "Somente bloqueados" ligado, abrir um Detalhes e voltar pelo link do detalhe manteve as duas esteiras e o filtro (57 cards = 17+38+2); PO apareceu nos cards da 1.2 e da 2.1,
não na 1.1, e no cabeçalho do detalhe. Dado real do dia: 20 dos 121 cards da 1.2 estão sem PO no Azure.

## 2026-11-22 — Fluxo do PO · cancelamento de demanda (aba 1.1)

**O que é:** novo bloco "Cancelamento de Demanda" no detalhe, **só na aba 1.1**, entre "Descrição da solicitação" e "Comentários". 5 botões de motivo (`MOTIVOS_CANCELAMENTO` em `lib/fluxo-po.ts`): fora de priorização do produto (3 justificativas), Torre de Controle, ERP, TNS, Obrigação Legal. Escolher o motivo preenche uma caixa de texto com o **texto padrão**, que o usuário revisa e **pode editar**
(aviso "texto editado", "Restaurar texto padrão", confirmação ao trocar de motivo com texto editado). O botão "Publicar comentário e cancelar demanda" chama `POST /api/fluxo-po/pbi/<id>/cancelamento` (`lib/fluxo-po-cancelamento-servidor.ts`): permissão de quem movimenta, motivo válido, texto validado (`validarComentario`, mesmo limite dos comentários), PBI lido agora,
PATCH do **Status → Cancelado** com `test /rev` (conflito = 409) e só depois o comentário (assinado com nome, data e "via Produto Hub", mais o motivo). Falha do comentário **não desfaz** o cancelamento: avisa e o log marca "parcial". Toda tentativa vai para `FluxoPoMovimento` com `direcao = "cancelamento"` e destino "Cancelado".
**Decisões minhas (a confirmar):** (1) só vale para card **na etapa 1.1** (o servidor recusa fora dela, com o motivo); (2) **não exige Cliente** (cancelar não é movimentar); (3) o campo **Etapa não é alterado**, só o Status; (4) corrigi só a ortografia evidente dos textos fornecidos (ex.: "Á partir"→"A partir", "esta sendo"→"está sendo", espaço após "TMS.",
"Esta requisição…" mantida); os 5 textos estão nos testes. (5) O motivo escolhido vai no comentário, mas o texto publicado é o que o usuário confirmou (editado ou não).
**Conferido:** 110 testes unitários (novos: textos, motivo inválido, regra só na 1.1, comentário escapado, linha de log); integração `scripts/azure-testar-cancelamento.mjs` (18 verificações, `npm run test:fluxo-po:cancelamento`, **fora** da cadeia `test:fluxo-po:integracao` de propósito, ver abaixo); no navegador, o fluxo completo no PBI de teste 46766 (escolher, editar, confirmar, card sai do quadro).
**EFEITO COLATERAL descoberto (importante para o piloto):** a integração do GLPI com o Azure DevOps (usuária de serviço "SVC - KMM - Integração GLPI com Azure Devops") **reage à mudança de Status para Cancelado postando automaticamente no PBI** a mensagem "Olá! A demanda já foi cancelada. Para maiores informações, procure o time comercial. Ficamos à disposição." (comentários com "[GLPI] #<chamado>").
Isso aconteceu no PBI de teste 46766 nas execuções do meu teste (comentários 32266075 e 32266076, de 22/11 16:04Z, mais possivelmente um da execução pela tela). Em PBI real, essa mensagem pode chegar ao chamado do cliente no GLPI. **Decidir antes do piloto:** manter (o texto combina com cancelamento), ajustar a integração ou orientar o time. Por isso o teste de cancelamento não roda na cadeia padrão.
**PBI de teste 46766 restaurado:** Status Backlog, Etapa Backlog, sem Data Comitê; removi só os meus comentários e linhas de log de teste; os comentários da integração GLPI e o comentário real do Heder (32265968) foram mantidos.

## 2026-11-22 — Fluxo do PO · ordem da coluna 2.1 (Comitê / Proposta de solução)

Pedido do Heder: ordenar a coluna pela Data Comitê, **do mais antigo para o mais novo, com os cards sem Data Comitê no topo**. Antes: data mais próxima primeiro e **sem data por último** (agora invertido para o topo, porque o card sem data é o que precisa de ação). Implementado em `ordenarCardsDoComite` (`lib/fluxo-po.ts`, função pura testada) e usado no quadro (`FluxoPoUpstream`).
Empate (mesma data, ou vários sem data): ordem geral do quadro (prioridade → mais antigo → ID). Só a coluna 2.1 muda; as demais seguem a ordem anterior. Os cards sem data são os "inconsistentes" (Etapa Comitê sem Data Comitê) e continuam em vermelho. Teste unitário novo (111 no total).

## 2026-11-22 — Fluxo do PO · botão "Não cancelar demanda"

Pedido do Heder: quem clica num motivo de cancelamento (aba 1.1) precisa poder desistir. Ao lado de "Publicar comentário e cancelar demanda" há agora **"Não cancelar demanda"**: descarta o motivo escolhido, o texto (editado ou não) e qualquer erro, e o bloco volta ao estado de antes do primeiro clique (só os 5 motivos, sem caixa de texto). Sem confirmação extra, de propósito
(o clique já é a desistência); fica desabilitado enquanto a publicação está em andamento. Nada é gravado no PBI. Conferido no navegador (escolher TNS → texto aparece → "Não cancelar" → 0 motivos marcados, sem caixa de texto nem botões).

## 2026-11-22 — Fluxo do PO · mais 2 motivos de cancelamento (agora 7)

Pedido do Heder: na aba 1.1, dois motivos novos no Cancelamento de Demanda, no fim da lista: **"Excesso de demandas"** e **"Usuário não liberado para abertura de demanda"**, cada um com o texto padrão fornecido (editável antes de publicar, como os demais). Só corrigi ortografia evidente, como nos 5 primeiros: "Devido á"→"Devido à", "esta demanda esta sendo"→"está sendo",
"Key user" → "Key User" no 1º texto e o ";" final do 1º texto trocado por ".". O resto do texto do 2º motivo foi mantido como enviado. Regras iguais às dos outros motivos (só na 1.1, muda o Status para Cancelado, comentário assinado, log). Atenção ao efeito do GLPI já registrado acima. Testes unitários atualizados (7 motivos, textos novos).

## 2026-11-22 — Roadmap e entregas · Kanban do Upstream ocultado

Pedido do Heder: ocultar o botão "Kanban" da aba Upstream de "Roadmap e entregas" e manter o código como comentário, com a nota de que não está mais em uso. Feito: em `app/(app)/roadmap/page.tsx` o botão, o ramo que renderizava o quadro, o `import` e o `setKanbanUpstream` estão **comentados** (o estado virou a constante `kanbanUpstream = false`, com o `useState` original em comentário,
para as condições `!kanbanUpstream && ...` do resto da tela continuarem valendo sem mudança); `components/KanbanUpstream.tsx` inteiro foi comentado (linha a linha, com `export {}` para o arquivo continuar sendo módulo). Ficaram **ativos, com nota de "sem uso"**: o endpoint `GET /api/roadmap/kanban-upstream` e `getKanbanUpstream` (`lib/devops-client.ts`),
e `lib/kanban-upstream.ts` segue ativo porque o **Kanban do Downstream** o usa (o Downstream não foi tocado). Para reativar: descomentar esses trechos em `page.tsx` e o componente (a notação "NÃO ESTÁ MAIS EM USO (2026-11-22)" marca cada ponto). Conferido no navegador: Upstream sem o botão, sub-abas e "Ordenar por…" normais, Downstream com o seu "Kanban".

## 2026-11-23 — Roadmap e entregas · Downstream › Demandas: filtro de Responsável

Pedido do Heder: filtro de responsável no modo **Demandas** do Downstream. Novo seletor múltiplo com busca ("Todos os responsáveis"), na barra de ações, ao lado do filtro de PBIs (`app/(app)/roadmap/page.tsx`, componente da grade de sprints). **Responsável = o da Task/Bug** (o PBI pai não traz responsável nesta tela).
Comportamento (decisão minha, a confirmar): filtrar deixa só as **Tasks/Bugs da(s) pessoa(s)**: as linhas são os PBIs que têm alguma Task dela nas sprints visíveis e as células mostram só as Tasks dela, não as dos colegas no mesmo PBI (mesma lógica dos filtros de Área, Cliente e Estado). As opções vêm de quem tem Task nas sprints visíveis, já respeitando Área, Cliente e Estado;
"Sem responsável" é uma opção, por último; nomes comparados normalizados. O modo **Alocação por sprint não muda** (já tem o filtro "Recurso"). Conferido no navegador com dados reais: sem filtro 426 Tasks de 48 responsáveis; com uma pessoa marcada, 6 Tasks, todas dela; limpar volta ao total.

## 2026-11-23 — Fluxo do PO · cancelamento de demanda também na etapa 1.2

Pedido do Heder: replicar o bloco "Cancelamento de Demanda" na aba **1.2 (Priorizar - Backlog da Esteira)**, entre "Descrição da solicitação" e "Comentários". É o **mesmo bloco** (mesmos 7 motivos, texto editável, "Não cancelar demanda", mesma rota e mesmo log), agora exibido nas abas 1.1 e 1.2. Isto **muda a regra anterior** ("só na 1.1"): `avaliarCancelamento` (`lib/fluxo-po.ts`)
passa a aceitar card **na 1.1 ou na 1.2**; o servidor continua recusando (422, com o motivo) card na 2.1 em diante ou fora do quadro. A regra vale pela etapa em que o card **está**, não pela aba aberta (na aba 1.2 de um card que está na 1.1 o bloco também funciona, e vice-versa). Efeitos iguais aos já registrados: Status → Cancelado, comentário assinado,
card sai do quadro, e a integração do GLPI posta "A demanda já foi cancelada…" (ver entrada de 22/11). Como a 1.2 concentra a maior parte dos cards (121 na medição), o alcance desse efeito do GLPI cresce. Testes unitários ajustados (1.2 permitido; 2.1 recusado, com a nova mensagem). O script `azure-testar-cancelamento.mjs` foi adaptado (não precisa mais levar o card à 1.1
antes de cancelar) mas **não foi executado de novo**: cada execução dispara mensagens automáticas do GLPI no PBI de teste.

## 2026-11-24 — Roadmap e entregas · Downstream › Kanban: card reduzido e quadros mais altos

Pedido do Heder (print com "Validação interna" de 8 cards mostrando 1): (1) **card reduzido**, só ID (link para o Azure) e título (até 2 linhas, título inteiro no hover); (2) botão para alternar **"Card reduzido / Informação completa"**, no mesmo seletor em pílula das outras telas (`AbasVisao`), na barra do Kanban; (3) **quadros mais altos** (`components/KanbanDownstream.tsx`).
**Decisões minhas:** o padrão é **reduzido** (é o que resolve o problema de ver os cards) e a escolha fica em `sessionStorage` (`kanban-downstream:cards:v1`, em try/catch). Alturas da lista de cada divisão: reduzido `max(330px, 46vh)` nos quadros divididos e `max(330px, 78vh)` nos inteiros; completo `max(330px, 48vh)`/`max(330px, 78vh)` (antes 32vh/66vh); acima disso a lista rola.
No modo reduzido o card não mostra prioridade, cliente, área, PO nem effort (como pedido); no completo nada mudou além da altura. **Conferido** no navegador (tela de 768 px, 232 demandas reais): todas as divisões com cards mostram **4 ou mais** no modo reduzido (Validação interna 4 de 103, Desenvolvimento 4 e 5, Refinamento 4, Ag. priorização 6 de 6, Ag. deploy 7); no completo, 2 por divisão (antes 1); alternar e a persistência funcionam.

## 2026-11-24 — Fluxo do PO · tag "Pronto para mover" da 2.1 depende do checklist

Pedido do Heder: no quadro, na coluna **2.1 Comitê / Proposta de solução**, o card só exibe a tag "Pronto para mover" se **todos os itens do checklist do card estiverem marcados**. Implementação: `GET /api/fluxo-po/upstream` devolve `checklistComite` (itens marcados de 5, por PBI, numa só consulta a `FluxoPoChecklist` via `lerResumoChecklistDaEtapa`);
o card da 2.1 mostra a tag só quando a regra de prontidão está cumprida **e** `checklistCompleto` (tem itens e todos marcados). As outras colunas (1.1 e 1.2) não mudam. Card pronto pela regra mas com checklist incompleto fica **sem tag** (nem "Falta"; não é bloqueado pela regra).
**Decisões minhas (a confirmar):** (1) o contador "N prontos" do cabeçalho da 2.1 segue o mesmo critério da tag (conta só os com checklist completo), para não mostrar "4 prontos" sem nenhuma tag; "bloqueados" não muda; (2) o checklist **continua sem bloquear** o botão Mover nem o movimento (só a tag); o filtro "Somente bloqueados" também não muda;
(3) se a leitura do checklist falhar, o quadro abre sem a tag na 2.1 e mostra um aviso (mais seguro que mostrar a tag sem conferir); (4) ao mover um card para a 2.1 o quadro recarrega, porque o card pode já ter marcações. **Dado real do dia:** nenhum dos 13 cards da 2.1 tem marcação no checklist, então hoje a coluna aparece com **0 prontos e nenhuma tag**
até o checklist ser preenchido. Conferido no navegador (resposta simulada para um card com 5/5 e outro com 4/5: só o 5/5 ganhou a tag e o contador foi a "1 pronto") e por testes unitários (113 no total).

## 2026-11-24 — Downstream › Kanban · somatório de Effort no quadro "Ag. priorização"

Pedido do Heder: no quadro **Ag. priorização**, ao lado do indicador de quantidade, um indicador com o **somatório do campo Effort** dos PBIs, e legendas ao passar o mouse. Feito em `components/KanbanDownstream.tsx`: pílula colorida com "<horas> h" (ícone de medidor) antes do número de demandas; legendas (title): número = "Número de demandas (PBIs) neste quadro"; horas = "Somatório do campo Effort (horas) dos PBIs deste quadro: horas a serem alocadas." (as legendas valem para os dois indicadores; o de horas só existe nesse quadro).
**Decisões minhas:** (1) a soma respeita os filtros de Área e Responsável da tela (é a soma dos cards visíveis, como o número); (2) PBI **sem Effort preenchido conta 0** e a legenda avisa quantos estão sem Effort ("1 demanda está sem Effort preenchido e não entra na soma"); (3) formato pt-BR, uma casa decimal no máximo. **Conferido** com dados reais: 349 h para 6 demandas (1 sem Effort), igual à soma feita direto sobre a resposta da API; os demais quadros ficaram só com o número.

## 2026-11-24 — Gestão de clientes · botão "Gerar OPR" (PDF no padrão nstech)

Pedido do Heder: botão **Gerar OPR** na Gestão de clientes que gera um PDF com tudo o que está filtrado na tela (cliente + squads), seguindo o documento-modelo "Justificativa de cronograma" (tipografia, laranja, logo). Logo enviado por ele: **kmm by nstech** (versão escura, `public/logo-kmm-nstech.png`; a versão branca é a que já existia em `logo-kmm.png`).
**Como foi feito:** `lib/opr-pdf.tsx` (documento `@react-pdf/renderer`, A4 **paisagem**) gerado **no navegador** a partir dos dados já carregados pela tela, com import dinâmico no clique (a biblioteca não entra no bundle da página). A tela só busca de novo as "Demandas entregues" (mesma rota `/api/clientes/entregas`). A rota `/api/opr` (rascunho antigo, indicadores gerais) não foi tocada.
**Conteúdo, na ordem pedida:** pág. 1 identificação (cliente, squads, data/hora, total) + (1) Distribuição por status; (2) Listagem de demandas, com as 10 colunas da tela; (3) Backlog e aging — gráfico de faixas + 3 indicadores à esquerda, tabela "Demandas em backlog" à direita; (4) Aguardando aceite comercial (status Orçamento, com total de Effort); (5) Em execução e (6) Em testes do usuário, só tabelas; (7) Demandas entregues (Lançamentos de versão, Últimos itens finalizados, Próximas entregas, mesmo arranjo da tela).
**Decisões minhas:** (1) botão desabilitado até o cliente ser escolhido e até as Observações (último comentário) terminarem de carregar, para o PDF não sair incompleto; (2) texto longo limitado como na tela (Tarefa/PO 2 linhas, Observação 3 linhas e no máximo 260 caracteres, listas de entregas 1 linha); (3) IDs de PBI viram link para o Azure; (4) texto vindo do Azure passa por limpeza de caracteres que a fonte padrão do PDF não desenha (emoji etc.); (5) título de seção nunca fica órfão no pé da página (`minPresenceAhead` só funciona com o título como filho direto da página); (6) nome do arquivo `OPR-<Cliente>-AAAA-MM-DD.pdf`; (7) para reaproveitar, `LINHAS_DISTRIBUICAO` e `FAIXAS_AGING` passaram a ser exportados dos componentes da tela, assim PDF e tela usam as mesmas cores e faixas.
**Conferido** no navegador com dados reais: MARONI (58 demandas, 12 páginas) e TRANSBEN (26 demandas, 9 páginas; Backlog e Orçamento vazios sem erro) — cabeçalho da tabela repete a cada página, seções não ficam órfãs, "Demandas entregues" cabe numa página. Limitação conhecida: na seção 3 a tabela de backlog continua nas páginas seguintes com o espaço à esquerda vazio (o gráfico só aparece na primeira).

## 2026-11-24 — Ordenação por status | etapa nas listas e redesenho da OPR (PDF)

Pedido do Heder, em quatro partes:
**1) Ordem da "Listagem de demandas" (tela e PDF):** Backlog|Backlog, Backlog|Comitê, Backlog|Análise, Orçamento|Relacionamento, Execução|Aguardando Priorização, Execução|Relacionamento Comercial, Execução|Análise, Execução|Execução, Execução|Validação Interna, Teste Aceite Usuário|Delivery e, por último, Aguardando Deploy. **"Demandas em backlog"** (tela e PDF): Comitê antes de Backlog. **"Demandas em execução"** (tela e PDF): Análise, Execução, Validação Interna. Regras puras em `lib/gestao-clientes.ts` (`ordenarListagem`, `ordenarBacklog`, `ordenarExecucao`, 6 testes em `lib/gestao-clientes.test.ts`, `npm run test:gestao-clientes`).
**Decisões minhas:** (a) "Relacionamento" casa com o texto real do Azure, "Relacionamento/Comercial"; (b) etapa que não está na lista (ex.: Backlog|Aguardando Priorização, Teste Aceite Usuário|Validação Interna) vai **depois das conhecidas do mesmo status**; status fora da lista vai para o fim; (c) na lista de execução, as etapas não citadas (Aguardando Priorização, Relacionamento) ficam no fim, na ordem da listagem; (d) empate = ID do PBI crescente. Conferido na tela com dados reais (MARONI).
**2) PDF:** a "Listagem de demandas" passou a ser a **última seção** (começa em página própria e vai até o fim do documento, pois pode ter várias páginas); as seções foram renumeradas (1 Distribuição, 2 Backlog e aging, 3 Aguardando aceite comercial, 4 Execução, 5 Testes do usuário, 6 Demandas entregues, 7 Listagem). A coluna **Squad foi removida de todas as tabelas do PDF** (a linha "Squads" da tabela de identificação, que informa o filtro aplicado, foi mantida; na tela as colunas continuam).
**3) Redesenho de "Demandas entregues" (PDF):** faixa de 3 indicadores (versões entregues, itens finalizados, próximas entregas), cartões com cantos arredondados, **Lançamentos agrupados por versão** (selo verde + linha do tempo), **Próximas entregas agrupadas por sprint/versão** (selo laranja, "Sprint atual" em destaque, datas da sprint), finalizados com ícone de check e data; etiquetas "Interno" e de status. Cabe em uma página com os dados reais de MARONI; se a previsão for muito longa, continua na página seguinte.

## 2026-11-24 — OPR (PDF): página 1 com distribuição e aguardando aceite lado a lado

Pedido do Heder: (1) na tabela de identificação do topo da página 1, **tirar as linhas "Squads" e "Demandas na visão"** (sobraram Cliente e Posição em); (2) na primeira página, lado a lado, na proporção **30 x 70**, o painel "Distribuição por status" e a tabela "Demandas aguardando aceite comercial".
**Feito** em `lib/opr-pdf.tsx`: distribuição à esquerda (30%) e a tabela de Orçamento com o total de Effort à direita (70%), cada uma com o título numerado (1 e 2). A seção "Aguardando aceite comercial" deixou de ter página própria; as demais seguem a ordem: 3 Backlog e aging, 4 Execução, 5 Testes do usuário, 6 Demandas entregues, 7 Listagem (no fim). Com MARONI o PDF foi de 12 para 11 páginas. O campo `squads` saiu de `DadosOpr` (não é mais usado: o PDF não informa mais o filtro de squad).
**Decisão minha:** a distribuição ficou na esquerda (como na tela) e a tabela na direita; se o filtro de squad estiver ativo, o PDF não diz isso em lugar nenhum. Se a tabela de orçamento for longa, ela continua na página seguinte e o restante só começa na página de backlog.

## 2026-11-24 — OPR (PDF): textos da seção 2 da página 1

Pedido do Heder: o rótulo do total passou de "TOTAL EFFORT" para **"Horas para aprovação"** e o título da seção 2 da página 1 passou a ser **"Demandas aguardando aceite comercial / Escopo"** (só no PDF; a tela não mudou). O novo layout das tabelas do PDF está em escolha entre 5 opções (ver entrada seguinte quando decidido).

## 2026-11-24 — OPR (PDF): layout das tabelas "Linhas em cartão" (opção 2 escolhida)

O Heder pediu um layout mais limpo, leve e "de empresa de tecnologia" para as tabelas do PDF e recebeu 5 opções (linhas finas, **linhas em cartão**, cartão com cabeçalho suave, cabeçalho grafite e tech com IDs monoespaçados e barra de horas), aplicadas só na tabela da seção 2 da página 1 para comparação. **Escolheu a opção 2** e ela foi aplicada a **todas as tabelas** do PDF (`Tabela` em `lib/opr-pdf.tsx`): cabeçalho sem preenchimento (caixa-alta cinza, repetido a cada página), cada linha é um cartão cinza-claro (#F6F7F9) de cantos arredondados com espaço entre eles, ID do chamado/PBI em cinza e link do PBI em laranja, e **valores em destaque** (colunas à direita em negrito: Effort e Agging aberto) em etiqueta branca de texto laranja. O total "Horas para aprovação" ficou numa faixa laranja suave de cantos arredondados.
**Decisões minhas:** (1) tabelas largas (mais de 6 colunas) usam margens internas menores (6 pt, linhas de 4 pt) para sobrar espaço ao texto; as demais usam 9 pt e linhas de 4,5 pt; (2) o espaçamento foi apertado depois do primeiro teste, porque o total "Horas para aprovação" caía sozinho na página 2; (3) a coluna Classificação da listagem ganhou mais largura (o título colava na Observação). As outras 4 opções não foram mantidas no código. Com MARONI o PDF tem 12 páginas; página 1 e cabeçalhos repetidos conferidos.

## 2026-11-24 — Regra interna "Bloqueado para novas demandas" (JOB diário)

Pedido do Heder: controlar os clientes bloqueados para abrir novas demandas. **Regra:** o cliente fica "Bloqueado para novas demandas" ao chegar a **3 demandas em Backlog, OU 3 em Execução, OU 3 em HML com cliente**. Aparece em 4 lugares e a verificação roda **uma vez por dia**, como um novo JOB da Administração.
**Onde aparece:** (1) Gestão de clientes: aviso vermelho abaixo do painel "Distribuição por status" (só quando o cliente escolhido está bloqueado); (2) PDF da OPR: cartão abaixo de "1. Distribuição por status"; (3) Fluxo do PO: faixa abaixo das abas Upstream/Downstream com todos os clientes bloqueados e o motivo de cada um; (4) Fluxo do PO, detalhe do card: aviso dentro da tela **só enquanto o card está em 1.1 Classificar** e o cliente está bloqueado. As telas leem o que o JOB guardou (não consultam o Azure).
**Como foi feito:** regra pura em `lib/bloqueio-clientes.ts` (8 testes, `npm run test:bloqueio-clientes`); JOB `GET/POST /api/jobs/bloqueio-clientes` (cron `30 11 * * *` no `vercel.json` = 08:30 em Brasília, 30 min depois da captura; liga/desliga em `JobConfig` linha "bloqueio-clientes"; histórico em `JobExecucao` com tipo `bloqueio-clientes`); resultado guardado na tabela nova **`ClienteBloqueio`** (1 linha por cliente, substituída a cada execução); leitura em `GET /api/clientes/bloqueios`; Administração: a página de JOBs agora tem os dois JOBs, cada um com seu liga/desliga, "Executar agora" e histórico.
**Decisões minhas (confirmar):** (1) "chegar a 3" = **3 ou mais**; (2) Backlog = a mesma lista "Demandas em backlog" da Gestão (State Backlog nas etapas Backlog, Análise ou Comitê), Execução = State Execução, HML com cliente = State Teste Aceite Usuário; **as contagens não se somam entre status**; (3) conta KMM4 + KMM5 juntos, por cliente (campo Cliente); (4) ficam de fora PBI **sem cliente** e o cliente **"KMM (INTERNO)"**; (5) sem desbloqueio manual: o JOB do dia seguinte recalcula e libera sozinho; (6) se o Azure não consultar algum status, o JOB falha e **não grava** (contagem incompleta liberaria cliente por engano); (7) o resumo "N clientes bloqueados: ..." do JOB fica no campo `erro` do histórico (mesmo uso informativo do aviso do JOB de captura).
**Dado real (24/11, sem gravar nada):** a regra, aplicada aos PBIs de hoje, bloquearia **25 de 78 clientes** (ex.: MARONI, TRANSBEN, SEDA, COOTRAVALE); **68 PBIs estão sem cliente** e ficam de fora. Atenção: existe um cliente chamado **"KMM"** (diferente de "KMM (INTERNO)") com 8 em Backlog, 5 em Execução e 3 em HML, e ele **entraria** como bloqueado.
**Para entrar no ar:** aplicar o SQL de `prisma/migrations/20261124120000_cliente_bloqueio/migration.sql` no Supabase (cria a tabela e liga o RLS) **antes** do deploy; depois, em Administração › JOBs, clicar em "Executar agora" no JOB de bloqueio para gravar o primeiro resultado (até lá as telas funcionam sem o aviso).

## 2026-11-24 — Gestão de clientes · gráfico "Estimativa Total × 1,25" por mês + painel de demandas

Pedido do Heder: abaixo do painel "Distribuição por status", um **gráfico de barras horizontais, do tamanho de um quadrado**, com a soma mensal do campo **Estimativa Total × 1,25**, em que cada barra é o **mês do Activated Date**; **fora do PDF** (com um aviso pequeno no próprio gráfico); um **botão que abre um painel** para escolher um mês e ver as demandas consideradas no cálculo, com o esforço de cada uma; e **tabela de demandas um pouco mais alta** para acompanhar o novo layout.
**Como foi feito:** campos novos no PBI da Gestão (`Custom.EstimativaTotal` e `Microsoft.VSTS.Common.ActivatedDate`, em `lib/devops-client.ts` / `PbiGestaoCliente`); regra pura em `lib/estimativa-mensal.ts` (6 testes, `npm run test:estimativa-mensal`); `components/EstimativaMensal.tsx` com o cartão quadrado (320 × 320 px, mesma largura da coluna) e o painel "Demandas consideradas no mês" (seletor de mês; colunas Chamado, Tarefa, PBI, Status, Ativada em, Estimativa Total e Esforço × 1,25; rodapé com o total do mês); o PDF não foi alterado. Tabela principal: altura de `min(460px, ...)` para `min(680px, calc(100vh - 200px))` (`ALTURA_TABELA_BASE`), a mesma altura da coluna da esquerda numa tela de 1500 × 950; a coluna da esquerda deixou de ser "sticky" (ficou mais alta que a tela e cortaria o gráfico).
**Decisões minhas (confirmar):** (1) entram só PBIs que têm **Activated Date E Estimativa Total**; os outros são contados e o cartão avisa quantos ficaram de fora; (2) o PBI é o da própria tela, então **o gráfico segue o cliente e o filtro de Squad**; (3) o mês é o de **Brasília**; (4) o gráfico mostra os **últimos 12 meses**, sem buracos (mês sem demanda = 0 h), começando no primeiro mês com dado; o seletor do painel lista todos os meses que têm demanda; (5) a unidade é **horas** (assumi que Estimativa Total é em horas); (6) o aviso diz "Esta visualização não é gerada no PDF da OPR" (o pedido falava em "ppt"); (7) o painel mostra a Estimativa Total e o esforço × 1,25 de cada demanda; (8) só há PBIs nos 5 status da tela (Finalizado não é carregado), então **demandas já finalizadas não entram**.
**Dado real (24/11):** de 597 PBIs, **só 65 têm Estimativa Total (todos do KMM5; nenhum do KMM4)** e 344 têm Activated Date; **56 têm os dois**. No MARONI são 9 de 58, e o gráfico mostra ago/26 167,5 h, set/26 156,3 h, out/26 90 h e nov/26 117,5 h (conferido contra o painel: soma 531,3 h = 425 h × 1,25). Em geral o gráfico cobre pouco: Backlog e Orçamento praticamente não têm Activated Date.

## 2026-11-24 — Bloqueio de clientes: demandas de algumas Area Paths não contam

Pedido do Heder: **não contabilizar** na regra de bloqueio as demandas dos Area Paths **SWAT, Ecossistema, Obrigações Legais e Financeiras e KMM5**. Vale para as 3 contagens (Backlog, Execução, HML com cliente). Implementado em `lib/bloqueio-clientes.ts` (`AREAS_FORA_DA_CONTA`, `areaForaDaConta`), com 3 testes novos (11 no total); a descrição do JOB na Administração menciona a exclusão.
**Como interpretei os nomes (confirmar):** (1) SWAT, Ecossistema e Obrigações Legais e Financeiras = as **esteiras** do Area Path (`KMM5\TMS - SWAT` etc.), comparadas sem acento e sem diferença de maiúsculas (o Azure grava "Obrigacoes"), em **KMM4 e KMM5**; (2) **"KMM5" = só o Area Path que é a raiz do projeto, sem esteira** (hoje 11 PBIs); as demais esteiras do KMM5 (Melhorias, Migração, Dedicadas...) **continuam contando** — se fosse o projeto KMM5 inteiro, quase nada contaria; (3) a raiz "KMM4" **não** está na lista e continua contando (4 PBIs).
**Efeito com os dados de 24/11 (sem gravar nada):** 146 de 597 PBIs saem da conta; os clientes bloqueados caem de **25 para 20** (liberados: HORIZONTE, HS MOVERE, TOMBINI, TRANSLIMA TRANSP e TRANSVILA) e vários perdem um dos motivos (ex.: MARONI passa de 25 para 18 em Backlog e de 15 para 9 em Execução, e segue bloqueado). O que está guardado só muda na próxima execução do JOB (08:30 ou "Executar agora").

## 2026-11-24 — Fluxo do PO · etapa 2.1: "Análise" (Description do Assesment) com "Registrar Análise"

Pedido do Heder: no detalhe do card, na etapa **2.1 - Comitê / Proposta de solução**, trazer o campo **Description** do Assesment filho do PBI, permitir editar e ter o botão **Registrar Análise**, que **grava o texto no campo Description do Assesment**. Respostas dele às dúvidas: campo = Description; com vários Assesments, seletor (1 = direto, 0 = aviso); ver em qualquer etapa e **editar só com permissão de movimentar e com o card na 2.1**.
**Como foi feito:** `GET/PUT /api/fluxo-po/pbi/{id}/analise` (`lib/fluxo-po-analise-servidor.ts`; regras puras e limpeza do HTML em `lib/fluxo-po-analise.ts`); bloco "Análise (Assesment)" no detalhe da aba 2.1, entre a Descrição e os Comentários (`FluxoPoDetalheBlocos.tsx`); o histórico de movimentos mostra "Análise registrada" (direção nova `analise` no log). O servidor confere, na ordem: permissão (403) → texto (422: vazio ou acima de 60 mil caracteres) → PBI do KMM5 na etapa 2.1 (422) → o Assesment é filho do PBI (422) → revisão igual à da tela (409) → PATCH com `test /rev` (409 se mudou no meio) → relê. Toda tentativa vai para o log.
**Problema do HTML e como tratei:** o Description é HTML e o app só mostra o HTML do Azure depois de limpo (sem estilos, imagens viram "[imagem]"). Regravar a partir do editor perde isso. Por isso: (1) o editor oferece **negrito, itálico, lista e lista numerada**, e colar vira **texto puro**; (2) o servidor limpa o HTML de novo antes de gravar; (3) se o texto atual tem **imagens ou estilos** (cores, fontes), a tela mostra um aviso e só deixa registrar depois de marcar "Entendo e quero registrar mesmo assim"; (4) texto acima do limite de leitura (200 mil caracteres) abre só para leitura. O Azure ainda normaliza o HTML ao gravar (acrescenta espaços antes das tags de fechamento): é inofensivo.
**Decisões minhas (confirmar):** (1) o texto **não pode ficar vazio** (evita apagar a análise por engano); (2) o conflito de edição **não mescla**: mostra o aviso e um botão "Recarregar a versão do Azure" (as alterações não registradas são descartadas); (3) o log guarda só o tamanho antes e depois (não o texto); (4) trocar de Assesment com alterações pendentes pergunta antes de descartar.
**Verificado:** 14 testes unitários novos (127 no total no `npm run test:fluxo-po`); **teste de integração no PBI 46766 / Assesment 46767** (`npm run test:fluxo-po:analise`, com `PREPARAR_2_1=1` o script põe o PBI de teste na 2.1 e devolve a Etapa no fim): 13 de 13 passos (leitura, 403, 422 de vazio e de não-filho, 409 por revisão velha sem gravar nada, gravação com texto limpo, log, restauração do Description e da Etapa; a revisão do Assesment de teste subiu, o texto voltou ao original); e pela tela com o PBI de teste na 2.1 (editou, registrou e conferiu no Azure; tudo devolvido ao original depois). O Assesment real do teste tem o texto padrão do Comitê (1093 caracteres, sem imagens nem estilos).

## 2026-11-24 — Fluxo do PO · botão "Necessário análise tech" (2.1) e ocultar a coluna 1.1 do quadro

Pedido do Heder, em duas partes:
**1) Botão "Necessário análise tech" (detalhe, aba 2.1):** insere no PBI a tag **"Para refinamento tech"**. Fica no cabeçalho do bloco "Análise (Assesment)". Mantém as outras tags do PBI; se o PBI já tem a tag (qualquer caixa/acento), não grava de novo e avisa; depois de aplicada, o botão fica marcado e desabilitado. Só quem pode movimentar e só com o card na 2.1 (o servidor confere; a tela pede confirmação antes). `GET/POST /api/fluxo-po/pbi/{id}/tag-tech` (`lib/fluxo-po-tag-tech-servidor.ts`), PATCH com `test /rev` (409 se o PBI mudou), toda tentativa vai para o log (direção nova `tag`, que aparece em "Movimentos na plataforma" como "Tag de análise tech").
**Atenção, nome da tag:** o pedido diz **"Para refinamento tech"**, mas a tag que o fluxo já grava ao avançar para a 3.1 (e que define a etapa 3.1 e a lista Refinamento Tech do Backlog) é **"Pronto para refinamento tech"**. Usei **exatamente o que o Heder pediu** (`TAG_PARA_REFINAMENTO_TECH` em `lib/fluxo-po-campos.ts`); é outra tag, **não muda a etapa do card nem entra nas listas que dependem da "Pronto para..."**, e há teste garantindo que uma não conta como a outra. Se a intenção era a mesma tag da 3.1, é trocar uma constante.
**2) Ocultar a coluna "1.1 Classificar" no quadro (Upstream):** botão com o ícone de olho cortado no cabeçalho da coluna 1.1; ao clicar, a coluna **recolhe** (96 px de largura, mostra o título, o total de cards ocultos e o botão de olho para mostrar de novo) e os cards **não são exibidos**; as outras colunas ganham o espaço. A escolha fica guardada na sessão do navegador, junto dos filtros do quadro (`fluxo-po:filtros:v1`), como os demais filtros: fechar a aba volta ao padrão (coluna visível). Os contadores e os filtros não mudam; arrastar um card para a coluna recolhida continua funcionando.
**Verificado:** 8 testes unitários novos (135 no `npm run test:fluxo-po`); **integração no PBI de teste 46766** (`npm run test:fluxo-po:tag-tech`, 9 de 9 passos: estado inicial, 403, 422 fora da 2.1, aplica mantendo as outras, repetir não grava, log, e devolve Tags e Etapa ao original e apaga o log); na tela: coluna 1.1 recolhe e volta (também depois de recarregar a página) e o botão aparece no bloco da análise, desabilitado com a dica correta quando o card não está na 2.1 (o clique com gravação foi testado pelo script, não pela tela).
**Efeito visto de passagem:** a tela já mostra a faixa de clientes bloqueados com dados reais gravados em 25/11 (25 clientes), ou seja, a verificação foi executada **antes** do deploy da regra de Area Paths (SWAT, Ecossistema, Obrigações Legais e Financeiras, KMM5 raiz); para atualizar, clicar em "Executar agora" no JOB de bloqueio.

## 2026-11-25 — Botão "Necessário análise tech" passa a usar a tag "Pronto para refinamento tech"

Decisão do Heder: o botão da 2.1 grava a **mesma tag da 3.1**, **"Pronto para refinamento tech"** (e não "Para refinamento tech", da versão de 2026-11-24, que foi retirada: constante `TAG_PARA_REFINAMENTO_TECH` removida, o botão usa `TAG_PRONTO_REFINAMENTO_TECH`).
**Efeito no fluxo:** a 3.1 é Etapa Análise + a tag; na 2.1 a Etapa é Comitê, então o card **continua na 2.1** depois do clique. Ao avançar para a **3.1** a tag já está (gravação idempotente); ao avançar para a **3.2** o fluxo **remove** a tag (`removerTag`), então o card cai na 3.2 como antes. Ou seja, a tag funciona como um "pré-marcador" da intenção de ir para 3.1 sem mudar a etapa antes da hora. Voltar de 3.1/3.2 para 2.1 segue as regras já existentes. Testes ajustados (a "Para refinamento tech" antiga agora é a tag parecida que NÃO conta como aplicada).

## 2026-11-25 — Fluxo do PO · filtro "PBI" ao lado do filtro de esteira

Pedido do Heder. No quadro do Upstream, depois do filtro **Esteira**, há o filtro **PBI**: lista com busca (por **número ou título**, sem diferenciar maiúsculas/acentos; Enter marca quando sobra um só), seleção **múltipla**, "Todos os PBIs" quando nada está marcado. Mesmo componente do filtro de esteira (`MultiSelectFiltro`). Com PBIs escolhidos o quadro mostra só eles e os contadores acompanham (como nos filtros de esteira e "Meus itens"); o resumo da barra diz "(N PBIs escolhidos)".
**Combinação com os outros filtros:** as opções da lista são os cards que passam pelos filtros de Esteira e Meus itens; PBI + esteira + meus itens se somam (E). A escolha fica na sessão do navegador (`fluxo-po:filtros:v1`, campo `pbis`) e um PBI guardado que já não está no quadro sai do filtro sozinho. Rótulo = "#número — título" (título cortado em 55 caracteres).
**Verificado na tela** (dados reais): buscar pelo número e Enter → 1 card; recarregar mantém; buscar pelo título (ex.: "maroni") reduz a lista; "Todos os PBIs" volta aos 159 cards. Alteração só de interface (`components/FluxoPoUpstream.tsx`), sem regra de negócio nova e sem testes unitários novos.

## 2026-11-25 — Roadmap e entregas · Downstream · Previsão de Entregas: só as áreas Projetos de Implantação e Obrigações Legais e Financeiras

Pedido do Heder ("filtrado para ser possível a seleção apenas das áreas…"). Dúvida respondida por ele: **a tela inteira** (gráfico "Volume por sprint" e listas por sprint) passa a considerar **só os PBIs dessas duas áreas**, e o filtro Area Path só oferece as duas (sem seleção = as duas juntas).
**Regra** (`lib/previsao-entregas.ts`: `AREAS_DA_PREVISAO`, `areaDaPrevisao`, `restringirPrevisao`): compara o **último nível** do Area Path, sem o prefixo "TMS - ", sem acento e sem caixa (no Azure: `KMM5\TMS - Projetos de Implantacao` e `KMM5\TMS - Obrigacoes Legais e Financeiras`); vale para KMM4 e KMM5; área filha (nível abaixo) não entra. Aplicada **ao receber os dados** (`app/(app)/roadmap/page.tsx`), então a mensagem de "nenhum PBI" também reflete o recorte; sprints que ficam sem nenhum PBI das áreas somem (sem grupo vazio). O filtro de Sprint lista só as sprints que sobraram. O recorte é só de tela: o endpoint `/api/roadmap/previsao-entregas` continua devolvendo tudo, e a lista "Próximas entregas" da Gestão de clientes (outra tela, mesma regra de PBI em aberto) **não foi alterada**.
**Dados reais:** dos 409 PBIs em aberto com sprint, 37 são de Projetos de Implantação e 13 de Obrigações Legais e Financeiras (50 na tela). Os rótulos do filtro aparecem como vêm do Azure, sem acento ("Projetos de Implantacao", "Obrigacoes Legais e Financeiras"), como já era antes. **Verificado:** 3 testes unitários (`npm run test:previsao-entregas`) e na tela (filtro com só 2 opções, subtítulo atualizado).

## 2026-11-25 — Aviso "Status "Aguardando Deploy" não pôde ser consultado em KMM5 (nome inexistente no board?)"

Heder viu o aviso (faixa amarela) em algumas telas. **Causa:** a Gestão de clientes (e o Kanban Upstream/Downstream) consulta o Azure com **uma WIQL por State e por projeto, em paralelo**; qualquer falha de uma delas — inclusive **momentânea** (429 de excesso de consultas, 5xx, rede) — caía no mesmo texto "nome inexistente no board?", que só vale para o 400 (State inválido). O nome "Aguardando Deploy" existe e funciona (o Ag. Deploy e o Kanban Downstream usam o mesmo), e **não reproduzi**: 3 chamadas seguidas ao endpoint voltaram com 597 PBIs e nenhum aviso; a falha foi do momento (provavelmente várias consultas ao mesmo tempo: telas abertas + JOB de bloqueio). O status HTTP real daquele instante não ficou registrado (só o `console.error` do servidor, nos logs do Vercel daquele horário).
**Correção:** `wiqlIdsComRetentativa` (`lib/devops-client.ts`) nas três consultas por State: falha momentânea (sem resposta, 408, 429, 5xx) é **repetida até 3 vezes** (pausas de 0,5/1,5/3,5 s, respeitando `Retry-After` até 8 s); erro de verdade (ex.: 400) falha na hora. O aviso passou a dizer o motivo certo: "o Azure DevOps não respondeu agora; atualize a tela em instantes" (só o 400 mantém "nome inexistente no board?"). O texto continua começando com `Status "…"`, então o JOB de bloqueio continua **recusando gravar** com dados incompletos. 4 testes (`npm run test:wiql`).
**Se o aviso voltar:** o texto agora diz que é falha do serviço; o motivo exato fica no log do Vercel (`[gestao-clientes] WIQL do status … falhou`).

## 2026-11-25 — Fluxo do PO · etapa 1.2 · "Requisitos de segurança e privacidade de dados" registrados na Description do PBI

Pedido do Heder: na 1.2 (Priorizar - Backlog da esteira), uma seção para preencher o formulário "Checklist de segurança e privacidade de dados" (documento enviado por ele) e **registrar como complemento na Description do PBI**.
**Formulário** (`lib/fluxo-po-seguranca.ts`, `PERGUNTAS_SEGURANCA`): as **7 perguntas** do documento, com o texto **igual ao dele** (inclusive a redação, ex.: "a permissões de acessos"), cada uma com **Sim / Não / Não aplicável** e **Observação** (opcional, até 1.000 caracteres). Chega **em branco**: as respostas SIM/NÃO que aparecem na imagem do documento eram de um exemplo preenchido e **não** viraram valor padrão.
**Tela:** bloco "Requisitos de segurança e privacidade de dados" na aba **1.2** do detalhe, logo abaixo da Descrição, com o contador "N de 7" e o estado "Registrado no PBI / Ainda não registrado". Botão **Registrar requisitos**: só liga com as **7 perguntas respondidas** e com alguma mudança desde o último registro. Só quem pode movimentar o fluxo, e só com o card na 1.2 (o servidor confere); nas outras etapas a seção não aparece (o formulário registrado continua visível dentro da Descrição). Depois de registrar, a Descrição da tela é recarregada.
**Como entra na Description** (`lib/fluxo-po-seguranca-servidor.ts`): um bloco HTML (`<div id=kmm-requisitos-seguranca>` com título, linha "Registrado por NOME em DD/MM/AAAA HH:MM (Produto Hub, Fluxo do PO, etapa 1.2)" no horário de Brasília e a tabela de 3 colunas como no documento) **acrescentado no fim**. Registrar de novo **substitui esse bloco no mesmo lugar**; o resto da Description (texto, imagens, estilos do chamado) fica **exatamente como está no Azure**, porque a gravação parte do **HTML bruto lido agora** e nunca da versão sanitizada que a tela mostra. PATCH com `test /rev` (409 se o PBI mudou no meio). O formulário já registrado é **lido de volta da própria Description** (não há tabela nova no banco): quem abre a 1.2 depois vê as respostas preenchidas.
**Descoberta com o Azure real:** o Azure grava o `id` **sem aspas** (`id=kmm-requisitos-seguranca`) e põe um espaço antes de fechar cada tag; o reconhecimento do bloco aceita isso (e, se algum dia o `id` for retirado, cai no título + tabela). Há teste com o formato real.
**Trava de edição simultânea:** a tela manda de volta o formulário como o viu ao abrir; se **outra pessoa** mudou o **formulário** no Azure nesse intervalo, 409 e nada é gravado (botão "Recarregar"). Mudança em **outras partes** da Description **não** impede o registro (só o bloco é trocado, o resto vem do texto lido agora).
**Log:** direção nova `seguranca` ("Requisitos de segurança registrados" em "Movimentos na plataforma"); guarda só o resumo (Sim x, Não y, N/A z), **não o texto das observações**. Toda tentativa entra (sucesso, 403, 409, 422).
**Decisões que fiz sem perguntar (fáceis de mudar):** (1) todas as 7 respostas são **obrigatórias para registrar** (não há registro parcial); (2) o formulário **não bloqueia** o avanço 1.2 → 2.1 (não pedido) — se for para exigir, é uma regra nova em `lib/fluxo-po.ts`; (3) só a **1.2** edita (a 1.1 e a 2.1 não); (4) o texto da linha "Registrado por…" e o título do bloco são fixos.
**Verificado:** 22 testes unitários novos (157 no `npm run test:fluxo-po`); **integração no PBI de teste 46766** (`npm run test:fluxo-po:seguranca`, 13 de 13 passos: 403, 422, registrar, ler de volta idêntico, Description original intacta no começo, substituir sem duplicar nem deixar `div` solto, 409 com base desatualizada, log, e devolve a Description ao original); na tela: formulário com 7 perguntas, botão desabilitado até responder tudo, registrar pela tela (a Descrição passou a mostrar a tabela) e o PBI de teste restaurado (858 caracteres) com as linhas de log do teste apagadas.

## 2026-11-26 — Fluxo do PO · filtro de Cliente no quadro; Requisitos de segurança passam para a etapa 2.1 e mudam de lugar

Pedido do Heder, em três partes:
**1) Filtro "Cliente" no quadro do Upstream** (entre Esteira e PBI): seleção múltipla com busca, "Todos os clientes" quando nada está marcado. As opções são os clientes (Custom.Cliente) dos cards que passam pelos filtros de Esteira e "Meus itens", em ordem alfabética, mais **"(Sem cliente)"**, que reúne os PBIs sem cliente preenchido (no quadro de hoje são vários, principalmente na 1.1). O filtro de PBI passa a listar só os PBIs dos clientes escolhidos (encadeado: Esteira + Meus itens → Cliente → PBI). Os contadores das colunas acompanham, o resumo da barra diz "(cliente X)" ou "(N clientes escolhidos)", a escolha fica na sessão do navegador (`fluxo-po:filtros:v1`, campo `clientes`) e cliente guardado que já não aparece em nenhum card sai do filtro sozinho. Verificado na tela com dados reais: 28 clientes + "(Sem cliente)"; BITURY deixa 5 cards e a lista de PBIs cai para 5.
**2) "Requisitos de segurança e privacidade de dados" só na etapa 2.1 (Comitê / Proposta de solução):** a seção **sai da aba 1.2** e passa a existir **só na aba 2.1**. **Consequência que decidi junto:** como ela só aparece na 2.1, **registrar também só vale com o card na 2.1** (antes: na 1.2). O servidor recusa em qualquer outra etapa com 422 ("só podem ser registrados enquanto o card está na etapa 2.1"); a linha que vai na Description diz "etapa 2.1" (formulários já registrados com "etapa 1.2" continuam sendo lidos normalmente — a leitura não depende desse texto). Nas abas 1.1 e 1.2 a seção não aparece; o formulário já registrado continua visível dentro da Descrição.
**3) Novo lugar da seção:** logo **depois de "Cancelamento de Demanda"** e antes dos Comentários. **Atenção:** o Cancelamento só existe nas abas 1.1 e 1.2, e a seção só existe na 2.1, então elas **nunca aparecem juntas**: na prática, na aba 2.1 a ordem é Checklist, Descrição, Análise, **Requisitos de segurança**, Comentários (a seção ficou logo abaixo da Análise). No código ela está escrita logo depois do Cancelamento, então se o Cancelamento um dia passar a aparecer na 2.1, a ordem pedida já vale.
**Verificado:** checagem de tipos e 157 testes (os de segurança foram ajustados para a 2.1: PBI simulado na 2.1, e o caso de recusa agora é o card na 1.2). Na tela, num card real da 2.1: seção presente depois da Análise, editável, aba 1.2 e 1.1 sem a seção. **Não consegui repetir a integração com gravação no Azure:** o PBI de teste 46766 está hoje com Status **Cancelado** (alguém o cancelou depois do último teste), então não está em nenhuma etapa do fluxo; o script (`npm run test:fluxo-po:seguranca`) agora coloca o PBI na 2.1 sozinho quando ele está em Backlog, mas com o PBI cancelado ele só confirmou a recusa 422 e devolveu Etapa e Description ao original. A parte de gravação no Azure não mudou desde o teste de 13 de 13 de 25/11; só a etapa exigida mudou (coberta por teste unitário).

## 2026-11-26 — PDF da OPR: sem tag de status em "Próximas entregas" e sem coluna de comentário nas tabelas 4 e 5

Pedido do Heder, só no PDF da OPR (Gestão de clientes): (1) na seção 6 "Demandas entregues", no cartão "Próximas entregas", saiu a tag com o status do PBI (Execução, Teste Aceite Usuário, Aguardando Deploy...); a tag "Interno" continua. (2) Nas tabelas "Demandas em execução" (4) e "Demandas em testes do usuário" (5) saiu a coluna "Observação" (último comentário); o espaço foi redistribuído entre as demais colunas. A tela de Gestão de clientes e a "Listagem de demandas" (seção 7, que mantém a coluna Observação) não mudaram. Verificado: checagem de tipos; o PDF não foi gerado/aberto nesta alteração.

## 2026-11-27 — Fluxo do PO · todo texto padrão de cancelamento começa com "[PUBLICO]"

Pedido do Heder: os 7 textos padrão de cancelamento de demanda passam a começar com `[PUBLICO] ` (marca + espaço, na primeira linha, antes do texto). Implementado em `lib/fluxo-po.ts` (`MARCA_PUBLICO`; `MOTIVOS_CANCELAMENTO` aplica a marca a todos, então um motivo novo também a recebe). O usuário continua podendo editar o texto antes de publicar, inclusive tirar a marca; a rota não exige a marca. Cancelamentos já publicados não mudam. Verificado: checagem de tipos e 157 testes (o teste dos motivos agora confere a marca em cada texto); a tela não foi aberta nesta alteração.

**Correção (2026-11-27, mesmo dia):** a marca saiu do texto padrão e foi para o título do comentário publicado, com acento: `Heder · 27/11/2026, 16:33 (via Produto Hub) — [PÚBLICO] Cancelamento de demanda: <motivo>`. Os 7 textos padrão voltaram a começar como antes (sem marca); a marca é aplicada em `comentarioDeCancelamento` (`MARCA_PUBLICO = "[PÚBLICO]"`, dentro do negrito do título) a todo cancelamento, sem depender do texto que o usuário editar. A decisão anterior de pôr "[PUBLICO]" no texto fica substituída por esta.

**Novo formato do comentário de cancelamento (2026-11-27, 3ª versão do mesmo pedido):** o comentário publicado passa a ser exatamente: linha de título `[PÚBLICO] Cancelamento de demanda: <motivo>` (negrito até "demanda"), uma linha em branco e o texto (padrão ou editado). **Saiu a assinatura "Heder · data (via Produto Hub) —"** (o Azure já mostra o autor e a hora do comentário, mas o autor lá é sempre o dono do PAT; quem de fato cancelou continua registrado no log da plataforma, tabela FluxoPoMovimento, direção "cancelamento"). `comentarioDeCancelamento` agora recebe só `{ texto, motivo }`; o aviso da tela foi ajustado e o script `azure-testar-cancelamento.mjs` passou a procurar `[PÚBLICO] Cancelamento de demanda`. Para voltar a assinatura, basta reincluir usuário/data no início do título. Verificado: tipos e 157 testes; não rodei a integração com o Azure (PBI de teste 46766 está Cancelado).

**Ajuste final do formato (2026-11-27):** `[PÚBLICO]` agora fica sozinho na primeira linha do comentário; na segunda vai `Cancelamento de demanda: <motivo>`, depois uma linha em branco e o texto. Ambos os rótulos em negrito. Sem assinatura (ver acima).

## 2026-11-30 — Gestão de clientes · aviso "Bloqueado para novas demandas" não bate com o painel de status e não segue o filtro de Squad

Relato do Heder (cliente MARONI): sem filtro o painel "Distribuição por status" mostra Backlog 24 · Execução 16 · HML 7, e o aviso vermelho diz 25 · 15 · 5; com Squad = "Serviços da carteira" o painel muda (13 · 4 · 2) e o aviso fica igual. **Causas encontradas:** (1) o aviso **não é calculado na tela**: é a tabela fixa `ClienteBloqueio`, gravada pelo JOB "bloqueio-clientes", por isso não acompanha nenhum filtro; (2) a tabela guarda a **posição do dia da verificação** e a única execução registrada em `JobExecucao` é a **manual de 24/11 22h43 (Brasília)**: o agendamento diário (`/api/jobs/bloqueio-clientes`, 30 11 * * * no `vercel.json`) **não gerou nenhuma execução desde então**, enquanto o JOB de captura rodou todo dia (de 20/11 a 30/11); (3) as regras de contagem são diferentes: o aviso usa as regras do bloqueio (Backlog só nas etapas Backlog/Análise/Comitê; fora SWAT, Ecossistema, Obrigações Legais e Financeiras e KMM5 sem esteira; KMM4 + KMM5 juntos), o painel conta todos os PBIs do cliente nos 5 status. **O que fiz:** o rodapé do aviso passou de "Verificado em 24/11/2026" para **"Posição em 24/11/2026 22h43"** (tela, faixa do Fluxo do PO e PDF da OPR; `rotuloPosicao` em `lib/bloqueio-clientes.ts`, com teste) e, no cartão da Gestão de clientes e no PDF, uma nota fixa: "Contagem do cliente inteiro, sem filtro de Squad. Não inclui SWAT, Ecossistema, Obrigações Legais e Financeiras nem KMM5 sem esteira." **Não mudei** a regra de contagem nem tornei o aviso reativo ao filtro (decisão do Heder: se é tabela fixa, mostrar data e hora da posição). **Pendente, não resolvido por mim:** descobrir por que o cron do bloqueio não dispara (ver Vercel › Settings › Cron Jobs / limite de crons do plano) e clicar em "Executar agora" (Administração › JOBs) para atualizar a tabela.

## 2026-12-07 — JOB de bloqueio de clientes não rodava sozinho: o middleware barrava o Cron

Heder perguntou por que o JOB "Bloqueio de clientes" não rodava de forma automática (o histórico só tinha execuções feitas à mão: 24/11, 30/11 e 07/12). **Causa:** `middleware.ts` só deixa passar sem sessão, no método GET, as rotas de `CRON_GET_PATHS` (`/api/alerts/check` e `/api/jobs/captura`). `/api/jobs/bloqueio-clientes` não estava na lista; o Cron da Vercel (agendamento `30 11 * * *`, que o `vercel.json` já tinha) era redirecionado para `/login` antes de chegar à checagem do `CRON_SECRET`, então a rota nunca era chamada nem gravava `JobExecucao`. Era o mesmo problema que a nota de 2026-09-19 no próprio middleware descreve para o alerta. O botão "Executar agora" (POST, com sessão) sempre funcionou, por isso o histórico tinha só execuções manuais. **Correção:** a rota entrou em `CRON_GET_PATHS`. POST continua exigindo sessão. **Como confirmar:** depois do deploy, a execução automática aparece no histórico da Administração no dia seguinte, por volta de 08:30 (Brasília; a Vercel no plano Hobby pode atrasar até uma hora); sem `Executar agora`. Qualquer JOB novo com Cron precisa entrar nessa lista.

## 2026-12-07 — PDF da OPR: sai a coluna "Observação" da seção 7 (Listagem de demandas)

Pedido do Heder. Com isso o PDF da OPR **não leva mais nenhuma coluna de comentário** (as das seções 4 e 5 já tinham saído em 2026-11-26). A largura foi redistribuída (Classificação 10,5 → 12) e as demais colunas ficaram como estavam. Consequência que decidi: como o PDF não usa mais o último comentário, o botão "Gerar OPR" **deixou de esperar** os comentários carregarem (antes ficava desabilitado com "Aguarde: as observações… ainda estão carregando"); `comentarios` saiu de `DadosOpr` e da chamada em `app/(app)/clientes/page.tsx`. A tela de Gestão de clientes continua mostrando a coluna Observação nas tabelas, porque o pedido era só sobre o PDF. Verificado: checagem de tipos; o PDF não foi gerado/aberto.

## 2026-12-08 — Fluxo do PO · responsável em todos os cards e "Alocar responsável"

Pedido do Heder: mostrar o responsável de todos os cards; sem responsável, o card diz "Sem responsável" e oferece "Alocar responsável" para vincular um PO. **Decisão do Heder (escolha entre os dois campos de pessoa do PBI):** gravar a mesma pessoa nos **dois** campos, Responsável (`System.AssignedTo`) e PO (`Custom.PO`); o card mostra o **Responsável (Assigned To)**, e "Sem responsável" vale quando o Assigned To está vazio. **Quem pode ser escolhido:** as pessoas do cadastro de acesso (`AllowedUser`) com papel de PO (`ehPapelPo` em `lib/fluxo-po.ts`: "PO" ou "Product Owner", aceitando lista como "PM, PO"); hoje são 6. **Quem pode alocar:** a mesma permissão de movimentar (PM, PO, GPM, Product Ops, adm); o servidor também recusa e-mail que não seja de um PO do cadastro (422). **Como grava:** `PUT /api/fluxo-po/pbi/{id}/responsavel` `{ email }` (`lib/fluxo-po-responsavel-servidor.ts`): PBI lido agora, PATCH com `test /rev` (409 em conflito), grava o **e-mail** nos dois campos (o Azure resolve para o nome dele; na verificação o nome de exibição do Azure foi diferente do cadastro, então a comparação "já é o responsável e o PO" aceita o mesmo nome nos dois campos) e só altera o campo que difere; repetir é idempotente; toda tentativa vai para o log (direção `responsavel`, rótulo "Responsável alocado" no histórico). Vale em qualquer etapa. Lista de POs: `GET /api/fluxo-po/pos` (qualquer usuário logado). **Na tela:** a linha "Responsável / Sem responsável" aparece em todos os cards (inclusive na 1.1, que não mostrava PO), com o botão "Alocar responsável" ou "Trocar" para quem pode movimentar, e o mesmo componente no cabeçalho do detalhe; a linha antiga "PO: …" só continua quando o PO é outra pessoa que o responsável. **Verificado:** tipos e 167 testes; integração real no PBI de teste 46766 (`scripts/azure-testar-responsavel.mjs`, 8 de 8: aloca, repete sem gravar, 403 sem permissão, 422 fora do cadastro, log, e devolve Responsável/PO ao original); na tela, com dados reais: 92 cards "Sem responsável" e 89 com responsável, lista de 6 POs abrindo no card (sem gravar em PBI real). **Observação:** um PO do cadastro aparece com o e-mail no lugar do nome (`ana.siqueira@nstech.com.br`, `AllowedUser.nome` vazio).

## 2026-12-15 — Kanban do Downstream · desenvolvedor nos cards do quadro "Desenvolvimento"

Pedido do Heder: no Roadmap e entregas › Downstream › Kanban, nos cards do quadro **Desenvolvimento** (To Do e Doing), mostrar o desenvolvedor, extraído da Task do PBI. **Regra** (`desenvolvedoresDoPbi` em `lib/kanban-downstream.ts`, com teste): desenvolvedor = o responsável (System.AssignedTo) das **Tasks e Bugs filhos** do PBI que **não são de QA** (QA = Activity "Testing" ou título começando com "[QA]", como "[QA] Sprint 9.01 | Execução dos Testes do PBI 47432") e não estão Removed/Cancelados; o **Assesment** (que é do PO) não conta; nomes repetidos entram uma vez; se houver mais de um desenvolvedor, aparecem um abaixo do outro. Conferido nos dois PBIs do print: #47432 → Guilherme Augusto Silva (a Task de QA é do Marcio Marcelo do Lago e fica de fora) e #61393 → David De Barros Lobato. **Como busca:** só para os cards do quadro Desenvolvimento, em `getKanbanDownstream` (`lerTasksDosPbis`: uma WIQL de links PBI → filhos Task/Bug por projeto + busca dos campos em lote; ~1,3 s a mais no total). Se o Azure falhar nessa consulta, os cards mostram "Dev indisponível" e a tela recebe um aviso, sem derrubar o Kanban. **Na tela:** linha "Dev: Nome" com as iniciais, abaixo do rodapé do PO, só no modo **Informação completa** (o "Card reduzido" continua só com ID e título, como foi pedido em 2026-11-24); sem Task de desenvolvimento com responsável, "Sem desenvolvedor". **Verificado:** tipos, 5 testes novos (`npm run test:kanban-downstream`), consulta real ao Azure (79 cards no Desenvolvimento: 45 com dev, 34 sem, 1 com mais de um, nenhum falhou) e na tela (modo completo mostra "Dev: …" e "Sem desenvolvedor"; nome longo é cortado com reticências).

## 2026-12-15 — Alocação por sprint · função "PO" (lida do cadastro de acesso)

Problema: o painel Roadmap e entregas › Sprints › Alocação por sprint só tinha as linhas Dev e QA, e Dev era o padrão. Quem não estava no Cadastro de devs com função "QA" virava Dev, então o Ricardo Martins (PO, que faz a validação interna — Tasks "[QA] Execução dos Testes") aparecia como Dev. **Decisão (Heder):** não criar segundo cadastro; os POs vêm do **cadastro de acesso** (AllowedUser com papel PO, a mesma lista de "Alocar responsável" do Fluxo do PO, via `GET /api/fluxo-po/pos`). **Regra** (`funcaoDoRecurso` em `lib/funcao-recurso.ts`, com teste): 1) função preenchida no Cadastro de devs manda (com "QA" = QA; outra = Dev); 2) senão, PO do acesso = **PO** (casa pelo e-mail da Task e, sem ele, pelo nome sem acento/caixa); 3) senão Dev. Ordem das linhas: Dev, QA, PO, "Sem responsável". Etiqueta roxa "PO" e opção "PO" no filtro "Todas as funções". Se a lista de POs falhar, todos ficam como Dev (como era). **Verificado** em tela com dados reais: 45 Dev, 12 QA, 2 PO (Ricardo Martins e Fernanda Menezes de Souza). Observação: quem é PO no acesso e também está no Cadastro de devs com função preenchida segue o Cadastro de devs.

## 2026-12-15 — Downstream · desenvolvedor no Card reduzido, menu "Filtros" em sanfona e gaveta lateral de ferramentas

Pedido do Heder. **1) Kanban › Card reduzido:** o quadro Desenvolvimento passa a mostrar também no card reduzido uma linha "Dev: nome" (vários nomes separados por vírgula; "Sem desenvolvedor" / "Dev indisponível" em cinza); os demais quadros não mudam. **2) Alocação por sprint e Demandas — menu "Filtros" em sanfona** (`components/FiltrosSanfona.tsx`): um botão "Filtros" na barra abre um painel com uma seção por filtro (abrir uma fecha a anterior): **Estado da Task** (Execução, Teste aceite usuário, Aguardando deploy, Finalizado, Todos), **Função** (só Alocação por sprint), **Sprint** ("A partir da" + lista de sprints), **Recurso** (Alocação) ou **Responsável** e **PBI** (Demandas, que não têm "Recurso") e **Áreas** (com o quadradinho da cor da Área). O cabeçalho de cada seção mostra o que está valendo, o botão ganha um selo com o número de seções com filtro ligado, e "Limpar filtros" volta tudo ao padrão. A legenda de Áreas que ficava acima da grade saiu (as cores continuam na seção Áreas); "Expandir todos/Comprimir todos" e o filtro de **Cliente** (compartilhado com a Lista por sprint) continuam na barra. **3) Gaveta lateral oculta** (`components/GavetaFerramentas.tsx`): "Esforço por sprint" e "Planejar capacidade" saíram da barra e ficam numa gaveta recolhida na borda direita (aba "Ferramentas"); escolher uma ferramenta recolhe a gaveta e abre o mesmo painel de antes. Vale para toda a seção Downstream (os botões estavam na barra de todos os modos). Fecha com Esc, no X ou clicando fora. **Verificado em tela:** seções e selo corretos nos dois modos, filtros filtram (Finalizado: 59 → 38 linhas; área: 59 → 2), "Limpar filtros" restaura, gaveta abre e o modal de Esforço aparece, card reduzido mostra o dev.

## 2026-12-15 — Filtro de Cliente dentro do menu "Filtros" (Alocação por sprint e Demandas)

Pedido do Heder, complementando a sanfona do mesmo dia: o filtro de **Cliente** saiu da barra e virou a seção "Cliente" do menu "Filtros" (lista pesquisável, entre Recurso/Responsável/PBI e Áreas), contado no selo do botão e zerado por "Limpar filtros". É o mesmo estado de antes (`clientesSprints`, o cliente vem do PBI pai da Task), então continua valendo para as três telas: a **Lista por sprint**, que não tem o menu, mantém o "Todos os clientes" na barra. **Verificado** em tela: a barra não tem mais o Cliente em Alocação por sprint, tem na Lista por sprint; marcar BRASLOG reduziu as linhas de 59 para 2 e "Limpar filtros" voltou a 59.

## 2026-12-15 — JOB de bloqueio de clientes: confirmado rodando sozinho (resolvido)

Fechamento do item aberto em 2026-12-07 (o JOB só rodava quando alguém clicava em "Executar agora"). Depois da correção do `middleware.ts` (rota do JOB liberada para o GET do Vercel Cron), a tabela `JobExecucao` mostra execuções automáticas diárias de 11 a 15/12/2026, todas com SUCESSO e duração de ~2 s; a de 15/12 rodou por volta de 08h51 em Brasília (o cron é 08h30; o plano Hobby da Vercel pode atrasar até 1 h) e bloqueou 16 clientes. Nenhuma ação pendente; o JOB de captura também segue diário.

## 2026-12-16 — Fluxo do PO · menu "Filtros" em sanfona, filtro de PO e clientes bloqueados num ícone

Pedido do Heder, na mesma linha do Downstream do Roadmap (2026-12-15), para deixar a tela mais limpa. **1) Menu "Filtros" em sanfona** (mesmo `components/FiltrosSanfona.tsx`): na barra do Upstream, os filtros soltos (Esteira, Cliente, PBI, "Meus itens" e "Somente bloqueados") viraram seções de um só botão: **Esteira**, **Cliente**, **PBI**, **PO** (novo) e **Mostrar** (as duas caixas "Meus itens" e "Somente bloqueados (N)"). O cabeçalho de cada seção mostra o que está valendo, o botão tem selo com o número de filtros ligados e "Limpar filtros" zera tudo; os filtros continuam guardados na sessão do navegador (agora também o de PO). Na barra ficam "Atualizar", a contagem de demandas, a hora da atualização e o selo "Você pode movimentar". **2) Filtro de PO** (`passaNoFiltroDePo`, em `lib/fluxo-po.ts`, com teste): oferece os POs do cadastro de acesso (papel PO, os mesmos de "Alocar responsável") mais "Sem responsável"; o card passa se o PO escolhido é o **responsável ou o PO** dele (mesma comparação do "Meus itens": e-mail do responsável ou nome compatível); "Sem responsável" pega os cards sem responsável; vários escolhidos = basta um. **3) Clientes bloqueados:** a faixa vermelha fixa saiu; no lugar, um **ícone** (círculo cortado com o número de clientes) à direita das abas Upstream/Downstream abre uma lista com cada cliente e o motivo, a data/hora da posição e a nota de contagem (`BotaoClientesBloqueados`, em `components/AvisoBloqueioCliente.tsx`); sem cliente bloqueado, o ícone não aparece. **Verificado** em tela com dados reais: seções e selo corretos; PO "Ricardo Martins" deixou 1 card, "Sem responsável" 78, "Limpar filtros" voltou a 150; o ícone mostra 18 e abre a lista de 18 clientes com a posição de 16/12/2026 11h51.

## 2026-12-16 — Área renomeada no Azure DevOps derrubou a Gestão de clientes (e como evitar de novo)

**Sintoma:** a Gestão de clientes mostrava 5 avisos "Status … não pôde ser consultado em KMM5 (nome inexistente no board?)" e nenhum PBI do KMM5. **Causa:** a esteira `KMM5\TMS - Obrigacoes Legais e Financeiras` foi renomeada no Azure para `KMM5\TMS - Atualizações Legais e Melhorias Obrigatórias`. Os Area Paths do KMM5 ficam fixos em `lib/devops-projetos.ts`; uma consulta (WIQL) com um Area Path que não existe mais é rejeitada com 400 e, como a cláusula é a mesma em todos os status, **todos os 5 falharam** — o aviso culpava o nome do status, que não tinha nada a ver. **Correção:** o caminho foi trocado em `lib/devops-projetos.ts` (e nos scripts de apoio); a mensagem de 400 agora diz "o Azure DevOps rejeitou a consulta: nome do status ou Area Path inexistente?". Conferido contra o Azure (só leitura): a consulta da Gestão de clientes volta sem avisos, 608 PBIs, 99 deles na área renomeada. **Regras que citavam o nome antigo** (tratamos o nome novo como a mesma esteira; o antigo ficou na lista por compatibilidade): o **bloqueio de clientes** continua não contando essa esteira (`AREAS_FORA_DA_CONTA`, mais o texto do aviso e do Admin › JOB) e a **Previsão de Entregas** continua incluindo-a (`AREAS_DA_PREVISAO`, mais os textos da tela). Se o novo nome na verdade for uma esteira diferente da antiga, essas duas regras precisam ser revistas. **Para o futuro:** renomear ou apagar uma área no Azure exige atualizar `lib/devops-projetos.ts` (a lista é fixa); quando todos os status de um projeto falham juntos com 400, desconfiar de Area Path. Os JOBs de captura e de bloqueio de 16/12 (08h51/08h56) rodaram antes do renome e deram SUCESSO; a correção precisa estar publicada antes das execuções de 17/12.
