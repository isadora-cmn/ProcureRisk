-- 011: análise apagada fica marcada, sem o conteúdo, para sumir também do navegador da outra pessoa
-- e não voltar ao banco. Não edite esta migração depois de aplicada: crie uma nova.

ALTER TABLE analises ADD COLUMN apagada_em TIMESTAMPTZ;

COMMENT ON COLUMN analises.apagada_em IS 'Quando foi apagada. A linha fica só com o id, para os outros navegadores apagarem a cópia deles. NULL = ativa.';
