# Plano técnico: Ponto de equilíbrio de risco

**Spec de referência:** `specs/001-ponto-de-equilibrio/spec.md`
**Constituição aplicada:** `docs/constituicao.md`

## 1. Contexto técnico e decisões de arquitetura

- **Linguagem:** Python 3.10+, só biblioteca padrão. Nenhuma dependência nova.
- **Testes:** `pytest`, já configurado em `pyproject.toml` (`testpaths = ["tests"]`).
- **Conformidade com a constituição:**
  - Dinheiro em centavos `int` e probabilidade em milionésimos `int` (`risk.ESCALA_P = 1_000_000`), as mesmas unidades do motor atual.
  - `float` e `bool` são rejeitados na assinatura com `TypeError`. `None` também é rejeitado (ausente não é zero).
  - Arredondamento com `pricing.dividir_half_up`, já usado no RN01/RN04. O sinal é tratado fora da divisão, porque `dividir_half_up` só aceita numerador ≥ 0.
  - Função pura: sem I/O, sem estado e sem alterar a entrada.
- **Fórmula em inteiros:** `L* = (D_B − D_A) × 1.000.000 / (p_A − p_B)`, em centavos.
- **Ordem das propostas:** normalizar internamente para que A seja a de menor D (empate: menor p). Assim o resultado é simétrico (invariante 3).

### Decisões de representação (vindas da spec)

A spec diz "valor exato, com centavos, arredondado meio para cima". Aqui é o como:

- Valores em **centavos `int`** e probabilidades em **milionésimos `int`** (0 a 1.000.000). Nenhum `float`: assim não há erro de representação binária e o resultado bate com a conta à mão.
- "Valor que não seja exato" da spec = `float`, `bool` ou `None` na assinatura, rejeitados com `TypeError`.
- "Recusar com mensagem clara" = `ValueError` com a frase em português.
- "Mostrar para a pessoa usuária" (fora do escopo) inclui tela, relatório e CLI.

## 2. Contrato

```python
@dataclass(frozen=True)
class Equilibrio:
    L: int | None          # centavos; None quando não há ponto de equilíbrio
    abaixo: str | None     # nome de quem vence com L < L*
    acima: str | None      # nome de quem vence com L > L*
    vencedor: str | None   # quando não há L*: quem vence para qualquer L
    motivo: str            # explicação curta em português

def ponto_equilibrio(nome_a: str, D_a: int, p_a: int,
                     nome_b: str, D_b: int, p_b: int) -> Equilibrio
```

Erros:
- `TypeError`: D ou p que não seja `int` (inclui `float`, `bool` e `None`).
- `ValueError`: D < 0 ou p fora de [0, 1.000.000], com a mensagem "Custo direto não pode ser negativo." ou "Probabilidade deve estar entre 0 e 1.".

## 3. Estrutura de arquivos afetados

O escopo fica restrito a dois arquivos novos:

```
cotacao/equilibrio.py        # regra (novo)
tests/test_equilibrio.py     # testes da SPEC-001 (novo)
```

`pricing.py` e `risk.py` são só importados, não alterados. Nenhuma tela, CLI ou relatório muda (fora do escopo).

## 4. Rastreabilidade (critério → teste)

| Critério | Teste |
|---|---|
| Pré-condições (§5) | `test_rejeita_float_bool_none`, `test_rejeita_D_negativo_e_p_fora_do_intervalo` |
| CA-01.1 | `test_ca01_1_exemplo_do_prd_da_8000` |
| CA-01.2 | `test_ca01_2_no_ponto_os_custos_esperados_empatam` |
| CA-01.3 | `test_ca01_3_ordem_nao_importa` |
| CA-02.1 | `test_ca02_1_mesma_probabilidade_sem_ponto` |
| CA-02.2 | `test_ca02_2_dominancia_sem_ponto` |
| CA-02.3 | `test_ca02_3_mesmo_custo_direto_da_zero` |
| CA-03.1 | `test_ca03_1_arredonda_meio_para_cima` |
