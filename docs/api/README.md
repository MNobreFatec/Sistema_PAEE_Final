# Contratos da API do PAEE

Este diretório define o comportamento público entre frontend e backend. Os contratos orientam implementação e testes; não afirmam que os endpoints já existam.

## Convenções

- Prefixo: `/api/v1`.
- Corpo e respostas em JSON, exceto upload/download de anexos.
- Datas civis: `YYYY-MM-DD`; timestamps: ISO 8601 com fuso horário.
- Criação: `201 Created`; leitura/atualização: `200 OK`; resposta sem conteúdo: `204 No Content`.
- Entrada inválida: `400`; autenticação ausente/inválida: `401`; usuário autenticado sem permissão: `403`; recurso inexistente ou ocultado: `404`; conflito de estado: `409`; arquivo acima do limite: `413` quando aplicável; falha inesperada: `500`.
- IDs públicos são opacos; o cliente não depende do tipo de chave do banco.
- Cada endpoint documenta acesso, payload, validação, sucesso, erros e efeitos.
- Itens `[DECISÃO PENDENTE]` precisam ser aprovados antes da implementação. Exemplos marcados como pendentes não são regras finais.

## Contratos

- [Erros e permissões](erros-e-permissoes.md)
- [Autenticação e usuários](autenticacao-e-usuarios.md)
- [Solicitações e designações](solicitacoes-e-designacoes.md)
- [Formulários, assinaturas e anexos](formularios-e-assinaturas.md)
- [Relatórios, estatísticas e feedback](relatorios-e-feedback.md)

## Segurança

O browser não acessa PostgreSQL nem recebe `DATABASE_URL`, senha, `service_role` ou outra credencial administrativa do Supabase. O backend valida autenticação, perfil, propriedade e designação em cada operação protegida. Respostas e logs não expõem segredos, hashes de senha, SQL nem conteúdo sensível desnecessário.
