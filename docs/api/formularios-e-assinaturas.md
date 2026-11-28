# Formulários, assinaturas e anexos

Define o fluxo de formulário da solicitação PAEE, sob responsabilidade exclusiva da coordenação, e o upload/download privado de PDF. As seções podem ser consultadas e preenchidas pela coordenação, mas não são exigidas para assinar. O assistente não participa desse fluxo; as assinaturas de relatórios são independentes. Complementa os contratos de [solicitações e designações](solicitacoes-e-designacoes.md), [autenticação](autenticacao-e-usuarios.md) e [erros/permissões](erros-e-permissoes.md).

## Identificador e estados

O `:id` da rota é um identificador público opaco, nunca uma chave interna do banco. O fluxo atual é `RASCUNHO` → `EM_PREENCHIMENTO` → `APROVADO`; `AGUARDANDO_ASSINATURAS` é mantido somente para registros legados. A transição administrativa da solicitação para `EM_PREENCHIMENTO` também atualiza o formulário. A coordenação preenche o formulário e registra a assinatura final; nessa transação, o servidor aprova o formulário e move a solicitação para `DEFERIDA`.

As seções são opcionais e não precisam ser preenchidas para a assinatura da coordenação. Depois da assinatura, a edição das seções fica bloqueada. O PDF é opcional. Para registros legados em `AGUARDANDO_ASSINATURAS`, a coordenação pode concluir o deferimento se sua assinatura já estiver registrada.

## `GET /api/v1/formularios`

**Acesso:** somente coordenação.

**Resposta `200`:** lista de formulários autorizados, ordenada do mais recente para o mais antigo. Sem paginação nesta versão; sem registros retorna lista vazia.

Cada item contém `id`, `solicitacao_id`, `status`, `criado_em` e `atualizado_em`. A resposta não inclui dados pessoais do aluno nem informações internas do banco.

**Erros:** `401`; `403` para outros perfis.

## `GET /api/v1/formularios/:id`

**Acesso:** somente coordenação. Aluno, assistente e professor não consultam formulários.

**Resposta `200`:**

```json
{
  "id": "frm_123",
  "solicitacao_id": "sol_456",
  "status": "EM_PREENCHIMENTO",
  "secoes": [
    {
      "nome": "adaptacao_ambiente",
      "conteudo": { "nota": 4, "comentario": "Descrição livre do aspecto avaliado." },
      "atualizado_em": "2026-02-10T12:00:00-03:00"
    }
  ],
  "assinaturas": [],
  "anexo": null
}
```

IDs relacionados são opacos. O exemplo de seção usa `adaptacao_ambiente`; o aspecto deve ser permitido para a categoria do aluno. O DTO não inclui caminho de Storage, credenciais ou URL pública.

**Erros:** `401`; `403` perfil sem acesso à operação; `404` formulário inexistente.

## `GET /api/v1/formularios/:id/secoes`

**Acesso:** igual à consulta do formulário.
**Resposta `200`:** lista de `{ "nome": "...", "conteudo": {} }` para as seções salvas.

## `PUT /api/v1/formularios/:id/secoes/:secao`

**Acesso:** somente coordenação, enquanto o formulário não estiver assinado.
**Objetivo:** criar ou substituir o conteúdo de uma seção.

**Payload:**

```json
{
  "conteudo": {
    "nota": 4,
    "comentario": "Descrição livre do aspecto avaliado."
  }
}
```

O nome da seção identifica um aspecto permitido para a categoria de deficiência vinculada ao aluno:

| Categoria | Seções permitidas |
|---|---|
| `CEGO`, `SURDO` | `adaptacao_ambiente`, `ferramentas_auxilio` |
| `AUTISMO` | `socializacao`, `integracao_ambiente` |
| `INTELECTUAL` | `compreensao_conteudo`, `comportamento_sala` |

Cada seção exige exatamente `nota` (inteiro de 1 a 5) e `comentario` (texto livre de até 2.000 caracteres; pode ser vazio). A API rejeita campos adicionais e aspectos não permitidos para a categoria do aluno. Identidade do editor, estado e timestamps são derivados pelo servidor.

**Resposta `200`:** seção salva com nome, conteúdo normalizado e data de atualização.

**Erros:** `400` seção/conteúdo inválido; `401`; `403`; `404`; `409` formulário assinado/aprovado ou alteração concorrente.

## `POST /api/v1/formularios/:id/assinaturas`

**Acesso:** somente coordenação.
**Objetivo:** registrar a decisão final da solicitação PAEE. O corpo é vazio; usuário, papel e horário são derivados da sessão/servidor.

**Resposta `201`:**

```json
{
  "id": "asi_123",
  "papel": "COORDENADOR",
  "assinado_em": "2026-02-11T09:30:00-03:00"
}
```

A coordenação pode assinar sem seções preenchidas, desde que a solicitação esteja em `EM_PREENCHIMENTO`. Em uma única transação, a assinatura move o formulário para `APROVADO` e a solicitação para `DEFERIDA`. A assinatura comprova a ação de uma sessão autenticada; não é assinatura digital criptográfica nem atestado de validade jurídica.

**Erros:** `401`; `403` perfil diferente de coordenação; `404`; `409` duplicidade ou estado incompatível.

## `POST /api/v1/formularios/:id/anexos`

**Acesso:** somente coordenação.
**Objetivo:** enviar ou substituir o único PDF associado ao formulário. É opcional e não é pré-requisito para assinar.

**Formato:** `multipart/form-data`, parte de arquivo chamada `arquivo`.
**Limite:** 10 MiB (10 × 1024 × 1024 bytes), tamanho mínimo de 1 byte.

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

Validar MIME e assinatura `%PDF-` dos bytes; a extensão ou o MIME declarado pelo cliente não bastam. O bucket Supabase é privado. Persistir somente chave opaca e metadados; não usar o nome original como caminho. Na substituição, remover o objeto anterior somente depois de persistir o novo; em falha de persistência, remover o objeto recém-enviado. A coordenação pode enviar ou substituir o arquivo antes do deferimento.

Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` somente no ambiente do backend; as duas variáveis devem ser definidas juntas. `SUPABASE_STORAGE_BUCKET` é opcional e assume `paee-documentos`. Crie o bucket como privado no projeto Supabase de desenvolvimento e limite-o a 10 MiB e `application/pdf`. Não exponha a chave de serviço ao frontend nem crie URLs públicas/assinadas para esses arquivos. Sem a configuração do Storage, upload e download retornam `503`.

**Erros:** `400` arquivo inválido; `401`; `403`; `404`; `409` formulário aprovado ou perfil não é o último a assinar; `413` arquivo acima de 10 MiB; `503` Storage não configurado ou indisponível.

## `GET /api/v1/formularios/:id/anexos/:anexoId`

**Acesso:** coordenação.
**Objetivo:** baixar o PDF sem expor o caminho do Storage.

**Sucesso:** conteúdo binário `application/pdf`, transmitido pelo backend com `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`. Não emitir URL assinada nem tornar o bucket público.

**Erros:** `401`; `403`; `404` formulário/anexo inexistente ou fora do escopo; `503` Storage não configurado ou indisponível.

## Cenários mínimos

- Consulta/listagem, edição, assinatura e anexos são restritos à coordenação.
- Seção inválida ou enviada por perfil não autorizado não é persistida.
- A assinatura da coordenação funciona sem seções e atualiza formulário e solicitação atomicamente para `APROVADO` e `DEFERIDA`, sem exigir designação de assistente.
- Tentativas do assistente de consultar, editar, assinar ou anexar ao formulário PAEE resultam em `403`.
- Edição de seções após a assinatura da coordenação resulta em `409`; o envio de PDF é opcional.
- Upload valida conteúdo PDF real, limite de 10 MiB e mantém somente um anexo privado.
- Download revalida autorização e não revela chave/caminho/URL pública.
