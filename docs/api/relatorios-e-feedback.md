# Relatórios, estatísticas e feedback

Define criação/consulta de relatórios de acompanhamento, avaliações por aspecto, estatísticas mensais e envio/consulta de feedback. Consolida sob `/api/v1` os fluxos funcionais existentes e complementa os contratos de [autenticação](autenticacao-e-usuarios.md), [solicitações/designações](solicitacoes-e-designacoes.md) e [erros/permissões](erros-e-permissoes.md).

## Relatórios

### `POST /api/v1/relatorios`

**Acesso:** assistente autenticado com designação ativa para o aluno.
**Objetivo:** registrar relatório de acompanhamento.

**Payload:**

```json
{
  "aluno_id": "alu_123",
  "data_relatorio": "2026-01-15",
  "data_inicio": "2026-01-01",
  "data_fim": "2026-01-15",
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

`aluno_id` é ID público opaco, resolvido pelo servidor; matrícula não é chave de API. Autor, categoria snapshot, designação e timestamps vêm do servidor. Campos obrigatórios: `aluno_id`, `data_relatorio`, `materia`, `titulo`, `tipo`, `data_inicio`, `data_fim`, `descricao` não vazia e `avaliacoes`; `observacao` pode ser omitida ou vazia e é normalizada sem espaços externos. `situacao` é opcional e assume `Em andamento`. Não aceitar `responsavel` no corpo; ele é derivado do usuário autenticado.

`materia` aceita até 120 caracteres; `titulo`, até 200; `tipo`, até 80 e somente `Atendimentos`, `Chamados`, `Acompanhamento` ou `Geral`; `situacao` aceita `Aberto`, `Em andamento` ou `Concluído`, e o valor legado `Todas` é normalizado para `Em andamento`; comentários por aspecto, até 2000 caracteres. Datas usam `YYYY-MM-DD`; `data_fim` não pode anteceder `data_inicio`. Não é exigido que `data_relatorio` esteja dentro do período. O aluno precisa ter categoria funcional válida:

| Categoria | Aspectos obrigatórios |
|---|---|
| `CEGO` | `adaptacao_ambiente`, `ferramentas_auxilio` |
| `SURDO` | `adaptacao_ambiente`, `ferramentas_auxilio` |
| `AUTISMO` | `socializacao`, `integracao_ambiente` |
| `INTELECTUAL` | `compreensao_conteudo`, `comportamento_sala` |

`avaliacoes` é um objeto indexado pelo código do aspecto e deve conter exatamente os dois aspectos da categoria do aluno. Cada nota é inteiro de 1 a 5; comentário é opcional e, se omitido, vira string vazia. A categoria é snapshot do servidor e não pode ser escolhida pelo cliente.

**Resposta `201`:** relatório criado com os campos normalizados, dois aspectos avaliados, categoria snapshot, identificador público e data de criação.

**Erros:** `400` payload/data/nota/aspecto inválido; `401`; `403` perfil sem permissão; `404` aluno inexistente ou sem designação ativa para o assistente; `409` categoria sem aspectos configurados ou conflito de estado.

### `GET /api/v1/relatorios`

**Acesso:** assistente autenticado; retorna somente relatórios criados por esse assistente.
**Objetivo:** listar relatórios para consulta/exportação.

**Parâmetros:** `limit` opcional (padrão `50`, máximo `100`) e `cursor` opaco opcional para solicitar a página seguinte. A ordenação é estável por data do relatório e ID público, ambos decrescentes.

**Resposta `200`:** `{ "items": [...], "next_cursor": "..." }`. `next_cursor` é `null` quando não há outra página; `items` fica vazio quando não existem relatórios autorizados. A exportação CSV percorre as páginas até o fim.

**Erros:** `400` limite/cursor inválido; `401`; `403`.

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
- Assistente não lista relatórios de outro assistente; coordenação não usa a rota de listagem de relatórios.
- Estatísticas filtram por matéria, contam relatórios distintos e usam a fórmula definida.
- Meses sem notas não aparecem como média zero.
- Apenas coordenação consulta estatísticas/feedback; somente aluno, assistente e professor enviam feedback.
- Feedback usa identidade da sessão; comentário é tratado como texto não confiável.
