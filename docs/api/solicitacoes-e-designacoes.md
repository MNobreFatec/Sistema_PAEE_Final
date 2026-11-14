# Solicitações e designações

Define as operações para abertura e consulta de solicitações PAEE, atualização do fluxo de atendimento e designação de assistentes. Complementa as [convenções da API](README.md), as [permissões](erros-e-permissoes.md) e os contratos de [autenticação](autenticacao-e-usuarios.md).

## Estados da solicitação

Os estados observados no fluxo atual são:

`ABERTA` → `EM_ANALISE` → `EM_PREENCHIMENTO` → `AGUARDANDO_ASSINATURAS` → `APROVADA` → `CONCLUIDA`; solicitações podem também ser `INDEFERIDA` nas transições autorizadas.

| Estado atual | Próximo estado permitido | Quem inicia |
|---|---|---|
| `ABERTA` | `EM_ANALISE`, `INDEFERIDA` | Coordenação |
| `EM_ANALISE` | `EM_PREENCHIMENTO`, `INDEFERIDA` | Coordenação |
| `EM_PREENCHIMENTO` | `EM_ANALISE` | Coordenação, conforme regra aprovada |
| `EM_PREENCHIMENTO` | `AGUARDANDO_ASSINATURAS` | Fluxo transacional de formulários/assinaturas, nunca a rota genérica |
| `AGUARDANDO_ASSINATURAS` | `EM_PREENCHIMENTO` | **[DECISÃO PENDENTE]**: definir operação dedicada e efeito sobre assinaturas já registradas |
| `AGUARDANDO_ASSINATURAS` | `APROVADA` | Fluxo transacional de aprovação do formulário |
| `APROVADA` | `CONCLUIDA` | **[DECISÃO PENDENTE]** |
| `INDEFERIDA`, `CONCLUIDA` | nenhuma | estado terminal, salvo regra futura aprovada |

A tabela reproduz a máquina de estados de referência; ator e permissão de reabertura/conclusão ainda precisam ser validados com o fluxo real. Não aceitar transições fora da lista. As transições para `AGUARDANDO_ASSINATURAS` e `APROVADA` verificam e atualizam formulário e solicitação em uma única transação.

## `POST /api/v1/solicitacoes`

**Acesso:** aluno autenticado.
**Objetivo:** abrir solicitação para o próprio aluno.

**Payload:**

```json
{
  "motivo": "Preciso de acompanhamento nas atividades"
}
```

O aluno, criador, categoria e estado inicial são derivados da sessão e do cadastro; não aceitar esses valores como autoridade no corpo. Limite de `motivo`: **[DECISÃO PENDENTE]**.

**Resposta `201`:**

```json
{
  "id": "sol_456",
  "status": "ABERTA",
  "criado_em": "2026-01-15T10:30:00-03:00"
}
```

O fluxo existente também cria formulário inicial. Confirmar se essa relação continua obrigatória; se sim, criar solicitação e formulário na mesma transação. Inclusão de `formulario_id` na resposta: **[DECISÃO PENDENTE]**.

**Erros:** `400` motivo inválido; `401` sem autenticação; `403` perfil não autorizado ou aluno sem vínculo necessário; `409` conflito de regra de negócio.

## `GET /api/v1/solicitacoes`

**Acesso:** aluno autenticado consulta somente as próprias; coordenação consulta o escopo administrativo. Visibilidade de assistente/professor: **[DECISÃO PENDENTE]**.

**Parâmetros:** filtros e paginação apenas quando definidos. Escopo não pode depender de `aluno_id` fornecido pelo cliente.

**Resposta `200`:** lista de objetos com `id`, estado, datas e campos expressamente autorizados. Para ausência de registros, retorna lista vazia.

**Erros:** `401`; `403` se o perfil não tiver acesso à listagem.

## `GET /api/v1/solicitacoes/:id`

**Acesso:** proprietário ou perfil administrativo autorizado.
**Resposta `200`:** solicitação e dados relacionados permitidos pelo perfil.

**Erros:** `401`; `404` se inexistente ou ocultada por política de escopo; `403` se o contrato optar por revelar existência sem autorização.

Escolher uma semântica coerente de `403`/`404` em [erros e permissões](erros-e-permissoes.md).

## `PATCH /api/v1/solicitacoes/:id/status`

**Acesso:** coordenação autenticada, com autorização sobre a solicitação.

**Payload:**

```json
{
  "status": "EM_ANALISE"
}
```

O corpo contém somente o destino permitido. A API valida a transição considerando o estado atual e concorrência. A rota não pode definir `AGUARDANDO_ASSINATURAS` ou `APROVADA`; estas pertencem aos endpoints transacionais do formulário.

**Resposta `200`:**

```json
{
  "id": "sol_456",
  "status": "EM_ANALISE",
  "atualizado_em": "2026-01-15T11:00:00-03:00"
}
```

**Erros:** `400` estado desconhecido; `401`; `403`; `404`; `409` transição incompatível ou recurso alterado concorrentemente.

## `POST /api/v1/designacoes`

**Acesso:** coordenação autenticada.
**Objetivo:** designar um assistente a um aluno durante um período.

**Payload proposto:**

```json
{
  "aluno_id": "alu_123",
  "assistente_id": "usr_456",
  "data_inicio": "2026-02-01",
  "data_fim": "2026-06-30"
}
```

`data_fim` pode ser `null`/omitida para período sem término conforme o modelo; semântica final: **[DECISÃO PENDENTE]**. Ator criador é derivado da sessão. As datas são civis `YYYY-MM-DD`.

**Resposta `201`:**

```json
{
  "id": "des_789",
  "aluno_id": "alu_123",
  "assistente_id": "usr_456",
  "data_inicio": "2026-02-01",
  "data_fim": "2026-06-30"
}
```

**Erros:** `400` formato/período inválido; `401`; `403`; `404` aluno ou assistente não encontrado/ativo; `409` período sobreposto, conforme a regra atual que rejeita sobreposição por aluno.

## `GET /api/v1/designacoes`

**Acesso:** coordenação; assistente somente para suas próprias designações se confirmado.
**Resposta `200`:** lista de designações autorizadas, com datas e identificadores públicos.

Filtros/paginação: **[DECISÃO PENDENTE]**. Aluno não consulta designações administrativas.

**Erros:** `401`; `403`.

## Cenários mínimos

- Aluno abre solicitação e a resposta inicial contém `ABERTA`.
- Payload com aluno, criador ou status forjado não altera identidade nem estado.
- Aluno lista/consulta somente seus próprios registros.
- Transição inválida ou feita pelo perfil errado não altera dados.
- A rota genérica não executa transições ligadas a assinatura/aprovação.
- Falha ao criar formulário inicial reverte também a solicitação, se a criação conjunta for aprovada.
- Designação exige aluno/assistente válidos e recusa período invertido/sobreposto.
- Consultas não expõem dados de outro aluno.
