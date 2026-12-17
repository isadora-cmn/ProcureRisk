# CLAUDE.md — regras técnicas do ProcureRisk

Guia para quem programa no projeto, pessoa ou agente de IA. Os princípios do produto estão em [`docs/constituicao.md`](docs/constituicao.md); aqui fica o **como**. Em conflito, a constituição vence.

## Fluxo (SDD + TDD)

1. `specs/NNN-nome/spec.md`: o quê e por quê, sem decisão técnica.
2. `plan.md`: como, com quais arquivos e ferramentas.
3. `tasks.md`: tarefas pequenas, em ordem.
4. Cada tarefa: **Red → Green → Diff → Commit**. Primeiro um teste que falha pelo motivo certo, depois o mínimo de código, depois a revisão do diff. Não avançar com teste vermelho.
5. `python -m pytest -q` inteiro passa antes de cada commit.
6. Decisões em que discordamos do agente vão para [`docs/revisao.md`](docs/revisao.md) na hora, não no fim.

## Dinheiro e probabilidade (princípio III)

- Dinheiro em **centavos inteiros** (`int`); probabilidade em **milionésimos inteiros** (0 a 1.000.000, `risk.ESCALA_P`).
- **Proibido `float`** em cálculo ou assinatura de função de regra. `bool` e `None` também são rejeitados.
- Arredondamento **HALF_UP** com `pricing.dividir_half_up`.
- A mesma regra existe em `cotacao/` (Python) e em `site/assets/js/app/regras.js`. As duas usam os casos de `exemplos/` e devem dar o mesmo resultado.

## Regras puras (princípios I e III)

- Funções de regra não leem relógio, rede ou arquivo e não alteram a entrada.
- Todo número de decisão sai de `cotacao/` (ou `regras.js`), testado sem IA. A IA só preenche campos com o trecho de origem.

## Entradas e privacidade (princípio IV)

- Texto de e-mail e anexo vai para a IA delimitado como dado; valor sem trecho literal no texto é descartado (`conferir_evidencias`).
- Erro para a pessoa usuária é uma frase clara em português, sem traceback.
- Logs sem e-mail, preço, chave ou dado pessoal. Segredos em variável de ambiente (`.env`, fora do Git).
- Simulados e Reais nunca se misturam (cada modo grava a sua parte).

## Organização

- Procurar a fonte existente antes de criar arquivo. Reaproveitar `pricing.py`, `risk.py` e `schemas.py`.
- Uma pasta por funcionalidade em `specs/`.
- Commits pequenos, em português, no padrão `tipo(escopo): descrição` (`feat`, `fix`, `test`, `docs`, `refactor`), assinados só pelas autoras.
