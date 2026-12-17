# Especificação: Ponto de equilíbrio de risco entre duas propostas

**ID:** SPEC-001
**Domínio:** análise econômica de risco (Cotação Certa)
**Atende:** RF11 (simular premissas), RN04 (custo esperado) e CA12/CA13 do `docs/prd.md`
**Constituição:** `docs/constituicao.md`

## 1. Visão geral e objetivo

Hoje o comprador vê qual proposta vence **para a perda L que informou**. Mas L quase sempre é uma estimativa (quanto custa à empresa um atraso?). Se a pessoa errar L, a recomendação pode virar.

Esta funcionalidade responde à pergunta: **"a partir de que perda L a proposta mais cara passa a valer mais a pena?"** Com esse número, o comprador sabe se a decisão é robusta ("só mudaria se o atraso custasse mais de R$ 8.000, e estimamos R$ 20.000") ou frágil.

## 2. Regras de negócio

Para duas propostas elegíveis A e B, com custo direto D e probabilidade de atraso p, o custo esperado é `E = D + p × L` (RN04). As duas empatam quando:

```
L* = (D_B − D_A) / (p_A − p_B)
```

| Situação | Resultado |
|---|---|
| L* existe e é maior ou igual a zero | Informar L*. Abaixo de L* vence a de menor custo esperado com L = 0 (a de menor D); acima de L* vence a de menor p. |
| p_A = p_B | Não há ponto de equilíbrio: a diferença entre elas não depende de L. Vence sempre a de menor D. |
| Uma tem D menor **e** p menor ou igual | Não há ponto de equilíbrio: ela vence para qualquer L ≥ 0 (dominância). |
| D_A = D_B e p diferentes | L* = R$ 0,00: para qualquer perda positiva vence a de menor p. |

L* é mostrado em reais com centavos, arredondado meio para cima.

## 2.1 Jornada

1. O analista já confirmou as propostas e informou a probabilidade de atraso de cada uma e a perda L que estima.
2. Ele vê que B é recomendada para a perda que informou e se pergunta: "e se eu errei a perda?".
3. Ele escolhe as duas propostas que quer comparar e pede o ponto de equilíbrio.
4. O sistema responde: "abaixo de R$ 8.000,00 vence A; acima, vence B". Como ele estima R$ 20.000,00, bem acima do ponto, a escolha de B é robusta.
5. Se as duas tivessem a mesma probabilidade, ou se uma fosse mais barata e mais segura, o sistema diria que não há ponto de virada, e ele não precisaria discutir a estimativa.
6. Com isso, ele segue para a aprovação, sem mudar o ranking nem a recomendação.

## 3. Histórias de usuário e critérios de aceite

### US-01: Saber quanto a perda precisa valer para a escolha mudar
**Como** analista de compras,
**quero** ver a perda L em que duas propostas empatam,
**para** saber se a recomendação continua de pé quando a minha estimativa de L está errada.

- **CA-01.1:** **Dado** A com D = R$ 10.000,00 e p = 0,30, e B com D = R$ 12.000,00 e p = 0,05, **quando** calculo o ponto de equilíbrio, **então** L* = **R$ 8.000,00**. Abaixo dele vence A e acima vence B.
- **CA-01.2:** **Dado** o mesmo cenário, **quando** uso L = L*, **então** os dois custos esperados são iguais (R$ 12.400,00).
- **CA-01.3:** **Dado** o mesmo cenário com A e B trocadas de lugar, **quando** calculo, **então** o resultado é o mesmo (a ordem de entrada não importa).

### US-02: Ser avisado quando não existe ponto de virada
**Como** analista,
**quero** saber quando uma proposta vence qualquer que seja a perda,
**para** não perder tempo discutindo estimativas de L.

- **CA-02.1:** **Dado** A e B com a mesma p (0,10) e D de R$ 1.000,00 e R$ 1.200,00, **quando** calculo, **então** não há ponto de equilíbrio, A vence sempre e o motivo diz que as probabilidades são iguais.
- **CA-02.2:** **Dado** A com D = R$ 1.000,00 e p = 0,05, e B com D = R$ 1.200,00 e p = 0,20, **quando** calculo, **então** não há ponto de equilíbrio e o motivo diz que A é mais barata e mais segura (vence para qualquer L).
- **CA-02.3:** **Dado** A e B com o mesmo D (R$ 1.000,00) e p de 0,10 e 0,20, **quando** calculo, **então** L* = R$ 0,00 e acima dele vence A (menor p).

### US-03: Valores exatos
**Como** aprovador,
**quero** que o número mostrado seja exato, com centavos,
**para** poder conferir a conta à mão.

- **CA-03.1:** **Dado** D_A = R$ 100,00 e D_B = R$ 100,01, com p_A = 0,40 e p_B = 0, **quando** calculo, **então** L* = 2,5 centavos arredondado meio para cima = **R$ 0,03**.

## 4. Invariantes de domínio

1. **Precisão:** L* exato, com centavos, arredondado meio para cima. A conta à mão e a do sistema dão o mesmo valor.
2. **Não negatividade:** L* nunca é negativo. Quando a conta daria negativo, não existe ponto de equilíbrio.
3. **Simetria:** trocar a ordem das propostas não muda L* nem quem vence acima e abaixo dele.
4. **Imutabilidade:** o cálculo não altera os valores de entrada.

## 5. Pré-condições e tratamento de erros

- D é um valor em reais maior ou igual a zero. p é uma probabilidade entre 0 e 1.
- D negativo ou p fora de [0, 1]: recusar com uma mensagem clara em português.
- Valor ausente ou que não seja exato: recusar e nunca tratar como zero (constituição, princípios II e III).

## 6. Fora do escopo

- Comparar mais de duas propostas de uma vez (cada par é calculado separadamente).
- Mostrar o ponto de equilíbrio para a pessoa usuária. Fica para outra spec.
- Variar D ou p (sensibilidade de preço ou de probabilidade).
- Mudar o ranking, a recomendação ou a alçada: é só uma informação de apoio.
