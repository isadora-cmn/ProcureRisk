-- 003: premissas de risco de atraso e registro de decisões.
-- p e L são informados pelo comprador, com fonte (D05). Nada aqui é inferido pela IA.

CREATE TABLE premissas_risco (
    proposta_id           BIGINT       PRIMARY KEY REFERENCES propostas (id) ON DELETE CASCADE,
    probabilidade_atraso  NUMERIC(5,4) CHECK (probabilidade_atraso BETWEEN 0 AND 1),
    perda_centavos        BIGINT       CHECK (perda_centavos >= 0),
    fonte                 TEXT,
    natureza              TEXT         NOT NULL DEFAULT 'Hipótese' CHECK (natureza IN ('Hipótese', 'Histórico')),
    informada_em          TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE  premissas_risco IS 'Premissas para E = D + p × L (RN04). O ranking econômico só aparece quando p, L e fonte estão preenchidos em todas as válidas (RN05).';
COMMENT ON COLUMN premissas_risco.probabilidade_atraso IS 'p: chance de atrasar, entre 0 e 1. NULL = ainda não informada.';
COMMENT ON COLUMN premissas_risco.perda_centavos IS 'L: perda se atrasar, em centavos. NULL = ainda não informada.';
COMMENT ON COLUMN premissas_risco.natureza IS 'Hipótese (cenário) ou Histórico (dado medido).';

CREATE TABLE decisoes (
    id             BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo         TEXT        NOT NULL UNIQUE,
    data           DATE        NOT NULL DEFAULT current_date,
    status         TEXT        NOT NULL CHECK (status IN ('Proposta', 'Adotada', 'Substituída', 'Registrada')),
    titulo         TEXT        NOT NULL CHECK (btrim(titulo) <> ''),
    contexto       TEXT,
    decisao        TEXT        NOT NULL,
    alternativas   TEXT,
    consequencias  TEXT,
    responsavel    TEXT,
    origem         TEXT,
    requisicao_id  BIGINT      REFERENCES requisicoes (id) ON DELETE SET NULL,
    criada_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  decisoes IS 'Decisões do projeto (D01, D02...) e decisões de compra registradas na plataforma.';
COMMENT ON COLUMN decisoes.codigo IS 'D01 a D09 para decisões do projeto; R01-XXX para as registradas na plataforma.';
COMMENT ON COLUMN decisoes.status IS 'Registrada é usada nas decisões de compra.';
COMMENT ON COLUMN decisoes.requisicao_id IS 'Preenchido nas decisões de compra. NULL nas decisões do projeto.';
