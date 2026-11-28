# Modelo de dados do PAEE

## Princípios

- PostgreSQL é acessado pelo backend; o navegador não conecta ao banco.
- FKs apontam para tipos compatíveis e nomes de tabela/coluna qualificados.
- Todas as tabelas operacionais usam PK BIGINT gerada por identity.
- IDs públicos UUID são colunas únicas estáveis; não substituem nem alteram as PKs/FKs BIGINT.
- Senhas são armazenadas somente como bcrypt em `usuarios.senha_hash`.
- E-mails são normalizados para minúsculas e têm unicidade por `lower(email)`.
- Dados relacionais são colunas/tabelas; usar JSONB somente para conteúdo
  variável que não precisa de joins individuais.
- PDFs ficam em bucket privado; no banco ficam metadados e chave opaca.
- Não inserir dados de alunos reais como seed.

## Entidades confirmadas

| Entidade | Finalidade | Chave | Relações |
|---|---|---|---|
| `tipos_usuario` | Perfis ALUNO, PROFESSOR, ASSISTENTE e COORDENADOR. | BIGINT identity | Referenciada por usuários. |
| `categorias_deficiencia` | Categorias CEGO, SURDO, AUTISMO e INTELECTUAL. | BIGINT identity | Usuários-aluno, solicitações e relatórios. |
| `usuarios` | Conta, senha, nome, telefone, perfil, estado ativo e exigência de troca da senha inicial. | BIGINT identity | Tipo, criador opcional e registros de perfil. |
| `alunos` | Matrícula, curso, período, descrição de deficiência e categoria funcional opcional. | BIGINT identity | Usuário um-a-um e solicitações/designações. |
| `aspectos_avaliacao` | Dois aspectos por categoria. | BIGINT identity | Avaliações de relatório. |
| `solicitacoes` | Solicitação PAEE, motivo, autoria, categoria snapshot, estado e encerramento da coleta documental. | BIGINT identity | Aluno, criador, formulário e anexos da solicitação. |
| `anexos_solicitacao` | Metadados de PDFs privados enviados durante a coleta documental. | BIGINT identity | Solicitação e remetente. |
| `designacoes` | Assistente designado ao aluno por período, com encerramento antecipado preservado. | BIGINT identity | Aluno, assistente e criador. |
| `formularios` | Formulário associado à solicitação, preenchido e aprovado pela coordenação. | BIGINT identity | Solicitação, aprovador, seções, assinaturas e anexo. O vínculo legado de autoria do assistente não participa do fluxo atual. |
| `formulario_secoes` | Conteúdo nomeado editável. | BIGINT identity | Formulário e último editor. |
| `relatorios` | Acompanhamento, matéria, data, situação, revisão/assinaturas e metadados do PDF privado mais recente. | BIGINT identity | Aluno, assistente, designação, categoria, revisor e remetente do arquivo. |
| `avaliacoes_relatorio` | Nota de 1 a 5 por aspecto. | BIGINT identity | Relatório e aspecto. |
| `assinaturas_formulario` | Assinatura da coordenação no fluxo atual; registros de assistente podem existir por legado. | BIGINT identity | Formulário e usuário. |
| `anexos_formulario` | Metadados de único PDF privado. | BIGINT identity | Formulário e remetente. |
| `feedbacks` | Feedback autenticado com snapshot de nome/e-mail. | BIGINT identity | Usuário autenticado. |
| `auditoria` | Eventos mínimos de operação e administração. | BIGINT identity | Ator opcional e alvo textual polimórfico. |

## Relações e exclusões

- Usuário/tipo: `RESTRICT`.
- Usuário/aluno: ambos com `RESTRICT`.
- Usuário criado por usuário: `criado_por ON DELETE SET NULL`.
- Aluno/solicitação e aluno/designação: `RESTRICT`.
- Solicitação/formulário: relação única em `id_solicitacao`, com `RESTRICT`.
- Solicitação/anexos: `CASCADE`; usuário remetente dos anexos usa `RESTRICT`.
- Formulário/seções, assinaturas e anexo: `CASCADE`.
- Relatório/avaliações: avaliações usam `CASCADE`; aspectos usam `RESTRICT`.
- Relatório/designação: `SET NULL`.
- Feedback/usuário e auditoria/ator: `RESTRICT` no feedback e `SET NULL` na auditoria.

## Estados e unicidade

- Solicitação: ABERTA, EM_ANALISE, EM_PREENCHIMENTO, DEFERIDA e INDEFERIDA.
  `AGUARDANDO_ASSINATURAS`, `APROVADA` e `CONCLUIDA` são estados legados
  mantidos para registros existentes.
- Formulário: RASCUNHO, EM_PREENCHIMENTO, AGUARDANDO_ASSINATURAS e APROVADO.
- A assinatura da coordenação aprova o formulário e defere a solicitação na
  mesma transação; não há assinatura do assistente na solicitação PAEE.
- E-mail normalizado e matrícula são únicos.
- Categoria/código de aspecto e relatório/aspecto são únicos por composição.
- Seção é única por nome dentro do formulário.
- Assinatura é única por usuário no formulário; o rascunho revisado também usa
  unicidade por formulário/papel.
- Um formulário tem no máximo um anexo.
- Documentos de solicitação são opcionais e não podem ser alterados após o início do preenchimento.
- Aluno pode ser cadastrado sem classificação; na análise da solicitação, a coordenação registra a descrição livre da deficiência e uma categoria funcional separada, exigidas antes do preenchimento.
- Relatórios existentes são considerados enviados; novos relatórios começam como rascunhos do tipo `Acompanhamento`.
- O contrato de relatório usa somente `data_relatorio`; as colunas legadas de início/fim são mantidas para compatibilidade e recebem o mesmo valor da data do relatório.
- Relatórios seguem `RASCUNHO`, `ENVIADO_COORDENACAO`, `AGUARDANDO_ASSINATURA_ASSISTENTE` e `FINALIZADO`; rejeição mantém o rascunho editável com parecer até o reenvio.
- A coordenação e o assistente anexam um PDF privado em suas respectivas etapas antes de assinar; cada novo arquivo substitui o anterior. O PDF final do assistente permanece associado ao relatório e aparece no histórico do aluno.
- Designação encerrada mantém o registro e deixa de autorizar a consulta ou alteração dos relatórios do aluno pelo assistente.
- Data final da designação não pode anteceder a data inicial.
- Sobreposição por aluno é rejeitada pelo backend; exclusão PostgreSQL fica para
  validação posterior de concorrência.

## Dados sensíveis

Senha está somente em `senha_hash`. Contas provisionadas pelo backend iniciam
com `troca_senha_obrigatoria = TRUE` e só recebem acesso normal após a troca.
Nome, e-mail, telefone, matrícula, curso, período e categoria são dados pessoais
e devem ser expostos somente pelo backend conforme perfil e escopo. Feedback
guarda snapshot porque a conta pode alterar dados posteriormente.

Categorias são funcionais: CEGO, SURDO, AUTISMO e INTELECTUAL. A descrição
definida pela coordenação é texto livre e pode conter dados sensíveis; limitar
seu acesso conforme perfil e escopo. Não guardar diagnóstico clínico detalhado
sem necessidade aprovada.

## IDs públicos

O backend resolve UUID público para PK BIGINT antes de usar relações internas.
Adicionar `public_id UUID NOT NULL DEFAULT gen_random_uuid()` e índice único às
tabelas expostas pela API: usuários, alunos, solicitações, formulários,
designações, relatórios, feedbacks, assinaturas e anexos.

## Consultas previstas

- Solicitações por aluno/data e por estado.
- Designações por aluno/período e assistente/período.
- Relatórios por aluno/materia/data e assistente/data.
- Médias mensais por `data_relatorio` e por aspecto em `avaliacoes_relatorio`.
- Feedback por data.
- Auditoria por data e entidade/alvo.

O script base contém índices correspondentes e RLS com revogação das roles
`anon` e `authenticated`. RLS não substitui autorização no backend.