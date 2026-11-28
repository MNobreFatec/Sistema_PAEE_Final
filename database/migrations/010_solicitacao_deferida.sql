BEGIN;

UPDATE public.formularios AS formulario
SET status = 'EM_PREENCHIMENTO',
    atualizado_em = NOW()
FROM public.solicitacoes AS solicitacao
WHERE solicitacao.id_solicitacao = formulario.id_solicitacao
  AND solicitacao.status IN ('EM_PREENCHIMENTO', 'AGUARDANDO_ASSINATURAS')
  AND formulario.status IN ('RASCUNHO', 'AGUARDANDO_ASSINATURAS')
  AND NOT EXISTS (
      SELECT 1
      FROM public.assinaturas_formulario AS assinatura
      WHERE assinatura.id_formulario = formulario.id_formulario
  );

UPDATE public.solicitacoes AS solicitacao
SET status = 'EM_PREENCHIMENTO',
    atualizado_em = NOW()
WHERE solicitacao.status = 'AGUARDANDO_ASSINATURAS'
  AND NOT EXISTS (
      SELECT 1
      FROM public.assinaturas_formulario AS assinatura
      JOIN public.formularios AS formulario
        ON formulario.id_formulario = assinatura.id_formulario
      WHERE formulario.id_solicitacao = solicitacao.id_solicitacao
  );

ALTER TABLE public.solicitacoes
    DROP CONSTRAINT ck_solicitacoes_status;

ALTER TABLE public.solicitacoes
    ADD CONSTRAINT ck_solicitacoes_status
    CHECK (status IN (
        'ABERTA',
        'EM_ANALISE',
        'EM_PREENCHIMENTO',
        'AGUARDANDO_ASSINATURAS',
        'APROVADA',
        'CONCLUIDA',
        'DEFERIDA',
        'INDEFERIDA'
    ));

COMMIT;
