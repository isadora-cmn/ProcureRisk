# Dicionário de dados

Todas as tabelas e colunas do banco do ProcureRisk, conferidas no banco depois de aplicar as 11 migrações. A visão geral e o DER estão em [docs/banco](README.md).

**Como ler:** "Obrigatória: não" quer dizer que a coluna aceita `NULL`. Pela regra D04, `NULL` significa "não informado" e nunca é trocado por 0. Os mesmos textos estão no próprio banco (`COMMENT ON`) e aparecem no pgAdmin, em **Properties** de cada tabela.

**Tabelas:** [requisicoes](#requisicoes) · [requisitos](#requisitos) · [propostas](#propostas) · [proposta_requisitos](#proposta_requisitos) · [evidencias](#evidencias) · [premissas_risco](#premissas_risco) · [decisoes](#decisoes)

## Núcleo da cotação

### requisicoes

Pedido interno de compra: o que comprar, quanto e em quantos dias no máximo.

- **Quem preenche hoje:** o robô de coleta, com as 9 requisições de exemplo (marcadas como fictícias). Depois da ligação, a plataforma.
- **Chave primária:** `id`. **Valor único:** `codigo`.
- **Migrações:** 001 e 007.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `codigo` | `text` | sim | Código mostrado na plataforma e usado no assunto dos e-mails. Não se repete | `REQ-002` |
| `item` | `text` | sim | O que comprar. Não pode ser vazio | `Termo-higrômetro digital` |
| `quantidade` | `integer` | sim | Quantas unidades. Maior que 0 | `20` |
| `prazo_maximo_dias` | `integer` | sim | Prazo máximo de entrega. Proposta acima dele é eliminada (RN02). 0 ou mais | `12` |
| `catmat` | `text` | não | Código do Catálogo de Materiais do governo, só dígitos (até 9). Liga com `precos_publicos` | `464619` |
| `criada_em` | `timestamptz` | sim | Quando foi criada (padrão: agora) | `2026-12-15 16:20:00-03` |
| `atualizada_em` | `timestamptz` | sim | Última alteração (padrão: agora) | `2026-12-15 16:20:00-03` |
| `natureza` | `text` | sim | `real` (cadastrada pela empresa) ou `ficticio` (exemplo do projeto). Padrão: `real`. Filtre por ela antes de qualquer análise | `ficticio` |

### requisitos

Requisitos técnicos de uma requisição. Se uma proposta é incompatível com um requisito, ela é eliminada (RN02).

- **Quem preenche hoje:** o robô de coleta, junto com as requisições de exemplo.
- **Chave primária:** `id`. **Chave estrangeira:** `requisicao_id` → `requisicoes.id` (apagar a requisição apaga os requisitos). **Valor único:** `requisicao_id` + `codigo`.
- **Migração:** 001.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `requisicao_id` | `bigint` | sim | A requisição dona do requisito | `1` |
| `codigo` | `text` | sim | Identificador usado na tela | `r1` |
| `nome` | `text` | sim | Descrição do requisito. Não pode ser vazio | `Alimentação 9 V` |

### propostas

Proposta de um fornecedor para uma requisição, com os valores confirmados pelo comprador. A situação (válida, pendente ou eliminada) **não é gravada**: o motor de regras sempre recalcula (D01).

- **Quem preenche hoje:** ninguém ainda. A plataforma vai preencher depois da ligação com o banco.
- **Chave primária:** `id`. **Chave estrangeira:** `requisicao_id` → `requisicoes.id` (apagar a requisição apaga as propostas). **Valor único:** `requisicao_id` + `codigo`.
- **Migração:** 002.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `requisicao_id` | `bigint` | sim | A requisição que a proposta responde | `1` |
| `codigo` | `text` | sim | Identificador da proposta dentro da análise | `p1` |
| `fornecedor` | `text` | sim | Nome do fornecedor. Não pode ser vazio | `Fornecedor Alfa` |
| `cnpj` | `text` | não | 14 caracteres sem pontuação. Aceita o CNPJ alfanumérico (12 letras ou dígitos e 2 dígitos verificadores) | `11222333000181` |
| `arquivo` | `text` | não | E-mail ou anexo de onde a proposta foi lida | `201-01-alfa.txt` |
| `preco_unitario_centavos` | `bigint` | não | P da RN01, em centavos. `NULL` = não informado | `45990` (R$ 459,90) |
| `frete_centavos` | `bigint` | não | F da RN01, em centavos. `0` = frete grátis escrito no e-mail; `NULL` = não informado | `0` |
| `prazo_dias` | `integer` | não | Prazo de entrega prometido. `NULL` = não informado | `10` |
| `quantidade` | `integer` | não | Quantidade ofertada. Maior que 0 | `20` |
| `pagamento` | `text` | não | Condição de pagamento | `28 dias` |
| `item_confere` | `boolean` | não | O item ofertado é o pedido? `NULL` = ainda não conferido | `true` |
| `quantidade_confere` | `boolean` | não | A quantidade bate com a requisição? `NULL` = ainda não conferido | `true` |
| `confirmada` | `boolean` | sim | O comprador confirmou os valores (padrão: `false`) | `true` |
| `excluida` | `boolean` | sim | O comprador excluiu a proposta de propósito (CA20). Padrão: `false` | `false` |
| `motivo_exclusao` | `text` | não | Por que foi excluída | `Proposta duplicada` |
| `criada_em` | `timestamptz` | sim | Quando foi criada (padrão: agora) | `2026-12-15 16:20:00-03` |
| `atualizada_em` | `timestamptz` | sim | Última alteração (padrão: agora) | `2026-12-15 16:20:00-03` |

### proposta_requisitos

A conferência de cada requisito técnico em cada proposta. Sem linha quer dizer que ainda não foi conferido.

- **Quem preenche hoje:** ninguém ainda (plataforma, depois da ligação).
- **Chave primária:** `proposta_id` + `requisito_id`. **Chaves estrangeiras:** `proposta_id` → `propostas.id` e `requisito_id` → `requisitos.id` (apagar um dos dois apaga a conferência).
- **Migração:** 002.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `proposta_id` | `bigint` | sim | A proposta conferida | `1` |
| `requisito_id` | `bigint` | sim | O requisito conferido | `1` |
| `situacao` | `text` | sim | `ok` ou `incompativel` | `ok` |

### evidencias

De onde saiu cada valor da proposta: o trecho literal do e-mail ou a digitação do comprador. É o que permite mostrar a origem de cada número na tela.

- **Quem preenche hoje:** ninguém ainda (plataforma, depois da ligação).
- **Chave primária:** `id`. **Chave estrangeira:** `proposta_id` → `propostas.id` (apagar a proposta apaga as evidências). **Valor único:** `proposta_id` + `campo` (uma evidência por campo).
- **Migração:** 002.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `proposta_id` | `bigint` | sim | A proposta | `1` |
| `campo` | `text` | sim | `fornecedor`, `preco`, `frete`, `prazo`, `quantidade`, `cnpj` ou `pagamento` | `preco` |
| `trecho` | `text` | não | Trecho literal do e-mail. `NULL` quando o valor foi digitado | `R$ 459,90 por unidade` |
| `inicio` | `integer` | não | Posição inicial do trecho no texto. 0 ou mais | `132` |
| `fim` | `integer` | não | Posição final. Nunca menor que `inicio` | `153` |
| `origem` | `text` | sim | `extrator` (lido pela Cota ou pelas regras) ou `manual` (digitado) | `extrator` |

### premissas_risco

As premissas do custo esperado `E = D + p × L` (RN04), informadas pelo comprador com fonte (D05). Nada aqui é inferido pela IA.

- **Quem preenche hoje:** ninguém ainda (plataforma, depois da ligação).
- **Chave primária e estrangeira:** `proposta_id` → `propostas.id` (no máximo uma premissa por proposta; apagar a proposta apaga a premissa).
- **Migrações:** 003 e 004.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `proposta_id` | `bigint` | sim | A proposta | `1` |
| `probabilidade_atraso` | `numeric(7,6)` | não | p: chance de atrasar, entre 0 e 1, com até 6 casas (milionésimos, como a plataforma). `NULL` = ainda não informada | `0.125000` |
| `perda_centavos` | `bigint` | não | L: perda se atrasar, em centavos. 0 ou mais. `NULL` = ainda não informada | `150000` (R$ 1.500,00) |
| `fonte` | `text` | não | De onde veio a premissa | `Histórico de entregas 2026` |
| `natureza` | `text` | sim | `Hipótese` (cenário) ou `Histórico` (dado medido). Padrão: `Hipótese` | `Hipótese` |
| `informada_em` | `timestamptz` | sim | Quando foi informada (padrão: agora) | `2026-12-15 16:20:00-03` |

### decisoes

Decisões do projeto (D01, D02...) e decisões de compra registradas na plataforma.

- **Quem preenche hoje:** ninguém ainda (plataforma, depois da ligação).
- **Chave primária:** `id`. **Valor único:** `codigo`. **Chave estrangeira:** `requisicao_id` → `requisicoes.id` (apagar a requisição mantém a decisão e só limpa a ligação).
- **Migração:** 003.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `codigo` | `text` | sim | D01 a D09 nas decisões do projeto; R01-XXX nas registradas na plataforma | `D09` |
| `data` | `date` | sim | Data da decisão (padrão: hoje) | `2026-12-15` |
| `status` | `text` | sim | `Proposta`, `Adotada`, `Substituída` ou `Registrada` (esta última nas decisões de compra) | `Adotada` |
| `titulo` | `text` | sim | Título. Não pode ser vazio | `Banco de dados PostgreSQL local` |
| `contexto` | `text` | não | O problema que levou à decisão | |
| `decisao` | `text` | sim | O que foi decidido | |
| `alternativas` | `text` | não | Opções consideradas | |
| `consequencias` | `text` | não | O que muda por causa da decisão | |
| `responsavel` | `text` | não | Quem decidiu | `Isadora` |
| `origem` | `text` | não | Onde a decisão foi tomada ou registrada | |
| `requisicao_id` | `bigint` | não | Preenchido nas decisões de compra. `NULL` nas decisões do projeto | |
| `criada_em` | `timestamptz` | sim | Quando foi registrada (padrão: agora) | `2026-12-15 16:20:00-03` |

## Dados do robô de coleta

**Tabelas:** [fornecedores](#fornecedores) · [precos_publicos](#precos_publicos) · [emails_propostas](#emails_propostas) · [migracoes_aplicadas](#migracoes_aplicadas) · [eventos_analise](#eventos_analise)

Estas tabelas guardam dados de **referência**, nunca de regra (D08): elas não mudam o ranking das propostas. Como funciona o robô que as preenche: [Robô de coleta](../coleta-dados-publicos.md).

### fornecedores

Dados cadastrais públicos de cada CNPJ que apareceu nos preços, vindos da BrasilAPI (base da Receita Federal). Sem sócios nem telefone. Do e-mail, só o comercial genérico.

- **Quem preenche:** o robô de coleta (`python -m cotacao.coleta fornecedores`).
- **Chave primária:** `cnpj`.
- **Migrações:** 005 e 006.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `cnpj` | `text` | sim | 14 caracteres sem pontuação, aceita o alfanumérico | `11222333000181` |
| `razao_social` | `text` | não | Nome da empresa. Os dígitos de CPF no fim do nome de um MEI são removidos na coleta | `EMPRESA EXEMPLO LTDA` |
| `nome_fantasia` | `text` | não | Nome comercial | `Exemplo Instrumentos` |
| `situacao` | `text` | não | Situação cadastral na Receita | `ATIVA` |
| `data_situacao` | `date` | não | Desde quando está nessa situação | `2005-11-03` |
| `data_abertura` | `date` | não | Data de abertura da empresa | `2005-11-03` |
| `porte` | `text` | não | Porte declarado na Receita | `MICRO EMPRESA` |
| `cnae_codigo` | `text` | não | Código da atividade principal (CNAE) | `4669999` |
| `cnae_descricao` | `text` | não | Descrição da atividade principal | `Comércio atacadista de outras máquinas e equipamentos` |
| `municipio` | `text` | não | Município da sede | `SAO PAULO` |
| `uf` | `text` | não | Estado, duas letras maiúsculas | `SP` |
| `fonte_url` | `text` | sim | Endereço exato da consulta na BrasilAPI | `https://brasilapi.com.br/api/cnpj/v1/11222333000181` |
| `consultado_em` | `timestamptz` | sim | Última consulta na BrasilAPI (padrão: agora) | `2026-12-15 17:10:00-03` |
| `email_comercial` | `text` | não | Só caixa de setor (`vendas@`, `contato@`, `comercial@`...) em domínio da própria empresa. Pode ser do escritório de contabilidade que registrou o CNPJ | `vendas@exemplo.com.br` |

### precos_publicos

Preço unitário que um órgão público pagou por um item, pelo código CATMAT (Compras.gov.br, módulo Pesquisa de Preço). É uma referência do que o governo pagou, não o "preço justo".

- **Quem preenche:** o robô de coleta (`python -m cotacao.coleta precos <catmat>`) e a plataforma, quando consulta a API pública com o banco ligado.
- **Chave primária:** `id`. **Valor único:** `chave_origem` (coletar de novo não duplica). **Índices:** `catmat` e `fornecedor_cnpj`, para as consultas por item e por fornecedor.
- **Sem chave estrangeira de propósito:** o preço é gravado antes de o CNPJ ser consultado na BrasilAPI.
- **Migrações:** 005 e 009.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `catmat` | `text` | sim | Código do Catálogo de Materiais, só dígitos (até 9). Liga com `requisicoes.catmat` | `464619` |
| `descricao_item` | `text` | não | Descrição do item na compra | `TERMO-HIGRÔMETRO DIGITAL` |
| `preco_unitario` | `numeric` | sim | Em reais, exatamente como a fonte publicou (sem limite de casas, nunca `float`). Maior que 0 | `406.62` |
| `quantidade` | `numeric` | não | Quantidade comprada. Maior que 0 | `10` |
| `unidade` | `text` | não | Unidade de fornecimento | `UN` |
| `fornecedor_cnpj` | `text` | não | CNPJ de quem vendeu. `NULL` quando é pessoa física ou estrangeiro | `11222333000181` |
| `fornecedor_nome` | `text` | não | Nome de quem vendeu. Para pessoa física fica `Pessoa física (dado pessoal omitido)` | `EMPRESA EXEMPLO LTDA` |
| `marca` | `text` | não | Marca do produto | `Marca Exemplo` |
| `orgao` | `text` | não | Órgão público que comprou | `Universidade Federal Exemplo` |
| `uasg` | `text` | não | Código da unidade de compra (UASG) | `150000` |
| `municipio` | `text` | não | Município do órgão | `BRASILIA` |
| `uf` | `text` | não | Estado do órgão, duas letras | `DF` |
| `data_compra` | `date` | não | Data da compra | `2025-06-10` |
| `data_resultado` | `date` | não | Data do resultado da compra | `2025-06-20` |
| `id_compra` | `text` | não | Identificador da compra na fonte | |
| `chave_origem` | `text` | sim | Identifica o registro na fonte: CATMAT, compra, item, UASG, data, CNPJ (ou `PF`) e preço. O CPF nunca entra na chave | |
| `fonte_url` | `text` | sim | Consulta exata que trouxe o registro, para conferência | `https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial?...` |
| `coletado_em` | `timestamptz` | sim | Quando o preço entrou no banco pela primeira vez, pelo robô ou pela plataforma (padrão: agora) | `2026-12-15 16:30:00-03` |
| `visto_em` | `timestamptz` | sim | Última vez que o robô ou a plataforma recebeu esse preço da fonte. Decide se o preço está recente (até 7 dias). Padrão: agora | `2026-12-22 09:10:00-03` |

### emails_propostas

E-mails de propostas que o projeto usa nos testes e nas demonstrações: fictícios (criados para teste) ou públicos reais (publicados por órgãos públicos, com os dados pessoais já mascarados). **E-mails reais do Gmail nunca entram aqui.**

- **Quem preenche:** o robô de coleta (`python -m cotacao.coleta emails`), a partir da pasta `exemplos/`.
- **Chave primária:** `id`. **Valor único:** `codigo`. **Índice:** `requisicao_codigo`.
- **Regra:** e-mail `publico` precisa ter `fonte_url`.
- **Migração:** 006.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `bigint` | sim | Número gerado pelo banco | `1` |
| `codigo` | `text` | sim | Identificador do e-mail no projeto | `201-01-alfa` |
| `requisicao_codigo` | `text` | não | Código da requisição. Liga com `requisicoes.codigo`. `NULL` no corpus, que não tem requisição. As propostas públicas usam `REQ-PUB`, que não existe em `requisicoes` | `REQ-201` |
| `fornecedor` | `text` | sim | Nome do fornecedor. Não pode ser vazio | `Fornecedor Alfa` |
| `remetente` | `text` | não | Endereço de resposta informado no exemplo, quando há | |
| `assunto` | `text` | não | Assunto do e-mail | `Cotação REQ-201` |
| `corpo` | `text` | sim | Texto do e-mail (padrão: vazio) | |
| `anexo` | `text` | não | Nome do anexo | `201-02-beta.pdf` |
| `texto_anexo` | `text` | não | Texto lido do anexo (PDF, CSV ou TXT). `NULL` quando não há anexo ou o PDF é só imagem | |
| `natureza` | `text` | sim | `ficticio` (criado para teste) ou `publico` (publicado por órgão público) | `ficticio` |
| `fonte` | `text` | não | Nome do documento de origem, nos públicos | |
| `fonte_url` | `text` | não | Onde o órgão publicou. Obrigatória quando `natureza = 'publico'` | |
| `tema` | `text` | não | Assunto ou dificuldade que o e-mail testa | |
| `arquivo_origem` | `text` | sim | Arquivo do repositório de onde o e-mail foi carregado | `exemplos/estudo-de-caso/manifesto.json` |
| `carregado_em` | `timestamptz` | sim | Quando o robô gravou (padrão: agora) | `2026-12-15 17:20:00-03` |

## Registro de eventos do Chronos

### eventos_analise

Registro de eventos do Chronos Espacial: cada mudança que o navegador registrou numa análise (proposta recebida, preço alterado, revisão do comprador, premissa de risco, decisão…). É uma **cópia auditável** do registro local da plataforma (`site/assets/js/app/tempo.js`) e **só aceita acréscimo**.

- **Quem preenche:** a plataforma, sozinha, quando está aberta pelo servidor local, com login e com banco configurado (`POST /api/eventos`, em `cotacao/eventos.py`). Sem banco, nada é enviado e o registro local continua valendo.
- **Chave primária:** `id`. **Valor único:** `analise_id` + `seq`. **Índice:** `analise_id`, `seq`.
- **Regras:** um gatilho recusa `UPDATE`, `DELETE` e `TRUNCATE`; gravar o mesmo evento de novo não muda nada. Só entram eventos registrados no navegador (nunca reconstruídos). Eventos dos exemplos entram como `ficticio`. Apagar a análise no navegador não apaga daqui.
- **Migração:** 008. **Especificação:** [SPEC-004](../../specs/004-chronos-melhorias/spec.md).

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `text` | sim | Identificador do evento no navegador: análise + `#` + número | `a8f3k2#4` |
| `analise_id` | `text` | sim | Identificador da análise no navegador (ainda não ligado a `requisicoes`) | `a8f3k2` |
| `seq` | `integer` | sim | Ordem do evento dentro da análise. Maior que 0 | `4` |
| `tipo` | `text` | sim | O que aconteceu | `preco_alterado` |
| `origem` | `text` | sim | `registrado` (aconteceu na plataforma) ou `demonstracao` (exemplo fictício) | `registrado` |
| `natureza` | `text` | sim | `real` ou `ficticio` (vem da origem). Filtre por ela antes de qualquer análise | `real` |
| `data_conhecimento` | `timestamptz` | sim | Quando a plataforma ficou sabendo | `2026-12-15 18:02:00-03` |
| `data_efetiva` | `timestamptz` | não | Quando o fato aconteceu (ex.: data do e-mail). `NULL` = não se sabe | `2026-12-15 09:40:00-03` |
| `autor` | `text` | não | Quem fez a mudança | `Ana` |
| `versao_regras` | `text` | não | Versão do motor de regras naquele momento | `2.0` |
| `dados` | `jsonb` | sim | O evento completo, como o navegador gravou: valores antes e depois, fonte e trecho de evidência | `{"campo": "preco", "antes": "410,00", "depois": "379,00", ...}` |
| `gravado_em` | `timestamptz` | sim | Quando chegou ao banco (padrão: agora) | `2026-12-15 18:02:02-03` |

## Análises da plataforma

### analises

As análises da plataforma (requisição, propostas, riscos e passo), como estão na tela. Guarda rascunho também, porque as tabelas do núcleo da cotação só aceitam requisição completa.

- **Quem preenche:** a plataforma, a cada análise salva, quando está aberta pelo servidor local com login e banco (`site/assets/js/app/sincronia.js` → `POST /api/analises` → `cotacao/analises_banco.py`).
- **Chave primária:** `id`. **Índice:** `modo`, `atualizada_em`.
- **Regras:** simulados e reais nunca se misturam, e uma análise não troca de modo. Cada gravação sobe a `versao`; quem grava com versão velha recebe conflito, para não apagar a mudança da outra pessoa. Apagar não tira a linha: o conteúdo sai, fica a marca em `apagada_em`, e ninguém consegue gravar nela de novo. Antes de gravar, CPF, telefone e e-mail viram pontos do mesmo tamanho, e a proposta que veio do Gmail perde o texto inteiro e o remetente (seção 8 da [documentação do banco](README.md#8-privacidade-e-lgpd)).
- **Migrações:** 010 e 011 (`apagada_em`).

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `id` | `text` | sim | O mesmo id da análise no navegador (letras, números, `-` e `_`, até 64) | `EX-M4K2P9ABC` |
| `modo` | `text` | sim | `simulados` (e-mails criados pela dupla) ou `reais` (propostas públicas) | `reais` |
| `documento` | `jsonb` | sim | A análise inteira em JSON, sem dados pessoais | `{"requisicao": {"codigo": "REQ-PUB-01", ...}, "propostas": [...]}` |
| `versao` | `integer` | sim | Sobe 1 a cada gravação. Começa em 1 | `3` |
| `criada_em` | `timestamptz` | sim | Quando a análise chegou ao banco (padrão: agora) | `2026-12-16 16:20:00-03` |
| `atualizada_em` | `timestamptz` | sim | Última gravação (padrão: agora) | `2026-12-16 16:45:00-03` |
| `apagada_em` | `timestamptz` | não | Quando foi apagada. A linha fica só com o id, para os outros navegadores apagarem a cópia deles e ela não voltar. `NULL` = ativa | `2026-12-16 17:10:00-03` |

## Controle

### migracoes_aplicadas

Tabela de controle: registra quais migrações já rodaram, para que nenhuma rode duas vezes. É criada pelo `cotacao/banco.py`, não por uma migração.

| Coluna | Tipo | Obrigatória | Descrição | Exemplo |
|---|---|:---:|---|---|
| `versao` | `text` | sim | Número da migração (chave primária) | `008` |
| `arquivo` | `text` | sim | Nome do arquivo | `008_eventos.sql` |
| `aplicada_em` | `timestamptz` | sim | Quando foi aplicada (padrão: agora) | `2026-12-15 17:50:00-03` |
