# Autenticação e usuários

Este documento define o contrato público de autenticação e consulta de usuários. Ele complementa as [convenções gerais](README.md) e a [matriz de erros e permissões](erros-e-permissoes.md).

## Perfis

Os códigos públicos são `ALUNO`, `ASSISTENTE`, `COORDENADOR` e `PROFESSOR`. O backend valida o perfil e a situação atual da conta em cada operação protegida; um perfil salvo no navegador serve somente para adaptar a apresentação.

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

**Validação:** e-mail obrigatório, aparado e normalizado para minúsculas (máximo de 254 caracteres); senha obrigatória, sem aparar nem transformar. A criação/alteração administrativa aceita senha com pelo menos 12 caracteres e até 72 bytes UTF-8; o login aceita até 72 bytes para compatibilidade com bcrypt.

**Resposta `200`:**

```json
{
  "access_token": "<token-de-teste>",
  "token_type": "bearer",
  "troca_senha_obrigatoria": false,
  "usuario": {
    "id": "usr_123",
    "email": "aluno@exemplo.edu.br",
    "perfil": "ALUNO",
    "ativo": true
  }
}
```

O backend emite JWT assinado com HS256 e validade de 60 minutos. A claim `sub` contém o ID público opaco `usr_` da conta; o backend resolve esse ID para a chave interna. O cliente envia `Authorization: Bearer <access_token>` e o guarda apenas em `sessionStorage`; não há refresh token nem endpoint de logout/revogação nesta versão. Remover o token do navegador encerra a sessão naquele navegador, mas não invalida uma cópia já emitida. Cada requisição revalida a conta; desativar a conta bloqueia imediatamente o token. Trocar a senha não revoga tokens emitidos, que expiram em até 60 minutos. O token não deve conter senha, hash ou dados pessoais desnecessários.

Quando `troca_senha_obrigatoria` for `true`, o token fica limitado à troca da senha inicial. As demais rotas autenticadas retornam `403` até a troca ser concluída.

**Erros:** `400` corpo inválido; `401` credenciais inválidas ou conta inativa, com mensagem genérica que não permita distinguir e-mail inexistente de senha incorreta; `503` autenticação/banco indisponível; `500` falha inesperada sem detalhes internos.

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
  "perfil": "ALUNO",
  "ativo": true
}
```

`id` é opaco e não revela a chave primária do banco. Matrícula e categoria funcional só aparecem no perfil de aluno; nunca são usadas como autorização. Nunca retornar senha, hash, segredo, claims internos ou dados de outro usuário.

**Erros:** `401` token ausente, inválido, expirado ou conta inativa; `404` usuário autenticado sem registro público disponível.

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

`dados` contém somente os campos já usados pelo perfil: aluno (`matricula`, `nome`, `curso`, `periodo`, `categoria_deficiencia`); assistente (`id` público opaco, `nome_emp`, `nome_assist`, `especialidade`); professor (`id` público opaco, `nome`); coordenador (`id` público opaco, `nome`, `curso`). Matrícula é incluída no perfil do próprio aluno e em seletores autorizados de coordenação/assistente, mas a API usa IDs opacos nas relações públicas. Categorias são funcionais (`CEGO`, `SURDO`, `AUTISMO`, `INTELECTUAL`); não retornar diagnóstico clínico. Perfil inexistente retorna `404`.

**Erros:** `401` credencial inválida/ausente; `404` perfil relacionado inexistente.

## Administração de usuários

Todas as operações abaixo exigem perfil `COORDENADOR`. A primeira conta de coordenação é provisionada por procedimento administrativo seguro fora da API; o cadastro público está desativado.

### `POST /api/v1/usuarios`

**Objetivo:** criar uma conta.

**Payload:** `nome`, `email`, `senha`, `perfil`; aluno também exige `matricula` e `categoria_deficiencia`. `curso`, `periodo` e `telefone` são opcionais. E-mail é aparado/normalizado para minúsculas; matrícula é aparada e única entre alunos; categoria só aceita os quatro códigos acima. A conta é criada ativa com `troca_senha_obrigatoria = true`; a senha informada é temporária e nunca é devolvida.

**Resposta `201`:** usuário público, sem senha/hash. A senha temporária deve ser
entregue ao usuário por um canal seguro fora da resposta da API.

**Erros:** `400` entrada inválida; `401`; `403`; `409` e-mail/matrícula duplicados.

### `GET /api/v1/usuarios`

**Objetivo:** listar todos os usuários, ordenados por identificador público. Não há paginação nesta versão para preservar o fluxo atual de gestão.

**Resposta `200`:** lista de DTOs públicos, incluindo estado ativo/inativo e dados de perfil necessários à coordenação. Nunca retornar credenciais ou hash.

### `PATCH /api/v1/usuarios/:id`

**Objetivo:** alterar `nome`, `email`, `perfil`, `matricula`, `curso`, `periodo`, `telefone`, `categoria_deficiencia` e, quando informado, senha. Senha vazia ou fora de 12 caracteres a 72 bytes UTF-8 retorna `400`. Campos não permitidos e payload vazio também retornam `400`. Regras de matrícula/categoria aplicam-se ao perfil `ALUNO`; ao mudar para outro perfil, a categoria de aluno é removida. Não permitir alterar ID, estado ativo ou dados internos.

Não permitir que o coordenador altere os próprios privilégios por conveniência. A operação retorna o DTO público atualizado. Não é permitido remover/desativar o último coordenador ativo.

**Erros:** `400`; `401`; `403`; `404` usuário inexistente; `409` e-mail/matrícula duplicados ou tentativa de remover o último coordenador ativo.

### `POST /api/v1/usuarios/:id/desativar` e `POST /api/v1/usuarios/:id/reativar`

Desativar bloqueia login e tokens existentes; reativar permite novo login. Ambas retornam o DTO público atualizado e seguem as mesmas regras de acesso, `404` e proteção do último coordenador ativo.

### `POST /api/v1/usuarios/me/trocar-senha-inicial`

**Acesso:** usuário autenticado cuja conta exige troca de senha inicial.
**Objetivo:** substituir a senha temporária antes de liberar o restante da API.

**Payload:**

```json
{
  "senha_atual": "senha-temporaria",
  "nova_senha": "nova-senha-com-12-caracteres"
}
```

Após validar a senha atual e gravar o novo hash, o backend limpa
`troca_senha_obrigatoria`. A resposta confirma a troca; o mesmo token passa a
ser aceito nas demais rotas. O evento é auditado sem armazenar senhas.
Redefinições administrativas também voltam a exigir troca no próximo acesso.

**Erros:** `400` entrada inválida ou senha atual incorreta; `401` token inválido;
`403` tentativa de acessar outro recurso antes da troca; `409` conta não exige
mais troca ou foi atualizada concorrentemente.

## Alunos e auditoria

### `GET /api/v1/alunos`

**Acesso:** coordenação.
**Resposta `200`:** lista de todos os alunos cadastrados, com ID público opaco, matrícula, nome, categoria funcional e estado ativo. A matrícula é exibida para pesquisa administrativa, mas nunca serve de autorização.

### `GET /api/v1/auditoria`

**Acesso:** coordenação.
**Resposta `200`:** eventos em ordem decrescente de ocorrência, com ID público do evento, ator público, perfil do ator, ação, entidade, ID público do alvo e timestamp. Não incluir e-mail, senha, token, conteúdo do chamado, informação clínica ou valores internos. Sem paginação nesta versão.

## Operações não definidas

Não há endpoints de cadastro público, reset de senha, refresh token ou logout com revogação neste contrato. Adicioná-los exige fluxo próprio de segurança; não são simulados pela remoção do token no navegador.

## Cenários mínimos

- Login válido retorna `200` e somente os campos públicos previstos.
- Senha incorreta, e-mail inexistente e conta inativa retornam erro genérico equivalente.
- Token ausente, malformado, expirado ou pertencente a conta desativada não autentica.
- Usuário consulta apenas seu próprio recurso, sem parâmetro de ID.
- A resposta nunca inclui senha ou hash.
- Operações administrativas recusam perfis sem permissão, campos protegidos e tentativas de remover o último coordenador ativo.
