-- 009: o preço público guarda quando chegou ao banco e quando foi visto pela última vez
-- (revisão do PR #8). coletado_em volta a ser só a chegada; visto_em é renovado
-- a cada coleta do robô ou consulta da plataforma que traz o mesmo preço.

ALTER TABLE precos_publicos ADD COLUMN visto_em TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE precos_publicos SET visto_em = coletado_em;

COMMENT ON COLUMN precos_publicos.coletado_em IS 'Quando o preço entrou no banco pela primeira vez (robô de coleta ou plataforma).';
COMMENT ON COLUMN precos_publicos.visto_em IS 'Última vez que o robô ou a plataforma recebeu esse preço da fonte. Decide se o preço está recente (7 dias).';
