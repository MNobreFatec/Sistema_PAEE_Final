# Cenários dos contratos HTTP

Este catálogo registra exemplos reproduzíveis e sintéticos para orientar os futuros testes HTTP. Ele não é uma suíte automatizada e não comprova que endpoints estejam implementados.

## Regras gerais

- Base de teste: `http://localhost:3000/api/v1` (**[DECISÃO PENDENTE: confirmar porta/configuração local]**).
- Não usar contas, e-mails, tokens, matrículas ou dados reais.
- Cada caso deve verificar status HTTP, envelope/campos de resposta e ausência de efeitos indevidos.
- `400` indica entrada inválida; `401`, credencial ausente/inválida; `403`, perfil autenticado sem autorização; `404`, recurso inexistente ou ocultado; `409`, conflito com estado; `500`, falha inesperada sem detalhes internos.
- Os exemplos de token são placeholders: substituir por credenciais sintéticas emitidas no ambiente de teste.
- Todo item marcado `[DECISÃO PENDENTE]` precisa ser resolvido antes de virar expectativa rígida de um teste executável.

## Convenções e permissões

- Resposta de erro usa `erro.codigo`, `erro.mensagem` e, quando aplicável, `erro.detalhes`.
- Testar pelo menos um acesso permitido e um negado para cada recurso protegido.
- Confirmar que erro não expõe SQL, stack trace, senha, hash, token, caminho local ou segredo.

## Autenticação e usuários

### `POST /api/v1/auth/login`

- Credenciais sintéticas válidas: `200`, token Bearer e DTO público sem segredo.
- Senha incorreta, e-mail inexistente e conta inativa: `401` genérico.
- Campos obrigatórios ausentes/malformados: `400`.

### `GET /api/v1/usuarios/me` e `GET /api/v1/perfil/me`

- Token válido: `200`, dados da própria conta/perfil.
- Sem token, token inválido ou expirado: `401`.
- Não aceitar ID de usuário de terceiro para consultar o próprio perfil.
- Campos públicos/ausência do registro específico: executar após resolver `[DECISÃO PENDENTE]`.

### Administração de usuários — se aprovada

- Coordenador autorizado cria/lista/atualiza somente campos permitidos.
- Perfil não autorizado: `403`.
- E-mail duplicado: `409`.
- Tentativa de definir hash, elevação de privilégio ou campos protegidos é rejeitada.

## Solicitações e designações

### `POST /api/v1/solicitacoes`

- Aluno autenticado envia motivo válido: `201`, estado inicial `ABERTA`.
- Motivo ausente/vazio/inválido: `400`.
- Assistente/professor tenta abrir solicitação como aluno: `403`.
- Tentativa de enviar aluno, autor ou estado no corpo não altera identidade/estado.
- Verificar criação atômica do formulário inicial se essa decisão for aprovada.

### `GET /api/v1/solicitacoes` e `GET /api/v1/solicitacoes/:id`

- Aluno consulta somente os próprios registros.
- ID de outro aluno retorna `404` ou `403` conforme decisão documentada.
- Coordenação consulta o escopo administrativo aprovado.

### `PATCH /api/v1/solicitacoes/:id/status`

- Transição manual permitida pela máquina: `200`, estado atualizado.
- Estado desconhecido: `400`.
- Transição não permitida no estado atual: `409`, sem alteração parcial.
- Tentativa de definir `AGUARDANDO_ASSINATURAS` ou `APROVADA` pela rota genérica: `409`.
- Perfil que não é coordenação: `403`.

### `POST /api/v1/designacoes` e `GET /api/v1/designacoes`

- Coordenação cria designação válida: `201`.
- Perfil sem permissão: `403`.
- Datas malformadas ou período invertido: `400`.
- Período sobreposto: `409` conforme regra aprovada.
- Listagem nunca retorna designações de outros escopos ao assistente.

## Formulários, assinaturas e anexos

### `GET /api/v1/formularios/:id`

- Usuário com permissão consulta o formulário: `200`.
- Usuário de fora do escopo: `403`/`404` conforme política acordada.
- Resposta não contém caminho/URL permanente do Storage.

### `PATCH /api/v1/formularios/:id/secoes/:secao`

- Assistente designado e seção válida: `200`.
- Seção/campo inválido: `400`.
- Sem designação, ator incorreto ou perfil indevido: `403`.
- Formulário assinado/aprovado: `409`, conteúdo intacto.

### `POST /api/v1/formularios/:id/assinaturas` e `/aprovacao`

- Assinatura segue ordem aprovada e registra papel/horário derivados do servidor.
- Duplicidade, ordem incorreta ou seção incompleta: `409`.
- Aprovação sem todas as assinaturas: `409`; solicitação e formulário permanecem inalterados.
- Aprovação válida altera ambos os recursos atomicamente, na mesma transação.
- Verificar que o endpoint genérico de status não consegue contornar o fluxo.

### Upload/download de anexo

- PDF sintético válido dentro do limite aprovado: `201`.
- Arquivo que só declara MIME PDF mas tem bytes inválidos: rejeitado.
- Arquivo vazio/acima do limite: `400`/`413` conforme contrato.
- Download sem escopo autorizado: `403`/`404`; nenhuma URL pública ou chave é retornada.
- Falha de metadata após upload executa compensação; não remove objeto ainda referenciado.

## Relatórios, estatísticas e feedback

### `POST /api/v1/relatorios` e `GET /api/v1/relatorios`

- Assistente designado cria relatório: `201`, autoria/categoria derivados do servidor.
- Assistente sem designação ou ID de aluno fora do escopo: `403`/`404`.
- Nota não inteira ou fora de 1–5, aspecto inválido/duplicado/faltante: `400`.
- Falha durante avaliação reverte também o relatório.
- Listagem respeita escopo do perfil e filtros aprovados.

### `GET /api/v1/relatorios/estatisticas`

- Coordenação consulta agregados com filtros válidos: `200`.
- Perfil não autorizado: `403`.
- Filtro inválido/incompatível: `400`.
- Dados sintéticos com notas conhecidas produzem média e contagem conforme a fórmula aprovada.
- Sem notas não retorna média zero inventada.
- Filtro por aluno usa ID público no contrato e resolução autorizada no servidor.

### `POST /api/v1/feedback` e `GET /api/v1/feedback`

- Aluno, assistente ou professor autenticado envia feedback válido: `201`.
- Identidade (usuário/nome/e-mail) vem da sessão; body com identidade arbitrária é rejeitado.
- Nota fora de 1–5 ou conteúdo inválido: `400`.
- Apenas coordenação consulta a lista; outros perfis recebem `403`.
- Comentário é exibido como texto, sem interpretação como HTML.

## Roteiro de execução futura

1. Resolver decisões pendentes nos documentos de `docs/api/`.
2. Preparar backend, banco e contas exclusivamente sintéticos no ambiente isolado.
3. Implementar os testes HTTP nos módulos correspondentes aos fluxos.
4. Executar cenários positivos, negativos, de autorização e de conflito.
5. Registrar comandos/ambiente/resultados reais no PR; não marcar cenário como aprovado se foi apenas descrito.
