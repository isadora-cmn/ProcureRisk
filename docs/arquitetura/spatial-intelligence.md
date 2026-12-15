# ProcureRisk — Spatial Intelligence: auditoria da arquitetura e roteiro

Data: 15/12/2026. Documento pedido no item §18/Etapa 1 da especificação "ProcureRisk — Spatial Intelligence".
Regra geral seguida: **só acrescentar**. Nada existente foi removido ou trocado por versão simplificada.

## 1. O que existe hoje (auditoria)

| Camada | Onde | Observações para as visões 3D |
|---|---|---|
| Plataforma web | `site/app.html` + `site/assets/js/app/*.js` | JavaScript puro, sem build, rotas `#/`. Globais: `PRApp`, `PRDados`, `PRRegras`, `PRExtrator`. Novas visões entram como módulos e abas, sem framework novo. |
| Dados da plataforma | `localStorage` (`procurerisk.analises.v1`, `procurerisk.decisoes.v1`) via `dados.js` | Só o estado atual. **Faltava histórico** → resolvido na SPEC-003 (`procurerisk.eventos.v1`). |
| Motor de regras | `regras.js` (JS) e `cotacao/pricing.py`, `risk.py`, `motor.py` (Python) | Puro e determinístico, centavos e milionésimos inteiros, versão `2.0`. Toda visão lê dele; nenhuma visão calcula ranking. |
| Leitura de propostas | `extrator.js`, `cotacao/extractors.py`, Cota (`agente.js` → `/api/ia/ler`, Ollama local) | Cada campo traz o trecho de evidência e a origem (`extrator`, `cota`, `manual`). Base para o Trace. |
| Integrações | `cotacao/gmail.py` (só leitura), `pdf.py`, `planilha.py`, `fontes.py` (Compras.gov, BrasilAPI) | Data do e-mail = data efetiva no Chronos. Preços públicos = base futura do Atlas (com fonte citada). |
| Servidor local | `site/servidor.py` | Login (`acesso.py`), Gmail e IA atrás de `/api/`. A IA não fica exposta publicamente. |
| Banco | `banco/migracoes/001–004`, `cotacao/banco.py` (PostgreSQL, opcional) | Ainda não guarda eventos; a migração do registro para o banco é etapa futura. |
| Nexus | `nexus.js`, `nexus-historico.js`, `nexus-chronos.js` | Árvore da requisição, árvore por tema, galeria, Chronos 3D (CSS, SPEC-002) e agora Chronos Espacial (WebGL, SPEC-003). |
| Testes | `tests/` (pytest) + scripts `tests/visual_*.py` (Edge + Playwright) | 226 passam, 10 pulados (banco sem PostgreSQL ligado). |
| Processo | `.specify/memory/constitution.md`, `specs/NNN-*` | SDD + TDD. Cada etapa abaixo vira uma spec. |

## 2. Estado compartilhado entre visões (§13)
Todas as visões devem ler a mesma tríade: **requisição + momento (k ou instante t) + seleção**.
- Momento: `PRTempo.estadoEm(eventos, t)` / quadro `k` — já pronto.
- Seleção: id da proposta ou fornecedor — já usada pela cena (`selecionar(id)`).
- Próximo passo: guardar a tríade na URL (`#/nexus/espacial/<id>?k=12&sel=PA`) para que Prism/Trace/Atlas abram
  no mesmo momento e na mesma seleção, e a navegação convencional continue funcionando.

## 3. Roteiro (§18), uma spec por etapa
| Etapa | Situação | Base técnica proposta | Cuidados |
|---|---|---|---|
| 1. Fundação temporal | **feita (SPEC-003)** | `tempo.js` | Levar o registro ao PostgreSQL quando a dupla decidir (tabela de eventos só de acréscimo). |
| 2. Chronos | **feito (SPEC-003)**, aguarda aprovação para substituir o Chronos 3D | Three.js r158 local | Ver limitações no `plan.md`. |
| 3. Prism e Trace | a fazer | Prism: mesma cena, camadas explodidas por etapa (documento → extração → revisão → regra → decisão). Trace: cadeia W3C PROV a partir dos eventos (`fonte`, `evidencia`, `autor`, `versaoRegras`). | Nada de camadas decorativas: cada camada é um tipo de evidência real. |
| 4. Atlas | a fazer | Globe.GL ou Deck.GL, carregados sob demanda | Só coordenadas reais (UF/município de fontes públicas); nada de localização inventada. |
| 5. Horizon e Oracle | a fazer | Plotly (superfície/dispersão), fronteira de Pareto custo × prazo × risco com o motor; Oracle reaproveita `cotacao/equilibrio.py` (ex.: R$ 8.000 × R$ 9.300 → limiar R$ 1.300). | Superfícies só de cenários calculados. |
| 6. Constellation e City | a fazer | Grafo 3D com layout controlado (sem física aleatória); City com altura/área/cor = métricas explícitas. | Similaridade não prova fraude; legenda sempre visível. |
| 7. Cota Agent | a fazer | Ferramentas estruturadas da Cota local chamando `window.PRChronos` (já existe: irPara, evento, tocar, pausar, velocidade, comparar, presente, estado). | Sem código arbitrário; só navegação; nada é salvo, enviado ou decidido sem autorização. |
| 8. Consolidação | a fazer | Cubo 3D opcional como navegação, mantendo as abas convencionais. | Um contexto WebGL por vez; testes de desempenho. |

## 4. Escala (§14)
Já no Chronos: folhas instanciadas, um buffer de linhas, agrupamento automático no modo global (mais de 400
propostas, ou 40 por requisição), rótulos com prioridade e sem sobreposição, zoom semântico (rótulos de proposta só
de perto no modo global). Para milhares de eventos numa requisição: os quadros são recalculados uma vez ao abrir
(custo linear); se ficar lento, guardar quadros a cada N eventos.

## 5. Bibliotecas (§15)
Mínimo possível, cada uma carregada só na visão que usa:
- Three.js r158 (MIT) — em uso.
- Candidatas futuras: Plotly.js (MIT), Globe.GL (MIT), Deck.GL (MIT), 3d-force-graph (MIT). Conferir licença e
  tamanho antes de adicionar; sempre cópia local, sem CDN em tempo de uso.
