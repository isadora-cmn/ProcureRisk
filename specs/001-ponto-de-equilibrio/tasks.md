# Plano de execução atômico (tasks): Ponto de equilíbrio de risco

**Baseado em:** `plan.md`
**Protocolo obrigatório:** TDD estrito (`Red → Green → Diff → Commit`). Não avançar para a próxima tarefa enquanto a atual não estiver verde e commitada.

---

### Fase 1: Preparação e validação de contrato

- [x] **T01: Estrutura inicial e rejeição de entrada inválida**
  - **Arquivos:** `tests/test_equilibrio.py`, `cotacao/equilibrio.py`
  - **Ação:** escrever testes verificando que `float`, `bool` e `None` geram `TypeError`, e que D negativo e p fora de [0, 1.000.000] geram `ValueError`.
  - **Critério Red:** `pytest tests/test_equilibrio.py` falha porque o módulo ainda não existe.
  - **Critério Green:** criar só o `Equilibrio`, a assinatura e as guardas de validação.
  - **Verificação:** `python -m pytest tests/test_equilibrio.py -v`

---

### Fase 2: Implementação incremental das regras

- [x] **T02: Caso principal (CA-01.1, CA-01.2, CA-01.3)**
  - **Arquivos:** os mesmos.
  - **Ação:** testar o exemplo do PRD (L* = R$ 8.000,00, abaixo A e acima B), o empate dos custos esperados em L* via `risk.custo_esperado` e a simetria.
  - **Critério Red:** os testes falham (a função ainda não calcula).
  - **Critério Green:** normalizar a ordem e calcular L* com `dividir_half_up`.
  - **Verificação:** `python -m pytest tests/test_equilibrio.py -v`

- [x] **T03: Sem ponto de virada (CA-02.1, CA-02.2, CA-02.3)**
  - **Arquivos:** os mesmos.
  - **Ação:** testar p iguais, dominância e D iguais (L* = 0), com `vencedor` e `motivo` certos.
  - **Critério Red:** falham antes de tratar os casos especiais.
  - **Critério Green:** tratar os três casos antes da divisão.
  - **Verificação:** `python -m pytest tests/test_equilibrio.py -v`

- [x] **T04: Precisão (CA-03.1)**
  - **Arquivos:** `tests/test_equilibrio.py` (e o código, se precisar).
  - **Ação:** testar que 2,5 centavos arredonda para R$ 0,03.
  - **Critério Red/Green:** se já passar por causa do `dividir_half_up`, registrar o teste como proteção contra regressão.
  - **Verificação:** `python -m pytest tests/test_equilibrio.py -v`

---

### Fase 3: Refatoração e auditoria de conformidade

- [x] **T05: Refatoração e auditoria contra a SPEC-001 e a constituição**
  - **Arquivos:** `cotacao/equilibrio.py`, `tests/test_equilibrio.py`
  - **Ação:** conferir que não há `float`, que a função é pura e que cada critério tem teste (tabela do `plan.md` §4). Remover duplicação.
  - **Verificação final:** `python -m pytest -q` (a suíte inteira verde) e `git status -s` limpo após o commit.
