# Relatórios, estatísticas e feedback

Define criação/consulta de relatórios de acompanhamento, avaliações por aspecto, estatísticas mensais e envio/consulta de feedback. Complementa os contratos de [autenticação](autenticacao-e-usuarios.md), [solicitações/designações](solicitacoes-e-designacoes.md) e [erros/permissões](erros-e-permissoes.md).

## Relatórios

### `POST /api/v1/relatorios`

**Acesso:** assistente autenticado com designação ativa para o aluno.
**Objetivo:** registrar relatório de acompanhamento.

**Payload ilustrativo:**

```json
{
  "aluno_id": "alu_123",
  "data_relatorio": "2026-01-15",
  "data_inicio": "2026-01-01",
  "data_fim": "2026-01-15",
  "materia": "Matemática",
  "descricao": "Acompanhamento do período",
  "avaliacoes": [
    {
      "aspecto": "adaptacao_ambiente",
      "nota": 4,
      "comentario": ""
    }
  ]
}
```

O formato público de `aluno_id` é opaco; o serviço o resolve para o registro interno e verifica designação. Autor, categoria snapshot, designação e timestamps vêm do servidor. Campos adicionais (título, tipo, observação e campos específicos) e obrigatoriedade de avaliações para todos os aspectos da categoria: **[DECISÃO PENDENTE]**.

**Validações:** datas `YYYY-MM-DD`; `data_fim >= data_inicio`; relação entre data do relatório e período: **[DECISÃO PENDENTE]**; matéria conforme limite aprovado; notas inteiras de 1 a 5; avaliações compatíveis com a categoria snapshot do aluno. Aspectos obrigatórios e seus códigos precisam ser listados no contrato final.

**Resposta `201`:**

```json
{
  "id": "rel_123",
  "aluno_id": "alu_123",
  "data_relatorio": "2026-01-15",
  "data_inicio": "2026-01-01",
  "data_fim": "2026-01-15",
  "materia": "Matemática",
  "descricao": "Acompanhamento do período",
  "avaliacoes": [
    {
      "aspecto": "adaptacao_ambiente",
      "nota": 4,
      "comentario": ""
    }
  ],
  "criado_em": "2026-01-15T12:00:00-03:00"
}
```

**Erros:** `400` payload/data/nota/aspecto inválido; `401`; `403` sem designação ou perfil; `404` aluno não encontrado/oculto; `409` categoria sem aspectos configurados ou conflito de estado.

### `GET /api/v1/relatorios`

**Acesso:** assistente consulta somente relatórios dentro do escopo autorizado; coordenação e demais perfis conforme decisão: **[DECISÃO PENDENTE]**.
**Objetivo:** listar relatórios.

Filtros por aluno, matéria e período, paginação e inclusão de avaliações: **[DECISÃO PENDENTE]**. Não aceitar `assistente_id` como autorização. Sem registros, retornar lista vazia. Se lista puder crescer sem limite, definir paginação antes de produção.

**Erros:** `401`; `403`.

## Estatísticas

### `GET /api/v1/relatorios/estatisticas`

**Acesso:** coordenação, conforme o comportamento administrativo atual.
**Objetivo:** consultar estatísticas mensais agregadas.

Filtros propostos: `aluno_id`, `materia`, `data_inicio`, `data_fim`; confirmar quais serão suportados. A rota antiga possui consulta agregada por matéria e consulta individual por matrícula. Unificá-las nesta rota com `aluno_id` ou manter endpoint separado é **[DECISÃO PENDENTE]**.

**Resposta `200` ilustrativa:**

```json
{
  "materias": ["Matemática"],
  "estatisticas_mensais": [
    {
      "mes": "2026-01",
      "quantidade_relatorios": 2,
      "media": 4.25,
      "medias_aspectos": [
        {
          "codigo": "adaptacao_ambiente",
          "nome": "Adaptação ao ambiente",
          "media": 4.5
        }
      ]
    }
  ]
}
```

Comportamento observado: agrupar pela data do relatório; `quantidade_relatorios` conta relatórios distintos; a média geral usa cada nota como observação, e a média por aspecto usa as notas daquele aspecto. Confirmar fórmula/denominador antes de tratá-la como definitiva. Sem avaliações, não inventar média zero; representação (`null`, ausência ou omissão) é **[DECISÃO PENDENTE]**. Resultados devem respeitar todos os filtros e o escopo do perfil.

**Erros:** `400` filtro inválido; `401`; `403`; `404` aluno inexistente/oculto conforme política.

## Feedback

### `POST /api/v1/feedback`

**Acesso inicial proposto:** aluno, assistente ou professor autenticado, conforme o sistema atual. Envio anônimo não está previsto pelo schema atual e exige aprovação/mudança de modelo.

**Payload:**

```json
{
  "assunto": "Usabilidade do sistema",
  "avaliacao": 5,
  "comentario": "O fluxo ficou fácil de acompanhar."
}
```

Nome, e-mail e usuário são derivados da sessão; não aceitar esses campos no body. Limite de assunto/comentário: **[DECISÃO PENDENTE]**.

**Resposta `201`:**

```json
{
  "id": "fee_123",
  "assunto": "Usabilidade do sistema",
  "avaliacao": 5,
  "criado_em": "2026-01-15T12:00:00-03:00"
}
```

**Erros:** `400` conteúdo inválido; `401`; `403` perfil não autorizado.

### `GET /api/v1/feedback`

**Acesso:** coordenação.
**Objetivo:** consultar feedbacks recebidos.

**Resposta `200`:** lista ordenada por data, contendo somente os campos aprovados. Se e-mail/nome forem necessários para gestão, registrar isso na decisão de privacidade; paginação/limite: **[DECISÃO PENDENTE]**. Para ausência de registros, lista vazia.

**Erros:** `401`; `403`.

## Cenários mínimos

- Assistente sem designação não cria relatório para o aluno.
- Nota fora de 1–5, avaliação duplicada/faltante ou aspecto incompatível é rejeitado.
- Falha ao inserir avaliação não deixa relatório parcial.
- Assistente não lista dados fora do escopo permitido.
- Estatísticas filtram corretamente, contam relatórios distintos e usam fórmula aprovada.
- Sem dados/avaliações não significa média zero.
- Feedback usa identidade da sessão; tentativa de informar nome/e-mail/usuário arbitrário é rejeitada.
- Apenas coordenação consulta feedback; comentários são tratados como texto não confiável.
