# Banco de dados do ProcureRisk

| | |
|---|---|
| Responsável | Isadora ([@isadora-cmn](https://github.com/isadora-cmn)) |
| Banco | PostgreSQL, administrado pelo pgAdmin |
| Situação | Esquema pronto (7 migrações) e robô de coleta funcionando. A ligação com a plataforma é o próximo passo |
| Decisão | [D09: Banco de dados PostgreSQL local](../decisoes/D09-banco-postgresql.md) |

Este documento explica o banco de dados do ProcureRisk: o que ele guarda, como as tabelas se ligam, de onde vem cada dado, como funciona o **robô de coleta** e quais cuidados de privacidade e segurança o projeto segue.

## 1. Visão geral

O ProcureRisk compara propostas de fornecedores e recomenda a compra de menor custo, considerando também o risco de atraso. O banco guarda dois grupos de dados:

- **O núcleo da cotação:** requisições de compra, requisitos técnicos, propostas, a evidência de cada valor, premissas de risco e decisões.
- **Os dados de referência trazidos pelo robô de coleta:** preços que órgãos públicos pagaram pelo mesmo item, dados cadastrais dos fornecedores na Receita Federal e os e-mails de propostas que o projeto usa.

### Por que PostgreSQL

Antes do banco, os dados ficavam espalhados: análises no navegador (`localStorage`), contas num arquivo JSON e preços públicos num cache que sumia quando o servidor reiniciava. Sem um lugar único não havia histórico, e não dava para cruzar uma compra com as anteriores. O PostgreSQL junta tudo, tem tipos exatos para dinheiro (`BIGINT` e `NUMERIC`, nunca `float`) e é administrado pelo pgAdmin. As alternativas avaliadas estão na decisão [D09](../decisoes/D09-banco-postgresql.md).

### O banco é opcional

A plataforma continua funcionando sem banco. A demo online não tem servidor e segue usando o navegador. O acesso ao PostgreSQL usa o pacote `psycopg`, instalado só por quem quer o banco (`pip install -e ".[banco]"`). O resto do projeto usa apenas a biblioteca padrão do Python.

### Em números

| | |
|---|---|
| Tabelas | 11 (10 de dados e 1 de controle das migrações) |
| Migrações | 7 |
| Preços públicos reais coletados | 48 (30 do termo-higrômetro e 18 do pirômetro) |
| Fornecedores consultados na Receita | 34 |
| E-mails de propostas | 164 (15 públicos reais e 149 fictícios) |
| Requisições de exemplo | 9, marcadas como fictícias |
| Testes automáticos do banco e do robô | 62 |

<sub>Coleta feita em 15/12/2026. O banco não vai para o Git: quem rodar o robô monta o seu, com os dados do dia.</sub>

## 2. Arquitetura

```mermaid
flowchart LR
    subgraph fontes["Fontes de dados"]
        compras["Compras.gov.br<br/>preços pagos pelo governo"]
        brasilapi["BrasilAPI<br/>CNPJ na Receita Federal"]
        exemplos["Pasta exemplos/<br/>requisições e e-mails do projeto"]
    end

    robo{{"Robô de coleta<br/>cotacao/coleta.py"}}
    filtro["Filtro de privacidade<br/>tira CPF, nomes de pessoas,<br/>sócios e telefones"]
    banco[("PostgreSQL<br/>11 tabelas")]
    migracoes["Migrações SQL<br/>banco/migracoes/"]
    pgadmin["pgAdmin<br/>consultas e DER"]
    plataforma["Plataforma e API<br/>site/servidor.py"]

    compras --> robo
    brasilapi --> robo
    exemplos --> robo
    robo --> filtro --> banco
    migracoes -->|criam e atualizam as tabelas| banco
    pgadmin --- banco
    banco -.->|próximo passo| plataforma
```

Como os dados chegam ao banco:

1. As **migrações** criam e atualizam as tabelas. Cada uma roda uma única vez e fica registrada.
2. O **robô de coleta** busca os dados nas fontes, passa tudo pelo filtro de privacidade e grava no banco.
3. O **pgAdmin** serve para consultar os dados e gerar o DER.
4. A **plataforma** ainda busca os preços direto nas APIs e guarda as análises no navegador. Ligar a plataforma ao banco é o próximo passo ([seção 14](#14-limitações-e-próximos-passos)).

| Arquivo | Papel |
|---|---|
| `cotacao/banco.py` | Conexão, migrações e o comando `python -m cotacao.banco` |
| `cotacao/coleta.py` | Robô de coleta: preços, fornecedores e o comando `python -m cotacao.coleta` |
| `cotacao/coleta_emails.py` | Parte do robô que carrega as requisições e os e-mails do projeto |
| `banco/migracoes/*.sql` | O esquema do banco, em ordem |
| `tests/test_banco.py`, `tests/test_coleta.py`, `tests/test_coleta_emails.py` | Testes automáticos |
