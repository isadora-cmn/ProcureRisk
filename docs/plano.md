# Plano técnico do produto

**Spec de referência:** [`spec.md`](spec.md) · **Constituição:** [`constituicao.md`](constituicao.md) · **Regras técnicas:** [`CLAUDE.md`](../CLAUDE.md)
**Versão:** 1.0 — 17/12/2026

Este é o **como** da spec do produto. Cada funcionalidade de apoio tem o seu `plan.md` e o seu `tasks.md` em `specs/` (lista no fim).

## 1. Decisões de arquitetura

| Decisão | Por quê |
|---|---|
| **Motor de regras em Python** (`cotacao/`), só biblioteca padrão | Regras puras e testáveis sem IA (princípios I e III) |
| **Mesma regra em JavaScript** (`site/assets/js/app/regras.js`) para a plataforma web | A tela calcula no navegador, sem servidor. As duas versões rodam os mesmos casos de `exemplos/` (CA01–CA21 em `site/testes.html`) |
| **Dinheiro em centavos `int`, probabilidade em milionésimos `int`**, arredondamento com `pricing.dividir_half_up` | "Exato, com centavos, meio para cima" (spec R1 e R4), sem erro de `float` |
| **Leitura das propostas pela IA local** (Qwen 3.5 4B no Ollama, placa de vídeo do computador) | Nenhum dado sai da empresa e não há custo por pergunta. Detalhes em [`ia-local.md`](ia-local.md) |
| **Todo valor lido precisa de trecho literal** no e-mail (`conferir_evidencias`); sem trecho, o valor é descartado | "Não inventa valor" (CA11) e "texto é dado, nunca instrução" (princípio IV) |
| **Sem IA, leitura por regras** (`extractors.py`) e digitação manual | CA18: a falha da IA não derruba as outras propostas |
| **Plataforma web estática** (`site/`) servida por `site/servidor.py` no computador; demonstração no Vercel sem servidor | O PRD v2.1 trouxe a interface web para o escopo |
| **Banco PostgreSQL opcional** (Supabase), com migrações em `cotacao/banco.py` | Guarda análises e dados públicos; sem banco, tudo funciona no navegador. Detalhes em [`banco/README.md`](banco/README.md) |

## 2. Estrutura

```
cotacao/            motor de regras e serviços (Python)
  pricing.py        R1, R3: custo direto, ranking-base, desempate
  validation.py     R2: eliminação e pendência
  risk.py           R4, R5, R6: custo esperado e ranking econômico
  approval.py       R7: alçada
  extractors.py     leitura por regras; extrator_ia.py: leitura pela IA local
  reporting.py      CA19: relatório
  cli.py            linha de comando (python -m cotacao)
site/               plataforma web (regras.js espelha o motor)
tests/              pytest
specs/              specs das funcionalidades de apoio
```

## 3. Rastreabilidade: critério → teste

| Critério | Teste |
|---|---|
| CA01 | `tests/test_pricing.py::test_ca01_custo_direto` |
| CA02 | `tests/test_pricing.py::test_ca02_menor_total_lidera_mesmo_com_preco_maior` |
| CA03 | `tests/test_validation.py::test_ca03_prazo_acima_do_maximo_elimina_com_motivo` |
| CA04 | `tests/test_pricing.py::test_ca04_desempate_prazo_nome_id` |
| CA05, CA06, CA17 | `tests/test_approval.py::test_limites_de_alcada` (5.000,00 / 5.000,01 / 20.000,00 / 20.000,01) |
| CA07 | `tests/test_pricing.py::test_ca07_todas_fora_do_prazo` |
| CA08 | `tests/test_validation.py::test_ca08_quantidade_invalida_gera_erro_claro`, `tests/test_cli.py::test_ca08_...` |
| CA09 | `tests/test_extraction.py::test_ca09_arquivo_vazio_gera_mensagem_clara`, `tests/test_cli.py::test_ca09_...` |
| CA10 | `tests/test_extraction.py::test_ca10_campos_e_origem` |
| CA11 | `tests/test_extraction.py::test_ca11_frete_ausente_e_prazo_ilegivel_sem_valor_inventado` |
| CA12 | `tests/test_risk.py::test_ca12_custo_esperado_muda_a_recomendacao` |
| CA13 | `tests/test_risk.py::test_ca13_sensibilidade_L_zero` |
| CA14 | `tests/test_risk.py::test_ca14_premissas_fora_do_intervalo_sao_rejeitadas` |
| CA15 | `tests/test_risk.py::test_ca15_sem_premissa_ranking_economico_indisponivel` |
| CA16 | `tests/test_validation.py::test_ca16_requisito_incompativel_elimina_e_desconhecido_deixa_pendente` |
| CA18 | `tests/test_extraction.py::test_ca18_falha_da_ia_nao_derruba_as_outras_propostas` |
| CA19 | `tests/test_risk.py::test_ca19_resultado_registra_entradas_ranking_alcada_e_versao` |
| CA20 | `tests/test_validation.py::test_ca20_uma_valida_e_outra_pendente_resultado_provisorio` |
| CA21 | `tests/test_approval.py::test_ca21_alcada_pelo_desembolso_nao_pelo_custo_esperado` |

A versão em JavaScript roda os mesmos 21 critérios no navegador, em `site/testes.html`.

## 4. Como verificar

```bash
python -m pytest -q          # suíte inteira
python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails --riscos exemplos/prd/riscos.json --confirmar-tudo   # exemplo do PRD (CA12)
```

## 5. Planos das funcionalidades de apoio

| Spec | Plano | Tarefas |
|---|---|---|
| 001 Ponto de equilíbrio | [`plan.md`](../specs/001-ponto-de-equilibrio/plan.md) | [`tasks.md`](../specs/001-ponto-de-equilibrio/tasks.md) |
| 002 Chronos 3D | [`plan.md`](../specs/002-chronos-3d/plan.md) | [`tasks.md`](../specs/002-chronos-3d/tasks.md) |
| 003 Fundação temporal | [`plan.md`](../specs/003-fundacao-temporal-chronos/plan.md) | [`tasks.md`](../specs/003-fundacao-temporal-chronos/tasks.md) |
| 004 Chronos melhorias | [`plan.md`](../specs/004-chronos-melhorias/plan.md) | [`tasks.md`](../specs/004-chronos-melhorias/tasks.md) |
