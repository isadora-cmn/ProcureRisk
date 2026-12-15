# SPEC-004 — Melhorias do Chronos Espacial

**Status:** implementada em 15/12/2026, aguardando revisão das autoras.
**Base:** SPEC-003 (fundação temporal e Chronos Espacial). Nada da SPEC-003 foi retirado, só acrescentado.

## Por quê

O Chronos mostra *como* a decisão chegou onde está, mas: (a) a pessoa precisava ler a cena para entender o momento;
(b) a altura no 3D não tinha valores; (c) não havia comparação com preço de mercado; (d) não dava para levar
o que se viu para uma reunião; (e) os exemplos chegavam todos no mesmo minuto, então o "filme" não contava nada;
(f) o registro só existia no navegador.

## O que muda

| # | Melhoria | Regra que vale |
|---|----------|----------------|
| M1 | **Resumo em uma frase** no topo e no painel, para o momento escolhido (`PRTempo.resumo`). | Determinístico: só lê os quadros do motor de regras. A IA não escreve nem calcula a frase. |
| M2 | **Régua de preço** vertical com valores em R$ na cena 3D; o plano zero mostra o 1º custo conhecido. | Valores em centavos inteiros: `D = Dref × (700 + y) / 700`, arredondado meio centavo para cima. |
| M3 | **Comandos para a Cota**: "mostra quando a Alfa baixou o preço", "vai para 08/11", "toca", "pausa", "compara", "volta ao presente". Na conversa com a Cota e numa caixa no próprio Chronos. | Interpretação por regras, sem IA. Só navegação: nenhum comando salva, apaga ou muda dados. |
| M4 | **Registro de eventos no PostgreSQL** (`eventos_analise`, migração 008), com cópia automática a partir do navegador. | Só acréscimo: gatilho recusa UPDATE, DELETE e TRUNCATE. Só eventos registrados no navegador (nunca reconstruídos). Exemplos entram como `ficticio`. Sem servidor/login/banco, nada acontece. |
| M5 | **Referência pública** na cena (disco translúcido) e no painel: mediana dos preços de compras públicas do CATMAT × quantidade. | Referência, nunca regra: não entra no ranking nem na recomendação. Mediana em centavos inteiros. Sem frete. Na demonstração, valor fictício identificado. |
| M6 | **Exportar** o momento: PNG (cena + rótulos + resumo), relatório para imprimir (resumo, ranking, referência, A × B, eventos), JSON (eventos até o momento). | Tudo escapado. Selo "dados fictícios" quando for demonstração ou exemplo. |
| M7 | **Exemplos com datas**: cada e-mail de exemplo chega num dia diferente (dias antes de hoje). | Só exemplos e demonstração usam a data de chegada como data de conhecimento; com dados reais a plataforma soube quando salvou. Selo "Exemplo · dados fictícios". |

## Critérios de aceite

- **CA-01** Na demonstração completa, o resumo diz "Épsilon Industrial lidera pelo menor custo esperado (R$ 19.600,00), R$ 250,00 à frente de Beta Instrumentos", quando assumiu e quantas vezes a recomendação mudou (4). — `tests/test_tempo.py`
- **CA-02** A régua mostra o 1º custo conhecido no zero e pelo menos três valores. — `tests/visual_espacial.py`
- **CA-03** Na demonstração, a referência é R$ 19.250,00 (R$ 385,00 × 50) e o painel diz "referência, não regra". — `tests/visual_espacial.py`
- **CA-04** "mostra quando a Alfa baixou o preço" abre o evento do preço; "vai para 05/11/2026", "compara", "volta ao presente" funcionam; frase sem sentido responde "Não entendi"; nada em `localStorage` muda. Pela conversa com a Cota, o Chronos abre já no evento. — `tests/visual_espacial.py`
- **CA-05** JSON tem só os eventos até o momento; relatório tem selo fictício e não tem `<script`; PNG e JSON são baixados. — `tests/visual_espacial.py`
- **CA-06** Exemplo do PRD: 3 propostas com datas de conhecimento diferentes, em ordem, depois da abertura e antes de agora; origem `demonstracao`. — `tests/test_tempo.py`
- **CA-07** Banco: grava uma vez só, lista em ordem, lote com evento inválido não grava nada, tabela recusa alteração e apagamento; rotas exigem login e respondem 503 sem banco. — `tests/test_eventos.py`

## Fora do escopo

- Ler o registro do banco de volta no Chronos (o navegador continua sendo a fonte; o banco é a cópia auditável).
- Comandos que mudam dados (confirmar proposta, registrar decisão): exigem autorização e ficam para outra spec.
