# Solicitações e designações

Define as operações para abertura e consulta de solicitações PAEE, atualização do fluxo de atendimento e designação de assistentes. Consolida sob `/api/v1` o comportamento hoje exposto pelas rotas legadas. Complementa as [convenções da API](README.md), as [permissões](erros-e-permissoes.md) e os contratos de [autenticação](autenticacao-e-usuarios.md).

## Estados da solicitação

Os estados públicos são `ABERTA`, `EM_ANALISE`, `EM_PREENCHIMENTO`, `AGUARDANDO_ASSINATURAS`, `APROVADA`, `CONCLUIDA` e `INDEFERIDA`.

| Estado atual | Próximo estado permitido | Quem inicia |
|---|---|---|
| `ABERTA` | `EM_ANALISE`, `INDEFERIDA` | Coordenação |
| `EM_ANALISE` | `EM_PREENCHIMENTO`, `INDEFERIDA` | Coordenação |
| `EM_PREENCHIMENTO` | `EM_ANALISE` | Coordenação, para devolver antes das assinaturas |
| `EM_PREENCHIMENTO` | `AGUARDANDO_ASSINATURAS` | Primeira assinatura, no fluxo transacional do formulário |
| `AGUARDANDO_ASSINATURAS` | `EM_PREENCHIMENTO`, `APROVADA` | Coordenação devolve para correção; aprovação após as duas assinaturas |
| `APROVADA` | `CONCLUIDA` | Coordenação |
| `INDEFERIDA`, `CONCLUIDA` | nenhuma | estados terminais |

`PATCH /solicitacoes/:id/status` permite à coordenação devolver uma solicitação de `AGUARDANDO_ASSINATURAS` para `EM_PREENCHIMENTO`. Essa devolução atualiza solicitação e formulário na mesma transação, invalida e audita todas as assinaturas anteriores e exige que o fluxo de assinaturas seja refeito após a correção. A transição para `AGUARDANDO_ASSINATURAS` e a transição para `APROVADA` continuam pertencendo aos fluxos transacionais de assinatura/aprovação.

## `POST /api/v1/solicitacoes`

**Acesso:** aluno autenticado.
**Objetivo:** abrir solicitação para o próprio aluno.

**Payload:**

```json
{
  "motivo": "Preciso de acompanhamento nas atividades"
}
```

`motivo` é obrigatório, aparado e deve conter pelo menos 5 caracteres. Não há limite funcional adicional além do limite global do corpo HTTP. Aluno, criador, categoria snapshot e estado são derivados da sessão/cadastro; não aceitar esses valores como autoridade no corpo.

**Resposta `201`:**

```json
{
  "id": "sol_456",
  "formulario_id": "frm_789",
  "status": "ABERTA",
  "criado_em": "2026-01-15T10:30:00-03:00"
}
```

Solicitação e formulário inicial em `RASCUNHO` são criados na mesma transação; falha em qualquer inserção não deixa registro parcial. A resposta sempre inclui o ID público opaco do formulário.

**Erros:** `400` motivo inválido; `401` sem autenticação; `403` perfil não autorizado; `409` aluno sem matrícula/categoria funcional ou conflito de regra de negócio.

## `GET /api/v1/solicitacoes`

**Acesso:** aluno autenticado consulta somente as próprias; coordenação consulta todas. Assistente e professor não têm acesso a esta rota.

**Parâmetros:** sem filtros ou paginação nesta versão. O escopo não depende de `aluno_id` fornecido pelo cliente.

**Resposta `200`:** lista de objetos autorizados com ID opaco, estado, datas, motivo e categoria funcional, em ordem decrescente de criação. Para ausência de registros, retorna lista vazia.

**Erros:** `401`; `403` se o perfil não tiver acesso à listagem.

## `GET /api/v1/alunos`

**Acesso:** coordenação.
**Objetivo:** listar alunos para pesquisa e consulta das estatísticas.

**Resposta `200`:** lista com IDs públicos opacos, matrícula, nome, categoria funcional e estado ativo. A coordenação pode pesquisar por nome/matrícula; não há filtros ou paginação na API.

**Erros:** `401`; `403`.

## `GET /api/v1/solicitacoes/:id`

**Acesso:** aluno proprietário ou coordenação.
**Resposta `200`:** solicitação e dados relacionados permitidos pelo perfil, incluindo o ID público do formulário.

**Erros:** `401`; `404` se inexistente ou pertencente a outro aluno; `403` se o perfil não tiver acesso à operação.

## `GET /api/v1/alunos/:alunoId/historico`

**Acesso:** coordenação.
**Objetivo:** consultar as solicitações de um aluno identificado por ID público opaco.

**Resposta `200`:** lista completa em ordem decrescente de criação; sem solicitações retorna lista vazia. Não aceitar matrícula nem chave interna como ID de rota.

**Erros:** `401`; `403`; `404` aluno inexistente.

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

**Payload:**

```json
{
  "aluno_id": "alu_123",
  "assistente_id": "usr_456",
  "data_inicio": "2026-02-01",
  "data_fim": "2026-06-30"
}
```

`aluno_id` e `assistente_id` são IDs públicos opacos. `data_fim` pode ser `null` ou omitida para designação sem término. As datas inicial e final são inclusivas e usam `YYYY-MM-DD`; a final, quando presente, não pode anteceder a inicial. Não pode haver sobreposição para o mesmo aluno, mesmo que o assistente seja diferente. O ator criador é derivado da sessão.

**Resposta `201`:**

```json
{
  "id": "des_11111111-1111-4111-8111-111111111111",
  "aluno_id": "alu_22222222-2222-4222-8222-222222222222",
  "assistente_id": "usr_33333333-3333-4333-8333-333333333333",
  "data_inicio": "2026-02-01",
  "data_fim": "2026-06-30",
  "criado_em": "2026-01-15T10:30:00-03:00"
}
```

O criador é derivado da sessão e não aparece como campo gravável ou identificador interno. A criação verifica os papéis e estados ativos no banco, bloqueia o aluno dentro da transação e recusa sobreposição inclusiva para o mesmo aluno, mesmo quando o assistente é diferente.

**Erros:** `400 VALIDACAO_ERRO` para formato/período inválido; `401`; `403 PERMISSAO_NEGADA`; `404 ALUNO_NAO_ENCONTRADO` ou `ASSISTENTE_NAO_ENCONTRADO` para registro inexistente, inativo ou de perfil incompatível; `409 DESIGNACAO_CONFLITANTE` para período sobreposto.

## `GET /api/v1/designacoes`

**Acesso:** coordenação.
**Resposta `200`:** todas as designações, com ID público da designação, IDs públicos e nomes do aluno e assistente, matrícula e datas, ordenadas da mais recente para a mais antiga. Sem filtros ou paginação nesta versão.

**Erros:** `401`; `403`.

## `GET /api/v1/alunos-designados`

**Acesso:** assistente.
**Objetivo:** fornecer os alunos ativos atualmente designados ao assistente autenticado, para criação de formulários e relatórios.

**Resposta `200`:** lista de alunos autorizados com ID público, matrícula para identificação operacional, nome e categoria funcional. Inclui somente alunos e assistentes ativos em designações vigentes no dia atual, filtrados pelo ID do assistente autenticado; parâmetros de cliente não ampliam o escopo. A matrícula não concede acesso por si só.

**Erros:** `401`; `403`.

## Cenários mínimos

- Aluno abre solicitação com motivo válido: `201`, estado `ABERTA` e formulário inicial vinculado.
- Falha ao criar formulário inicial reverte também a solicitação.
- Payload com aluno, criador, categoria ou estado forjado não altera identidade nem estado.
- Aluno lista/consulta somente seus próprios registros; coordenação consulta o conjunto administrativo.
- Assistente e professor não consultam solicitações.
- Transição inválida ou feita pelo perfil errado não altera dados.
- A rota não define `AGUARDANDO_ASSINATURAS` nem `APROVADA`; a devolução de `AGUARDANDO_ASSINATURAS` para `EM_PREENCHIMENTO` invalida assinaturas e atualiza os recursos atomicamente.
- Designação exige aluno/assistente ativos e recusa período invertido/sobreposto, incluindo sobreposição concorrente.
- Assistente só recebe os alunos em designações ativas próprias.

## Compatibilidade com o frontend legado

O frontend ainda chama `/api/solicitacoes` e `/api/designacoes` em `frontend/js/telas.ts`, além de `/api/solicitacoes` em `frontend/js/dashboard.ts`. Esta branch implementa os novos fluxos sob `/api/v1` e não migra nem remove essas chamadas legadas. A integração do frontend deve ser feita em uma etapa própria; até lá, não se deve tratar os dois contratos como fontes concorrentes nem afirmar que a interface já consome a API v1.
