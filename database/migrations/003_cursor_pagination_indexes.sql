BEGIN;

CREATE INDEX IF NOT EXISTS ix_relatorios_assistente_cursor
    ON public.relatorios
       (id_assistente_autor, data_relatorio DESC, public_id DESC);
CREATE INDEX IF NOT EXISTS ix_feedbacks_cursor
    ON public.feedbacks (criado_em DESC, public_id DESC);

COMMIT;
