# Mirante Radar

Plataforma interna de monitoramento de engajamento do Instagram para as contas do Grupo Mirante. Desenvolvida pela equipe Mirante IA.

## Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui
- **Backend**: Firebase Cloud Functions v2 (Node.js 22)
- **Banco de dados**: Firestore
- **Autenticação**: Firebase Auth (Google Sign-In, restrito a @mirante.com.br)
- **Armazenamento de segredos**: Google Secret Manager
- **Hosting**: Firebase Hosting
- **IA**: OpenAI GPT-4.1-mini (análise editorial)
- **API de dados**: Instagram Graph API v26.0

## Contas monitoradas

| Conta                   | Perfil    | Monitorando desde |
|-------------------------|-----------|-------------------|
| @imirante               | editorial | 21/09/2026        |
| @imiranteesporte        | esporte   | 08/10/2026        |
| @imirantepolitica       | editorial | 01/10/2026        |
| @g1maranhao             | editorial | 20/10/2026        |
| @ge.globomaranhao       | esporte   | 19/10/2026        |
| Mirante FM 96,1         | rádio     | 05/10/2026        |
| @tvmirante              | viral     | 29/09/2026        |
| Mirante News FM 104,1   | rádio     | 29/10/2026        |
| @programadaqui          | rádio     | 16/11/2026        |

> **Nota**: `ge.globomaranhao` e `g1maranhao` são contas afiliadas à Globo — possuem perfil de engajamento estruturalmente diferente das contas Mirante. Considerar ao interpretar scores e comparativos.

## Desenvolvimento

```bash
npm install
npm run dev
```

O app sobe em `http://localhost:5173`. Autenticação exige conta `@mirante.com.br`.

## Deploy

```bash
# Apenas frontend (mais comum)
npx firebase deploy --only hosting

# Apenas Cloud Functions
npx firebase deploy --only functions

# Tudo (hosting + functions + firestore rules + indexes)
npm run build && firebase deploy
```

## Funções agendadas

| Função                      | Horário                      | O que faz                                          |
|-----------------------------|------------------------------|----------------------------------------------------|
| `collectInstagram`          | Toda hora, das 6h às 20h     | Coleta posts novos e atualiza métricas             |
| `monitorPostsScheduled`     | Toda hora, das 6h às 20h     | Calcula TrendScore e dispara análise automática    |
| `syncInsights`              | A cada 6 horas               | Sincroniza insights de perfil do Instagram         |
| `fetchTrends`               | A cada 30 minutos            | Coleta tendências do Google Trends e X/Twitter     |
| `weeklyPerformanceSnapshot` | Domingo às 3h                | Snapshot semanal de desempenho por conta           |

## Perfis de scoring

Cada conta tem thresholds calibrados para seu volume de engajamento:

| Perfil      | Teto de comentários | Vel. máx (coment/min) | Contas                          |
|-------------|---------------------|------------------------|---------------------------------|
| `editorial` | 300                 | 2,0                    | imirante, imirantepolitica, g1  |
| `viral`     | 75                  | 0,5                    | tvmirante                       |
| `politica`  | 200                 | 0,8                    | imirantepolitica                |
| `radio`     | 20                  | 0,1                    | mirantefm, mirantenewsfm, programadaqui |
| `esporte`   | 50                  | 0,3                    | imiranteesporte, ge.globomaranhao |

## Secrets (Google Secret Manager)

Todas as credenciais de acesso às APIs ficam no Secret Manager do GCP (projeto `radarimirante`). Nunca commitar tokens ou IDs de conta no código.

Padrão de nomes (UPPER_SNAKE_CASE — convenção do Firebase):
- `INSTAGRAM_TOKEN_<RADARID>` — Token de acesso da conta
- `INSTAGRAM_ACCOUNT_ID_<RADARID>` — Instagram Business Account ID

Exceções (contas legadas, nomes em kebab-case):
- `INSTAGRAM_ACCESS_TOKEN` / `INSTAGRAM_ACCOUNT_ID` — @imirante
- `TVMIRANTE_INSTAGRAM_ACCESS_TOKEN` / `TVMIRANTE_INSTAGRAM_ACCOUNT_ID` — @tvmirante

### Adicionar nova conta

```bash
# 1. Criar os secrets
echo "<token>" | npx firebase functions:secrets:set INSTAGRAM_TOKEN_<RADARID>
echo "<account_id>" | npx firebase functions:secrets:set INSTAGRAM_ACCOUNT_ID_<RADARID>

# 2. Declarar em functions/src/index.ts (defineSecret + getActiveAccounts)
# 3. Adicionar ao STATIC_ACCOUNTS, ACCOUNT_COLORS, ACCOUNT_PAGE_TITLES e ACCOUNT_LOGOS
#    em src/contexts/AccountContext.tsx
# 4. Adicionar logo em src/assets/<radarid>_logo.png
# 5. Deploy das functions e do hosting
```

## Segurança

- Acesso restrito a usuários autenticados com e-mail `@mirante.com.br`
- Regras do Firestore garantem que dados nunca sejam gravados pelo frontend
- Nenhuma credencial no código — tudo via Google Secret Manager
- Projeto totalmente independente de outros sistemas internos

## Estrutura do projeto

```
src/
  components/     # Componentes React (layout, radar, ui)
  contexts/       # AccountContext, AuthContext
  hooks/          # useAuth, useRadar, useTheme, etc.
  pages/          # Radar, Dashboard, Insights, Análises, Tendências, Impacto, Settings
  services/       # Firebase, radar queries, Instagram insights, trends
  types/          # Tipos TypeScript
  utils/          # Exportação CSV/XLSX, formatação

functions/src/
  index.ts            # Entry point — funções agendadas e triggers
  ai/                 # analyzeTrendingPost (GPT-4.1-mini)
  connectors/         # InstagramConnector (Graph API)
  calculators/        # TrendScore, Baseline, PostScorer
  config/             # radar.ts — perfis e thresholds
  scheduled/          # collectInstagram, monitorPosts, syncInsights, fetchTrends
  radar/              # opportunity, snapshots, baseline

scripts/          # Scripts utilitários (seed, migrações)
```
