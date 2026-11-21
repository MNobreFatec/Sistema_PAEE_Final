# Migrations do PAEE

## Banco de desenvolvimento

Aplicar migrations somente no projeto Supabase de desenvolvimento. Confirmar o
nome do projeto e o schema `public` antes de executar qualquer SQL no painel.
Não usar credenciais reais ou dados institucionais neste ambiente.

## Primeira aplicação

1. Confirmar que o projeto de desenvolvimento está vazio.
2. Confirmar que a extensão ou função `gen_random_uuid()` está disponível.
3. Revisar `001_initial_schema.sql` e compará-lo com `database/schema/data-model.md`.
4. Executar `001_initial_schema.sql` uma única vez pelo SQL Editor ou pelo
   mecanismo de migrations escolhido pela equipe.
5. Conferir tabelas, foreign keys, índices, constraints, seeds, RLS e revogação
   das roles `anon` e `authenticated`.
6. Registrar em qual projeto e em qual data a migration foi aplicada.

Esta migration não cria usuários, não importa o JSON legado e não cria bucket
de Storage. Ela cria o banco relacional base e os dados de referência.

## Próximas alterações

- Não editar uma migration já aplicada em ambiente compartilhado.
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
