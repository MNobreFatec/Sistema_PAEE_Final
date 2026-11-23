-- Marca contas provisionadas com senha temporária para troca no primeiro acesso.
BEGIN;

ALTER TABLE public.usuarios
    ADD COLUMN troca_senha_obrigatoria BOOLEAN NOT NULL DEFAULT FALSE;

COMMIT;
