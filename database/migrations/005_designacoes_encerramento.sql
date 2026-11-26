-- Registra encerramentos antecipados sem apagar o histórico da designação.

BEGIN;

ALTER TABLE public.designacoes
    ADD COLUMN encerrada_em TIMESTAMPTZ;

COMMIT;
