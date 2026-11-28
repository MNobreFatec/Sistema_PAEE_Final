-- Permite cadastrar alunos sem classificação e registrar a descrição definida
-- pela coordenação durante a análise da solicitação.

BEGIN;

ALTER TABLE public.alunos
    ADD COLUMN deficiencia TEXT;

UPDATE public.alunos AS aluno
SET deficiencia = categoria.nome
FROM public.categorias_deficiencia AS categoria
WHERE categoria.id_categoria = aluno.id_categoria;

ALTER TABLE public.alunos
    ALTER COLUMN id_categoria DROP NOT NULL;

ALTER TABLE public.solicitacoes
    ALTER COLUMN id_categoria_snapshot DROP NOT NULL;

COMMIT;
