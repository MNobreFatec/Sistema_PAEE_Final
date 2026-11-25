# Formulários, assinaturas e anexos

Define o acesso ao formulário associado à solicitação, a edição de suas seções, o fluxo de assinaturas e o upload/download privado de PDF. Consolida sob `/api/v1` o fluxo funcional legado e complementa os contratos de [solicitações e designações](solicitacoes-e-designacoes.md), [autenticação](autenticacao-e-usuarios.md) e [erros/permissões](erros-e-permissoes.md).

## Identificador e estados

O `:id` da rota é um identificador público opaco, nunca uma chave interna do banco. A máquina de estados é `RASCUNHO` → `EM_PREENCHIMENTO` → `AGUARDANDO_ASSINATURAS` → `APROVADO`; contrato e schema do banco usam exatamente esses valores. A primeira seção salva move o formulário para `EM_PREENCHIMENTO`. A assinatura da coordenação move formulário e solicitação para `AGUARDANDO_ASSINATURAS`. A assinatura do assistente autor mantém esse estado até a aprovação final, que move o formulário para `APROVADO` e a solicitação para `APROVADA`.

Depois da primeira assinatura, a edição das seções fica bloqueada. O PDF é opcional; enquanto as assinaturas estão em andamento, somente o perfil que registrou a assinatura mais recente pode substituir o arquivo. A coordenação pode devolver a solicitação de `AGUARDANDO_ASSINATURAS` para `EM_PREENCHIMENTO`; essa transição invalida e audita as assinaturas existentes na mesma transação que atualiza solicitação e formulário. Após a correção, a coordenação e o assistente autor devem assinar novamente, nessa ordem. A devolução não preserva as assinaturas anteriores como aprovações do conteúdo revisado.

## `GET /api/v1/formularios`

**Acesso:** coordenação consulta todos; assistente consulta apenas formulários de alunos com designação ativa própria e, se já houver autor, somente os formulários de sua autoria.

**Resposta `200`:** lista de formulários autorizados, ordenada do mais recente para o mais antigo. Sem paginação nesta versão; sem registros retorna lista vazia.

Cada item contém `id`, `solicitacao_id`, `status`, `criado_em` e `atualizado_em`. A resposta não inclui dados pessoais do aluno nem informações internas do banco.

**Erros:** `401`; `403`.

## `GET /api/v1/formularios/:id`

**Acesso:** coordenação e assistente com designação ativa; o assistente deve ser o autor quando já houver autor definido. Aluno e professor não consultam formulários.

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

**Erros:** `401`; `403` perfil sem acesso à operação; `404` formulário inexistente ou fora do escopo de designação/autoria.

## `GET /api/v1/formularios/:id/secoes`

**Acesso:** igual à consulta do formulário.
**Resposta `200`:** lista de `{ "nome": "...", "conteudo": {} }` para as seções salvas.

## `PUT /api/v1/formularios/:id/secoes/:secao`

**Acesso:** assistente com designação ativa e formulário sem assinatura; depois de definido, somente o assistente autor edita.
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

Cada seção exige exatamente `nota` (inteiro de 1 a 5) e `comentario` (texto livre de até 2.000 caracteres; pode ser vazio). A API rejeita campos adicionais e aspectos não permitidos para a categoria do aluno. A coordenação só pode iniciar a assinatura depois que ao menos uma seção válida tiver sido salva, o que também define o assistente autor. Identidade do editor, estado e timestamps são derivados pelo servidor.

**Resposta `200`:** seção salva com nome, conteúdo normalizado e data de atualização.

**Erros:** `400` seção/conteúdo inválido; `401`; `403`; `404`; `409` formulário assinado/aprovado ou alteração concorrente.

## `POST /api/v1/formularios/:id/assinaturas`

**Acesso:** coordenação assina primeiro; depois, somente o assistente autor com designação ativa.
**Objetivo:** registrar a confirmação do usuário autenticado. O corpo é vazio; usuário, papel e horário são derivados da sessão/servidor.

**Resposta `201`:**

```json
{
  "id": "asi_123",
  "papel": "COORDENADOR",
  "assinado_em": "2026-02-11T09:30:00-03:00"
}
```

A coordenação só assina após o assistente designado ter salvo pelo menos uma seção. Na primeira assinatura, a API registra a assinatura e move formulário e solicitação para `AGUARDANDO_ASSINATURAS` na mesma transação. O assistente autor assina depois, com designação ativa revalidada na transação; o estado permanece `AGUARDANDO_ASSINATURAS` até a aprovação. Cada usuário pode assinar uma vez por formulário. Essas assinaturas comprovam ação de uma sessão autenticada; não são assinatura digital criptográfica nem atestado de validade jurídica.

**Erros:** `401`; `403` ator/perfil/designação inválidos; `404`; `409` ordem incorreta, duplicidade, estado incompatível ou pré-condições incompletas.

## `POST /api/v1/formularios/:id/aprovacao`

**Acesso:** coordenação.
**Objetivo:** finalizar formulário e solicitação após as assinaturas válidas da coordenação e do assistente autor, nessa ordem.

**Payload:** vazio.

**Resposta `200`:** DTO do formulário com status `APROVADO`; formulário e solicitação são atualizados atomicamente para `APROVADO` e `APROVADA`, respectivamente, somente depois de confirmar as duas assinaturas e a autoria do assistente. Repetir a aprovação de formulário já aprovado retorna o mesmo recurso, sem criar nova assinatura nem novos efeitos.

**Erros:** `401`; `403`; `404`; `409` assinatura ausente, assinante incorreto ou transição inválida.

## `POST /api/v1/formularios/:id/anexos`

**Acesso:** coordenação ou assistente com designação ativa; o assistente deve ser o autor se já houver um.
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

Validar MIME e assinatura `%PDF-` dos bytes; a extensão ou o MIME declarado pelo cliente não bastam. O bucket Supabase é privado. Persistir somente chave opaca e metadados; não usar o nome original como caminho. Na substituição, remover o objeto anterior somente depois de persistir o novo; em falha de persistência, remover o objeto recém-enviado. Antes das assinaturas, coordenação ou assistente autorizado podem enviar o arquivo. Depois de assinar, o último perfil que assinou pode enviar o PDF assinado desse perfil, substituindo o arquivo anterior. A ordem de assinatura continua obrigatória: coordenação primeiro e assistente autor depois. Um perfil não pode substituir o arquivo depois que o outro perfil tiver assinado.

Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` somente no ambiente do backend; as duas variáveis devem ser definidas juntas. `SUPABASE_STORAGE_BUCKET` é opcional e assume `paee-documentos`. Crie o bucket como privado no projeto Supabase de desenvolvimento e limite-o a 10 MiB e `application/pdf`. Não exponha a chave de serviço ao frontend nem crie URLs públicas/assinadas para esses arquivos. Sem a configuração do Storage, upload e download retornam `503`.

**Erros:** `400` arquivo inválido; `401`; `403`; `404`; `409` formulário aprovado ou perfil não é o último a assinar; `413` arquivo acima de 10 MiB; `503` Storage não configurado ou indisponível.

## `GET /api/v1/formularios/:id/anexos/:anexoId`

**Acesso:** usuário autorizado a consultar o formulário.
**Objetivo:** baixar o PDF sem expor o caminho do Storage.

**Sucesso:** conteúdo binário `application/pdf`, transmitido pelo backend com `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`. Não emitir URL assinada nem tornar o bucket público.

**Erros:** `401`; `403`; `404` formulário/anexo inexistente ou fora do escopo; `503` Storage não configurado ou indisponível.

## Cenários mínimos

- Consulta/listagem respeita coordenação, designação ativa e autoria.
- Seção inválida ou enviada por perfil não autorizado não é persistida.
- A primeira seção válida define o autor; uma seção salva é suficiente para iniciar assinatura.
- Coordenação assina primeiro; somente o assistente autor designado pode assinar depois.
- Assinatura/aprovação atualizam formulário e solicitação sem estado parcial; repetir aprovação é idempotente.
- Edição de seções após assinatura resulta em `409`; o envio de PDF é opcional e só o último perfil que assinou pode substituir o arquivo durante o fluxo de assinaturas.
- Upload valida conteúdo PDF real, limite de 10 MiB e mantém somente um anexo privado.
- Download revalida autorização e não revela chave/caminho/URL pública.
