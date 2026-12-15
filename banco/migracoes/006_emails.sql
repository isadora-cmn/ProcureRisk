-- 006: e-mails no banco.
-- 1) e-mail comercial genérico das empresas (vendas@, contato@...), vindo da BrasilAPI;
-- 2) e-mails de propostas do projeto: os de exemplo (fictícios) e as propostas públicas reais
--    (publicadas por órgãos públicos, com os dados pessoais mascarados; docs/publicas.md).
-- E-mail com nome de pessoa ou de provedor gratuito (gmail, hotmail...) nunca é gravado (LGPD).

ALTER TABLE fornecedores ADD COLUMN email_comercial TEXT
    CHECK (email_comercial ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$');

COMMENT ON TABLE  fornecedores IS 'Dados cadastrais públicos do CNPJ (BrasilAPI, base da Receita Federal). Sem sócios nem telefone; e-mail só o comercial genérico.';
COMMENT ON COLUMN fornecedores.email_comercial IS 'Só e-mail genérico (vendas@, contato@, comercial@...) em domínio da própria empresa. Pode ser do escritório de contabilidade que cadastrou o CNPJ.';

CREATE TABLE emails_propostas (
    id                 BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo             TEXT        NOT NULL UNIQUE,
    requisicao_codigo  TEXT,
    fornecedor         TEXT        NOT NULL CHECK (btrim(fornecedor) <> ''),
    remetente          TEXT,
    assunto            TEXT,
    corpo              TEXT        NOT NULL DEFAULT '',
    anexo              TEXT,
    texto_anexo        TEXT,
    natureza           TEXT        NOT NULL CHECK (natureza IN ('ficticio', 'publico')),
    fonte              TEXT,
    fonte_url          TEXT,
    tema               TEXT,
    arquivo_origem     TEXT        NOT NULL,
    carregado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (natureza = 'ficticio' OR fonte_url IS NOT NULL)
);

CREATE INDEX emails_propostas_requisicao ON emails_propostas (requisicao_codigo);

COMMENT ON TABLE  emails_propostas IS 'E-mails de propostas usados pelo projeto: fictícios (exemplos) ou públicos reais com dados pessoais mascarados. E-mails reais do Gmail não entram aqui.';
COMMENT ON COLUMN emails_propostas.codigo IS 'Identificador do e-mail no projeto, ex.: 201-01-alfa ou corpus-e01.';
COMMENT ON COLUMN emails_propostas.requisicao_codigo IS 'Código da requisição, ex.: REQ-201. Liga com requisicoes.codigo; REQ-PUB e o corpus não têm requisição.';
COMMENT ON COLUMN emails_propostas.texto_anexo IS 'Texto lido do anexo (PDF, CSV ou TXT). NULL quando não há anexo ou o PDF é digitalizado (só imagem).';
COMMENT ON COLUMN emails_propostas.natureza IS 'ficticio = criado para teste; publico = publicado por órgão público (exige fonte_url).';
COMMENT ON COLUMN emails_propostas.arquivo_origem IS 'Arquivo do repositório de onde o e-mail foi carregado.';
