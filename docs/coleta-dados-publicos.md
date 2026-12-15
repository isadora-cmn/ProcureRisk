# Robô de coleta de dados públicos reais

O **robô de coleta** (`cotacao/coleta.py` e `cotacao/coleta_emails.py`) é um programa que junta no banco (D09) três fontes de dados: duas APIs públicas, que dizem quanto o governo pagou por cada item e quem vendeu, e os e-mails de propostas que o próprio projeto já usa. Ele só roda quando alguém dá o comando, e pode rodar de novo quando quiser, sem duplicar nada.

## Como o robô funciona

1. **Recebe os códigos CATMAT** dos itens que vão ser pesquisados.
2. **Pergunta ao Compras.gov.br** os preços pagos por órgãos públicos para cada código, página por página, com uma pausa entre as perguntas.
3. **Filtra as respostas:** descarta preço zerado ou de outro código e tira os dados pessoais (CPF e nome de pessoa física, CPF no nome de MEI).
4. **Grava em `precos_publicos`**, com o link da consulta e a data. Registro que já estava no banco não é duplicado.
5. **Pergunta à BrasilAPI** os dados de cada CNPJ que apareceu nesses preços e ainda não está no banco.
6. **Grava em `fornecedores`** só os dados da empresa, sem sócios nem telefone. Do e-mail, só o comercial genérico (`vendas@`, `contato@`...) em domínio da própria empresa.
7. **Mostra o resumo:** quantos preços por item e a mediana.
8. **Carrega os e-mails do projeto:** lê as requisições (`requisicao.json`) e os e-mails de propostas da pasta `exemplos/`, com o texto dos anexos, e grava em `requisicoes` e `emails_propostas`.

O que o robô guarda:

| Tabela | Fonte | O que guarda |
|---|---|---|
| `precos_publicos` | [Compras.gov.br, Dados Abertos](https://dadosabertos.compras.gov.br/), módulo Pesquisa de Preço | Preço unitário pago por órgãos públicos para um código CATMAT, com órgão, UF, data, fornecedor e marca |
| `fornecedores` | [BrasilAPI, CNPJ](https://brasilapi.com.br/) (dados públicos da Receita Federal) | Situação cadastral, abertura, porte, atividade (CNAE), município e e-mail comercial genérico dos fornecedores que apareceram nos preços |
| `requisicoes` | Arquivos `requisicao.json` de `exemplos/` | As requisições de exemplo (REQ-001, REQ-002, REQ-201 a REQ-203, REQ-301 a REQ-304) |
| `emails_propostas` | Pasta `exemplos/` | 164 e-mails de propostas: 149 fictícios e 15 propostas públicas reais (com fonte e dados pessoais mascarados), com o texto dos anexos |

Os dados são **referência, nunca regra** (D08): mostram quanto o governo pagou, não o "preço justo", e não mudam o ranking.

## Como rodar o robô

Com o banco configurado (`.env`) e em dia (`python -m cotacao.banco migrar`):

```bash
python -m cotacao.coleta precos 464619          # preços do termo-higrômetro digital
python -m cotacao.coleta fornecedores           # CNPJs que apareceram nesses preços
python -m cotacao.coleta resumo                 # quantos preços e a mediana por CATMAT
python -m cotacao.coleta emails                 # requisições e e-mails de propostas do projeto
python -m cotacao.coleta fornecedores --atualizar   # consulta de novo os já cadastrados (traz o e-mail comercial)
```

- `precos` aceita vários códigos de uma vez e lê até 3 páginas de 100 registros por código (`--paginas` muda isso).
- `fornecedores` consulta até 50 CNPJs por vez (`--limite`).
- Pode rodar de novo quando quiser: o que já foi coletado não é duplicado, e o fornecedor já existente é atualizado.
- Há uma pausa de 1 segundo entre as chamadas, para não sobrecarregar as APIs do governo.

## Que itens coletar

Os itens das demonstrações do projeto, para que a comparação com o preço público faça sentido:

| Item | Onde aparece | Código CATMAT |
|---|---|---|
| Termo-higrômetro digital | `exemplos/pendencia` | 464619 |
| Pirômetro | README (teste da busca de preços) | 255181 |
| Sensor de temperatura PT100 com transmissor 4-20 mA | REQ-201, REQ-301 | a definir |
| Luva nitrílica de proteção química (par) | REQ-202, REQ-302 | a definir |
| Rolamento rígido de esferas 6205-2RS | REQ-203, REQ-303 | a definir |
| Cabo flexível PP 3 x 2,5 mm² 750 V (metro) | REQ-304 | a definir |

Para achar um código: pesquise a descrição no [Catálogo do Compras.gov.br](https://catalogo.compras.gov.br/cnbs-web/busca), escolha as características e anote o código do item. Um mesmo produto pode ter vários códigos (por tamanho, material, tensão); escolha o mais próximo da requisição.

## Privacidade (LGPD)

- **Só dados de empresas.** Quando o fornecedor da compra é pessoa física (CPF), o preço é guardado, mas o nome vira "Pessoa física (dado pessoal omitido)" e o CPF não é gravado em lugar nenhum.
- **MEI:** o nome de um MEI costuma terminar com o CPF do dono. Esses dígitos são removidos na coleta.
- **BrasilAPI:** sócios (`qsa`) e telefones vêm na resposta, mas nunca são gravados. O e-mail só é gravado quando é uma caixa de setor (`vendas@`, `contato@`, `comercial@`, `orcamento@`...) num domínio da própria empresa. E-mail com nome de pessoa (`joao.silva@empresa`) ou de provedor gratuito (Gmail, Hotmail, Outlook, Yahoo, UOL...) identifica alguém e é descartado. O e-mail da Receita pode ser do escritório de contabilidade que registrou o CNPJ.
- **E-mails de propostas:** só entram os do projeto, que são fictícios ou públicos com os dados pessoais já mascarados (`docs/publicas.md`). E-mails reais do Gmail não vão para o banco, porque trazem informação comercial sigilosa.
- O banco e os dumps não vão para o Git (`.gitignore`).

## Consultas úteis (Query Tool do pgAdmin)

Preços de um item, do mais recente ao mais antigo:

```sql
SELECT data_resultado, orgao, uf, fornecedor_nome, marca, preco_unitario
FROM precos_publicos
WHERE catmat = '464619'
ORDER BY data_resultado DESC;
```

Mediana pública exata (sem `float`) para cada requisição que tem CATMAT:

```sql
SELECT r.codigo, r.item,
       (percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario)
      + percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario DESC)) / 2 AS mediana_publica,
       count(*) AS amostra
FROM requisicoes r
JOIN precos_publicos p ON p.catmat = r.catmat
GROUP BY r.codigo, r.item;
```

Fornecedores que venderam para o governo e a situação deles na Receita:

```sql
SELECT f.razao_social, f.situacao, f.porte, f.uf, count(*) AS vendas
FROM precos_publicos p
JOIN fornecedores f ON f.cnpj = p.fornecedor_cnpj
GROUP BY f.razao_social, f.situacao, f.porte, f.uf
ORDER BY vendas DESC;
```

E-mails de propostas de uma requisição:

```sql
SELECT codigo, fornecedor, assunto, natureza, anexo
FROM emails_propostas
WHERE requisicao_codigo = 'REQ-201'
ORDER BY codigo;
```

Requisição, propostas recebidas e mediana pública exata do mesmo item (sem `float`, como em `coleta.resumo`), tudo junto:

```sql
SELECT r.codigo, r.item,
       (SELECT count(*) FROM emails_propostas e WHERE e.requisicao_codigo = r.codigo) AS emails_de_propostas,
       (SELECT (percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario)
              + percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario DESC)) / 2
        FROM precos_publicos p WHERE p.catmat = r.catmat) AS mediana_publica
FROM requisicoes r
ORDER BY r.codigo;
```

## Limites

- A amostra depende do que os órgãos registraram; itens muito específicos podem ter poucos preços.
- Preços de anos diferentes não são corrigidos pela inflação.
- Se uma fonte estiver fora do ar, a coleta avisa e segue para o próximo código; nada do que já estava no banco é apagado.

## Fictício separado do real

As requisições dos exemplos que o comando `emails` carrega ficam com `natureza = 'ficticio'` (migração 007).
Requisições cadastradas de verdade ficam `real`. Antes de qualquer análise, filtre por `natureza = 'real'`.
Nos e-mails, a mesma separação está em `emails_propostas.natureza`.
