# Erros e permissões

## Formato de erro

Todas as respostas de erro usam o mesmo envelope. `detalhes` é opcional e deve conter somente informação segura e útil para corrigir a entrada.

```json
{
  "erro": {
    "codigo": "VALIDACAO_INVALIDA",
    "mensagem": "Os dados enviados são inválidos.",
    "detalhes": [
      {
        "campo": "motivo",
        "mensagem": "O campo é obrigatório."
      }
    ]
  }
}
```

Erro inesperado:

```json
{
  "erro": {
    "codigo": "ERRO_INTERNO",
    "mensagem": "Não foi possível concluir a solicitação."
  }
}
```

Nunca retornar stack trace, SQL, caminho local, credencial, token, hash de senha ou mensagens internas do banco.

## Significado dos status

| Status | Uso |
|---|---|
| `400` | Corpo, parâmetro ou filtro inválido. |
| `401` | Credencial ausente, inválida ou expirada; login inválido usa mensagem genérica. |
| `403` | Usuário autenticado sem permissão para a operação. |
| `404` | Recurso inexistente ou ocultado por política de escopo. A escolha entre ocultação e `403` precisa ser uniforme. |
| `409` | Conflito com estado atual, transição inválida, duplicidade ou concorrência. |
| `413` | Payload/arquivo acima do limite, se esse status for aprovado em conjunto com a convenção geral. |
| `500` | Falha inesperada, sem detalhes internos na resposta. |

## Matriz de autorização

`Próprio` indica apenas recursos vinculados ao usuário autenticado. `Condicional` significa que o escopo precisa ser aprovado no contrato antes da implementação.

| Operação | Anônimo | Aluno | Assistente | Coordenador | Professor |
|---|---|---|---|---|---|
| `POST /api/v1/auth/login` | permitido | permitido | permitido | permitido | permitido |
| Consultar `/api/v1/usuarios/me` e `/api/v1/perfil/me` | `401` | próprio | próprio | próprio | próprio |
| Administrar usuários, se endpoints forem aprovados | `401` | não | não | condicional | não |
| Abrir solicitação | `401` | próprio | não | não | não |
| Listar solicitações | `401` | próprias | **[DECISÃO PENDENTE]** | gestão | **[DECISÃO PENDENTE]** |
| Consultar solicitação por ID | `401` | própria | **[DECISÃO PENDENTE]** | gestão | **[DECISÃO PENDENTE]** |
| Alterar status manual | `401` | não | não | transições permitidas | não |
| Criar designação | `401` | não | não | sim | não |
| Listar designações | `401` | não | próprias, se aprovado | gestão | não |
| Consultar formulário | `401` | **[DECISÃO PENDENTE]** | designação/autoria | gestão | **[DECISÃO PENDENTE]** |
| Editar seção do formulário | `401` | não | designado/autor | não, salvo decisão | não |
| Assinar/aprovar formulário | `401` | não | assinatura exigida | assinatura/aprovação exigida | não |
| Upload/download de anexo | `401` | **[DECISÃO PENDENTE]** | conforme formulário | conforme formulário | **[DECISÃO PENDENTE]** |
| Criar relatório | `401` | não | designação ativa | não, salvo decisão | não |
| Listar relatórios | `401` | **[DECISÃO PENDENTE]** | escopo aprovado | gestão, se aprovado | **[DECISÃO PENDENTE]** |
| Consultar estatísticas | `401` | não | não | sim | não |
| Enviar feedback | `401` | sim | sim | **[DECISÃO PENDENTE]** | sim |
| Consultar feedback | `401` | não | não | sim | não |

O backend aplica essas regras mesmo que a interface esconda botões. A autorização também confere propriedade, aluno relacionado, designação vigente e estado do recurso, não somente o perfil.

## Cenários de permissão transversais

- Sem token em endpoint protegido: `401`.
- Token válido, papel não autorizado: `403`.
- ID de recurso de outro usuário: `404` ou `403` segundo a decisão uniforme do projeto.
- Alteração concorrente/transição não permitida: `409`, sem persistência parcial.
- Dados de erro não incluem informações internas ou dados de outros alunos.