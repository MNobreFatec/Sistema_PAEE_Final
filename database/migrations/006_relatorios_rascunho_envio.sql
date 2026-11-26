-- Mantém relatórios antigos como enviados e cria fluxo de rascunho para novos.

BEGIN;

ALTER TABLE public.relatorios
    ADD COLUMN status_envio VARCHAR(32) NOT NULL
        DEFAULT 'ENVIADO_COORDENACAO',
    ADD COLUMN enviado_em TIMESTAMPTZ;

UPDATE public.relatorios
SET enviado_em = criado_em
WHERE status_envio = 'ENVIADO_COORDENACAO';

ALTER TABLE public.relatorios
    ADD CONSTRAINT ck_relatorios_status_envio
        CHECK (status_envio IN ('RASCUNHO', 'ENVIADO_COORDENACAO'));

CREATE INDEX ix_relatorios_assistente_envio_data
    ON public.relatorios (id_assistente_autor, status_envio, data_relatorio DESC);

COMMIT;
