-- 001: requisições de compra e seus requisitos técnicos.
-- Uma requisição é o pedido interno: o que comprar, quanto e em quantos dias no máximo
-- (design.md, seção 4). Não edite esta migração depois de aplicada: crie uma nova.

CREATE TABLE requisicoes (
    id                 BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo             TEXT        NOT NULL UNIQUE,
    item               TEXT        NOT NULL CHECK (btrim(item) <> ''),
    quantidade         INTEGER     NOT NULL CHECK (quantidade > 0),
    prazo_maximo_dias  INTEGER     NOT NULL CHECK (prazo_maximo_dias >= 0),
    catmat             TEXT        CHECK (catmat ~ '^[0-9]{1,9}$'),
    criada_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizada_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  requisicoes IS 'Pedido interno de compra: item, quantidade e prazo máximo de entrega.';
COMMENT ON COLUMN requisicoes.codigo IS 'Código mostrado na plataforma e usado no assunto dos e-mails, ex.: REQ-001.';
COMMENT ON COLUMN requisicoes.prazo_maximo_dias IS 'Proposta com prazo acima deste valor é eliminada (RN02).';
COMMENT ON COLUMN requisicoes.catmat IS 'Código CATMAT (opcional), usado para buscar preços públicos de referência.';

CREATE TABLE requisitos (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requisicao_id  BIGINT NOT NULL REFERENCES requisicoes (id) ON DELETE CASCADE,
    codigo         TEXT   NOT NULL,
    nome           TEXT   NOT NULL CHECK (btrim(nome) <> ''),
    UNIQUE (requisicao_id, codigo)
);

COMMENT ON TABLE  requisitos IS 'Requisitos técnicos da requisição. Incompatibilidade confirmada elimina a proposta (RN02).';
COMMENT ON COLUMN requisitos.codigo IS 'Identificador usado na tela, ex.: r1.';
COMMENT ON COLUMN requisitos.nome IS 'Descrição do requisito, ex.: Alimentação 9 V.';
