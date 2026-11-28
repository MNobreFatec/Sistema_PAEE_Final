# Solicitações e designações

Define as operações para abertura e consulta de solicitações PAEE, atualização do fluxo de atendimento e designação de assistentes. Consolida sob `/api/v1` o comportamento hoje exposto pelas rotas legadas. Complementa as [convenções da API](README.md), as [permissões](erros-e-permissoes.md) e os contratos de [autenticação](autenticacao-e-usuarios.md).

## Estados da solicitação

Os estados atuais são `ABERTA`, `EM_ANALISE`, `EM_PREENCHIMENTO`, `DEFERIDA` e `INDEFERIDA`. `AGUARDANDO_ASSINATURAS`, `APROVADA` e `CONCLUIDA` permanecem aceitos somente para compatibilidade com registros legados.

| Estado atual | Próximo estado permitido | Quem inicia |
|---|---|---|
| `ABERTA` | `EM_ANALISE`, `INDEFERIDA` | Coordenação |
| `EM_ANALISE` | `EM_PREENCHIMENTO`, `INDEFERIDA` | Coordenação |
| `EM_PREENCHIMENTO` | `DEFERIDA` | Assinatura final da coordenação no formulário |
| `AGUARDANDO_ASSINATURAS` (legado) | `DEFERIDA` | Coordenação, se já houver sua assinatura registrada |
| `APROVADA` | `CONCLUIDA` | Coordenação |
| `DEFERIDA`, `INDEFERIDA`, `CONCLUIDA` | nenhuma | estados terminais |

O fluxo atual não passa por `AGUARDANDO_ASSINATURAS`: após revisar documentos, classificação e formulário, a coordenação assina uma vez; o formulário passa a `APROVADO` e a solicitação a `DEFERIDA` atomicamente. Não há assinatura do assistente na solicitação PAEE. Registros legados que já estejam em `AGUARDANDO_ASSINATURAS` podem ser deferidos pela coordenação somente se a assinatura dela já estiver registrada. As transições de retorno que faziam a solicitação oscilar entre análise, preenchimento e assinaturas foram removidas.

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
**Resposta `200`:** solicitação e dados relacionados permitidos pelo perfil, incluindo o ID público do formulário e `documentos_editaveis`.

**Erros:** `401`; `404` se inexistente ou pertencente a outro aluno; `403` se o perfil não tiver acesso à operação.

## Documentos da solicitação

Os documentos são opcionais. Durante a coleta, o aluno pode anexar PDFs à própria solicitação. Cada requisição aceita até 10 arquivos, de no máximo 10 MiB cada; o backend verifica o conteúdo PDF e armazena os objetos em bucket privado.

`documentos_editaveis` é verdadeiro enquanto a coleta não foi encerrada. A entrada em `EM_PREENCHIMENTO` encerra a coleta de forma permanente, inclusive se a solicitação voltar a `EM_ANALISE`.

### `POST /api/v1/solicitacoes/:id/anexos`

**Acesso:** aluno proprietário.
**Content-Type:** `multipart/form-data`, campo `arquivos` repetido para cada PDF.
**Resposta `201`:** metadados públicos dos arquivos salvos. O caminho interno do Storage não é exposto.

**Erros:** `400` arquivo inválido, não-PDF ou acima do limite; `401`; `403`; `404` solicitação fora do escopo; `409 COLETA_DOCUMENTAL_ENCERRADA`; `413` requisição acima do limite HTTP; `503` Storage indisponível.

### `GET /api/v1/solicitacoes/:id/anexos`

**Acesso:** aluno proprietário ou coordenação.
**Resposta `200`:** metadados dos documentos anexados.

### `GET /api/v1/solicitacoes/:id/anexos/:anexoId`

**Acesso:** aluno proprietário ou coordenação.
**Resposta `200`:** conteúdo PDF privado com nome de download seguro.

### `DELETE /api/v1/solicitacoes/:id/anexos/:anexoId`

**Acesso:** aluno proprietário, somente durante a coleta.
**Resposta `204`:** documento removido.
**Erros:** `401`; `403`; `404`; `409 COLETA_DOCUMENTAL_ENCERRADA`; `503` Storage indisponível.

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

O corpo contém somente o destino permitido. A API valida a transição considerando o estado atual e concorrência. A rota não pode definir `AGUARDANDO_ASSINATURAS`, `APROVADA` ou `DEFERIDA` a partir do fluxo atual; o deferimento ocorre na assinatura transacional da coordenação. Para registros legados em `AGUARDANDO_ASSINATURAS`, `DEFERIDA` só é permitido quando a assinatura da coordenação já existe.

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

### `PATCH /api/v1/designacoes/:id/encerrar`

**Acesso:** coordenação.
**Objetivo:** encerrar imediatamente uma designação atualmente vigente sem excluir seu registro histórico.

**Resposta `200`:** dados públicos da designação atualizados, incluindo `encerrada_em` e `ativa: false`. O período originalmente registrado é preservado para consulta histórica; designações encerradas deixam de autorizar novas operações do assistente nos relatórios.

**Erros:** `401`; `403`; `404 DESIGNACAO_NAO_ENCONTRADA` para ID inválido; `409 DESIGNACAO_INATIVA` se a designação não estiver vigente ou já tiver sido encerrada.

## `GET /api/v1/alunos-designados`

**Acesso:** assistente.
**Objetivo:** fornecer os alunos ativos atualmente designados ao assistente autenticado para criação de relatórios de acompanhamento.

**Resposta `200`:** lista de alunos autorizados com ID público, matrícula para identificação operacional, nome e categoria funcional. Inclui somente alunos e assistentes ativos em designações vigentes no dia atual, filtrados pelo ID do assistente autenticado; parâmetros de cliente não ampliam o escopo. A matrícula não concede acesso por si só.

**Erros:** `401`; `403`.

## Cenários mínimos

- Aluno abre solicitação com motivo válido: `201`, estado `ABERTA` e formulário inicial vinculado.
- Falha ao criar formulário inicial reverte também a solicitação.
- Payload com aluno, criador, categoria ou estado forjado não altera identidade nem estado.
- Aluno lista/consulta somente seus próprios registros; coordenação consulta o conjunto administrativo.
- Assistente e professor não consultam solicitações.
- Transição inválida ou feita pelo perfil errado não altera dados.
- A rota não cria estados de assinatura; o deferimento pela coordenação atualiza solicitação e formulário atomicamente e não depende de assinatura do assistente.
- Designação exige aluno/assistente ativos e recusa período invertido/sobreposto, incluindo sobreposição concorrente.
- Coordenação pode encerrar uma designação vigente; a consulta histórica continua exibindo o vínculo e o assistente perde acesso aos relatórios relacionados ao aluno.
- Assistente só recebe os alunos em designações ativas próprias.

## Compatibilidade com o frontend

O fluxo de chamados do frontend usa `/api/v1/solicitacoes`, que oferece somente a abertura de solicitações PAEE. A gestão de documentos usa os endpoints acima. Endpoints legados não documentados aqui permanecem sujeitos à compatibilidade existente.
