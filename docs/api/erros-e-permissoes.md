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
| `400` | Corpo, parâmetro, filtro ou arquivo inválido. |
| `401` | Credencial ausente, inválida, expirada ou conta inativa; login inválido usa mensagem genérica. |
| `403` | Perfil autenticado sem acesso à operação. |
| `404` | Recurso inexistente ou registro de outro usuário ocultado pelo escopo. |
| `409` | Conflito com estado atual, transição inválida, duplicidade ou concorrência. |
| `413` | Arquivo acima de 10 MiB. |
| `500` | Falha inesperada, sem detalhes internos na resposta. |
| `503` | Supabase/banco ou serviço de autenticação temporariamente indisponível. |

## Matriz de autorização

`Próprio` indica apenas recursos vinculados ao usuário autenticado. A matriz reproduz os fluxos funcionais existentes. A API v1 os centralizará sob `/api/v1`, mantendo as regras de perfil e propriedade.

| Operação | Anônimo | Aluno | Assistente | Coordenador | Professor |
|---|---|---|---|---|---|
| `POST /api/v1/auth/login` | permitido | permitido | permitido | permitido | permitido |
| Consultar `/api/v1/usuarios/me` e `/api/v1/perfil/me` | `401` | próprio | próprio | próprio | próprio |
| Listar/criar/editar/ativar/desativar usuários | `401` | não | não | sim | não |
| Listar alunos (`GET /api/v1/alunos`) | `401` | não | não | sim | não |
| Consultar histórico do aluno | `401` | não | não | sim | não |
| Consultar auditoria | `401` | não | não | sim | não |
| Abrir solicitação | `401` | próprio | não | não | não |
| Listar solicitações | `401` | próprias | não | gestão | não |
| Consultar solicitação por ID | `401` | própria | não | gestão | não |
| Alterar status manual | `401` | não | não | transições permitidas | não |
| Criar/listar designações | `401` | não | não | sim | não |
| Listar alunos atualmente designados | `401` | não | próprios designados | não | não |
| Listar/consultar formulário | `401` | não | designação ativa e autoria | gestão | não |
| Editar seção do formulário | `401` | não | designação ativa e autoria | não | não |
| Assinar formulário | `401` | não | assistente autor, após coordenação | primeiro | não |
| Upload/download de anexo | `401` | não | designação ativa e autoria | gestão | não |
| Criar relatório | `401` | não | designação ativa | não | não |
| Listar relatórios | `401` | não | próprios, com designação ativa | pendentes de revisão | não |
| Revisar relatório | `401` | não | não | assinar ou devolver com parecer | não |
| Finalizar relatório | `401` | não | assistente autor, com designação ativa | não | não |
| Consultar estatísticas gerais/individuais | `401` | não | não | sim | não |
| Enviar feedback | `401` | sim | não | não | não |
| Consultar feedback | `401` | não | não | sim | não |

O backend aplica essas regras mesmo que a interface esconda botões. A autorização também confere propriedade, aluno relacionado, designação vigente e estado do recurso, não somente o perfil. A coordenação não cria relatórios nem envia feedback; o assistente não consulta a fila de solicitações nem relatórios de outros assistentes.

## Cenários de permissão transversais

- Sem token em endpoint protegido: `401`.
- Token válido, papel não autorizado: `403`.
- ID de solicitação/formulário/relatório fora do escopo de propriedade/designação: `404`, para não revelar sua existência.
- Papel sem acesso à operação, independentemente do recurso: `403`.
- Alteração concorrente/transição não permitida: `409`, sem persistência parcial.
- Dados de erro não incluem informações internas ou dados de outros alunos.