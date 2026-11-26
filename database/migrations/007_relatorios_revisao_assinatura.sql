-- Registra a decisão da coordenação e a assinatura final do assistente.

BEGIN;

ALTER TABLE public.relatorios
    DROP CONSTRAINT ck_relatorios_status_envio;

ALTER TABLE public.relatorios
    ADD COLUMN id_coordenador_revisor BIGINT
        REFERENCES public.usuarios (id_usuario) ON DELETE SET NULL,
    ADD COLUMN coordenador_revisou_em TIMESTAMPTZ,
    ADD COLUMN parecer_coordenacao TEXT,
    ADD COLUMN assistente_assinou_em TIMESTAMPTZ;

ALTER TABLE public.relatorios
    ADD CONSTRAINT ck_relatorios_status_envio
        CHECK (
            status_envio IN (
                'RASCUNHO',
                'ENVIADO_COORDENACAO',
                'AGUARDANDO_ASSINATURA_ASSISTENTE',
                'FINALIZADO'
            )
        );

CREATE INDEX ix_relatorios_status_data
    ON public.relatorios (status_envio, data_relatorio DESC);

COMMIT;
