# Migrations do PAEE

## Banco de desenvolvimento

Aplicar migrations somente no projeto Supabase de desenvolvimento. Confirmar o
nome do projeto e o schema `public` antes de executar qualquer SQL no painel.
Não usar credenciais reais ou dados institucionais neste ambiente.

## Primeira aplicação

1. Confirmar que o projeto de desenvolvimento está vazio.
2. Confirmar que a extensão ou função `gen_random_uuid()` está disponível.
3. Revisar as migrations numeradas e compará-las com
   `database/schema/data-model.md`.
4. Executar `001_initial_schema.sql`, `002_troca_senha_obrigatoria.sql`,
   `003_cursor_pagination_indexes.sql`, `004_solicitacao_anexos.sql`,
   `005_designacoes_encerramento.sql`, `006_relatorios_rascunho_envio.sql` e
   `007_relatorios_revisao_assinatura.sql` e
   `008_relatorio_assinatura_arquivo.sql` e
   `009_classificacao_deficiencia_alunos.sql` e
   `010_solicitacao_deferida.sql`,
   nessa ordem, pelo SQL Editor ou pelo
   mecanismo de migrations escolhido pela equipe.
5. Conferir tabelas, foreign keys, índices, constraints, seeds, RLS e revogação
   das roles `anon` e `authenticated`.
6. Registrar em qual projeto e em qual data a migration foi aplicada.

Esta migration não cria usuários, não importa o JSON legado e não cria bucket
de Storage. Ela cria o banco relacional base e os dados de referência.
O provisionamento da primeira conta de coordenação permanece manual; a conta
deve ser criada com `troca_senha_obrigatoria = TRUE` para seguir a política de
troca no primeiro acesso.

## Provisionamento do Storage privado

Os anexos de formulários, solicitações e relatórios usam `paee-documentos` como bucket
padrão, mas migrations SQL não criam o bucket. No projeto Supabase de
desenvolvimento, crie-o pelo painel de Storage com estas opções:

- nome igual a `SUPABASE_STORAGE_BUCKET` (padrão: `paee-documentos`);
- visibilidade privada, sem acesso público;
- tamanho máximo de arquivo de 10 MiB;
- tipo MIME permitido `application/pdf`.

Os documentos de uma solicitação são opcionais durante a coleta. São aceitos
até 10 PDFs por requisição, com limite de 10 MiB por arquivo. A coleta termina
quando a solicitação entra em `EM_PREENCHIMENTO`; o fluxo não permite retornar
a uma etapa anterior nem reabrir a coleta.

Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente do backend,
sempre juntas. A chave de serviço concede privilégios elevados e nunca pode
ser incluída no frontend, em commits, logs ou documentos. Não é necessário
provisionar outra credencial de Storage para o cliente: upload e download
passam pela API, que revalida o acesso ao formulário. Sem essas variáveis, o
servidor pode iniciar, mas as operações de anexos respondem `503`.

Após falha na substituição ou remoção, confira os metadados e objetos do bucket
durante a manutenção para identificar objetos órfãos; não torne o bucket
público como procedimento de recuperação.

## Próximas alterações

- Não editar uma migration já aplicada em ambiente compartilhado.
- Ambientes que já aplicaram as migrations `001` a `007` devem aplicar somente
  `008_relatorio_assinatura_arquivo.sql` e depois
  `009_classificacao_deficiencia_alunos.sql` e
  `010_solicitacao_deferida.sql`; não reaplicar migrations anteriores.
- Ambientes que já aplicaram as migrations `001` a `008` devem aplicar somente
  `009_classificacao_deficiencia_alunos.sql` e
  `010_solicitacao_deferida.sql`; não reaplicar migrations anteriores.
- Ambientes que já aplicaram as migrations `001` a `009` devem aplicar somente
  `010_solicitacao_deferida.sql`; não reaplicar migrations anteriores.
- Ambientes que já aplicaram as migrations `001` a `006` devem aplicar
  `007_relatorios_revisao_assinatura.sql`, `008_relatorio_assinatura_arquivo.sql`,
  `009_classificacao_deficiencia_alunos.sql` e
  `010_solicitacao_deferida.sql`, nessa ordem.
- Ambientes que já aplicaram as migrations `001` a `005` devem aplicar
  `006_relatorios_rascunho_envio.sql`, `007_relatorios_revisao_assinatura.sql`,
  `008_relatorio_assinatura_arquivo.sql` e
  `009_classificacao_deficiencia_alunos.sql` e
  `010_solicitacao_deferida.sql`, nessa ordem.
- Ambientes que aplicaram apenas parte das migrations devem continuar da
  próxima versão pendente, em ordem numérica, sem reaplicar arquivos já
  aplicados.
- Criar um novo arquivo numerado para cada alteração posterior.
- Alterações manuais no painel devem virar migration revisada no repositório.
- Testar toda alteração em banco descartável antes de aplicar em ambiente compartilhado.
- Não misturar aplicação manual pelo SQL Editor com execução automática sem
  registro da versão aplicada.
- Não executar migration de dados legado sem plano separado de cópia,
  validação, rollback e aprovação.

## Recuperação

Se o SQL falhar, verificar se o bloco `BEGIN/COMMIT` revertido deixou objetos
parciais. Corrigir o arquivo antes de repetir a aplicação em banco vazio.
Não apagar dados manualmente nem executar trechos aleatórios sem conferir o
estado do banco.

## Verificações sugeridas

```sql
SELECT tc.table_name, tc.constraint_name, tc.constraint_type
FROM information_schema.table_constraints AS tc
WHERE tc.constraint_schema = 'public'
ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name;
```

```sql
SELECT codigo, nome
FROM public.tipos_usuario
ORDER BY codigo;
```

```sql
SELECT c.codigo AS categoria, a.codigo, a.nome
FROM public.aspectos_avaliacao AS a
JOIN public.categorias_deficiencia AS c
  ON c.id_categoria = a.id_categoria
ORDER BY c.codigo, a.codigo;
```

## Validação em ambiente de desenvolvimento

Os testes unitários não substituem a validação real de conexão, TLS, migration,
seeds e permissões. A validação integrada fica desativada por padrão.

No PowerShell:

```powershell
$env:RUN_DATABASE_INTEGRATION_TESTS = "1"
$env:DATABASE_URL = "<DATABASE_URL_DO_SUPABASE_DE_DESENVOLVIMENTO>"
$env:AUTH_JWT_SECRET = "<SEGREDO_SINTETICO_COM_32_OU_MAIS_CARACTERES>"
npm test
Remove-Item Env:RUN_DATABASE_INTEGRATION_TESTS
Remove-Item Env:DATABASE_URL
Remove-Item Env:AUTH_JWT_SECRET
```

O teste integrado cria usuários, designações, relatórios e feedbacks sintéticos
com identificadores aleatórios, executa as verificações e tenta remover esses
registros no `finally`. Ele altera dados temporariamente e deve apontar somente
para um banco de desenvolvimento isolado, nunca para produção ou um ambiente
compartilhado. Uma interrupção abrupta ou falha durante a limpeza pode deixar
fixtures; confira o banco antes de repetir o teste. Não use credenciais reais em
comandos registrados, commits, logs ou evidências.

Antes da primeira aplicação real no ambiente isolado:

1. Confirme o nome do projeto Supabase.
2. Confirme que o banco está vazio e separado de dados reais.
3. Aplique migrations pendentes em ordem, até
   `010_solicitacao_deferida.sql`. Se `001` a `008` já foram aplicadas,
   aplique `009_classificacao_deficiencia_alunos.sql` e
   `010_solicitacao_deferida.sql`. Se `001` a `009` já foram aplicadas,
   aplique somente `010_solicitacao_deferida.sql`.
4. Confira tabelas, colunas, tipos, FKs, índices, constraints, seeds, RLS e
   revogações das roles `anon` e `authenticated`.
5. Execute o teste integrado com a variável opt-in.
6. Inicie o servidor e confirme `/health` com `200` e `/health/ready`.
7. Registre apenas a versão da migration, ambiente e resultado observado.

### Evidência da revisão e assinatura de relatórios

O fluxo HTTP integrado de revisão e assinatura depende das migrations
`007_relatorios_revisao_assinatura.sql` e
`008_relatorio_assinatura_arquivo.sql`, aplicadas em um projeto Supabase de
desenvolvimento isolado. A migration 008 registra no relatório o PDF privado
mais recente, seu remetente e a etapa em que foi anexado. A coordenação e o
assistente autor devem anexar seus próprios PDFs antes de assinar; a segunda
versão substitui a primeira e fica disponível no histórico do aluno.
