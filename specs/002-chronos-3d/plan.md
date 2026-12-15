# Plano técnico: Chronos 3D

**Spec de referência:** `specs/002-chronos-3d/spec.md`
**Constituição aplicada:** `.specify/memory/constitution.md`

## 1. Contexto técnico e decisões

- **Stack:** JavaScript puro, como o resto do `site/`. Nenhuma dependência nova.
- **3D com CSS:** `perspective` + `transform-style: preserve-3d`. Os cartões são HTML de verdade, então o texto fica nítido, dá para clicar e o leitor de tela lê. Cada cartão gira ao contrário da câmera (billboard) para ficar sempre de frente. Ângulos em variáveis CSS (`--yaw`, `--tilt`) herdadas por todos os elementos.
- **Espiral:** proposta i na altura i × passo e no ângulo i × 137,5° (ângulo de ouro), para os galhos não se cobrirem.
- **Cálculo:** `PRRegras.analisar({...analise, propostas: primeiras k})`, o mesmo motor da plataforma (constituição, princípio I).
- **Acessibilidade:** diário em lista (`<ol>`), foco por teclado, `prefers-reduced-motion`. Sem suporte a 3D, só o diário aparece.

## 2. Arquivos afetados

```
site/assets/js/app/nexus-chronos.js   # novo: tela do Chronos
site/assets/css/chronos.css           # novo: estilos da cena
site/assets/js/app/nexus-historico.js # +1 aba "Chronos 3D" na barra (nada removido)
site/assets/js/app/nexus.js           # +1 rota #/nexus/chronos[/id]
site/app.html                         # inclui os dois arquivos novos
tests/visual_chronos.py               # novo: teste no navegador (Edge + Playwright)
```

## 3. Rastreabilidade

| Critério | Verificação em `tests/visual_chronos.py` |
|---|---|
| CA-01.1 a CA-01.4 | contagem de galhos visíveis e líder em cada momento |
| CA-02.1, CA-02.2 | o ângulo muda ao arrastar, com as setas e com as vistas prontas |
| CA-02.3 | o painel mostra o custo direto ao clicar no galho |
| CA-03.1 | o diário tem um item por momento e clicar num item muda o momento |
| Invariante 2 | o líder final é igual à recomendação do motor |
