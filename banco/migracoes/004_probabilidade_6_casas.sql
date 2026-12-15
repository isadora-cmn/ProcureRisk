-- 004: probabilidade de atraso com 6 casas decimais.
-- A plataforma (regras.js) e o motor (cotacao/risk.py) guardam p em milionésimos.
-- Com NUMERIC(5,4), um p como 0,123456 virava 0,1235 sem aviso e o custo esperado
-- deixava de bater com a plataforma. Aumentar a precisão não perde nenhum valor já gravado.

ALTER TABLE premissas_risco ALTER COLUMN probabilidade_atraso TYPE NUMERIC(7,6);

COMMENT ON COLUMN premissas_risco.probabilidade_atraso IS 'p: chance de atrasar, entre 0 e 1, com até 6 casas (milionésimos, como a plataforma). NULL = ainda não informada.';
