# Spec do produto: comparar propostas com risco e recomendar

**Produto:** ProcureRisk · módulo Cotação Certa
**Autoras:** Alessandra Vaz e Isadora Militão Neves
**Versão:** 1.0 — 17/12/2026
**Constituição:** [`constituicao.md`](constituicao.md) (princípios I a V)
**Origem:** [`prd.md`](prd.md) v2.1. Esta spec é o **quê** e o **porquê**; o como está em [`plano.md`](plano.md).

## 1. Por quê

Uma compra B2B recebe propostas por e-mail, cada uma num formato. Hoje alguém digita tudo numa planilha, erra uma vírgula (R$ 22,50 vira R$ 225), escolhe o menor preço unitário sem olhar frete e prazo, e no fim não sabe explicar quem decidiu e por quê.

O menor preço unitário nem sempre é o menor custo total. E o menor custo total pode não ser a melhor escolha quando um fornecedor costuma atrasar e o atraso custa caro.

O ProcureRisk responde a uma pergunta: **"qual proposta devo escolher, quanto ela custa de verdade, quanto risco ela traz e quem precisa aprovar?"**, com cada número ligado à sua fonte.

## 2. Quem usa

| Papel | O que precisa |
|---|---|
| Comprador | Comparar propostas sem digitar e justificar a escolha |
| Analista | Ver o que muda quando o risco de atraso entra na conta |
| Aprovador | Saber se a compra está na sua alçada e conferir as provas |
| Fornecedor | Ter a proposta lida do jeito que escreveu |

## 3. Jornadas

### J1. Do e-mail à recomendação (comprador)

1. O comprador cria a requisição: item, quantidade, prazo máximo e requisitos obrigatórios.
2. As propostas chegam por e-mail. O sistema lê cada uma e mostra preço, frete e prazo, **com o trecho de onde tirou cada valor**.
3. O que não estava claro aparece como pendente. O comprador confirma ou corrige.
4. O sistema elimina as propostas fora do prazo ou que não atendem a um requisito, e diz por quê.
5. O comprador vê o ranking pelo custo direto (preço × quantidade + frete) e a recomendação.
6. O sistema indica a alçada. O comprador gera o relatório e encaminha.

### J2. E se o fornecedor atrasar? (analista)

1. Com as propostas confirmadas, o analista informa, para cada fornecedor, a chance de atraso e quanto um atraso custaria, com a origem (hipótese ou histórico).
2. O sistema mostra o custo esperado e um segundo ranking, pelo risco, ao lado do primeiro.
3. Se a recomendação muda, o sistema mostra a diferença em reais. O analista testa outras premissas e vê o efeito na hora.

### J3. Conferir e aprovar (aprovador)

1. O aprovador abre o relatório: entradas confirmadas, fontes, cálculos, rankings, eliminadas, pendências, alçada e versão das regras.
2. Ele confere qualquer número clicando na fonte e decide. O sistema não aprova por ele.

## 4. Regras de negócio

- **R1. Custo direto** D = preço unitário × quantidade + frete, em reais, com centavos, arredondado meio para cima.
- **R2. Eliminação e pendência.** Prazo acima do máximo ou requisito não atendido elimina a proposta. Campo essencial desconhecido deixa a proposta pendente, nunca válida. O relatório separa eliminadas e pendentes.
- **R3. Ranking-base** das válidas por menor D. Empate: menor prazo, depois nome do fornecedor em ordem alfabética.
- **R4. Custo esperado** E = D + p × L, com p (chance de atraso) entre 0 e 1 e L (perda se atrasar) maior ou igual a zero.
- **R5. Ranking econômico** só quando todas as propostas elegíveis têm p, L e origem confirmados. Sem isso, o sistema mostra o ranking-base e avisa que não é uma conclusão sobre risco.
- **R6. Recomendação** é a primeira do ranking econômico, quando existe; senão, a primeira do ranking-base. Com proposta pendente, a recomendação é provisória.
- **R7. Alçada** pelo custo direto da recomendada (não pelo custo esperado): até R$ 5.000,00, comprador; de R$ 5.000,01 a R$ 20.000,00, gerente; acima de R$ 20.000,00, diretoria. Indicar não é aprovar.
- **R8.** Sem proposta válida, não há recomendação, e o sistema lista os motivos.

## 5. Critérios de aceite

Valores calculáveis à mão. Os IDs são os do PRD.

**Custo e ranking**
- **CA01.** **Dado** preço R$ 10,00, quantidade 100 e frete R$ 50,00, **quando** calculo, **então** o custo direto é R$ 1.050,00.
- **CA02.** **Dado** duas propostas válidas, a de preço unitário maior com custo direto menor, **quando** comparo, **então** a de menor custo direto lidera.
- **CA04.** **Dado** duas propostas com o mesmo custo direto, **quando** comparo, **então** vence a de menor prazo; com prazo igual, a ordem alfabética do fornecedor decide.

**Eliminação e pendência**
- **CA03.** **Dado** prazo prometido maior que o máximo, **quando** valido, **então** a proposta é eliminada com o motivo.
- **CA07.** **Dado** todas as propostas fora do prazo, **quando** comparo, **então** não há recomendação e os motivos aparecem.
- **CA16.** **Dado** requisito 24 V e oferta 12 V, **quando** valido, **então** a proposta é eliminada; se a tensão não estiver na proposta, fica pendente.
- **CA20.** **Dado** uma proposta válida e outra pendente, **quando** comparo, **então** o resultado é provisório até a pendência ser resolvida ou excluída.

**Leitura das propostas**
- **CA10.** **Dado** um e-mail com preço, frete e prazo escritos, **quando** o sistema lê, **então** os três campos aparecem com o trecho de origem, para confirmação.
- **CA11.** **Dado** frete ausente ou prazo ilegível, **quando** o sistema lê, **então** pede confirmação e não inventa valor.
- **CA18.** **Dado** a leitura automática indisponível, **quando** tento ler, **então** vejo um aviso claro e posso digitar os campos, sem perder as outras propostas.

**Risco**
- **CA12.** **Dado** A com D = R$ 10.000,00 e p = 0,30, e B com D = R$ 12.000,00 e p = 0,05, com L = R$ 20.000,00 para as duas, **quando** simulo, **então** E(A) = R$ 16.000,00, E(B) = R$ 13.000,00, B é recomendada, a diferença esperada é R$ 3.000,00 e a alçada é gerente.
- **CA13.** **Dado** o cenário do CA12, **quando** mudo L para zero nas duas, **então** A lidera com R$ 10.000,00.
- **CA14.** **Dado** p fora de 0 a 1 ou L negativo, **quando** simulo, **então** a entrada é recusada.
- **CA15.** **Dado** uma proposta elegível sem p ou L, **quando** comparo, **então** o ranking-base aparece e o ranking econômico fica indisponível.

**Alçada**
- **CA05 / CA06.** **Dado** custo direto da recomendada de R$ 5.000,00 / R$ 5.000,01, **quando** consulto, **então** a alçada é comprador / gerente.
- **CA17.** **Dado** R$ 20.000,00 / R$ 20.000,01, **quando** consulto, **então** gerente / diretoria.
- **CA21.** **Dado** D = R$ 4.900,00 e E = R$ 7.000,00, **quando** consulto, **então** a alçada é comprador, e o risco aparece à parte.

**Erros e provas**
- **CA08.** **Dado** quantidade zero, negativa ou fracionária, **quando** a requisição é lida, **então** aparece uma mensagem clara, sem erro técnico.
- **CA09.** **Dado** um arquivo de proposta inexistente ou vazio, **quando** o sistema lê, **então** aparece uma mensagem clara.
- **CA19.** **Dado** uma análise concluída, **quando** gero o relatório, **então** ele traz entradas, fontes, cálculos, rankings, alçada e versão das regras.

## 6. Fora do escopo

- Aprovar a compra, emitir pedido ou enviar e-mail ao fornecedor.
- Integração com ERP ou marketplace, pagamentos e crédito.
- Vários itens ou moedas na mesma requisição, impostos, desconto por volume e valor presente.
- Inventar probabilidade de atraso: ela sempre vem da pessoa, com a origem.
- Treinar modelos de IA.

## 7. Funcionalidades de apoio

Existem no produto e têm spec própria, mas não mudam as regras acima:

| Funcionalidade | Spec |
|---|---|
| Ponto de equilíbrio de risco entre duas propostas | [`specs/001-ponto-de-equilibrio`](../specs/001-ponto-de-equilibrio/spec.md) |
| Chronos: a cotação no espaço e no tempo | [`specs/002`](../specs/002-chronos-3d/spec.md), [`003`](../specs/003-fundacao-temporal-chronos/spec.md), [`004`](../specs/004-chronos-melhorias/spec.md) |
| Leitura do Gmail, banco de preços públicos, robô de coleta e demonstração online | registradas no PRD v2.1, seção 10.1 (extras fora da avaliação) |
