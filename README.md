# Sistema PAEE

Sistema web para apoiar o acompanhamento educacional, a gestão de solicitações
PAEE e o registro dos atendimentos realizados a estudantes.

O sistema já possui fluxos funcionais. Este repositório organiza sua evolução
com uma arquitetura mais clara, contratos de API documentados e alterações
incrementais. A migração do código JavaScript restante para TypeScript faz
parte dessa evolução e é requisito do projeto acadêmico.

## Sumário

- [Funcionalidades](#funcionalidades)
- [Perfis de acesso](#perfis-de-acesso)
- [Tecnologias](#tecnologias)
- [Requisitos](#requisitos)
- [Configuração do ambiente](#configuração-do-ambiente)
- [Banco de dados e armazenamento](#banco-de-dados-e-armazenamento)
- [Executar localmente](#executar-localmente)
- [Scripts disponíveis](#scripts-disponíveis)
- [Testes](#testes)
- [Estrutura do projeto](#estrutura-do-projeto)
- [API](#api)
- [Contribuição](#contribuição)
- [Segurança e dados](#segurança-e-dados)
- [Licença](#licença)

## Funcionalidades

- Autenticação de usuários e controle de acesso por perfil.
- Abertura e acompanhamento de solicitações PAEE.
- Formulários de acompanhamento com avaliações por aspecto.
- Designação de assistentes e controle de vigência dos vínculos.
- Relatórios de acompanhamento com rascunhos, revisão da coordenação e
  assinatura final do assistente autor.
- Upload e download de PDFs em armazenamento privado; o PDF enviado pelo
  assistente ao finalizar fica disponível no histórico do relatório.
- Consulta de histórico, estatísticas e envio de feedback.
- Administração de usuários e consulta de auditoria pela coordenação.

## Perfis de acesso

As permissões são verificadas pelo backend em cada operação. A interface pode
adaptar o que exibe, mas não é a fonte de autorização.

| Perfil | Acesso principal |
|---|---|
| `ALUNO` | Solicitações PAEE, formulários associados e envio de documentos previstos no fluxo. |
| `ASSISTENTE` | Alunos com designação vigente, formulários, relatórios próprios e suas assinaturas. |
| `COORDENADOR` | Revisão de solicitações e relatórios, assinaturas, designações, usuários, histórico e estatísticas. |
| `PROFESSOR` | Acesso limitado às operações autorizadas para esse perfil. |

O cadastro público está desativado. A primeira conta de coordenação precisa ser
provisionada por um procedimento administrativo seguro; não há credenciais
padrão ou conta de demonstração neste repositório.

## Como usar o sistema

1. A coordenação provisiona e administra as contas; cada pessoa acessa o portal
   com as credenciais recebidas e conclui a troca de senha inicial, quando
   solicitada.
2. O aluno abre uma solicitação PAEE e pode incluir documentos durante a etapa
   de coleta.
3. A coordenação analisa a solicitação e organiza o atendimento, incluindo a
   designação de um assistente.
4. O assistente designado preenche o acompanhamento, salva o relatório como
   rascunho e o encaminha para revisão.
5. A coordenação revisa e assina o relatório. Se aprovado, o assistente anexa
   seu PDF assinado e registra a assinatura final. O arquivo final fica
   disponível para download na lista de Relatórios do assistente e no
   histórico do aluno para a coordenação.

## Tecnologias

- **Backend:** Node.js, TypeScript, Express e PostgreSQL.
- **Banco e arquivos:** Supabase PostgreSQL e Supabase Storage privado.
- **Frontend:** HTML, CSS, TypeScript/JavaScript e Vite.
- **Validação e testes:** Zod, Node.js Test Runner e Playwright para o fluxo
  integrado no navegador.

## Requisitos

- Node.js `20.19+` ou `22.12+`.
- npm.
- Projeto Supabase de desenvolvimento com PostgreSQL.
- Bucket privado do Supabase Storage para os fluxos de anexos e PDFs.

O sistema usa o PostgreSQL hospedado no Supabase; o fluxo documentado não exige
um banco de dados local.

## Configuração do ambiente

1. Instale as dependências:

   ```bash
   npm ci
   ```

2. Crie o arquivo local de configuração a partir do exemplo.

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   macOS/Linux:

   ```bash
   cp .env.example .env
   ```

3. Configure os valores locais no `.env`:

| Variável | Obrigatória | Descrição |
|---|---:|---|
| `NODE_ENV` | Não | Ambiente da aplicação; padrão `development`. |
| `PORT` | Não | Porta do backend; padrão `3000`. |
| `VITE_API_BASE_URL` | Não | Prefixo da API usado pelo frontend; padrão `/api/v1`. |
| `DATABASE_URL` | Sim | URL de conexão PostgreSQL do projeto Supabase de desenvolvimento. |
| `AUTH_JWT_SECRET` | Sim | Segredo aleatório exclusivo, com pelo menos 32 caracteres. |
| `AUTH_JWT_ISSUER` | Não | Emissor dos tokens; padrão `paee-api`. |
| `AUTH_JWT_AUDIENCE` | Não | Público dos tokens; padrão `paee-client`. |
| `AUTH_JWT_EXPIRES_IN_SECONDS` | Não | Validade do token em segundos; padrão `3600`, entre `60` e `86400`. |
| `SUPABASE_URL` | Para anexos | URL do projeto Supabase. Deve ser configurada junto com a chave de serviço. |
| `SUPABASE_SERVICE_ROLE_KEY` | Para anexos | Chave de serviço usada somente pelo backend para o Storage privado. |
| `SUPABASE_STORAGE_BUCKET` | Não | Nome do bucket; padrão `paee-documentos`. |

`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` devem ser configuradas juntas.
Mantenha a chave de serviço e o segredo JWT somente no ambiente do backend:
eles não devem ser incluídos no frontend, em commits, logs ou capturas de tela.

## Banco de dados e armazenamento

Antes de iniciar o sistema, prepare o banco de desenvolvimento:

1. Crie ou selecione um projeto Supabase isolado para desenvolvimento.
2. Aplique as migrations SQL de `001` a `008`, em ordem, pelo SQL Editor ou
   pelo mecanismo de migrations adotado pela equipe.
3. Provisione o bucket privado `paee-documentos` no Supabase Storage para
   uploads e downloads de documentos.
4. Provisione a primeira conta de coordenação por um procedimento seguro e
   configure a troca obrigatória da senha inicial.

As migrations não criam o bucket nem provisionam a primeira conta de
coordenação. Consulte [database/migrations/README.md](database/migrations/README.md)
para ordem, políticas e validações detalhadas. Não reaplique migrations já
executadas em um ambiente compartilhado: aplique somente as versões pendentes.

O bucket deve permanecer privado, permitir o tipo MIME `application/pdf` e ter
limite máximo de 10 MiB por arquivo. Solicitações aceitam até 10 documentos
PDF por envio. O backend autoriza cada operação e não expõe caminhos internos
do Storage ao navegador. Sem a configuração do Storage, o servidor pode
iniciar, mas as operações de anexos não estarão disponíveis.

## Executar localmente

Com o `.env` e o banco preparados, abra dois terminais na raiz do projeto.

**Terminal 1 — backend:**

```bash
npm run dev
```

O servidor inicia na porta configurada em `PORT` (por padrão, `3000`).

**Terminal 2 — frontend:**

```bash
npm run frontend:dev
```

Abra `http://127.0.0.1:5173/`; a página inicial encaminha para a tela de login.
O servidor Vite encaminha as chamadas `/api` para o backend usando a porta
configurada.

Para verificar a disponibilidade do backend:

- `GET http://localhost:3000/health` verifica se o servidor está respondendo.
- `GET http://localhost:3000/health/ready` verifica também a conexão com o
  banco.

## Scripts disponíveis

| Comando | Uso |
|---|---|
| `npm run dev` | Inicia o backend em modo de desenvolvimento com reinício ao detectar alterações. |
| `npm run frontend:dev` | Inicia o servidor de desenvolvimento Vite para o frontend. |
| `npm run build` | Compila o backend e valida/gera o build do frontend. |
| `npm run build:backend` | Compila somente o backend TypeScript em `dist/`. |
| `npm run frontend:typecheck` | Executa a verificação de tipos do frontend. |
| `npm run frontend:build` | Verifica os tipos e gera o frontend em `dist/frontend/`. |
| `npm start` | Inicia o backend compilado; execute `npm run build` antes. |
| `npm test` | Executa a suíte padrão de testes. |

Em produção, publique o conteúdo de `dist/frontend/` em um servidor web ou
serviço de hospedagem estática e configure o encaminhamento de `/api` para o
backend. `npm start` inicia o backend e não serve, por si só, os arquivos do
frontend.

## Testes

Execute os testes padrão com:

```bash
npm test
```

Os testes que dependem de banco e Storage reais são opt-in e devem usar
exclusivamente um projeto de desenvolvimento isolado. No PowerShell, com as
variáveis de conexão e autenticação configuradas no `.env`:

```powershell
$env:RUN_DATABASE_INTEGRATION_TESTS = "1"
node --env-file=.env --import tsx --test tests/integration/relatorios-estatisticas-feedback.test.ts
Remove-Item Env:RUN_DATABASE_INTEGRATION_TESTS
```

Se o navegador de testes ainda não estiver instalado, instale o Chromium uma
vez com `npx playwright install chromium`.

Esses testes criam dados sintéticos temporários e tentam removê-los ao final.
Uma interrupção pode deixar registros de teste no banco; confira o ambiente
antes de repetir a execução. Nunca habilite essa opção contra produção ou um
banco compartilhado. Mais detalhes estão em
[database/migrations/README.md](database/migrations/README.md).

## Estrutura do projeto

```text
database/
  migrations/       Alterações versionadas do schema PostgreSQL
  schema/           Documentação do modelo de dados
docs/
  api/              Contratos e regras da API
frontend/
  css/              Estilos
  js/               Código do frontend
  paginas/          Páginas HTML da aplicação
src/
  config/           Validação de configuração
  controllers/      Adaptação HTTP e respostas
  database/         Conexão e verificação do banco
  middlewares/      Autenticação, autorização e tratamento de erros
  models/           Tipos e modelos de domínio
  repositories/     Persistência PostgreSQL
  routes/           Rotas da API
  services/         Regras de negócio e integrações
tests/              Testes unitários, HTTP e de integração
```

## API

A API versionada usa o prefixo `/api/v1`. As convenções, endpoints, payloads,
perfis autorizados e respostas de erro estão documentados em
[docs/api/README.md](docs/api/README.md). O backend também fornece os endpoints
de verificação de saúde `/health` e `/health/ready`.

## Contribuição

1. Crie uma branch para cada melhoria ou correção, mantendo-a atualizada com a
   branch de integração definida pela equipe.
2. Faça commits pequenos, focados e com mensagens descritivas. Use os tipos
   `feat`, `fix`, `docs`, `test` e `refactor` quando forem adequados.
3. Atualize os contratos e a documentação quando o comportamento da API mudar.
4. Execute `npm test` e `npm run build` antes de abrir uma revisão.
5. Não inclua arquivos `.env`, chaves, credenciais, dados pessoais ou dados
   institucionais nos commits.

## Segurança e dados

- Use apenas dados sintéticos nos testes e no desenvolvimento.
- Não conecte os testes integrados a produção nem a ambientes compartilhados.
- Nunca exponha `DATABASE_URL`, `AUTH_JWT_SECRET` ou
  `SUPABASE_SERVICE_ROLE_KEY` ao frontend.
- Mantenha os buckets de documentos privados e use a API para upload/download.
- Ao alterar o banco, crie uma nova migration; não edite uma migration já
  aplicada em ambientes compartilhados.

## Licença

Este repositório não contém um arquivo de licença. Consulte os responsáveis
pelo projeto antes de redistribuir ou reutilizar o código.
