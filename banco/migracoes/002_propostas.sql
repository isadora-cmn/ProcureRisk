-- 002: propostas dos fornecedores, a conferência dos requisitos e a evidência de cada valor.
-- Regra D04: o que o fornecedor não informou fica NULL. Nunca grave 0 no lugar de "não informado".
-- A situação (válida, pendente, eliminada) não é gravada: o motor de regras sempre a recalcula (D01).

CREATE TABLE propostas (
    id                       BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requisicao_id            BIGINT      NOT NULL REFERENCES requisicoes (id) ON DELETE CASCADE,
    codigo                   TEXT        NOT NULL,
    fornecedor               TEXT        NOT NULL CHECK (btrim(fornecedor) <> ''),
    cnpj                     TEXT        CHECK (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
    arquivo                  TEXT,
    preco_unitario_centavos  BIGINT      CHECK (preco_unitario_centavos >= 0),
    frete_centavos           BIGINT      CHECK (frete_centavos >= 0),
    prazo_dias               INTEGER     CHECK (prazo_dias >= 0),
    quantidade               INTEGER     CHECK (quantidade > 0),
    pagamento                TEXT,
    item_confere             BOOLEAN,
    quantidade_confere       BOOLEAN,
    confirmada               BOOLEAN     NOT NULL DEFAULT FALSE,
    excluida                 BOOLEAN     NOT NULL DEFAULT FALSE,
    motivo_exclusao          TEXT,
    criada_em                TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizada_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (requisicao_id, codigo)
);

COMMENT ON TABLE  propostas IS 'Proposta de um fornecedor para uma requisição, com os valores confirmados pelo comprador.';
COMMENT ON COLUMN propostas.codigo IS 'Identificador da proposta dentro da análise.';
COMMENT ON COLUMN propostas.cnpj IS '14 caracteres sem pontuação. Aceita o CNPJ alfanumérico (12 letras ou dígitos e 2 dígitos verificadores).';
COMMENT ON COLUMN propostas.arquivo IS 'Nome do e-mail ou anexo de onde a proposta foi lida.';
COMMENT ON COLUMN propostas.preco_unitario_centavos IS 'P da RN01, em centavos. NULL = não informado.';
COMMENT ON COLUMN propostas.frete_centavos IS 'F da RN01, em centavos. 0 = frete grátis escrito no e-mail; NULL = não informado (D04).';
COMMENT ON COLUMN propostas.prazo_dias IS 'Prazo de entrega prometido. NULL = não informado.';
COMMENT ON COLUMN propostas.item_confere IS 'NULL = ainda não conferido pelo comprador.';
COMMENT ON COLUMN propostas.excluida IS 'Exclusão explícita feita pelo comprador (CA20).';

CREATE TABLE proposta_requisitos (
    proposta_id   BIGINT NOT NULL REFERENCES propostas (id) ON DELETE CASCADE,
    requisito_id  BIGINT NOT NULL REFERENCES requisitos (id) ON DELETE CASCADE,
    situacao      TEXT   NOT NULL CHECK (situacao IN ('ok', 'incompativel')),
    PRIMARY KEY (proposta_id, requisito_id)
);

COMMENT ON TABLE proposta_requisitos IS 'Conferência de cada requisito técnico em cada proposta. Sem linha = ainda não conferido.';

CREATE TABLE evidencias (
    id           BIGINT  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    proposta_id  BIGINT  NOT NULL REFERENCES propostas (id) ON DELETE CASCADE,
    campo        TEXT    NOT NULL CHECK (campo IN ('fornecedor', 'preco', 'frete', 'prazo', 'quantidade', 'cnpj', 'pagamento')),
    trecho       TEXT,
    inicio       INTEGER CHECK (inicio >= 0),
    fim          INTEGER,
    origem       TEXT    NOT NULL CHECK (origem IN ('extrator', 'manual')),
    UNIQUE (proposta_id, campo),
    CHECK (fim IS NULL OR inicio IS NULL OR fim >= inicio)
);

COMMENT ON TABLE  evidencias IS 'De onde saiu cada valor da proposta: o trecho literal do e-mail ou a digitação manual.';
COMMENT ON COLUMN evidencias.trecho IS 'Trecho literal do e-mail. NULL quando o valor foi digitado.';
COMMENT ON COLUMN evidencias.inicio IS 'Posição inicial do trecho no texto do e-mail.';
COMMENT ON COLUMN evidencias.origem IS 'extrator = lido pela Cota ou pelas regras; manual = digitado pelo comprador.';
