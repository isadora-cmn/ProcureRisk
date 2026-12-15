# Plano técnico — SPEC-003

## Onde encaixa na arquitetura existente
A plataforma é estática (sem etapa de build), em JavaScript puro, com rotas por `#/` em `site/app.html`.
Os dados ficam no `localStorage` (`procurerisk.analises.v1`) via `PRDados`; o motor `PRRegras.analisar` é puro e
determinístico. A Nexus monta suas abas em `nexus-historico.js` (barra) e `nexus.js` (rotas).
Tudo o que foi feito aqui é acréscimo:

| Arquivo | Novo/alterado | Papel |
|---|---|---|
| `site/assets/js/app/tempo.js` | novo | Fundação temporal `PRTempo`: diferenças, registro, reconstrução, quadros, comparação, demonstração |
| `site/assets/js/app/chronos-cena.js` | novo | Cena WebGL `PRChronosCena` (Three.js), carregada só ao abrir a aba |
| `site/assets/js/app/nexus-espacial.js` | novo | Tela `PRNexusEspacial`: linha do tempo, painéis, registro em texto, API da Cota |
| `site/assets/css/espacial.css` | novo | Visual do Chronos Espacial |
| `site/assets/js/vendor/three/` | novo | Three.js r158 (MIT), cópia local + LICENSE |
| `site/app.html` | +4 linhas | carrega `tempo.js`, `nexus-espacial.js` e `espacial.css` |
| `nexus-historico.js` | +1 aba | "Chronos Espacial" |
| `nexus.js` | +1 rota | `#/nexus/espacial[/id \| todas \| demo]` |

Nenhuma outra tela mudou de comportamento. Depois da aprovação (T08), o Chronos 3D da SPEC-002 foi retirado e o endereço `#/nexus/chronos` passou a abrir o Chronos Espacial.

## Decisões
1. **Registro por diferença no salvamento.** `tempo.js` envolve `PRDados.salvarAnalise`: lê o estado salvo antes,
   salva, e grava os eventos da diferença. Assim todos os fluxos (Gmail, PDF, CSV, Cota, edição manual, risco,
   decisão) entram sem tocar no código deles. Se o registro falhar, o salvamento segue (try/catch).
2. **Duas datas.** `dataEfetiva` = quando o fato aconteceu (e-mail recebido); `dataConhecimento` = quando a
   plataforma soube (salvamento). A linha do tempo é ordenada pela data de conhecimento.
3. **Reconstrução conservadora.** Sem registro, a proposta entra na data do e-mail (nunca antes da requisição) com
   os valores lidos do próprio documento; a diferença até o registro salvo vira revisão com `dataIncerta`, posta no
   último momento em que com certeza já existia. Antecipar seria vazamento; atrasar é seguro.
4. **Uma revisão = um evento.** Item, quantidade, requisitos e confirmação salvos juntos viram um `proposta_revisada`.
5. **Quadros recalculados pelo motor.** Cada quadro roda `PRRegras.analisar` sobre o estado reconstruído. A cena
   e os painéis só leem o resultado (princípio I).
6. **Dinheiro em inteiros.** Diferença absoluta em centavos (BigInt) e percentual com uma casa, arredondado meio
   para cima, só com inteiros.
7. **3D com significado.** Distância do centro = ordem de chegada (ângulo áureo, sem sorteio); altura = custo
   direto relativo ao primeiro custo conhecido (fixado no momento, sem olhar o futuro); folhas = eventos;
   feixes = origem da mudança (caixa de entrada ou comprador). Rótulos em HTML, legíveis, com zoom semântico.
8. **Desempenho.** Folhas em `InstancedMesh`; arestas em um único buffer; desenha só quando algo se move; para com a
   aba oculta ou o palco fora da tela; um contexto WebGL por vez; `dispose` + `forceContextLoss` ao sair.
   No modo global, mais de 400 propostas (ou 40 numa requisição) viram um nó agrupado.
9. **Acessibilidade.** Versão em texto (2D) por botão e automática sem WebGL; teclado na cena e na trilha;
   `prefers-reduced-motion` desliga giro, transições e feixes.
10. **Segurança.** Todo texto vindo de e-mail passa por `PRApp.esc` (painéis) ou pelo `esc` da cena (rótulos).
    A API `window.PRChronos` só navega; não grava nada.

## Dependências e licenças
- Three.js r158 (`three.min.js`, MIT, © 2010-2023 three.js authors). Arquivo local em `site/assets/js/vendor/three/`,
  sem CDN em tempo de uso. A linha de aviso de descontinuação do build UMD foi trocada por `void 0`.
  SHA-256 do arquivo baixado (antes dessa troca): `3b3a1c97de3ce65ec5b28c28d9f2805a738e9651622691ba771aa95c79d41d51`.
  Escolha do build UMD: os testes abrem a plataforma por `file://`, onde módulos ES são bloqueados.

## Testes
- `tests/test_tempo.py` (pytest + Edge): CA-01 a CA-09, inclusive "sem vazamento do futuro".
- `tests/visual_espacial.py` (script): CA-07, CA-08, CA-10, CA-11 pela interface real, com capturas de tela.
- Regressão: suíte completa e `tests/visual_nexus.py`.

## Limitações conhecidas
- Requisições antigas: a hora exata das revisões não existe; aparecem como "registrado até" o último salvamento.
- Exemplos sem e-mail não têm data efetiva; a ordem é a de importação.
- Os dados da requisição na reconstrução são os do registro mais antigo disponível (marcado na tela).
- O registro mora no navegador, junto com as análises; limpar o navegador apaga os dois.
- FPS medido em máquina sem GPU dedicada (renderização por software no teste): ~10–15 quadros/s; com GPU, ~50–60.
