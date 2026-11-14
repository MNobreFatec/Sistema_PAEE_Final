# Contratos da API do PAEE

Este diretório define o comportamento público entre a interface e o backend.
Os contratos precedem a implementação e orientam os testes.

## Convenções

- Prefixo: `/api/v1`.
- Corpo e respostas em JSON, salvo upload/download de anexo.
- Datas: `YYYY-MM-DD`; timestamps: ISO 8601 com fuso horário.
- Criação: `201 Created`; consulta/atualização: `200 OK`;
  exclusão sem corpo: `204 No Content`.
- Entrada inválida: `400`; autenticação ausente/inválida: `401`;
  perfil sem permissão: `403`; recurso inexistente ou oculto: `404`;
  conflito com estado atual: `409`; falha inesperada: `500`.
- Cada operação documenta perfis, validação, resposta e erros.

## Contratos

- [Erros e permissões](erros-e-permissoes.md)
- [Autenticação e usuários](autenticacao-e-usuarios.md)
- [Solicitações e designações](solicitacoes-e-designacoes.md)
- [Formulários e assinaturas](formularios-e-assinaturas.md)
- [Relatórios e feedback](relatorios-e-feedback.md)

## Segurança

O cliente não acessa diretamente o PostgreSQL nem recebe credenciais ou chaves
administrativas do Supabase. O backend valida autenticação, perfil e permissão
em toda operação protegida.
