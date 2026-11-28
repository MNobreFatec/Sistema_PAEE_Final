# Contratos da API do PAEE

Este diretório define o contrato público da API que substituirá gradualmente os endpoints legados do PAEE. A aplicação original funciona, mas seus fluxos estão em `/api/*` e usam armazenamento JSON local; `/api/v1/*` já contém somente parte da autenticação PostgreSQL. Os contratos abaixo consolidam os fluxos de negócio em `/api/v1` com persistência no Supabase, sem afirmar que essa migração já foi implementada.

## Convenções

- Prefixo: `/api/v1`.
- Corpo e respostas em JSON, exceto upload/download de anexos.
- Datas civis: `YYYY-MM-DD`; timestamps: ISO 8601 com fuso horário.
- Criação: `201 Created`; leitura/atualização: `200 OK`; remoção sem corpo: `204 No Content`.
- Entrada inválida: `400`; autenticação ausente/inválida/expirada: `401`; perfil sem acesso à operação: `403`; recurso inexistente ou ocultado por escopo: `404`; conflito de estado/regra: `409`; arquivo acima de 10 MiB: `413`; serviço ou banco temporariamente indisponível: `503`; falha inesperada: `500`.
- IDs públicos são UUIDv4 aleatórios com prefixo de recurso (`usr_`, `alu_`, `sol_`, `frm_`, `des_`, `rel_`, `fee_`, `ane_`, `asi_`, `aud_`); exemplos podem abreviar o valor. Eles nunca expõem nem exigem a chave interna do banco. Matrícula é dado de negócio, não mecanismo de autorização nem chave pública de recurso.
- O schema mantém as chaves primárias `BIGINT` e suas foreign keys atuais. Para cada recurso exposto pela API, o schema Supabase armazena também um UUID público único e estável; o backend resolve esse UUID para a chave interna. UUIDs não substituem nem alteram as relações internas existentes.
- As listagens de relatórios e feedback usam paginação por cursor, com limite padrão de 50 itens e máximo de 100 por página. Os demais contratos de listagem permanecem sem paginação até serem atualizados.
- Cada operação documenta acesso, payload, validação, sucesso, erros e efeitos.

## Contratos

- [Erros e permissões](erros-e-permissoes.md)
- [Autenticação e usuários](autenticacao-e-usuarios.md)
- [Solicitações e designações](solicitacoes-e-designacoes.md)
- [Formulários, assinaturas e anexos](formularios-e-assinaturas.md)
- [Relatórios, estatísticas e feedback](relatorios-e-feedback.md)

## Segurança

O navegador não acessa PostgreSQL nem recebe `DATABASE_URL`, senha, `service_role` ou outra credencial administrativa do Supabase. O backend valida autenticação, perfil, propriedade e designação em cada operação protegida. Buckets de anexos são privados. Respostas e logs não expõem segredos, hashes de senha, SQL, caminhos internos ou conteúdo sensível desnecessário.
