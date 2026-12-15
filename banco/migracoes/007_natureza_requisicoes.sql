-- 007: requisição fictícia nunca se mistura com real (constituição; Spatial Intelligence §16).
-- As requisições dos exemplos carregadas pelo robô de coleta ficam 'ficticio'; as demais, 'real'.

ALTER TABLE requisicoes ADD COLUMN natureza TEXT NOT NULL DEFAULT 'real'
    CHECK (natureza IN ('real', 'ficticio'));

COMMENT ON COLUMN requisicoes.natureza IS 'real = cadastrada pela empresa; ficticio = exemplo do projeto (python -m cotacao.coleta emails). Filtre por natureza antes de qualquer análise.';
