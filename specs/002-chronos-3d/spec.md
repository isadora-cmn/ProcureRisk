# Especificação: Chronos 3D, a cotação reconstruída no tempo

> **Substituída** pela SPEC-003 (Chronos Espacial) em 15/12/2026. A aba e o código foram retirados; esta spec fica como histórico.

**ID:** SPEC-002
**Domínio:** Nexus (visualização)
**Atende:** RF06, RF10 e RF12 do `docs/prd.md`. Referências em `docs/referencias-visuais/README.md` (seção "Chronos 3D").
**Constituição:** `.specify/memory/constitution.md`

## 1. Visão geral e objetivo

A árvore do Nexus mostra a cotação **como está hoje**. Não mostra **como ela chegou aí**: em que ordem as propostas chegaram e quando a recomendação mudou de fornecedor.

O Chronos é uma **nova aba** do Nexus que reconstrói a cotação passo a passo, num espaço 3D que a pessoa gira com o mouse. Cada proposta é um galho que nasce numa espiral, na ordem em que chegou. Uma linha do tempo com play mostra, em cada momento, **só o que já se sabia** e quem estaria recomendado.

Nada do Nexus atual é removido ou alterado.

## 2. Regras de negócio

- **Ordem de chegada:** data do e-mail de origem quando existir. Sem data, vale a ordem de importação, rotulada como tal. Nenhum horário é inventado.
- **Sem informação do futuro:** no momento k, a análise considera só as k primeiras propostas, com os valores como estão confirmados hoje. O resultado vem do mesmo motor de regras da plataforma (D01), nunca de cálculo próprio da tela.
- **Mudança de líder:** quando a recomendação do momento k é outro fornecedor em relação ao momento k−1, o evento é destacado.
- **Recomendação provisória:** se houver proposta pendente naquele momento, o rótulo diz "provisória" (RN06).

## 3. Histórias de usuário e critérios de aceite

### US-01: Ver a cotação crescer no tempo
**Como** comprador, **quero** reproduzir a chegada das propostas, **para** entender como a decisão se formou.

- **CA-01.1:** **Dado** o exemplo do PRD confirmado (A, B e C), **quando** abro o Chronos, **então** vejo 3 galhos e o momento final selecionado.
- **CA-01.2:** **Dado** o momento 1, **então** só a proposta A aparece e ela é a recomendada.
- **CA-01.3:** **Dado** o momento 2, **então** aparecem A e B e a recomendação passa a ser B (custo esperado com as premissas do exemplo), com o evento "passou a liderar".
- **CA-01.4:** **Dado** o momento 3, **então** C aparece como eliminada (prazo) e B continua recomendada.

### US-02: Explorar o espaço
**Como** comprador, **quero** girar, aproximar e escolher vistas prontas, **para** ver os galhos de vários ângulos.

- **CA-02.1:** arrastar gira a cena; a roda do mouse e os botões + e − aproximam e afastam; as setas do teclado também giram.
- **CA-02.2:** os botões "Frente", "Cima" e "Inicial" levam a vistas prontas.
- **CA-02.3:** clicar num galho mostra os detalhes da proposta: custo direto, prazo, situação e motivos.

### US-03: Alternativa sem 3D
**Como** pessoa que usa leitor de tela ou prefere texto, **quero** um diário em lista com os mesmos eventos, **para** ter a mesma informação sem a cena.

- **CA-03.1:** o diário lista cada momento, em ordem, com a recomendação daquele momento. Clicar num item leva a cena a esse momento.
- **CA-03.2:** com "reduzir movimento" ligado no sistema, não há giro automático nem animação.

## 4. Invariantes

1. A tela só lê os dados: abrir o Chronos não grava nada.
2. O momento final do Chronos tem a mesma recomendação da comparação.

## 5. Fora do escopo

- As outras visões 3D da pasta de referências (Prism, Atlas, Horizon, Constellation, City). Ficam para outras specs.
- Bibliotecas 3D externas (Three.js, React Three Fiber): a cena usa CSS 3D, sem dependência nova.
- Histórico de quando cada campo foi confirmado.
