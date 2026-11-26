# Relatórios, estatísticas e feedback

Define criação/consulta de relatórios de acompanhamento, avaliações por aspecto, estatísticas mensais e envio/consulta de feedback. Consolida sob `/api/v1` os fluxos funcionais existentes e complementa os contratos de [autenticação](autenticacao-e-usuarios.md), [solicitações/designações](solicitacoes-e-designacoes.md) e [erros/permissões](erros-e-permissoes.md).

## Relatórios

### `POST /api/v1/relatorios`

**Acesso:** assistente autenticado com designação ativa para o aluno.
**Objetivo:** salvar um relatório de acompanhamento como rascunho.

**Payload:**

```json
{
  "aluno_id": "alu_123",
  "data_relatorio": "2026-01-15",
  "materia": "Matemática",
  "titulo": "Relatório mensal",
  "tipo": "Acompanhamento",
  "descricao": "Acompanhamento do período",
  "observacao": "",
  "situacao": "Em andamento",
  "avaliacoes": {
    "adaptacao_ambiente": {
      "nota": 4,
      "comentario": ""
    },
    "ferramentas_auxilio": {
      "nota": 5,
      "comentario": "Usa recurso de ampliação."
    }
  }
}
```

`aluno_id` é ID público opaco, resolvido pelo servidor; matrícula não é chave de API. Autor, categoria snapshot, designação e timestamps vêm do servidor. Campos obrigatórios: `aluno_id`, `data_relatorio`, `materia`, `titulo`, `tipo`, `descricao` não vazia e `avaliacoes`; `observacao` pode ser omitida ou vazia e é normalizada sem espaços externos. `situacao` é opcional e assume `Em andamento`. Não aceitar `responsavel` no corpo; ele é derivado do usuário autenticado.

`materia` aceita até 120 caracteres; `titulo`, até 200; novos relatórios devem usar o tipo `Acompanhamento`; `situacao` aceita `Aberto`, `Em andamento` ou `Concluído`, e o valor legado `Todas` é normalizado para `Em andamento`; comentários por aspecto, até 2000 caracteres. `data_relatorio` usa `YYYY-MM-DD` e é a única data informada para o relatório. Por compatibilidade com o banco existente, as colunas legadas de início/fim recebem essa mesma data e não fazem parte do contrato da API. O aluno precisa ter categoria funcional válida:

| Categoria | Aspectos obrigatórios |
|---|---|
| `CEGO` | `adaptacao_ambiente`, `ferramentas_auxilio` |
| `SURDO` | `adaptacao_ambiente`, `ferramentas_auxilio` |
| `AUTISMO` | `socializacao`, `integracao_ambiente` |
| `INTELECTUAL` | `compreensao_conteudo`, `comportamento_sala` |

`avaliacoes` é um objeto indexado pelo código do aspecto e deve conter exatamente os dois aspectos da categoria do aluno. Cada nota é inteiro de 1 a 5; comentário é opcional e, se omitido, vira string vazia. A categoria é snapshot do servidor e não pode ser escolhida pelo cliente.

**Resposta `201`:** relatório salvo com os campos normalizados, dois aspectos avaliados, categoria snapshot, identificador público, `status_envio: "RASCUNHO"` e `enviado_em: null`.

**Erros:** `400` payload/data/nota/aspecto inválido; `401`; `403` perfil sem permissão; `404` aluno inexistente ou sem designação ativa para o assistente; `409` categoria sem aspectos configurados ou conflito de estado.

### `GET /api/v1/relatorios`

**Acesso:** assistente autenticado consulta relatórios de sua autoria somente enquanto tiver designação ativa para o aluno relacionado; coordenação consulta relatórios aguardando revisão.
**Objetivo:** listar rascunhos, relatórios em revisão/assinatura e relatórios finalizados dentro do escopo atual do assistente, ou receber a fila da coordenação.

**Parâmetros:** `limit` opcional (padrão `50`, máximo `100`) e `cursor` opaco opcional para solicitar a página seguinte. A ordenação é estável por data do relatório e ID público, ambos decrescentes.

**Resposta `200`:** `{ "items": [...], "next_cursor": "..." }`. `next_cursor` é `null` quando não há outra página; `items` fica vazio quando não existem relatórios autorizados. A exportação CSV percorre as páginas até o fim.

**Erros:** `400` limite/cursor inválido; `401`; `403`.

### `PUT /api/v1/relatorios/:id`

**Acesso:** assistente autor com designação ativa para o aluno.
**Objetivo:** atualizar um rascunho próprio, inclusive após devolução da coordenação. O aluno associado é imutável; todas as demais informações e avaliações são substituídas na mesma transação.

**Resposta `200`:** relatório atualizado e ainda em `RASCUNHO`.
**Erros:** `400` payload ou aluno vinculado inválido; `401`; `403`; `404 RELATORIO_NAO_ENCONTRADO` quando o assistente não tem designação ativa; `409 RELATORIO_ENVIADO` quando o relatório não está em rascunho.

### `POST /api/v1/relatorios/:id/enviar`

**Acesso:** assistente autor com designação ativa, somente para um rascunho.
**Objetivo:** encaminhar o relatório à coordenação para revisão. Um relatório devolvido volta a ser rascunho editável e pode ser enviado novamente.

**Resposta `200`:** relatório com `status_envio: "ENVIADO_COORDENACAO"` e `enviado_em` preenchido.
**Erros:** `401`; `403`; `404 RELATORIO_NAO_ENCONTRADO`; `409 RELATORIO_ENVIADO` se já encaminhado.

### `POST /api/v1/relatorios/:id/revisao`

**Acesso:** coordenação autenticada, somente para relatório com `status_envio: "ENVIADO_COORDENACAO"`.
**Objetivo:** registrar a decisão de revisão.

**Payload para aceitar e assinar:**

```json
{ "decisao": "ASSINAR" }
```

**Payload para devolver para correção:**

```json
{
  "decisao": "REJEITAR",
  "parecer": "Detalhe melhor as estratégias de apoio utilizadas."
}
```

`parecer` é obrigatório ao rejeitar e aceita até 2.000 caracteres. A decisão e o parecer são registrados na auditoria. Ao aceitar, o relatório passa para `AGUARDANDO_ASSINATURA_ASSISTENTE`. Ao rejeitar, volta a `RASCUNHO`, preserva o parecer para o assistente e pode ser editado e reenviado; o próximo envio limpa o parecer atual, mantendo a auditoria anterior.

**Resposta `200`:** relatório atualizado com `coordenador_id`, `coordenador_revisou_em`, `parecer_coordenacao` e o novo `status_envio`.
**Erros:** `400` decisão ou parecer inválido; `401`; `403` perfil não autorizado; `404`; `409 RELATORIO_FORA_DE_REVISAO` se o relatório já não aguarda revisão.

Para a decisão `ASSINAR`, a coordenação precisa primeiro anexar o PDF assinado na etapa atual. A decisão de devolver para correção não exige PDF.

### `POST /api/v1/relatorios/:id/finalizar`

**Acesso:** somente o assistente autor, com designação ativa para o aluno, quando o relatório está em `AGUARDANDO_ASSINATURA_ASSISTENTE`.
**Objetivo:** registrar a assinatura final do assistente e concluir o ciclo.

**Payload:** vazio.

**Resposta `200`:** relatório com `status_envio: "FINALIZADO"` e `assistente_assinou_em` preenchido.
**Erros:** `401`; `403`; `404 RELATORIO_NAO_ENCONTRADO` se não houver designação ativa ou o relatório estiver fora do escopo; `409 RELATORIO_FORA_DE_ASSINATURA` se a coordenação ainda não o aceitou.

A assinatura final exige que o assistente autor anexe um PDF na etapa `AGUARDANDO_ASSINATURA_ASSISTENTE`; esse arquivo substitui o PDF da coordenação e permanece no histórico.

### `POST /api/v1/relatorios/:id/anexo`

**Acesso:** coordenação no estado `ENVIADO_COORDENACAO` ou assistente autor com designação ativa no estado `AGUARDANDO_ASSINATURA_ASSISTENTE`.
**Objetivo:** enviar ou substituir o PDF assinado da etapa. Envie `multipart/form-data` com o campo `arquivo`; somente PDF de até 10 MiB é aceito.

**Resposta `201`:** metadados públicos do PDF anexado. O caminho privado do Storage nunca é retornado.
**Erros:** `400` arquivo ausente/inválido; `401`; `403`; `404 RELATORIO_NAO_ENCONTRADO`; `409 RELATORIO_FORA_DE_ASSINATURA` se o relatório não aguarda o perfil remetente.

### `GET /api/v1/relatorios/:id/anexo` e `GET /api/v1/relatorios/:id/anexo/arquivo`

**Acesso:** coordenação ou assistente autor com designação ativa.
**Objetivo:** consultar metadados do arquivo atual (`anexo: null` quando ainda não existe) ou baixar o PDF privado. O endpoint de download envia `Cache-Control: private, no-store`.

### `GET /api/v1/relatorios/historico/:alunoId`

**Acesso:** coordenação.
**Objetivo:** listar relatórios finalizados do aluno que têm PDF final, para consulta e download na tela de histórico.

**Resposta `200`:** lista de relatórios com metadados do PDF final; não inclui caminhos internos do Storage.

Relatórios que já existiam antes da migration `006` são tratados como enviados. A migration `007` acrescenta os estados e metadados para revisão e assinatura final. A API e o formulário só permitem criar novos relatórios do tipo `Acompanhamento`. Quando a designação de um assistente para o aluno é encerrada, os relatórios daquele aluno deixam de aparecer para ele e não podem ser editados, enviados ou finalizados.

## Estatísticas

### `GET /api/v1/relatorios/estatisticas`

**Acesso:** coordenação.
**Objetivo:** consultar estatísticas mensais agregadas de todos os relatórios.

Único filtro: `materia`, com comparação sem distinção entre maiúsculas/minúsculas. Sem filtro, inclui todos os relatórios. `materias` lista as matérias existentes; `estatisticas_mensais` contém os resultados do filtro e meses em ordem crescente.

**Resposta `200`:**

```json
{
  "materias": ["Matemática"],
  "estatisticas_mensais": [
    {
      "mes": "2026-01",
      "quantidade_relatorios": 2,
      "media": 4.25,
      "medias_aspectos": {
        "adaptacao_ambiente": 4.5,
        "ferramentas_auxilio": 4.0
      }
    }
  ]
}
```

O mês é agrupado pela `data_relatorio`. `quantidade_relatorios` conta todos os relatórios distintos do mês, inclusive os sem avaliações válidas, desde que haja ao menos uma nota válida no mês. `media` e `medias_aspectos` consideram somente notas válidas de aspectos compatíveis com a categoria snapshot do relatório; cada nota tem o mesmo peso. Médias são arredondadas a duas casas. Mês sem nota válida não aparece; não retornar média zero inventada.

### `GET /api/v1/alunos/:alunoId/estatisticas`

**Acesso:** coordenação.
**Objetivo:** consultar histórico estatístico individual. `alunoId` é ID público opaco; matrícula não é usada como chave da rota.

Aceita o mesmo filtro opcional `materia`. A resposta contém resumo público do aluno, lista de matérias encontradas, aspectos da categoria snapshot e `estatisticas_mensais` calculadas pela mesma fórmula da consulta geral.

```json
{
  "aluno": {
    "id": "alu_123",
    "matricula": "PAEE-017",
    "nome": "Nome do aluno",
    "categoria_funcional": "AUTISMO"
  },
  "materias": ["Matemática"],
  "aspectos": [
    {
      "codigo": "integracao_ambiente",
      "nome": "Integração ao ambiente"
    }
  ],
  "estatisticas_mensais": [
    {
      "mes": "2026-01",
      "quantidade_relatorios": 1,
      "media": 4.5,
      "medias_aspectos": {
        "integracao_ambiente": 4.5
      }
    }
  ]
}
```

`materias` lista as matérias encontradas no histórico do aluno, independentemente do filtro aplicado às médias. `aspectos` lista os códigos e nomes snapshot presentes nas avaliações do histórico, sem duplicar códigos. Aluno sem relatórios retorna listas vazias e não expõe IDs internos.

**Erros:** `400` filtro inválido; `401`; `403`; `404` aluno inexistente/oculto.

## Feedback

### `POST /api/v1/feedback`

**Acesso:** somente aluno autenticado. Assistente, professor e coordenação não podem enviar feedback.

**Payload:**

```json
{
  "assunto": "Usabilidade do sistema",
  "avaliacao": 5,
  "comentario": "O fluxo ficou fácil de acompanhar."
}
```

`assunto` aceita `Atendimento`, `Usabilidade do sistema`, `Sugestão` ou `Outro` (máximo de 120 caracteres); `avaliacao` é inteiro de 1 a 5; `comentario` é obrigatório, aparado e armazenado como texto, sem limite funcional próprio além do limite global do corpo HTTP. Usuário, nome e e-mail são derivados da sessão e gravados como snapshot; não aceitar identidade enviada no corpo. Feedback não é anônimo.

**Resposta `201`:** DTO com ID opaco, assunto, avaliação e data de criação.
**Erros:** `400` conteúdo inválido; `401`; `403` perfil não autorizado.

```json
{
  "id": "fee_123",
  "assunto": "Usabilidade do sistema",
  "avaliacao": 5,
  "criado_em": "2026-01-15T12:00:00.000Z"
}
```

### `GET /api/v1/feedback`

**Acesso:** coordenação. Na interface, alunos acessam o formulário de envio; a coordenação acessa somente a listagem de feedbacks.
**Objetivo:** consultar feedbacks recebidos.

**Parâmetros:** `limit` opcional (padrão `50`, máximo `100`) e `cursor` opaco opcional. A ordenação estável é por data de criação e ID público, ambos decrescentes.

**Resposta `200`:** `{ "items": [...], "next_cursor": "..." }`. `next_cursor` é `null` quando não há outra página; `items` fica vazio quando não existem feedbacks.
**Erros:** `400` limite/cursor inválido; `401`; `403`.

```json
{
  "items": [
    {
      "id": "fee_123",
      "nome_snapshot": "Nome do usuário",
      "email_snapshot": "usuario@example.edu.br",
      "assunto": "Usabilidade do sistema",
      "avaliacao": 5,
      "comentario": "O fluxo ficou fácil de acompanhar.",
      "criado_em": "2026-01-15T12:00:00.000Z"
    }
  ],
  "next_cursor": null
}
```

Os IDs são públicos opacos; a resposta não contém o ID interno do usuário nem o ID interno do feedback.

## Cenários mínimos

- Assistente sem designação não cria relatório para o aluno.
- Categoria e aspectos são derivados do cadastro; payload com conjunto diferente dos dois aspectos esperados retorna `400`.
- Nota não inteira ou fora de 1–5, comentário acima de 2000 caracteres e matéria acima de 120 retornam `400`.
- Falha ao inserir avaliação não deixa relatório parcial.
- Assistente não lista relatórios sem designação ativa; coordenação lista somente relatórios enviados e pendentes de revisão.
- Relatório recém-criado é rascunho; seu autor pode editá-lo até o envio.
- Rejeição da coordenação devolve o relatório como rascunho editável e conserva o parecer até o reenvio.
- Aceitação da coordenação exige a assinatura final do assistente autor antes de concluir.
- Assistente sem designação ativa deixa de consultar e alterar os relatórios daquele aluno.
- Relatórios novos de qualquer autor seguem o tipo `Acompanhamento`.
- Estatísticas filtram por matéria, contam relatórios distintos e usam a fórmula definida.
- Meses sem notas não aparecem como média zero.
- Apenas coordenação consulta estatísticas/feedback; somente aluno, assistente e professor enviam feedback.
- Feedback usa identidade da sessão; comentário é tratado como texto não confiável.
