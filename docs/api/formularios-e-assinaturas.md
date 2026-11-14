# Formulários, assinaturas e anexos

Define o acesso ao formulário associado à solicitação, a edição de suas seções, o fluxo de assinaturas e o upload/download privado de PDF. Complementa os contratos de [solicitações e designações](solicitacoes-e-designacoes.md), [autenticação](autenticacao-e-usuarios.md) e [erros/permissões](erros-e-permissoes.md).

## Identificador e estados

O `:id` da rota é um identificador público opaco, nunca uma dependência do tipo de chave do banco. Estados previstos pelo schema de referência: `RASCUNHO`, `EM_PREENCHIMENTO`, `AGUARDANDO_ASSINATURAS`, `APROVADO`.

O fluxo legado contém estados adicionais. A máquina final e seus estados intermediários: **[DECISÃO PENDENTE]**. Contrato, modelo e constraint SQL devem usar a mesma máquina. Não persistir estado fora da lista aprovada.

## `GET /api/v1/formularios/:id`

**Acesso:** coordenação e assistente com vínculo/designação autorizados; leitura por aluno/professor: **[DECISÃO PENDENTE]**.
**Objetivo:** consultar o formulário e as seções acessíveis.

**Resposta `200`:**

```json
{
  "id": "frm_123",
  "solicitacao_id": "sol_456",
  "status": "EM_PREENCHIMENTO",
  "secoes": [
    {
      "nome": "apoios",
      "conteudo": {
        "estrategias": "Estratégias de exemplo"
      },
      "atualizado_em": "2026-02-10T12:00:00-03:00"
    }
  ],
  "assinaturas": [],
  "anexo": null
}
```

Campos e seções dependem do modelo aprovado. Resposta nunca inclui caminho interno do Storage, credenciais ou URL pública permanente.

**Erros:** `401`; `403`/`404` conforme política de ocultação; `404` formulário inexistente.

## `PATCH /api/v1/formularios/:id/secoes/:secao`

**Acesso:** assistente com designação ativa e autorização de edição; se houver autor definido, somente ele edita.
**Objetivo:** salvar o conteúdo permitido da seção.

**Payload ilustrativo:**

```json
{
  "conteudo": {
    "estrategias": "Descrição das estratégias aplicadas"
  }
}
```

Campos por seção, limites e schemas: **[DECISÃO PENDENTE]**. Identidade do editor, estado, autor e timestamps são derivados pelo servidor.

**Resposta `200`:** seção salva com `nome`, conteúdo normalizado e `atualizado_em`.

**Erros:** `400` seção/conteúdo inválido; `401`; `403`; `404`; `409` formulário bloqueado, já assinado/aprovado ou alterado concorrentemente.

## `POST /api/v1/formularios/:id/assinaturas`

**Acesso:** ator cujo papel deve assinar segundo a etapa atual.
**Objetivo:** registrar a confirmação de assinatura do usuário autenticado.

**Payload:** `{}` ou corpo vazio; usuário, papel e horário são derivados da sessão/servidor, nunca do cliente.

**Resposta `201`:**

```json
{
  "id": "asi_123",
  "papel": "COORDENADOR",
  "assinado_em": "2026-02-11T09:30:00-03:00"
}
```

Ordem observada no backend legado: coordenação antes do assistente autor; há documentação conflitante, portanto **[DECISÃO PENDENTE: confirmar ordem]**. O formulário deve estar completo antes da primeira assinatura. Depois de uma assinatura não se edita seção nem se substitui anexo, salvo fluxo de reabertura aprovado.

Esses registros indicam ação de uma sessão autenticada; não são, por si sós, assinatura digital criptográfica nem atestado de validade jurídica.

**Efeito:** a assinatura inicial da coordenação e a transição da solicitação de `EM_PREENCHIMENTO` para `AGUARDANDO_ASSINATURAS` ocorrem atomicamente. A rota genérica de status da solicitação não executa essa transição.

**Erros:** `401`; `403`; `404`; `409` ordem incorreta, duplicidade, estado incompatível ou pré-condições incompletas.

## `POST /api/v1/formularios/:id/aprovacao`

**Acesso:** coordenação autorizada.
**Objetivo:** finalizar formulário e solicitação após validar as assinaturas exigidas.

**Payload:** vazio, salvo confirmação adicional aprovada.

**Resposta `200`:**

```json
{
  "formulario_id": "frm_123",
  "status": "APROVADO",
  "solicitacao_id": "sol_456",
  "solicitacao_status": "APROVADA",
  "aprovado_em": "2026-02-12T10:00:00-03:00"
}
```

Aprovação, assinatura da coordenação e assinatura do assistente autor precisam obedecer à ordem aprovada. A alteração dos dois recursos ocorre numa transação. A idempotência de repetição: **[DECISÃO PENDENTE]**.

**Erros:** `401`; `403`; `404`; `409` assinatura ausente, ator incorreto ou transição inválida.

## `POST /api/v1/formularios/:id/anexos`

**Acesso:** perfil autorizado pelo fluxo de formulário.
**Objetivo:** enviar PDF privado associado ao formulário.

**Formato:** `multipart/form-data`, campo de arquivo **[DECISÃO PENDENTE: nome da parte]**.
**Tipo/limite propostos:** PDF, máximo 10 MiB, a confirmar antes da implementação.

**Resposta `201`:**

```json
{
  "id": "ane_123",
  "nome": "documento.pdf",
  "content_type": "application/pdf",
  "tamanho_bytes": 2048,
  "enviado_em": "2026-02-10T12:00:00-03:00"
}
```

Validar assinatura real do conteúdo, não só extensão/MIME declarado. Storage é privado; nome original não deve formar caminho. Política de múltiplos anexos/substituição e retenção: **[DECISÃO PENDENTE]**.

**Erros:** `400` tipo/arquivo inválido; `401`; `403`; `404`; `409` substituição bloqueada após assinatura; `413` arquivo acima do limite (confirmar status conforme convenção da API).

## `GET /api/v1/formularios/:id/anexos/:anexoId`

**Acesso:** usuário autorizado a ler o formulário.
**Objetivo:** baixar o arquivo sem expor o caminho do Storage.

**Sucesso:** conteúdo PDF como resposta binária privada ou URL assinada curta, conforme decisão: **[DECISÃO PENDENTE]**. Não persistir/logar URL assinada nem tornar bucket público.

**Erros:** `401`; `403`/`404`; `404` anexo inexistente.

## Cenários mínimos

- Acesso/edição respeita designação, autoria e perfil.
- Campos de seção inválidos ou extras não são persistidos.
- Seção obrigatória incompleta não permite iniciar assinatura.
- Ordem, duplicidade e perfil de cada assinatura são validados no servidor.
- Assinatura/aprovação atualizam formulário e solicitação sem estado parcial.
- Edição e substituição após assinatura resultam em conflito.
- Upload rejeita tamanho/formato inválido no servidor.
- Falha ao persistir metadata tenta compensar objeto novo sem apagar arquivo ainda referenciado.
- Download revalida autorização e não revela path nem acesso público permanente.
