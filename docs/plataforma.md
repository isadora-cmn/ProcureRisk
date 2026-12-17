<div align="center">

<img src="img/banner.webp" alt="ProcureRisk" width="100%">

# O que temos hoje no ProcureRisk

**Mapa completo da plataforma, versão de dezembro de 2026**

[📕 Apresentação em PDF](ProcureRisk-Apresentacao.pdf) · [🌐 Página da proposta](../site/proposta.html) · [📘 README](../README.md) · [📐 PRD](prd.md) · [🛠️ Tech Design](design.md)

</div>

<img src="img/demo.gif" alt="Demonstração da plataforma em 9 passos" width="100%">

<sub>Demonstração em 9 passos, com dados fictícios: a Cota lê cinco e-mails difíceis, o Nexus mostra a árvore, o motor compara, a simulação testa outro risco e o relatório indica quem aprova.</sub>

---

## Sumário

1. [Em uma frase](#1-em-uma-frase)
2. [A dor que resolvemos](#2-a-dor-que-resolvemos)
3. [Nossa proposta de valor](#3-nossa-proposta-de-valor)
4. [A jornada de uma compra](#4-a-jornada-de-uma-compra)
5. [Cota, o agente de propostas](#5-cota-o-agente-de-propostas)
6. [Tela por tela](#6-tela-por-tela)
7. [Regras de negócio](#7-regras-de-negócio)
8. [Dados públicos reais](#8-dados-públicos-reais)
9. [Segurança e privacidade](#9-segurança-e-privacidade)
10. [Qualidade: testes e medições](#10-qualidade-testes-e-medições)
11. [Onde roda](#11-onde-roda)
12. [Limites e próximos passos](#12-limites-e-próximos-passos)

---

## 1. Em uma frase

> O ProcureRisk ajuda quem compra para uma empresa a escolher o melhor fornecedor: **não o mais barato no papel, mas o que realmente sai mais em conta e com menos risco.**

Lema: **a Cota lê, o motor decide, a pessoa aprova.**

## 2. A dor que resolvemos

Segunda-feira, 9h. A Ana precisa comprar 200 relés até sexta, e as respostas dos fornecedores chegam em cinco formatos diferentes:

| Formato | Exemplo | O que costuma dar errado |
|---|---|---|
| Tabela | `Relé 24 V \| 200 \| R$ 12,40` | número copiado da coluna errada |
| Inglês | `Price per unit R$ 11,90, shipping…` | campo esquecido |
| Por extenso | `entrega em onze dias` | prazo não é comparado |
| Sem centavos | `R$ 13 cada, frete R$ 35` | vírgula no lugar errado |
| Linhas soltas | `Preço:` ↵ `R$ 12,80` | valor trocado de campo |

Os quatro problemas que aparecem:

- ⌨️ **Redigitação:** tudo vai para uma planilha na mão, e um zero a mais muda o vencedor.
- 🎲 **Dado que falta vira chute:** frete "a combinar" acaba como zero.
- ⏱️ **Barato que sai caro:** o menor preço pode vir com prazo longo ou risco de atraso.
- 🧾 **Sem rastro:** ninguém sabe de qual frase saiu cada número.

Contexto: numa pesquisa com 354 profissionais de compras, 8 em cada 10 cotações ainda correm por e-mail e planilha (Globality, 2022, divulgada pela SCMR; há viés, porque a empresa vende software). No setor público, a pesquisa direta de preços pode ser feita por e-mail, com no mínimo três fornecedores (IN SEGES/ME nº 65/2021, art. 5º).

## 3. Nossa proposta de valor

| Para quem | O que ganha |
|---|---|
| **Comprador** | Não digita mais proposta. Vê na hora o que falta pedir ao fornecedor. |
| **Gerente e diretoria** | Recomendação com o motivo, o custo real, o risco e a alçada certa. |
| **Auditoria** | Cada número com o trecho exato do e-mail e regras versionadas. |
| **TI e segurança** | IA que roda no computador da empresa: nenhum e-mail sai da máquina. |

O exemplo que resume o valor:

| Fornecedor | Custo direto | Chance de atraso | Custo esperado | Resultado |
|---|---:|---:|---:|---|
| C | R$ 8.000 | entrega em 15 dias | — | ❌ eliminado (prazo máximo é 10) |
| A | R$ 10.000 | 30% | R$ 16.000 | parece o melhor |
| **B** | R$ 12.000 | 5% | **R$ 13.000** | ✅ **recomendado** · aprova o **gerente** |

Um atraso custaria R$ 20.000. Olhando só o preço, a escolha seria A. Com o risco na conta, B sai R$ 3.000 mais barato.

## 4. A jornada de uma compra

```mermaid
flowchart LR
    A["📋 Requisição<br/>item, quantidade, prazo"] --> B["📬 Propostas<br/>Gmail, PDF, texto"]
    B --> C{{"🤖 Cota lê<br/>valor + trecho"}}
    C --> N["🌳 Nexus<br/>árvore + evidências"]
    N --> D["✅ Pessoa confere<br/>e confirma"]
    D --> E["⚖️ Comparação<br/>custo direto D"]
    E --> F["📈 Risco<br/>custo esperado E"]
    F --> G["📄 Relatório<br/>recomendação + alçada"]
    G --> H[("🗂️ Decisões")]
```

## 5. Cota, o agente de propostas

<img src="img/cota-cartao.webp" alt="Proposta lida pela Cota" width="100%">

**O que faz:** lê sozinha cada proposta importada e preenche fornecedor, preço, frete, prazo, quantidade, CNPJ e pagamento, cada um com o trecho de origem.

| Etapa | Como funciona |
|---|---|
| **Fila** | Toda proposta com texto entra na fila sozinha, inclusive as que a leitura por regras não conseguiu ler. |
| **Leitura** | Um e-mail por vez, de 25 a 75 s cada, com modelo aberto (Qwen 3.5 4B) no Ollama, na placa de vídeo. |
| **Conferência** | Valor cujo trecho não existe literalmente no e-mail é descartado. |
| **Junção** | O que a pessoa digitou nunca é sobrescrito. Se a Cota deixa em branco, fica em branco. |
| **Transparência** | Selo "Lida pela Cota", lista do que mudou, link para voltar à leitura por regras e o que falta pedir. |
| **Painel** | Propostas lidas, campos preenchidos, correções, dados que faltam, tempo médio e últimas leituras. |
| **Conversa** | Na mesma tela, dá para perguntar sobre o projeto e as requisições. Ela responde com RAG: busca os trechos nas fontes do projeto por palavra e por significado, junta os melhores e cita cada um. Sem evidência, diz que não encontrou. |
| **Sem IA** | Sem o Ollama, a plataforma segue com a leitura por regras e avisa no cartão. |

<table><tr>
<td width="50%"><img src="img/cota-lendo.webp" alt="Cota lendo"><br><b>Trabalhando:</b> selo "Cota lendo…"</td>
<td width="50%"><img src="img/agente.webp" alt="Painel da Cota"><br><b>Painel:</b> indicadores e últimas leituras</td>
</tr></table>

## 6. Tela por tela

<img src="img/nexus.webp" alt="Nexus: a árvore da requisição" width="100%">

**Nexus, a árvore da requisição.** A requisição fica no centro e cada fornecedor é um galho, com o selo "Lida pela Cota" quando ela leu a proposta. Um clique abre a situação, o custo direto, a origem de cada valor e o trecho destacado no e-mail. Pelo servidor local, "Ler documento completo" busca o PDF, TXT ou CSV original no Gmail, sob demanda e sem gravar em disco. "Simular risco" testa outro cenário e "Restaurar" volta ao salvo. Requisição sem propostas mostra um galho vazio com os caminhos para importar.

**Chronos Espacial, a história da cotação.** É uma aba da Nexus que mostra a cotação ao longo do tempo: cada proposta é um ponto numa cena 3D, com uma régua de preço e, quando existe, o preço de referência público. Na linha do tempo dá para reproduzir a cotação, pausar, ir para uma data, andar evento por evento, pular para a próxima mudança relevante e comparar dois momentos (A × B). Clicar num evento mostra o antes e o depois, a diferença, o documento e o trecho de onde veio a mudança. O Chronos global junta todas as requisições.

Para que serve: responder "o que sabíamos no dia 8?", "quando a Alfa baixou o preço?" ou "o que mudou desde a semana passada?". Cada momento mostra só o que já era conhecido naquele instante, sem informação do futuro, e o custo e o ranking de cada momento vêm do motor de regras, não da IA. Cada mudança salva vira um evento num registro só de acréscimo (nada é apagado ou reescrito), guardado no navegador e, com o servidor e o banco ligados, copiado para o PostgreSQL. A Cota abre o Chronos por pedido escrito, como "mostra quando a Alfa baixou o preço", "vai para 08/11" ou "compara o início com agora"; esses pedidos só navegam e nunca alteram dados. A cena pode ser exportada como imagem, relatório ou JSON. Exemplos e simulações usam dados fictícios e aparecem com o selo "dados fictícios".

| Tela | Para que serve | |
|---|---|---|
| **Início** | O que pede atenção agora, o fluxo das compras e as sugestões da Cota. | <img src="img/painel.webp" width="260"> |
| **Caixa de propostas** | Orçamentos do Gmail (só leitura), ligados à requisição pelo código no assunto. | <img src="img/caixa.webp" width="260"> |
| **Requisições** | Todas as análises, com situação, recomendação e alçada. | <img src="img/requisicoes.webp" width="260"> |
| **Propostas** (passo 2) | Leitura da Cota com a origem de cada valor; conferir e confirmar. | <img src="img/propostas.webp" width="260"> |
| **Comparação** (passo 3) | Válidas, pendentes e eliminadas, com o motivo e o ranking por custo direto. | <img src="img/comparacao.webp" width="260"> |
| **Risco** (passo 4) | Chance de atraso, perda e fonte; os dois rankings lado a lado. | <img src="img/risco.webp" width="260"> |
| **Relatório** (passo 5) | Recomendação, alçada, evidências; JSON, PDF e registro da decisão. | <img src="img/relatorio.webp" width="260"> |
| **Cota · agente** | Painel do agente e conversa com as fontes do projeto. | <img src="img/agente.webp" width="260"> |
| **Nexus · árvore** | A requisição no centro e cada fornecedor como galho: evidências destacadas, anexo original do Gmail, simulação de risco temporária e pergunta pronta para a Cota. | <img src="img/nexus.webp" width="260"> |
| **Chronos Espacial** | A história da cotação: cada proposta na linha do tempo, comparação de dois momentos, evidência de cada mudança, sem informação do futuro. | — |
| **Fornecedores** | Consulta de CNPJ em base pública e preços já propostos. | <img src="img/fornecedores.webp" width="260"> |
| **Preços de referência** | Quanto o governo pagou pelo mesmo item (Compras.gov.br). | <img src="img/precos.webp" width="260"> |
| **Decisões** | Registro das decisões do projeto e das compras, com contexto e alternativas. | — |
| **Ajuda e Usuários** | Como usar, critérios de aceite cobertos e gestão de contas e papéis. | — |

Também temos: **site institucional** com o cubo da identidade v4, **página da proposta**, **login** e versão para **celular**.

<table><tr>
<td><img src="img/celular-site.webp" width="200"></td>
<td><img src="img/celular-proposta.webp" width="200"></td>
<td><img src="img/celular-inicio.webp" width="200"></td>
</tr></table>

## 7. Regras de negócio

| Regra | O que define |
|---|---|
| **RN01** | `D = P × Q + F`, em centavos exatos |
| **RN02** | Prazo acima do máximo elimina; dado essencial faltando deixa pendente |
| **RN03** | Desempate por D, prazo, nome e identificador |
| **RN04** | `E = D + p × L`, com p entre 0 e 1 e L ≥ 0, informados com fonte |
| **RN05** | Ranking por risco só com p, L e fonte em todas as válidas |
| **RN06** | Com proposta pendente, a recomendação é provisória |
| **RN07** | Alçada pelo custo direto: até R$ 5.000 comprador, até R$ 20.000 gerente, acima diretoria |

Decisões que guiam tudo: **D01** a IA só lê, nunca calcula · **D04** campo ausente nunca vira zero · **D02** dois rankings sempre visíveis · **D03** alçada sempre pelo custo direto.

## 8. Dados públicos reais

- **Compras.gov.br:** preços pagos pelo governo no mesmo item (código CATMAT).
- **BrasilAPI:** situação cadastral do CNPJ.
- **15 propostas reais** publicadas por UFES, UFSCar e Governo de Rondônia, com a fonte e os dados pessoais mascarados.

**Botão Simulados | Reais**, no topo da plataforma. Cada modo guarda as suas requisições separadas, e os dois nunca se misturam:

| Modo | O que mostra |
|---|---|
| **Simulados** | Requisições e e-mails criados pela dupla para testar: uma conta Gmail fez o papel de fornecedor e outra o de comprador. Empresas, preços e riscos são inventados |
| **Reais** | As propostas de verdade de WEG, Romagnole e Comtrafo para um transformador a seco, publicadas pela UFES em 2019 e com dados pessoais mascarados. A requisição REQ-PUB-01 foi montada por nós para comparar as três. Os preços públicos e as empresas vêm do nosso robô de coleta |

Nos dados reais, a proposta da Romagnole fica pendente: o PDF traz o preço com 4 casas e não informa o prazo de entrega. A plataforma não chuta: pede a confirmação do comprador.

**Banco na nuvem e trabalho em dupla.** Com o servidor local e o banco PostgreSQL ligados (no computador ou no Supabase):

- O **robô de coleta** roda sozinho no GitHub, segunda, quarta e sexta, e renova os preços, as empresas e os e-mails.
- A **análise salva** por uma pessoa chega sozinha no navegador da outra. Se as duas mexem ao mesmo tempo, quem grava por cima de uma versão antiga recebe a versão da outra com um aviso: nada se perde sem aviso.
- No passo **2 Propostas**, o quadro **E-mails do banco** traz os e-mails guardados pelo robô para importar com um clique, sem o remetente.

Detalhes em [`banco/README.md`](banco/README.md).

## 9. Segurança e privacidade

| Tema | Como está |
|---|---|
| IA | Roda no computador da empresa; nenhum texto de e-mail sai da máquina. |
| Golpes no e-mail | Cada e-mail é lido sozinho; instruções escondidas são ignoradas (0 de 4 nos testes). |
| Gmail | Acesso somente leitura; credenciais fora do repositório. |
| Login | Papéis (comprador, aprovador, administrador), senha só como hash, sessão que expira, bloqueio após 5 erros. |
| Logs | Sem conteúdo comercial, preços ou chaves. |

## 10. Qualidade: testes e medições

| O quê | Resultado |
|---|---|
| Testes automáticos (pytest) | **490** (sem o banco de teste, 418 passam e os 71 do banco são pulados; em 17/12, com ele, 484 de 485 passaram). Saída em [revisao.md](revisao.md) |
| Testes de aceite no navegador (CA01–CA21 + determinismo) | **22 de 22** |
| Acerto da Cota nos 30 e-mails anotados | **96%** (regras: 90%) |
| Valores inventados pela Cota | **0** (regras: 1) |
| Instruções escondidas obedecidas | **0 de 4** |

| Campo | Regras | Cota |
|---|:---:|:---:|
| Preço | 90% | **97%** |
| Frete | 87% | **97%** |
| Prazo | 87% | **93%** |
| Quantidade | 97% | **97%** |

Base de testes: 30 e-mails anotados, 30 ofertas do estudo de caso, 80 ofertas em PDF e CSV, 15 propostas públicas reais. Detalhes em [`ia-local.md`](ia-local.md).

## 11. Onde roda

| Versão | O que tem | Como abrir |
|---|---|---|
| **Local (completa)** | Login, Gmail, Cota ao vivo, preços públicos, banco (local ou Supabase) | `cd site && python servidor.py` → http://127.0.0.1:8000 |
| **Online (demo)** | Site, proposta, plataforma como visitante nos modos Simulados e Reais, leituras gravadas da Cota, cópia pública do banco (`python -m cotacao.demo_banco`) | [procurerisk.vercel.app](https://procurerisk.vercel.app), pasta `site/` (veja o README) |
| **Linha de comando** | Mesmas regras em Python | `python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails` |

## 12. Limites e próximos passos

**Hoje não faz:** enviar pedido, aprovar sozinho, falar com o fornecedor, ler PDF digitalizado (imagem), requisição com vários itens ou moedas.

**Próximos passos:**

- [ ] Ler PDF digitalizado e foto (OCR)
- [ ] Rascunho de e-mail para pedir o que falta, dentro da plataforma
- [ ] Requisição com vários itens
- [ ] Histórico de atrasos por fornecedor para estimar o risco
- [x] Publicar a demonstração online ([procurerisk.vercel.app](https://procurerisk.vercel.app))
- [ ] Piloto com compradores reais

---

<div align="center"><sub>ProcureRisk · Cotação Certa · Alessandra Vaz e Isadora · Especificar e Construir com IA · 2026</sub></div>
