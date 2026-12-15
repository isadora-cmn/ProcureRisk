-- 008: registro de eventos do Chronos (specs/004-chronos-melhorias), só de acréscimo.
-- Cada linha é um evento que o navegador já gravou no registro local (tempo.js).
-- Nada é alterado nem apagado depois de gravado: o gatilho abaixo recusa UPDATE, DELETE e TRUNCATE.
-- Eventos de exemplos fictícios entram com natureza 'ficticio' e nunca se misturam com os reais.

CREATE TABLE eventos_analise (
    id                TEXT        PRIMARY KEY,
    analise_id        TEXT        NOT NULL,
    seq               INTEGER     NOT NULL CHECK (seq > 0),
    tipo              TEXT        NOT NULL,
    origem            TEXT        NOT NULL CHECK (origem IN ('registrado', 'demonstracao')),
    natureza          TEXT        NOT NULL CHECK (natureza IN ('real', 'ficticio')),
    data_conhecimento TIMESTAMPTZ NOT NULL,
    data_efetiva      TIMESTAMPTZ,
    autor             TEXT,
    versao_regras     TEXT,
    dados             JSONB       NOT NULL,
    gravado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (analise_id, seq)
);

CREATE INDEX eventos_analise_por_analise ON eventos_analise (analise_id, seq);

CREATE FUNCTION eventos_analise_so_acrescimo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'eventos_analise é só de acréscimo: % não é permitido', TG_OP;
END
$$;

CREATE TRIGGER eventos_analise_sem_alterar BEFORE UPDATE OR DELETE ON eventos_analise
    FOR EACH ROW EXECUTE FUNCTION eventos_analise_so_acrescimo();
CREATE TRIGGER eventos_analise_sem_truncar BEFORE TRUNCATE ON eventos_analise
    FOR EACH STATEMENT EXECUTE FUNCTION eventos_analise_so_acrescimo();

COMMENT ON TABLE eventos_analise IS 'Registro de eventos do Chronos (só acréscimo). dados = o evento completo como o navegador gravou. Filtre por natureza antes de qualquer análise.';
