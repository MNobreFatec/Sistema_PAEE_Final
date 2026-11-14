# Autenticação e usuários

Este documento define o contrato público de autenticação e consulta de usuários. Ele complementa as [convenções gerais](README.md) e a [matriz de erros e permissões](erros-e-permissoes.md).

## Perfis

Os códigos públicos propostos são `ALUNO`, `ASSISTENTE`, `COORDENADOR` e `PROFESSOR`. O backend valida o perfil atual da conta em cada operação protegida; um perfil salvo no navegador serve somente para adaptar a apresentação.

## `POST /api/v1/auth/login`

**Acesso:** público.
**Objetivo:** autenticar uma conta PAEE ativa.

**Payload:**

```json
{
  "email": "aluno@exemplo.edu.br",
  "senha": "senha-de-teste"
}
```

**Validação:** e-mail e senha obrigatórios; limites exatos de tamanho e normalização do e-mail: **[DECISÃO PENDENTE]**. Senhas não devem ser aparadas nem transformadas silenciosamente.

**Resposta `200`:**

```json
{
  "access_token": "<token-de-teste>",
  "token_type": "Bearer",
  "usuario": {
    "id": "usr_123",
    "email": "aluno@exemplo.edu.br",
    "perfil": "ALUNO"
  }
}
```

O token é credencial e não deve conter senha, hash ou dados pessoais desnecessários. O mecanismo de token, validade, armazenamento no cliente, renovação e revogação: **[DECISÃO PENDENTE]**. Não presumir que remover o token do navegador invalide-o no servidor.

**Erros:** `400` corpo inválido; `401` credenciais inválidas ou conta indisponível, com mensagem genérica que não permita distinguir e-mail inexistente de senha incorreta; `500` falha inesperada sem detalhes internos.

## `GET /api/v1/usuarios/me`

**Acesso:** usuário autenticado.
**Objetivo:** consultar os dados públicos da conta correspondente à credencial.

**Autenticação:** `Authorization: Bearer <access_token>`.

**Resposta `200`:**

```json
{
  "id": "usr_123",
  "nome": "Usuário de exemplo",
  "email": "aluno@exemplo.edu.br",
  "perfil": "ALUNO"
}
```

Os campos finais do DTO público e eventual matrícula: **[DECISÃO PENDENTE]**. Nunca retornar senha, hash, segredo, claims internos ou dados de outro usuário.

**Erros:** `401` token ausente, inválido ou expirado; `404` usuário autenticado sem registro público disponível, se esse comportamento for confirmado.

## `GET /api/v1/perfil/me`

**Acesso:** usuário autenticado.
**Objetivo:** consultar informações específicas associadas ao perfil atual, quando existirem.

**Autenticação:** `Authorization: Bearer <access_token>`.

**Resposta `200`:** formato discriminado pelo perfil e limitado aos campos necessários ao PAEE. Exemplo ilustrativo:

```json
{
  "perfil": "ALUNO",
  "dados": {
    "matricula": "MAT-EXEMPLO",
    "curso": "Curso de exemplo"
  }
}
```

Campos de cada perfil e comportamento quando o registro relacionado não existir: **[DECISÃO PENDENTE]**. Não incluir diagnóstico ou outros dados sensíveis sem necessidade documentada.

**Erros:** `401` credencial inválida/ausente; `404` perfil relacionado inexistente, se escolhido para esse caso.

## Administração de usuários — operações condicionais

O sistema existente possui funções administrativas de usuário, mas os campos e a política de provisionamento precisam ser fechados antes de fixar estes contratos. Incluir as rotas abaixo somente após aprovação:

### `POST /api/v1/usuarios`

**Acesso proposto:** coordenador.
**Objetivo:** criar uma conta por fluxo administrativo autorizado.

Campos permitidos, política de senha inicial/reset, relação de dados de aluno, validação de e-mail duplicado e possibilidade de criar cada perfil: **[DECISÃO PENDENTE]**.

**Erros propostos:** `400` entrada inválida; `401` sem sessão válida; `403` perfil não autorizado; `409` e-mail já cadastrado.

### `GET /api/v1/usuarios`

**Acesso proposto:** coordenador.
**Objetivo:** listar contas conforme filtros explicitamente aprovados.

Filtros, paginação, campos retornados e inclusão/exclusão de contas inativas: **[DECISÃO PENDENTE]**. Nunca retornar credenciais ou hash.

### `PATCH /api/v1/usuarios/:id`

**Acesso proposto:** coordenador.
**Objetivo:** alterar somente os campos permitidos pelo contrato.

Campos alteráveis, regras para mudar perfil, ativar/desativar conta e efeito sobre sessões existentes: **[DECISÃO PENDENTE]**. Não permitir que o cliente eleve o próprio privilégio ou altere campos protegidos.

## Operações não definidas

Não presumir endpoints de cadastro público, troca/reset de senha, refresh token ou logout com revogação. Se forem necessários, definir payload, autenticação, expiração, limite de tentativas, resposta e política de segurança antes de implementar.

## Cenários mínimos

- Login válido retorna `200` e somente os campos públicos previstos.
- Senha incorreta, e-mail inexistente e conta inativa retornam erro genérico equivalente.
- Token ausente, malformado, expirado ou revogado (se houver revogação) não autentica.
- Usuário consulta apenas seu próprio recurso, sem parâmetro de ID.
- A resposta nunca inclui senha ou hash.
- Operações administrativas, se aprovadas, recusam perfis sem permissão e campos protegidos.
