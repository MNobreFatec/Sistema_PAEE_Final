# Cenários dos contratos HTTP

Este catálogo registra exemplos reproduzíveis e sintéticos para orientar os futuros testes HTTP da API v1. Ele não é uma suíte automatizada e não comprova que os endpoints versionados estejam implementados.

## Regras gerais

- Base local: `http://127.0.0.1:8000/api/v1`.
- Executar somente contra ambiente isolado de teste com dados sintéticos; nunca usar contas, e-mails, tokens, matrículas ou dados reais.
- Cada caso verifica status HTTP, envelope/campos de resposta e ausência de efeitos indevidos.
- Erros usam `erro.codigo`, `erro.mensagem` e, quando aplicável, `erro.detalhes`.
- `400` entrada inválida; `401` credencial inválida/ausente/expirada ou conta inativa; `403` perfil sem acesso à operação; `404` recurso inexistente ou ocultado por escopo; `409` conflito de regra/estado; `413` arquivo acima de 10 MiB; `503` Supabase/banco indisponível; `500` falha inesperada sem detalhes internos.
- Tokens de exemplo são placeholders; usar tokens emitidos pela própria instância isolada.
- IDs usados nos contratos são IDs públicos opacos, nunca chaves primárias do banco.

## Convenções e permissões

- Uma resposta de erro nunca expõe SQL, stack trace, senha, hash, token, caminho local, chave do Storage ou dado de outro aluno.
- Testar pelo menos um acesso permitido e um negado para cada recurso protegido.
- ID de outro usuário em um recurso com escopo de propriedade/designação retorna `404`; perfil sem acesso à operação retorna `403`.
- As listagens de relatórios e feedback usam cursor; verificar limites, continuidade entre páginas e escopo autorizado. As demais listagens continuam sem paginação.

## Autenticação e usuários

### `POST /api/v1/auth/login`

- Credenciais sintéticas válidas: `200`, JWT Bearer válido por 60 minutos e DTO público sem segredo.
- Senha incorreta, e-mail inexistente e conta inativa: `401` com resposta genérica equivalente.
- E-mail é aparado e normalizado para minúsculas; senha não é aparada.
- Corpo/email inválido: `400`; indisponibilidade do Supabase: `503`.
- Token em conta desativada retorna `401`; token expirado não autentica. Não há refresh ou logout com revogação.

### `GET /api/v1/usuarios/me` e `GET /api/v1/perfil/me`

- Token válido: `200`, dados da própria conta/perfil.
- Sem token, token inválido/expirado ou usuário inativo: `401`.
- Não aceitar ID de usuário de terceiro para consultar o próprio perfil.
- Perfil não cadastrado: `404`.
- Respostas não incluem senha/hash; matrícula aparece somente onde o perfil/fluxo autorizado a exige.

### Administração de usuários

- Coordenador cria/lista/edita/ativa/desativa contas; outros perfis recebem `403`.
- Senha de criação/alteração tem pelo menos 12 caracteres e no máximo 72 bytes UTF-8; nunca aparece na resposta.
- E-mail ou matrícula duplicada: `409`.
- Tentativa de definir hash, ID, estado ativo ou elevar o próprio privilégio: `400`.
- Não permitir desativar/rebaixar o último coordenador ativo.
- `GET /api/v1/auditoria` só é acessível à coordenação, ordena eventos do mais recente para o mais antigo e não retorna segredos ou conteúdo de chamados.

## Solicitações e designações

### `POST /api/v1/solicitacoes`

- Aluno autenticado envia motivo aparado com pelo menos 5 caracteres: `201`, estado `ABERTA` e ID público do formulário inicial.
- Falha na criação do formulário reverte também a solicitação.
- Motivo ausente, vazio ou menor que 5 caracteres: `400`.
- Assistente/professor/coordenador tenta abrir solicitação: `403`.
- Tentativa de enviar aluno, autor, categoria ou estado no corpo não altera identidade nem estado.

### `GET /api/v1/solicitacoes` e `GET /api/v1/solicitacoes/:id`

- Aluno consulta somente os próprios registros; coordenação consulta todos.
- ID de solicitação de outro aluno retorna `404`.
- Assistente e professor recebem `403`; não há filtro de aluno fornecido pelo cliente.

### Alunos e histórico

- `GET /api/v1/alunos` só é acessível à coordenação e retorna `id` (`alu_...`), `matricula`, `nome`, `categoria_funcional` e `ativo`; inclui alunos ativos e inativos para permitir consulta histórica.
- `GET /api/v1/alunos/:alunoId/historico` só é acessível à coordenação e ordena solicitações da mais recente para a mais antiga.
- Matrícula ou ID interno usado como chave da rota é rejeitado; ID público inexistente retorna `404`.

### `PATCH /api/v1/solicitacoes/:id/status`

- Coordenação executa somente transições permitidas pela tabela do contrato: `200`.
- Estado desconhecido: `400`; transição incompatível com o estado atual: `409`.
- Tentativa de executar por esta rota uma transição de assinatura/aprovação: `409`.
- Perfil que não é coordenação: `403`.
- Transição concorrente não deixa alteração parcial.

### Designações e alunos designados

- Coordenação cria designação válida: `201`; perfil sem permissão: `403`.
- Datas malformadas/período invertido: `400`; sobreposição para o mesmo aluno: `409`.
- `data_fim` nula/omitida representa período sem término; limites de intervalo são inclusivos.
- `GET /api/v1/designacoes` só retorna lista à coordenação.
- `GET /api/v1/alunos-designados` retorna ao assistente apenas alunos com designação ativa própria.

## Formulários, assinaturas e anexos

### Consulta e edição

- Coordenação consulta todos os formulários; assistente consulta somente formulário de aluno com designação ativa e respeita autoria.
- Aluno/professor recebem `403`; registro de outro escopo retorna `404`.
- `PUT /api/v1/formularios/:id/secoes/:secao` exige assistente designado e seção/conteúdo válidos.
- Seção inválida ou conteúdo `null`/string vazia: `400`; falta de designação/autoria: `403`.
- Edição depois da primeira assinatura ou aprovação: `409`, conteúdo intacto.

### Assinatura e aprovação

- Coordenação assina depois de pelo menos uma seção válida e assinatura da coordenação é a primeira: `201`; formulário e solicitação passam atomicamente a `AGUARDANDO_ASSINATURAS`.
- Somente o assistente autor com designação ativa pode assinar depois da coordenação: `201`.
- Assinatura duplicada, ordem incorreta, seção ausente ou estado inválido: `409`.
- Aprovação exige as duas assinaturas válidas e atualiza formulário/solicitação atomicamente.
- Repetir aprovação retorna `200` sem efeitos duplicados; endpoint genérico de status não contorna a transação.
- Reabertura após qualquer assinatura não é permitida nesta versão.

### Upload/download de anexo

- PDF sintético válido entre 1 byte e 10 MiB, enviado na parte `arquivo`: `201`.
- MIME/extensão PDF com bytes inválidos: `400`.
- Arquivo acima de 10 MiB: `413`.
- Só existe um anexo por formulário; substituição antes da assinatura troca o arquivo; depois da assinatura retorna `409`.
- Perfil sem permissão recebe `403`; anexo inexistente ou fora do escopo retorna `404`. A resposta autorizada é binária privada, sem URL pública nem chave/caminho de Storage.
- Falha ao persistir metadata remove o objeto novo; a substituição não apaga objeto anterior antes do commit.

## Relatórios, estatísticas e feedback

### `POST /api/v1/relatorios` e `GET /api/v1/relatorios`

- Assistente com designação ativa cria relatório: `201`; categoria/autor/designação são derivados pelo servidor.
- O objeto `avaliacoes` tem exatamente os dois aspectos previstos pela categoria do aluno; nota inteira de 1–5; comentário até 2000 caracteres.
- Aspecto faltante/extra, nota inválida, comentário acima do limite, tipo/situação inválidos ou matéria acima de 120 caracteres: `400`.
- Papel não autorizado: `403`; aluno inexistente ou sem designação ativa para o assistente: `404`.
- Listagem do assistente contém somente relatórios próprios; coordenação e outros perfis recebem `403`.
- Falha ao inserir avaliação reverte também o relatório.

### `GET /api/v1/relatorios/estatisticas` e `GET /api/v1/alunos/:alunoId/estatisticas`

- Somente coordenação consulta estatísticas; outros perfis recebem `403`.
- Filtro `materia` é exato, sem distinção entre maiúsculas/minúsculas.
- Dados sintéticos com notas conhecidas produzem médias mensais como média de cada nota individual e contagem de relatórios distintos.
- Médias por aspecto usam somente notas daquele aspecto e arredondam para duas casas.
- Mês sem nota não aparece e não recebe média zero.
- Consulta individual usa ID público opaco, não matrícula como chave de rota.

### `POST /api/v1/feedback` e `GET /api/v1/feedback`

- Aluno autenticado envia assunto permitido, avaliação inteira de 1–5 e comentário: `201`; assistente, professor e coordenação recebem `403`.
- Coordenação não envia feedback (`403`); somente coordenação consulta a lista.
- Identidade (usuário/nome/e-mail) vem da sessão; body com identidade arbitrária é rejeitado.
- Assunto fora de `Atendimento`, `Usabilidade do sistema`, `Sugestão` e `Outro`, avaliação inválida ou comentário vazio: `400`.
- Comentário é exibido como texto, sem interpretação como HTML.

## Roteiro de execução futura

1. Preparar backend, banco Supabase isolado e contas exclusivamente sintéticas.
2. Implementar os testes HTTP nos módulos correspondentes aos fluxos.
3. Executar cenários positivos, negativos, de autorização e de conflito.
4. Registrar comandos, ambiente e resultados reais no PR; não marcar cenário como aprovado se foi apenas descrito.
