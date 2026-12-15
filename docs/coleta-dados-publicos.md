# Robô de coleta de dados públicos reais

O **robô de coleta** (`cotacao/coleta.py`) é um programa que pergunta a duas APIs públicas quanto o governo pagou por cada item e quem vendeu, e grava as respostas no banco (D09). Ele só roda quando alguém dá o comando, e pode rodar de novo quando quiser, sem duplicar nada.

## Como o robô funciona

1. **Recebe os códigos CATMAT** dos itens que vão ser pesquisados.
2. **Pergunta ao Compras.gov.br** os preços pagos por órgãos públicos para cada código, página por página, com uma pausa entre as perguntas.
3. **Filtra as respostas:** descarta preço zerado ou de outro código e tira os dados pessoais (CPF e nome de pessoa física, CPF no nome de MEI).
4. **Grava em `precos_publicos`**, com o link da consulta e a data. Registro que já estava no banco não é duplicado.
5. **Pergunta à BrasilAPI** os dados de cada CNPJ que apareceu nesses preços e ainda não está no banco.
6. **Grava em `fornecedores`** só os dados da empresa, sem sócios, e-mail ou telefone.
7. **Mostra o resumo:** quantos preços por item e a mediana.

O robô guarda dois tipos de dado público real, das mesmas fontes que a plataforma já consulta:

| Tabela | Fonte | O que guarda |
|---|---|---|
| `precos_publicos` | [Compras.gov.br, Dados Abertos](https://dadosabertos.compras.gov.br/), módulo Pesquisa de Preço | Preço unitário pago por órgãos públicos para um código CATMAT, com órgão, UF, data, fornecedor e marca |
| `fornecedores` | [BrasilAPI, CNPJ](https://brasilapi.com.br/) (dados públicos da Receita Federal) | Situação cadastral, abertura, porte, atividade (CNAE) e município dos fornecedores que apareceram nos preços |

Os dados são **referência, nunca regra** (D08): mostram quanto o governo pagou, não o "preço justo", e não mudam o ranking.

## Como rodar o robô

Com o banco configurado (`.env`) e em dia (`python -m cotacao.banco migrar`):

```bash
python -m cotacao.coleta precos 464619          # preços do termo-higrômetro digital
python -m cotacao.coleta fornecedores           # CNPJs que apareceram nesses preços
python -m cotacao.coleta resumo                 # quantos preços e a mediana por CATMAT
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
- **BrasilAPI:** sócios (`qsa`), e-mails e telefones vêm na resposta, mas nunca são gravados.
- O banco e os dumps não vão para o Git (`.gitignore`).

## Consultas úteis (Query Tool do pgAdmin)

Preços de um item, do mais recente ao mais antigo:

```sql
SELECT data_resultado, orgao, uf, fornecedor_nome, marca, preco_unitario
FROM precos_publicos
WHERE catmat = '464619'
ORDER BY data_resultado DESC;
```

Mediana pública para cada requisição que tem CATMAT:

```sql
SELECT r.codigo, r.item,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY p.preco_unitario) AS mediana_publica,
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

## Limites

- A amostra depende do que os órgãos registraram; itens muito específicos podem ter poucos preços.
- Preços de anos diferentes não são corrigidos pela inflação.
- Se uma fonte estiver fora do ar, a coleta avisa e segue para o próximo código; nada do que já estava no banco é apagado.
