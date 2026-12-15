# D09: Banco de dados PostgreSQL local

| | |
|---|---|
| Data | 15/12/2026 |
| Situação | Adotada |
| Responsável | Isadora (@isadora-cmn) |
| Combinada com | Alessandra Vaz (@vaz-123ale) |
| Substitui em parte | Tech Design §3 e §7 (linha "JSON local × PostgreSQL") |

## Contexto

Hoje os dados da plataforma ficam espalhados:

- análises e decisões no `localStorage` do navegador (`site/assets/js/app/dados.js`);
- contas em `~/.procurerisk/usuarios.json` (`cotacao/acesso.py`);
- preços do Compras.gov.br num cache em memória de 10 minutos (`site/servidor.py`), que some quando o servidor reinicia.

Assim não há histórico: não dá para comparar uma compra com as anteriores, nem montar o histórico de atrasos por fornecedor que está nos próximos passos (`docs/plataforma.md`, seção 12). O Tech Design já previa PostgreSQL depois da validação do laboratório.

## Decisão

1. Usar **PostgreSQL** local, administrado pelo **pgAdmin**.
2. O Python acessa o banco pelo **psycopg 3**, instalado como dependência **opcional** (`pip install -e ".[banco]"`). O núcleo continua usando só a biblioteca padrão.
3. O esquema fica versionado em **migrações SQL numeradas** em `banco/migracoes/` (`001_...sql`, `002_...sql`). Cada arquivo roda uma vez, inteiro ou nada, e fica registrado na tabela `migracoes_aplicadas`. Os mesmos arquivos podem ser abertos no Query Tool do pgAdmin.
4. A conexão vem da variável `DATABASE_URL`, no ambiente ou no `.env` (que nunca vai para o Git).

## Regras do banco

- **Campo não informado é `NULL`, nunca 0** (D04). Frete grátis escrito no e-mail é 0; frete "a combinar" é `NULL`.
- **Dinheiro em centavos inteiros** (`BIGINT`), nunca `float`, para bater com o arredondamento HALF_UP da RN01.
- **A situação da proposta não é gravada.** Válida, pendente ou eliminada é sempre recalculada pelo motor de regras a partir dos dados confirmados (D01).
- **Sem dados pessoais:** nada de sócios, CPF ou contato pessoal de vendedor.
- **O banco, dumps e backups nunca vão para o Git**, porque guardam propostas comerciais reais.
- **Tudo continua funcionando sem banco.** A demo da Vercel não tem servidor e segue usando o `localStorage`.

## Alternativas consideradas

| Alternativa | Por que não agora |
|---|---|
| SQLite | Não pede servidor, mas a dupla quer usar o pgAdmin e o Tech Design já apontava PostgreSQL |
| Continuar com `localStorage` e JSON | Sem histórico, sem consultas entre análises e sem colaboração |

## Consequências

- Para usar o banco é preciso instalar o PostgreSQL e o psycopg. Sem eles, nada muda para quem usa a plataforma.
- Os testes do banco só rodam com `DATABASE_URL_TESTE` definida. Sem ela, são pulados e os outros testes continuam passando.
- Toda mudança de tabela entra como uma migração nova. Uma migração já aplicada nunca é editada.

## Documentação

A documentação completa do banco (DER, dicionário de dados, robô de coleta, LGPD e segurança) está em [docs/banco](../banco/README.md).
