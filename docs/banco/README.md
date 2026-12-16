# Banco de dados do ProcureRisk

| | |
|---|---|
| Responsável | Isadora ([@isadora-cmn](https://github.com/isadora-cmn)) |
| Banco | PostgreSQL, no seu computador (pgAdmin) ou na nuvem (Supabase) |
| Situação | Esquema pronto (11 migrações), robô de coleta funcionando sozinho, registro de eventos do Chronos já gravado pela plataforma, preços públicos e fornecedores chegando à plataforma pelo banco e análises da dupla compartilhadas pelo banco. Levar as decisões para o banco é o próximo passo |
| Decisões | [D09: Banco de dados PostgreSQL local](../decisoes/D09-banco-postgresql.md) e [D10: Banco compartilhado na nuvem (Supabase)](../decisoes/D10-banco-supabase.md) |

Este documento explica o banco de dados do ProcureRisk: o que ele guarda, como as tabelas se ligam, de onde vem cada dado, como funciona o **robô de coleta** e quais cuidados de privacidade e segurança o projeto segue.

**Sumário:** [1. Visão geral](#1-visão-geral) · [2. Arquitetura](#2-arquitetura) · [3. DER](#3-der) · [4. Tabelas](#4-tabelas) · [5. Regras de negócio](#5-regras-de-negócio-garantidas-pelo-banco) · [6. Robô de coleta](#6-robô-de-coleta) · [7. Origem dos dados](#7-origem-dos-dados) · [8. Privacidade e LGPD](#8-privacidade-e-lgpd) · [9. Segurança](#9-segurança) · [10. Migrações](#10-migrações) · [11. Testes](#11-qualidade-e-testes) · [12. Como montar e rodar](#12-como-montar-e-rodar-o-banco) · [13. Consultas](#13-consultas-de-exemplo) · [14. Limitações](#14-limitações-e-próximos-passos) · [15. Glossário](#15-glossário) · [Dicionário de dados](dicionario-de-dados.md)

## 1. Visão geral

O ProcureRisk compara propostas de fornecedores e recomenda a compra de menor custo, considerando também o risco de atraso. O banco guarda dois grupos de dados:

- **O núcleo da cotação:** requisições de compra, requisitos técnicos, propostas, a evidência de cada valor, premissas de risco e decisões.
- **Os dados de referência trazidos pelo robô de coleta:** preços que órgãos públicos pagaram pelo mesmo item, dados cadastrais dos fornecedores na Receita Federal e os e-mails de propostas que o projeto usa.
- **O registro de eventos do Chronos:** cópia, só de acréscimo, de cada mudança registrada numa análise da plataforma ([SPEC-004](../../specs/004-chronos-melhorias/spec.md)).

### Por que PostgreSQL

Antes do banco, os dados ficavam espalhados: análises no navegador (`localStorage`), contas num arquivo JSON e preços públicos num cache que sumia quando o servidor reiniciava. Sem um lugar único não havia histórico, e não dava para cruzar uma compra com as anteriores. O PostgreSQL junta tudo, tem tipos exatos para dinheiro (`BIGINT` e `NUMERIC`, nunca `float`) e é administrado pelo pgAdmin. As alternativas avaliadas estão na decisão [D09](../decisoes/D09-banco-postgresql.md).

### O banco é opcional

A plataforma continua funcionando sem banco. A demo online não tem servidor e segue usando o navegador. O acesso ao PostgreSQL usa o pacote `psycopg`, instalado só por quem quer o banco (`pip install -e ".[banco]"`). O resto do projeto usa apenas a biblioteca padrão do Python.

### Em números

| | |
|---|---|
| Tabelas | 13 (12 de dados e 1 de controle das migrações) |
| Migrações | 11 |
| Preços públicos reais coletados | 48 (30 do termo-higrômetro e 18 do pirômetro) |
| Fornecedores consultados na Receita | 34 |
| E-mails de propostas | 164 (15 públicos reais e 149 fictícios) |
| Requisições de exemplo | 9, marcadas como fictícias |
| Testes automáticos do banco, do robô, do robô automático, do registro de eventos, das análises, dos e-mails e dos preços e fornecedores na plataforma | 147 |

<sub>Primeira coleta em 15/12/2026; desde 16/12/2026 o robô automático renova os dados no Supabase 3 vezes por semana. O banco não vai para o Git: quem rodar o robô monta o seu, com os dados do dia.</sub>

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
    banco[("PostgreSQL<br/>13 tabelas")]
    migracoes["Migrações SQL<br/>banco/migracoes/"]
    pgadmin["pgAdmin<br/>consultas e DER"]
    plataforma["Plataforma e API<br/>site/servidor.py"]

    compras --> robo
    brasilapi --> robo
    exemplos --> robo
    robo --> filtro --> banco
    migracoes -->|criam e atualizam as tabelas| banco
    pgadmin --- banco
    plataforma -->|eventos do Chronos<br/>só acréscimo| banco
    banco -->|preços e fornecedores| plataforma
    banco -.->|próximo passo:<br/>propostas| plataforma
```

Como os dados chegam ao banco:

1. As **migrações** criam e atualizam as tabelas. Cada uma roda uma única vez e fica registrada.
2. O **robô de coleta** busca os dados nas fontes, passa tudo pelo filtro de privacidade e grava no banco.
3. O **pgAdmin** serve para consultar os dados e gerar o DER.
4. A **plataforma** grava no banco uma cópia dos eventos do Chronos (`POST /api/eventos`, com login), sem nunca alterar ou apagar o que já está lá. Nos preços públicos, ela usa o banco: preços recentes saem dele, e o que vem da API pública fica guardado nele ([seção 6](#preços-públicos-na-plataforma)). Na tela Fornecedores, ela mostra as empresas reais do banco, com a situação na Receita ([seção 6](#fornecedores-na-plataforma)). As análises salvas vão para o banco, e as da outra pessoa chegam sozinhas ([seção 6](#análises-na-plataforma)).

| Arquivo | Papel |
|---|---|
| `cotacao/banco.py` | Conexão, migrações e o comando `python -m cotacao.banco` |
| `cotacao/coleta.py` | Robô de coleta: preços, fornecedores e o comando `python -m cotacao.coleta` |
| `cotacao/coleta_emails.py` | Parte do robô que carrega as requisições e os e-mails do projeto |
| `cotacao/eventos.py` | Grava e lista o registro de eventos do Chronos (rotas `GET/POST /api/eventos` em `site/servidor.py`) |
| `banco/migracoes/*.sql` | O esquema do banco, em ordem |
| `cotacao/precos_banco.py` | Entrega à plataforma os preços públicos do banco (rota `GET /api/precos` em `site/servidor.py`) |
| `cotacao/fornecedores_banco.py` | Entrega à plataforma as empresas do banco, com a situação na Receita (rota `GET /api/fornecedores`) |
| `cotacao/emails_banco.py` | Entrega à plataforma os e-mails de propostas do banco, por modo e sem remetente (rota `GET /api/emails`) |
| `cotacao/analises_banco.py` | Grava, lista e apaga as análises da plataforma, sem dados pessoais e com controle de versão (rotas `/api/analises`) |
| `tests/test_banco.py`, `tests/test_coleta.py`, `tests/test_coleta_emails.py`, `tests/test_eventos.py`, `tests/test_precos_banco.py`, `tests/test_fornecedores_banco.py` | Testes automáticos |

## 3. DER

O DER (Diagrama Entidade-Relacionamento) mostra as tabelas e como elas se ligam. Ele está em quatro diagramas (a visão geral e as colunas de cada área) e, no fim, numa imagem gerada no pgAdmin.

**Como ler:** a linha cheia é uma chave estrangeira, e o próprio banco garante a ligação. A linha tracejada é uma ligação pelo mesmo código (CATMAT, CNPJ ou código da requisição), sem chave estrangeira de propósito: os dados de referência chegam pelo robô em outro momento, e o preço público é gravado antes de o CNPJ do fornecedor ser consultado.

### Visão geral

```mermaid
erDiagram
    requisicoes ||--o{ requisitos : "tem"
    requisicoes ||--o{ propostas : "recebe"
    requisicoes |o--o{ decisoes : "registra"
    propostas ||--o{ proposta_requisitos : "confere"
    requisitos ||--o{ proposta_requisitos : "é conferido em"
    propostas ||--o{ evidencias : "comprova com"
    propostas ||--o| premissas_risco : "tem"
    requisicoes |o..o{ emails_propostas : "mesmo código"
    precos_publicos }o..o{ requisicoes : "mesmo CATMAT"
    fornecedores |o..o{ precos_publicos : "vendeu"
    fornecedores |o..o{ propostas : "mesmo CNPJ"
```

A tabela `migracoes_aplicadas` não aparece aqui porque não guarda dados do negócio: ela só registra quais migrações já rodaram.

### Núcleo da cotação

```mermaid
erDiagram
    requisicoes {
        bigint id PK
        text codigo UK "ex.: REQ-001"
        text item
        integer quantidade
        integer prazo_maximo_dias
        text catmat "liga com precos_publicos"
        timestamptz criada_em
        timestamptz atualizada_em
        text natureza "real ou ficticio"
    }
    requisitos {
        bigint id PK
        bigint requisicao_id FK
        text codigo "ex.: r1"
        text nome
    }
    propostas {
        bigint id PK
        bigint requisicao_id FK
        text codigo
        text fornecedor
        text cnpj
        text arquivo
        bigint preco_unitario_centavos "NULL = não informado"
        bigint frete_centavos "0 = grátis, NULL = não informado"
        integer prazo_dias
        integer quantidade
        text pagamento
        boolean item_confere
        boolean quantidade_confere
        boolean confirmada
        boolean excluida
        text motivo_exclusao
        timestamptz criada_em
        timestamptz atualizada_em
    }
    proposta_requisitos {
        bigint proposta_id PK, FK
        bigint requisito_id PK, FK
        text situacao "ok ou incompativel"
    }
    evidencias {
        bigint id PK
        bigint proposta_id FK
        text campo
        text trecho "trecho literal do e-mail"
        integer inicio
        integer fim
        text origem "extrator ou manual"
    }
    premissas_risco {
        bigint proposta_id PK, FK
        numeric probabilidade_atraso "p, até 6 casas"
        bigint perda_centavos "L"
        text fonte
        text natureza "Hipótese ou Histórico"
        timestamptz informada_em
    }
    decisoes {
        bigint id PK
        text codigo UK
        date data
        text status
        text titulo
        text contexto
        text decisao
        text alternativas
        text consequencias
        text responsavel
        text origem
        bigint requisicao_id FK "NULL nas decisões do projeto"
        timestamptz criada_em
    }
    requisicoes ||--o{ requisitos : "tem"
    requisicoes ||--o{ propostas : "recebe"
    propostas ||--o{ proposta_requisitos : "confere"
    requisitos ||--o{ proposta_requisitos : "é conferido em"
    propostas ||--o{ evidencias : "comprova com"
    propostas ||--o| premissas_risco : "tem"
    requisicoes |o--o{ decisoes : "registra"
```

### Dados do robô de coleta

```mermaid
erDiagram
    fornecedores {
        text cnpj PK
        text razao_social "sem o CPF do MEI"
        text nome_fantasia
        text situacao "ATIVA, BAIXADA..."
        date data_situacao
        date data_abertura
        text porte
        text cnae_codigo
        text cnae_descricao
        text municipio
        text uf
        text fonte_url
        timestamptz consultado_em
        text email_comercial "só vendas@, contato@..."
    }
    precos_publicos {
        bigint id PK
        text catmat
        text descricao_item
        numeric preco_unitario "em reais, exato"
        numeric quantidade
        text unidade
        text fornecedor_cnpj "NULL se pessoa física"
        text fornecedor_nome
        text marca
        text orgao
        text uasg
        text municipio
        text uf
        date data_compra
        date data_resultado
        text id_compra
        text chave_origem UK "impede duplicar"
        text fonte_url
        timestamptz coletado_em "quando chegou"
        timestamptz visto_em "última vez que a fonte devolveu"
    }
    emails_propostas {
        bigint id PK
        text codigo UK
        text requisicao_codigo
        text fornecedor
        text remetente
        text assunto
        text corpo
        text anexo
        text texto_anexo
        text natureza "ficticio ou publico"
        text fonte
        text fonte_url "obrigatória se publico"
        text tema
        text arquivo_origem
        timestamptz carregado_em
    }
    requisicoes {
        text codigo UK
        text catmat
        text natureza
    }
    migracoes_aplicadas {
        text versao PK "ex.: 007"
        text arquivo
        timestamptz aplicada_em
    }
    fornecedores |o..o{ precos_publicos : "vendeu"
    precos_publicos }o..o{ requisicoes : "mesmo CATMAT"
    requisicoes |o..o{ emails_propostas : "mesmo código"
```

<sub>Nesta parte, `requisicoes` mostra só as colunas usadas nas ligações. A tabela completa está no núcleo da cotação.</sub>

### Registro de eventos do Chronos

```mermaid
erDiagram
    eventos_analise {
        text id PK "análise#seq"
        text analise_id UK "id da análise no navegador"
        integer seq UK "ordem dentro da análise"
        text tipo "ex.: preco_alterado"
        text origem "registrado ou demonstracao"
        text natureza "real ou ficticio"
        timestamptz data_conhecimento
        timestamptz data_efetiva
        text autor
        text versao_regras
        jsonb dados "evento completo"
        timestamptz gravado_em
    }
```

<sub>Sem chave estrangeira: a análise ainda vive no navegador (`analise_id` é o identificador dela lá). Um gatilho recusa `UPDATE`, `DELETE` e `TRUNCATE`.</sub>

### Análises da plataforma

```mermaid
erDiagram
    analises {
        text id PK "mesmo id do navegador"
        text modo "simulados ou reais"
        jsonb documento "a análise inteira, sem dados pessoais"
        integer versao "sobe a cada gravação"
        timestamptz criada_em
        timestamptz atualizada_em
        timestamptz apagada_em "NULL = ativa"
    }
```

<sub>Guarda a análise como está na tela, rascunho ou completa. O `id` é o mesmo de `eventos_analise.analise_id`. As tabelas do núcleo só aceitam requisição completa; elas recebem a cópia organizada num passo seguinte.</sub>

### Imagem gerada no pgAdmin

DER gerado pela ferramenta ERD do pgAdmin a partir do banco real em 15/12/2026, com as 8 primeiras migrações. A coluna `visto_em` (migração 009) aparece nos diagramas acima.

![DER do banco gerado no pgAdmin](der.png)

## 4. Tabelas

| Tabela | O que guarda | Quem preenche hoje |
|---|---|---|
| `requisicoes` | Pedido interno de compra: item, quantidade, prazo máximo e CATMAT | Robô de coleta (9 exemplos, marcados como fictícios) |
| `requisitos` | Requisitos técnicos de cada requisição | Robô de coleta (exemplos) |
| `propostas` | Proposta de cada fornecedor, com os valores confirmados | Ainda vazia: a plataforma vai preencher |
| `proposta_requisitos` | Se cada proposta atende cada requisito | Ainda vazia |
| `evidencias` | De onde saiu cada valor da proposta | Ainda vazia |
| `premissas_risco` | p e L do risco de atraso, com fonte | Ainda vazia |
| `decisoes` | Decisões do projeto e decisões de compra | Ainda vazia |
| `fornecedores` | Dados públicos do CNPJ na Receita Federal | Robô de coleta (BrasilAPI) |
| `precos_publicos` | Preços pagos por órgãos públicos, por código CATMAT | Robô de coleta (Compras.gov.br) |
| `emails_propostas` | E-mails de propostas do projeto, fictícios e públicos | Robô de coleta (pasta `exemplos/`) |
| `eventos_analise` | Registro de eventos do Chronos, só de acréscimo | A plataforma, quando há banco e login |
| `analises` | As análises da plataforma, como estão na tela, separadas por modo (simulados ou reais) | A plataforma, quando há servidor, login e banco (`POST /api/analises`) |
| `migracoes_aplicadas` | Quais migrações já rodaram | `python -m cotacao.banco migrar` |

Cada coluna, com tipo, se é obrigatória, descrição e exemplo, está no **[Dicionário de dados](dicionario-de-dados.md)**.

## 5. Regras de negócio garantidas pelo banco

Estas regras estão no próprio esquema (tipos, `CHECK`, `UNIQUE` e chaves estrangeiras). Se um programa tentar gravar algo que quebre uma delas, o PostgreSQL recusa. A regra não depende de quem escreveu o código lembrar dela.

| Regra do projeto | Como o banco garante |
|---|---|
| **Campo não informado é `NULL`, nunca 0** (D04) | Preço, frete e prazo da proposta aceitam `NULL`. O 0 só aparece quando o e-mail diz, como no frete grátis |
| **Dinheiro sem `float`** (RN01) | Valores das propostas em centavos inteiros (`BIGINT`). Preço público em `NUMERIC`, exatamente como a fonte publicou |
| **A situação da proposta não é gravada** (D01) | Não existe coluna de situação. Válida, pendente ou eliminada é sempre recalculada pelo motor de regras |
| **p entre 0 e 1, com 6 casas** (RN04) | `NUMERIC(7,6)` com `CHECK` de 0 a 1, a mesma precisão da plataforma (migração 004) |
| **Premissa diz se é hipótese ou histórico** (D05) | `premissas_risco.natureza` só aceita `Hipótese` ou `Histórico` |
| **Valores não negativos** | `CHECK` de 0 ou mais em preço, frete, prazo e perda. Quantidade maior que 0 |
| **CNPJ no formato certo** | 14 caracteres sem pontuação, aceitando o CNPJ alfanumérico |
| **Texto obrigatório não pode ser vazio** | `CHECK (btrim(...) <> '')` em item, nome, fornecedor e título |
| **Uma evidência por campo** | `UNIQUE (proposta_id, campo)` em `evidencias` |
| **Fictício nunca se mistura com real** | Coluna `natureza` em `requisicoes` e `emails_propostas`. E-mail público só entra com o link da fonte |
| **Coletar de novo não duplica** | `UNIQUE` em `precos_publicos.chave_origem`, `emails_propostas.codigo` e `requisicoes.codigo` |
| **Apagar uma requisição não deixa sobras** | Requisitos, propostas, conferências, evidências e premissas são apagados junto (`ON DELETE CASCADE`). A decisão de compra fica e só perde a ligação (`ON DELETE SET NULL`) |
| **O histórico não se altera nem se apaga** (SPEC-004) | Gatilho em `eventos_analise` recusa `UPDATE`, `DELETE` e `TRUNCATE`. Gravar o mesmo evento de novo não muda nada (`ON CONFLICT DO NOTHING`) |
| **Dado público é referência, nunca regra** (D08) | Os dados do robô ficam em tabelas separadas e nenhuma regra do ranking lê delas |

## 6. Robô de coleta

O **robô de coleta** é o programa que alimenta as tabelas de referência. Ele busca dados públicos reais em duas APIs do governo e da comunidade, junta os e-mails de propostas que o projeto já usa e grava tudo no banco, depois de tirar os dados pessoais. Ele roda quando alguém dá o comando ou sozinho, 3 vezes por semana, no GitHub ([seção 12](#12-como-montar-e-rodar-o-banco)), e pode rodar de novo sem duplicar nada.

```mermaid
flowchart TD
    inicio(["python -m cotacao.coleta"]) --> confere{"Banco em dia<br/>com as migrações?"}
    confere -->|não| para["Para e pede:<br/>python -m cotacao.banco migrar"]
    confere -->|sim| busca["Busca na fonte<br/>com pausa de 1 s entre chamadas"]
    busca --> filtra["Filtra: descarta preço zerado<br/>ou de outro código"]
    filtra --> privacidade["Tira dados pessoais:<br/>CPF, nome de pessoa física,<br/>sócios, telefones, e-mail pessoal"]
    privacidade --> grava["Grava com link da fonte e data<br/>sem duplicar"]
    grava --> mostra(["Mostra quantos leu<br/>e quantos são novos"])
```

| Comando | O que faz | Grava em |
|---|---|---|
| `precos 464619 255181` | Busca os preços pagos por órgãos públicos para cada CATMAT (até 3 páginas de 100 registros por código) | `precos_publicos` |
| `fornecedores` | Consulta na BrasilAPI os CNPJs que apareceram nos preços e ainda não estão no banco (até 50 por vez) | `fornecedores` |
| `fornecedores --atualizar` | Consulta de novo os fornecedores já cadastrados | `fornecedores` |
| `emails` | Carrega as requisições e os e-mails de propostas da pasta `exemplos/`, com o texto dos anexos | `requisicoes`, `requisitos`, `emails_propostas` |
| `resumo` | Mostra quantos preços há por CATMAT e a mediana | só lê |

Como o robô se comporta:

- **Respeita as fontes:** espera 1 segundo entre as chamadas, para não sobrecarregar as APIs públicas.
- **Não duplica:** registro que já está no banco é ignorado, e fornecedor que já existe é atualizado.
- **Não apaga nada:** se uma fonte estiver fora do ar, ele avisa e segue para o próximo código.
- **Não roda com o banco desatualizado:** se faltar alguma migração, ele para e diz o que fazer.

Mais detalhes, os itens que valem a pena coletar e outras consultas estão em [Robô de coleta de dados públicos reais](../coleta-dados-publicos.md).

### Preços públicos na plataforma

Quando o banco está ligado, a tela de preços da plataforma (rota `GET /api/precos` do `servidor.py`) usa o banco assim:

| Situação | De onde sai o preço |
|---|---|
| A fonte devolveu preços desse CATMAT há até 7 dias (`visto_em`) | Do **banco**, sem chamar a API pública |
| O banco não tem, ou os preços têm mais de 7 dias | Da **API pública**, como antes. O que vem é **guardado no banco**, com o mesmo filtro de privacidade do robô de coleta. Preço que já existia só renova o `visto_em` |
| A API pública está fora do ar | Do **banco**, mesmo com dados antigos, com um aviso na tela |
| O banco está desligado ou com erro | Da **API pública**, exatamente como antes |

A tela mostra de onde veio cada consulta: "Banco de dados local" com a data da última coleta, ou "Compras.gov.br" com a hora da consulta. **Nos dois caminhos, o nome e o CPF de pessoa física saem antes de chegar à tela.**

A amostra pode mudar conforme a origem: a API pública devolve até 100 preços por consulta, e o banco devolve todos os que já guardou daquele código, pelo robô e pela plataforma. Por isso a mediana do banco pode ser diferente da mediana de uma consulta direta, e a tela avisa isso. Assim o banco cresce sozinho com o uso, e a plataforma continua mostrando preços mesmo sem internet. Os preços seguem como **referência, nunca regra** (D08): eles não mudam o ranking.

### Fornecedores na plataforma

A tela **Fornecedores** mostra as empresas reais que o robô de coleta guardou no banco (rota `GET /api/fornecedores`, com login):

- a razão social, o CNPJ, a **situação na Receita**, o porte, a UF e quantas vezes cada uma vendeu ao governo;
- as empresas que **não estão ativas** (baixadas, inaptas, suspensas) aparecem primeiro, com um aviso, porque são um sinal de risco;
- quando um fornecedor das suas análises tem CNPJ que o banco conhece, a situação aparece ao lado dele.

Na tela **Preços**, cada compra vencida por empresa não ativa ganha um selo vermelho com a situação, e um aviso conta quantas são. Isso vale para o preço vindo do banco e da API pública. Sem banco, a tela Fornecedores segue só com a consulta de CNPJ na hora. Os dados continuam como **referência, nunca regra** (D08).

### Análises na plataforma

Quando a plataforma está aberta pelo servidor local, com login e banco, **cada análise salva vai também para o banco** (tabela `analises`, rotas `/api/analises`), e as análises que a outra pessoa salvou **chegam sozinhas**: ao abrir a plataforma, ao voltar para a janela e a cada minuto. O navegador continua sendo a gaveta de trabalho, então tudo segue rápido e funciona sem servidor (arquivo `site/assets/js/app/sincronia.js`).

- **Sem servidor, sem banco ou sem login**, tudo segue só no navegador, como antes.
- **Simulados e Reais nunca se misturam:** cada modo lê e grava só a sua parte.
- **Mudança ao mesmo tempo:** se as duas mexerem na mesma análise, quem gravar com a versão velha recebe a versão da outra pessoa na tela, com um aviso para refazer a última mudança. Nada se perde sem aviso.
- **Gmail e dados pessoais:** o texto das propostas do Gmail e o texto sem os pontos (CPF, telefone, e-mail) ficam só no navegador de quem importou. Quando chega uma mudança da outra pessoa, esses textos continuam lá.
- **Internet caiu?** A mudança fica marcada no navegador e vai para o banco sozinha quando a conexão voltar. Se a outra pessoa mudou a mesma análise nesse meio-tempo, aparece o aviso de mudança ao mesmo tempo: nunca é trocada em silêncio.
- **Apagar** uma análise apaga do banco também, e ela some do navegador da outra pessoa, com um aviso. Ela não volta, mesmo se a outra pessoa ainda estiver com ela aberta e salvar de novo. No banco fica só a marca de apagada, sem o conteúdo.
- **Análises antigas**, de antes desta mudança, vão para o banco na próxima vez que forem salvas.

### E-mails do banco na plataforma

No passo **2 Propostas** de uma análise, logo depois do quadro do Gmail, o quadro **E-mails do banco** mostra os e-mails de propostas que o robô guardou (rota `GET /api/emails`, com login; `cotacao/emails_banco.py` e `site/assets/js/app/emails-banco.js`). Um clique em **Importar** põe a proposta na análise, e a Cota lê preço, frete e prazo para você revisar. Só leitura: nada é enviado a ninguém.

- **Reais:** os 15 e-mails públicos. Os que já estão na análise aparecem como **Na análise**. Cada um é de um item diferente, então não há "importar todos".
- **Simulados:** os e-mails fictícios com o mesmo código da requisição, com **Importar os que faltam**. Sem nenhum, o quadro diz quais códigos têm e-mails.
- O remetente não sai do banco, e CPF, telefone e e-mail no texto viram pontos. Sem banco, o quadro avisa que o banco está desligado.

## 7. Origem dos dados

Todo dado que vem de fora guarda **de onde veio** e **quando chegou**. Assim, qualquer número pode ser conferido na fonte. No mercado, isso se chama **linhagem de dados** (*data lineage*).

| Tabela | De onde veio | Quando |
|---|---|---|
| `precos_publicos` | `fonte_url`: a consulta exata no Compras.gov.br. `chave_origem`: identifica o registro na fonte | `coletado_em` (quando chegou) e `visto_em` (última vez que a fonte devolveu) |
| `fornecedores` | `fonte_url`: o endereço da BrasilAPI para aquele CNPJ | `consultado_em` |
| `emails_propostas` | `arquivo_origem`: o arquivo do repositório. Nos públicos, também `fonte` e `fonte_url`: onde o órgão publicou | `carregado_em` |
| `evidencias` | `trecho`, `inicio` e `fim`: o pedaço literal do e-mail. `origem`: lido pelo extrator ou digitado | junto com a proposta |
| `premissas_risco` | `fonte` e `natureza` (hipótese ou histórico) | `informada_em` |
| `eventos_analise` | `dados`: o evento completo, com a fonte (e-mail, arquivo, revisão) e o trecho de evidência. `autor` e `versao_regras` | `data_efetiva`, `data_conhecimento` e `gravado_em` |
| `migracoes_aplicadas` | `arquivo`: o arquivo da migração | `aplicada_em` |

Exemplo: para saber de onde saiu um preço público, basta consultar `fonte_url` e `coletado_em` daquela linha ([seção 13](#13-consultas-de-exemplo)).

## 8. Privacidade e LGPD

O projeto segue os princípios da LGPD (Lei 13.709/2018), principalmente **finalidade**, **necessidade** (guardar só o necessário) e **transparência**. Esta seção descreve os cuidados adotados. Ela não é um parecer jurídico.

| Dado pessoal | O que acontece |
|---|---|
| CPF | Nunca é gravado. Quando quem vendeu ao governo é pessoa física, o preço fica, mas o nome vira `Pessoa física (dado pessoal omitido)` e o CPF não entra nem na chave do registro |
| CPF no nome de MEI | O nome de um MEI costuma terminar com o CPF do dono. Esses dígitos são removidos antes de gravar |
| Sócios | Vêm na resposta da BrasilAPI e são descartados |
| Telefones | Descartados |
| E-mail | Só fica a caixa de setor da empresa (`vendas@`, `contato@`, `comercial@`...) em domínio próprio. E-mail com nome de pessoa ou de provedor gratuito (Gmail, Hotmail, Outlook...) é descartado |
| E-mails reais do Gmail | Nunca vão para o banco, porque trazem informação comercial sigilosa. Numa análise, a proposta que veio do Gmail guarda só os valores lidos e as evidências: o texto inteiro e o remetente ficam no navegador de quem importou |
| Análises da plataforma | CPF, telefone e e-mail viram pontos do mesmo tamanho antes de gravar (tabela `analises`). Nome de pessoa numa assinatura não é reconhecido. Análise apagada fica só com o id, sem o conteúdo |
| Propostas públicas | Entram só com os dados pessoais já mascarados na origem ([docs/publicas.md](../publicas.md)) |

| Princípio | Como aparece no projeto |
|---|---|
| Finalidade | Dados públicos servem só como referência de preço e de situação cadastral (D08) |
| Necessidade | Só as colunas necessárias. O dado pessoal é descartado antes de chegar ao banco |
| Transparência e qualidade | Cada dado tem fonte e data ([seção 7](#7-origem-dos-dados)) |
| Segurança | Senha fora do código e banco fora do Git ([seção 9](#9-segurança)) |
| Separação | Dado fictício marcado e separado do real (`natureza`) |
| Dados no Brasil | No Supabase, o banco fica na região de São Paulo (D10) |

Os testes automáticos conferem esses cuidados: CPF no nome, pessoa física, sócios, telefones e e-mails pessoais ([seção 11](#11-qualidade-e-testes)).

## 9. Segurança

- **Senha fora do código:** a conexão vem de `DATABASE_URL`, no arquivo `.env`, que está no `.gitignore`. O `.env.example` só tem o modelo, sem senha.
- **Senha escondida nos erros:** quando a conexão falha, a mensagem mostra o endereço com a senha trocada por `***`.
- **Banco fora do Git:** o banco, os dumps e os backups (`*.dump`, `*.backup`, `*.sql.gz`, `dumps/`) estão no `.gitignore`.
- **Usuário próprio:** no banco local, o projeto usa o usuário `procurerisk`, dono só dos bancos do projeto, e não o administrador `postgres`.
- **Supabase:** conexão sempre criptografada (`sslmode=require`), senha só no `.env` e Data API desligada ou com RLS ativo ([seção 12](#12-como-montar-e-rodar-o-banco)).
- **Consultas parametrizadas:** os valores vão separados do SQL (`%s` do psycopg), o que evita injeção de SQL.
- **Migração inteira ou nada:** cada migração roda numa transação. Se der erro, nada fica pela metade.
- **Teste não toca no banco real:** os testes usam outro banco (`DATABASE_URL_TESTE`) e um esquema temporário, apagado no fim.

## 10. Migrações

O esquema evolui por arquivos SQL numerados em `banco/migracoes/`. Cada um roda uma única vez, em ordem, e fica registrado em `migracoes_aplicadas`. **Uma migração já aplicada nunca é editada:** toda mudança entra como um arquivo novo.

| Migração | O que faz | Autoria |
|---|---|---|
| `001_requisicoes.sql` | Requisições e requisitos | Isadora |
| `002_propostas.sql` | Propostas, conferência dos requisitos e evidências | Isadora |
| `003_riscos_decisoes.sql` | Premissas de risco e decisões | Isadora |
| `004_probabilidade_6_casas.sql` | p com 6 casas, como a plataforma | Alessandra |
| `005_dados_publicos.sql` | Fornecedores e preços públicos | Isadora |
| `006_emails.sql` | E-mail comercial e e-mails de propostas | Isadora |
| `007_natureza_requisicoes.sql` | Requisição fictícia separada da real | Alessandra |
| `008_eventos.sql` | Registro de eventos do Chronos, só de acréscimo | Alessandra |
| `009_visto_em.sql` | Preço público guarda quando chegou e quando foi visto pela última vez | Isadora |
| `010_analises.sql` | Tabela `analises`, para guardar as análises da plataforma | Isadora |
| `011_analises_apagadas.sql` | Análise apagada fica marcada, sem o conteúdo, para sumir também da outra pessoa e não voltar | Isadora |

```bash
python -m cotacao.banco status    # o que já foi aplicado e o que falta
python -m cotacao.banco migrar    # aplica o que falta
```

## 11. Qualidade e testes

São **147 testes automáticos** em `tests/test_banco.py`, `tests/test_coleta.py`, `tests/test_coleta_emails.py`, `tests/test_eventos.py`, `tests/test_precos_banco.py`, `tests/test_fornecedores_banco.py`, `tests/test_robo_automatico.py`, `tests/test_analises_banco.py`, `tests/test_sincronia.py`, `tests/test_emails_banco.py` e `tests/test_emails_banco_tela.py` (os de sincronia e de tela abrem o navegador, Edge ou Chrome, e precisam do Playwright). Eles conferem que:

- as migrações rodam em ordem, uma vez só, e uma migração com erro não deixa nada pela metade;
- o banco recusa dado errado (quantidade 0, p fora de 0 a 1, CNPJ fora do formato) e guarda `NULL` em vez de 0;
- o robô lê as APIs com respostas simuladas, sem internet, e não duplica nada ao rodar de novo;
- os cuidados de privacidade funcionam (CPF, pessoa física, sócios, telefones, e-mail pessoal);
- a mediana é exata, sem `float`;
- o registro de eventos grava uma vez só, recusa lote com evento inválido, não aceita alteração nem apagamento, e as rotas exigem login;
- a rota de preços usa o banco quando há dados recentes, guarda o que vem da API pública sem dado pessoal, cai para o banco quando a API está fora do ar e, sem banco, funciona como antes;
- coletar de novo um preço que já existe renova o `visto_em` sem mudar a data de chegada, e a resposta da API também chega à tela sem nome nem CPF de pessoa física;
- a rota de fornecedores exige login, lista as empresas não ativas primeiro, conta as vendas ao governo e, sem banco, responde 503; o preço traz a situação do vendedor na Receita;
- o robô automático pega o endereço do banco só do segredo do GitHub, só lê o repositório e roda os mesmos comandos desta documentação; o resumo mostra a hora no fuso do computador, mesmo com o Supabase respondendo em UTC;
- as análises guardam rascunho também, separam simulados de reais, sobem a versão a cada gravação e devolvem conflito (409) para quem grava com versão velha; CPF, telefone e e-mail viram pontos do mesmo tamanho; proposta do Gmail chega sem o texto inteiro e sem o remetente; as rotas exigem login e, sem banco, respondem 503;
- com dois navegadores e o mesmo banco, a análise salva por uma pessoa chega na outra, a mudança com versão velha não apaga a da outra pessoa, a mudança feita sem internet é reenviada e nunca é trocada sem aviso, a análise apagada some na outra pessoa e não volta, o texto do Gmail e o texto sem pontos ficam só em quem importou e, sem banco, tudo segue no navegador.

```bash
# no .env: DATABASE_URL_TESTE=postgresql://procurerisk:SUA_SENHA@localhost:5432/procurerisk_teste
python -m pytest tests/test_banco.py tests/test_coleta.py tests/test_coleta_emails.py tests/test_eventos.py tests/test_precos_banco.py tests/test_fornecedores_banco.py tests/test_robo_automatico.py tests/test_analises_banco.py tests/test_sincronia.py tests/test_emails_banco.py tests/test_emails_banco_tela.py
```

Sem `DATABASE_URL_TESTE`, os testes que precisam do banco são pulados e o resto continua passando.

## 12. Como montar e rodar o banco

**Cada pessoa tem o seu banco.** O banco local fica só no seu computador: o que o robô grava nele, a outra pessoa não vê. Para as duas verem os mesmos dados, usem o mesmo banco na nuvem, no **Supabase**.

| | No seu computador (opção A) | Na nuvem, no Supabase (opção B) |
|---|---|---|
| Quem vê os dados | Só você | Quem tem o endereço do banco |
| O que instalar | PostgreSQL e pgAdmin | Nada, só criar a conta |
| Custo | Grátis | Grátis (plano Free, até 500 MB) |
| Cuidados | Cada pessoa roda o robô na sua máquina | O projeto pausa depois de 1 semana sem uso e não tem backup automático |

Escolha a opção A ou a B e depois siga os passos comuns.

### Opção A: no seu computador (PostgreSQL)

1. Instale o **PostgreSQL** (o instalador já traz o pgAdmin).
2. No pgAdmin, crie o usuário `procurerisk` em **Login/Group Roles**, com **Can login** marcado e **Superuser** desmarcado.
3. Crie os bancos `procurerisk` e `procurerisk_teste`, com dono `procurerisk`.
4. Copie `.env.example` para `.env` e preencha as linhas `DATABASE_URL` e `DATABASE_URL_TESTE` com a sua senha.

### Opção B: na nuvem (Supabase)

Uma pessoa cria o projeto e passa o endereço do banco para a outra por mensagem privada. As duas passam a usar o mesmo banco ([D10](../decisoes/D10-banco-supabase.md)).

1. Crie uma conta em [supabase.com](https://supabase.com) e clique em **New project**.
2. Dê o nome `procurerisk` e escolha a região **South America (São Paulo)**, para os dados ficarem no Brasil.
3. Crie uma senha forte só com letras e números. Símbolos como `@`, `:` e `/` quebram o endereço de conexão. Guarde a senha num lugar seguro: ela nunca vai para o Git.
4. Com o projeto pronto, clique em **Connect**, no topo da página, e copie o endereço do **Session pooler**. Ele funciona em qualquer internet. A conexão direta (*Direct connection*) só funciona em redes com IPv6.
5. No `.env`, cole o endereço na linha `DATABASE_URL`, troque `[YOUR-PASSWORD]` pela senha e coloque `?sslmode=require` no fim, para a conexão ser sempre criptografada. Fica parecido com:
   ```
   DATABASE_URL=postgresql://postgres.SEU_PROJETO:SUA_SENHA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require
   ```
6. Deixe a `DATABASE_URL_TESTE` num banco local (opção A). Os testes criam e apagam tabelas e não devem rodar no banco que as duas usam. Sem banco local, deixe a linha comentada: os testes do banco são pulados.
7. A plataforma não usa a **Data API** do Supabase, só a conexão acima. Deixe a Data API desligada ou ative o **RLS** em todas as tabelas, para ninguém ler os dados pela chave pública do projeto.

### Passos comuns: criar as tabelas e rodar o robô

1. Instale o acesso ao banco: `pip install -e ".[banco]"`.
2. Crie as tabelas e confira:
   ```bash
   python -m cotacao.banco migrar
   python -m cotacao.banco status
   ```
3. Rode o robô de coleta:
   ```bash
   python -m cotacao.coleta precos 464619 255181
   python -m cotacao.coleta fornecedores
   python -m cotacao.coleta emails
   python -m cotacao.coleta resumo
   ```
4. Rode os testes ([seção 11](#11-qualidade-e-testes)).

### Ver os dados na plataforma

1. Crie a sua conta, se ainda não tiver. O login usa só letras minúsculas, números, ponto, hífen e sublinhado, sem `@` (não use o e-mail). A senha é pedida sem aparecer na tela: anote antes de digitar.
   ```bash
   python -m cotacao.acesso criar seu.login --nome "Seu Nome" --papel admin
   ```
   As contas ficam num arquivo no seu computador (`~/.procurerisk/usuarios.json`), não no banco.
2. Ligue o servidor:
   ```bash
   cd site
   python servidor.py
   ```
3. Abra <http://localhost:8000/app.html> e entre com a sua conta.
4. As telas **Preços** e **Fornecedores** mostram os dados do banco. Sem banco, Preços busca direto no Compras.gov.br e Fornecedores avisa que o banco está desligado.

### Depois de atualizar o projeto

Quando chegar código novo na `main`:

1. Pare o servidor com **Ctrl+C**.
2. Atualize o projeto: `git checkout main` e `git pull`.
3. Aplique as migrações novas: `python -m cotacao.banco migrar`. As que já rodaram não rodam de novo.
4. Rode o robô de novo para trazer os dados mais recentes. Ele não duplica nada.
5. Ligue o servidor de novo: `cd site` e `python servidor.py`.

No Supabase, só uma pessoa precisa fazer os passos 3 e 4, porque o banco é o mesmo para as duas. Com o robô automático ligado, nem isso: ele aplica as migrações novas e roda a coleta sozinho.

### Robô automático (GitHub Actions)

Com o banco no Supabase, o robô roda sozinho no GitHub **segunda, quarta e sexta, às 6h17 de Brasília** (arquivo `.github/workflows/robo-coleta.yml`). Ele aplica as migrações novas e roda os mesmos comandos dos passos comuns: preços, fornecedores, e-mails e resumo. Rodar de tempos em tempos também deixa o projeto ativo, porque o plano grátis do Supabase pausa depois de 1 semana sem uso.

**Para ligar** (uma vez só, por quem é dona do repositório):

1. No GitHub, abra o repositório e vá em **Settings → Secrets and variables → Actions**.
2. Clique em **New repository secret**.
3. Em **Name**, escreva `DATABASE_URL`.
4. Em **Secret**, cole o endereço do Supabase, o mesmo do `.env`, **sem** o `DATABASE_URL=` do começo.
5. Clique em **Add secret**.

**Para rodar na hora:** aba **Actions** → **Robô de coleta** → **Run workflow**.

**Para ver como foi:** na aba **Actions**, cada rodada aparece com ✅ ou ❌. Clique nela e abra o passo **Resumo** para ver quantos preços o banco tem. Se um passo falhar (por exemplo, uma API do governo fora do ar), os outros rodam mesmo assim, e a rodada fica com ❌ para alguém olhar.

O endereço com a senha nunca aparece nos registros: o GitHub esconde o valor do segredo, e o robô só mostra o endereço com a senha trocada por `***`. Sem o segredo, o robô para no primeiro passo e explica o que falta.

## 13. Consultas de exemplo

Para rodar no **Query Tool** do pgAdmin. Mais consultas em [Robô de coleta](../coleta-dados-publicos.md#consultas-úteis-query-tool-do-pgadmin).

Quantas linhas o robô já gravou:

```sql
SELECT 'precos_publicos' AS tabela, count(*) FROM precos_publicos
UNION ALL SELECT 'fornecedores', count(*) FROM fornecedores
UNION ALL SELECT 'emails_propostas', count(*) FROM emails_propostas
UNION ALL SELECT 'requisicoes', count(*) FROM requisicoes;
```

De onde veio cada preço de um item (origem dos dados):

```sql
SELECT preco_unitario, orgao, uf, data_resultado, fonte_url, coletado_em, visto_em
FROM precos_publicos
WHERE catmat = '464619'
ORDER BY data_resultado DESC;
```

Mediana pública exata por requisição, sem `float`:

```sql
SELECT r.codigo, r.item, r.natureza, count(p.id) AS amostra,
       (percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario)
      + percentile_disc(0.5) WITHIN GROUP (ORDER BY p.preco_unitario DESC)) / 2 AS mediana_publica
FROM requisicoes r
JOIN precos_publicos p ON p.catmat = r.catmat
GROUP BY r.codigo, r.item, r.natureza;
```

Fornecedores que venderam ao governo, mas não estão ativos na Receita (sinal de alerta):

```sql
SELECT f.razao_social, f.situacao, f.data_situacao, count(*) AS vendas
FROM precos_publicos p
JOIN fornecedores f ON f.cnpj = p.fornecedor_cnpj
WHERE f.situacao <> 'ATIVA'
GROUP BY f.razao_social, f.situacao, f.data_situacao;
```

Só requisições reais, sem os exemplos:

```sql
SELECT codigo, item, quantidade, prazo_maximo_dias
FROM requisicoes
WHERE natureza = 'real';
```

## 14. Limitações e próximos passos

**Limitações de hoje:**

- A plataforma grava no banco a cópia dos eventos do Chronos (`eventos_analise`) e usa o banco nos preços públicos e na tela Fornecedores. As análises vão para o banco (`analises`), mas as decisões ainda ficam no navegador. As tabelas do núcleo da cotação estão prontas, mas vazias.
- Os exemplos abertos em navegadores diferentes viram análises diferentes no banco, como já acontecia ao abrir o mesmo exemplo duas vezes.
- Nas análises, o banco esconde CPF, telefone e e-mail, mas não reconhece nome de pessoa numa assinatura de e-mail.
- O robô automático grava só no banco da nuvem (Supabase). O banco local de cada pessoa continua sendo atualizado por comando.
- Só 2 itens têm CATMAT definido. Os outros 4 itens das requisições ainda não têm.
- Preços de anos diferentes não são corrigidos pela inflação, e a unidade de fornecimento pode variar entre compras.
- O e-mail comercial da Receita pode ser do escritório de contabilidade, não da empresa.
- 5 PDFs de propostas são digitalizados (só imagem) e ficam sem texto.
- Não há backup automático, nem no banco local nem no plano grátis do Supabase. O projeto do Supabase pausa depois de 1 semana sem uso; o robô automático, rodando 3 vezes por semana, evita a pausa.

**Próximos passos:**

1. **Decisões no banco** e um botão para enviar de uma vez as análises antigas do navegador.
2. Copiar as análises completas para as tabelas do núcleo (requisições, propostas, evidências e premissas), para consultas em SQL.
3. Definir o CATMAT dos 4 itens que faltam e coletar os preços.
4. Comparar só preços com a mesma unidade de fornecimento.
5. Montar o histórico de atrasos por fornecedor, para preencher `premissas_risco` com natureza `Histórico`.
6. Backup com `pg_dump`, guardado fora do Git.

## 15. Glossário

| Termo | Significado |
|---|---|
| **CATMAT** | Catálogo de Materiais do governo federal. Cada item tem um código, como `464619` (termo-higrômetro digital) |
| **UASG** | Unidade de Administração de Serviços Gerais: o código da unidade pública que fez a compra |
| **CNPJ** | Cadastro Nacional da Pessoa Jurídica, o "CPF" da empresa. O banco aceita também o formato alfanumérico |
| **CNAE** | Código da atividade econômica da empresa |
| **MEI** | Microempreendedor Individual |
| **Mediana** | O valor do meio quando os preços são ordenados. Ao contrário da média, não é puxada por um preço muito alto ou muito baixo |
| **DER** | Diagrama Entidade-Relacionamento: o desenho das tabelas e das ligações |
| **Chave primária (PK)** | Coluna que identifica cada linha sem repetir |
| **Chave estrangeira (FK)** | Coluna que aponta para a linha de outra tabela. O banco garante que ela existe |
| **NULL** | "Não informado". Diferente de 0 |
| **Migração** | Arquivo SQL que cria ou muda tabelas, aplicado uma vez e em ordem |
| **LGPD** | Lei Geral de Proteção de Dados Pessoais (Lei 13.709/2018) |
| **Robô de coleta** | O programa do projeto (`cotacao/coleta.py`) que busca dados públicos e grava no banco |
| **psycopg** | Biblioteca que liga o Python ao PostgreSQL |
