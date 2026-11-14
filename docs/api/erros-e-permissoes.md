# Erros e permissões

## Formato de erro

```json
{
  "erro": {
    "codigo": "VALIDACAO_INVALIDA",
    "mensagem": "Os dados enviados são inválidos.",
    "detalhes": [
      { "campo": "motivo", "mensagem": "O campo é obrigatório." }
    ]
  }
}
```

## Matriz de autorização

| Operação | Anônimo | Aluno | Assistente | Coordenador | Professor |
|---|---|---|---|---|---|
| Entrar | permitido | permitido | permitido | permitido | permitido |
| Consultar próprio perfil | 401 | próprio | próprio | próprio | próprio |
| Abrir solicitação | 401 | próprio | não | não | não |
| Listar solicitações | 401 | próprias | conforme designação | todas | conforme contrato |
| Administrar usuários | 401 | não | não | sim | não |
| Consultar estatísticas administrativas | 401 | não | não | sim | não |