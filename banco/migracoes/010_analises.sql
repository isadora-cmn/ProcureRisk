-- 010: análises da plataforma guardadas no banco, para a dupla ver as mesmas análises.
-- Guarda o documento inteiro da tela (rascunho ou completo), porque as tabelas do núcleo
-- (001 a 003) só aceitam requisição completa. CPF, telefone e e-mail chegam mascarados
-- (cotacao/analises_banco.py). Não edite esta migração depois de aplicada: crie uma nova.

CREATE TABLE analises (
    id             TEXT        PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
    modo           TEXT        NOT NULL CHECK (modo IN ('simulados', 'reais')),
    documento      JSONB       NOT NULL CHECK (jsonb_typeof(documento) = 'object'),
    versao         INTEGER     NOT NULL DEFAULT 1 CHECK (versao > 0),
    criada_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizada_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX analises_por_modo ON analises (modo, atualizada_em DESC);

COMMENT ON TABLE analises IS 'Análises da plataforma (requisição, propostas, riscos e passo), como estão na tela. Rascunho também entra.';
COMMENT ON COLUMN analises.id IS 'Mesmo id do navegador, ex.: EX-M4K2P9ABC.';
COMMENT ON COLUMN analises.modo IS 'simulados = e-mails criados pela dupla para testar; reais = propostas públicas. Os dois nunca se misturam.';
COMMENT ON COLUMN analises.documento IS 'A análise inteira em JSON, com CPF, telefone e e-mail trocados por pontos do mesmo tamanho.';
COMMENT ON COLUMN analises.versao IS 'Sobe 1 a cada gravação. Quem grava com versão velha recebe conflito, para não apagar a mudança da outra pessoa.';
