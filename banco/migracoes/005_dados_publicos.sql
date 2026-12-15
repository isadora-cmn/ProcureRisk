-- 005: dados públicos reais de referência (D08): fornecedores e preços pagos por órgãos públicos.
-- Coletados por cotacao/coleta.py (docs/coleta-dados-publicos.md). Só dados de empresas:
-- nada de sócios, CPF, e-mail ou telefone. São referência e nunca mudam o ranking.

CREATE TABLE fornecedores (
    cnpj            TEXT        PRIMARY KEY CHECK (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
    razao_social    TEXT,
    nome_fantasia   TEXT,
    situacao        TEXT,
    data_situacao   DATE,
    data_abertura   DATE,
    porte           TEXT,
    cnae_codigo     TEXT,
    cnae_descricao  TEXT,
    municipio       TEXT,
    uf              TEXT        CHECK (uf ~ '^[A-Z]{2}$'),
    fonte_url       TEXT        NOT NULL,
    consultado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  fornecedores IS 'Dados cadastrais públicos do CNPJ (BrasilAPI, base da Receita Federal). Sem sócios, e-mail ou telefone.';
COMMENT ON COLUMN fornecedores.razao_social IS 'Nome da empresa. Dígitos de CPF no fim do nome de um MEI são removidos na coleta.';
COMMENT ON COLUMN fornecedores.situacao IS 'Situação cadastral na Receita, ex.: ATIVA, BAIXADA, INAPTA.';
COMMENT ON COLUMN fornecedores.consultado_em IS 'Quando a BrasilAPI foi consultada pela última vez.';

CREATE TABLE precos_publicos (
    id               BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    catmat           TEXT        NOT NULL CHECK (catmat ~ '^[0-9]{1,9}$'),
    descricao_item   TEXT,
    preco_unitario   NUMERIC     NOT NULL CHECK (preco_unitario > 0),
    quantidade       NUMERIC     CHECK (quantidade > 0),
    unidade          TEXT,
    fornecedor_cnpj  TEXT        CHECK (fornecedor_cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
    fornecedor_nome  TEXT,
    marca            TEXT,
    orgao            TEXT,
    uasg             TEXT,
    municipio        TEXT,
    uf               TEXT        CHECK (uf ~ '^[A-Z]{2}$'),
    data_compra      DATE,
    data_resultado   DATE,
    id_compra        TEXT,
    chave_origem     TEXT        NOT NULL UNIQUE,
    fonte_url        TEXT        NOT NULL,
    coletado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX precos_publicos_catmat ON precos_publicos (catmat);
CREATE INDEX precos_publicos_fornecedor ON precos_publicos (fornecedor_cnpj);

COMMENT ON TABLE  precos_publicos IS 'Preço unitário pago por um órgão público para um código CATMAT (Compras.gov.br, Pesquisa de Preço). Referência, não preço justo (D08).';
COMMENT ON COLUMN precos_publicos.catmat IS 'Código do Catálogo de Materiais. Liga com requisicoes.catmat.';
COMMENT ON COLUMN precos_publicos.preco_unitario IS 'Em reais, exatamente como a fonte publicou (NUMERIC sem limite de casas, nunca float). Itens baratos podem vir com mais de 2 casas.';
COMMENT ON COLUMN precos_publicos.fornecedor_cnpj IS 'NULL quando o fornecedor é pessoa física ou estrangeiro. Sem chave estrangeira de propósito: o preço é gravado antes de o CNPJ ser consultado.';
COMMENT ON COLUMN precos_publicos.fornecedor_nome IS 'Para pessoa física fica "Pessoa física (dado pessoal omitido)".';
COMMENT ON COLUMN precos_publicos.chave_origem IS 'Identifica o registro na fonte. Coletar de novo não duplica a linha.';
COMMENT ON COLUMN precos_publicos.fonte_url IS 'Consulta exata que trouxe o registro, para conferência.';
