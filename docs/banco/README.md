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
