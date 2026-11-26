-- Guarda o PDF mais recente do fluxo de assinatura de cada relatório.

BEGIN;

ALTER TABLE public.relatorios
    ADD COLUMN assinatura_arquivo_bucket TEXT,
    ADD COLUMN assinatura_arquivo_path TEXT,
    ADD COLUMN assinatura_arquivo_nome TEXT,
    ADD COLUMN assinatura_arquivo_tamanho BIGINT,
    ADD COLUMN assinatura_arquivo_sha256 TEXT,
    ADD COLUMN assinatura_arquivo_enviado_por BIGINT
        REFERENCES public.usuarios (id_usuario) ON DELETE SET NULL,
    ADD COLUMN assinatura_arquivo_etapa VARCHAR(40),
    ADD COLUMN assinatura_arquivo_enviado_em TIMESTAMPTZ;

ALTER TABLE public.relatorios
    ADD CONSTRAINT ck_relatorios_arquivo_assinatura
        CHECK (
            (
                assinatura_arquivo_bucket IS NULL
                AND assinatura_arquivo_path IS NULL
                AND assinatura_arquivo_nome IS NULL
                AND assinatura_arquivo_tamanho IS NULL
                AND assinatura_arquivo_sha256 IS NULL
                AND assinatura_arquivo_enviado_por IS NULL
                AND assinatura_arquivo_etapa IS NULL
                AND assinatura_arquivo_enviado_em IS NULL
            )
            OR
            (
                assinatura_arquivo_bucket IS NOT NULL
                AND assinatura_arquivo_path IS NOT NULL
                AND assinatura_arquivo_nome IS NOT NULL
                AND assinatura_arquivo_tamanho IS NOT NULL
                AND assinatura_arquivo_tamanho > 0
                AND assinatura_arquivo_sha256 IS NOT NULL
                AND assinatura_arquivo_etapa IS NOT NULL
                AND assinatura_arquivo_etapa IN (
                    'RASCUNHO',
                    'ENVIADO_COORDENACAO',
                    'AGUARDANDO_ASSINATURA_ASSISTENTE'
                )
                AND assinatura_arquivo_enviado_em IS NOT NULL
            )
        );

COMMIT;
