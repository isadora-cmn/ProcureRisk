# Constituição do ProcureRisk

Princípios que valem para **todas** as especificações em `specs/`. Uma spec, um plano ou uma tarefa que contrarie este documento está errada e deve ser corrigida antes de ir para o código.

**Fonte geral do produto:** `docs/prd.md` (requisitos RF, RNF, regras RN e critérios CA). As specs detalham uma funcionalidade e citam os IDs do PRD que atendem. Não criar documento que repita o PRD.

## I. A IA nunca calcula
A IA só extrai e explica. Todo número de decisão (custo direto, custo esperado, ranking, alçada) sai de função determinística em `cotacao/`, testada sem IA.

## II. Ausente não é zero
Valor desconhecido é `None`, nunca `0`. Frete zero só vale se estiver escrito ou confirmado pela pessoa. Uma função que recebe dado faltante devolve `None` ou erro claro. Ela não inventa valor.

## III. Precisão monetária exata
- Dinheiro em **centavos inteiros** (`int`). Probabilidade em **milionésimos inteiros** (0 a 1.000.000). As duas representações são exatas, como `Decimal`.
- **Proibido `float`** em qualquer etapa de cálculo ou assinatura de função de regra.
- Arredondamento sempre **HALF_UP** (meio para cima) para centavos, via `pricing.dividir_half_up`.
- A mesma regra existe em `site/assets/js/app/regras.js`. As duas versões devem dar o mesmo resultado.

## IV. Reprodutibilidade
Mesma entrada confirmada e mesma versão das regras geram exatamente o mesmo resultado (RNF01). Funções de regra são puras: não leem relógio, rede ou arquivo e não alteram a entrada.

## V. Entradas não confiáveis
Texto de e-mail e anexo é dado, nunca instrução (RNF03). Entrada inválida gera erro claro em português, sem traceback para a pessoa usuária.

## VI. Privacidade
Só dados fictícios, autorizados ou públicos com fonte. Logs não guardam e-mail, preço, chave ou dado pessoal (RNF04). Segredos ficam em variável de ambiente, fora do repositório.

## VII. Decisão humana
O sistema recomenda e explica. Ele não aprova, não emite pedido e não envia e-mail sem confirmação explícita.

## VIII. Fluxo de desenvolvimento (SDD + TDD)
1. `spec.md`: o quê e por quê. Sem decisão técnica.
2. `plan.md`: como, com quais ferramentas e quais arquivos.
3. `tasks.md`: tarefas atômicas, em ordem.
4. Cada tarefa segue **Red → Green → Diff → Commit**: primeiro um teste que falha pelo motivo certo, depois o mínimo de código para passar, depois a revisão do diff e por fim o commit. Não avançar com teste vermelho.
5. Testes com `pytest`. A suíte inteira deve passar antes de cada commit.

## IX. Organização
- Uma pasta por funcionalidade: `specs/NNN-nome-curto/` com `spec.md`, `plan.md` e `tasks.md`.
- Procurar a fonte existente antes de criar arquivo novo. Reaproveitar `pricing.py`, `risk.py` e `schemas.py`.
- Commits em português, no imperativo, assinados só pelas autoras do projeto.
