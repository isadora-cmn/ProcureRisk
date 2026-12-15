# IA local da Cota (assistente)

A Cota responde perguntas sobre o ProcureRisk e sobre as requisições abertas usando **só as fontes do projeto**, com um modelo que roda **neste computador** (via [Ollama](https://ollama.com)). Nenhum texto sai da máquina.

Código: [`cotacao/assistente.py`](../cotacao/assistente.py) · rotas em [`site/servidor.py`](../site/servidor.py) · tela em [`site/assets/js/app/inicio.js`](../site/assets/js/app/inicio.js) · testes em [`tests/test_assistente.py`](../tests/test_assistente.py).

## Como ligar

```powershell
winget install Ollama.Ollama
ollama pull qwen3.5:4b-q4_K_M        # modelo que responde
ollama pull qwen3-embedding:0.6b     # modelo que transforma texto em vetores (busca)
python site/servidor.py               # http://localhost:8000 → Assistente IA
```

Variáveis recomendadas para GPU pequena (4 GB): `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_KEEP_ALIVE=30m`.

Sem o Ollama, a tela continua funcionando no **modo regras** (respostas prontas a partir do motor).

Linha de comando:

```powershell
python -m cotacao.assistente indexar                          # prepara a busca
python -m cotacao.assistente perguntar "O que acontece sem frete?" --modo guiado
python -m cotacao.assistente avaliar --respostas --modo guiado --saida resultado.json
```

## Como uma resposta é montada

1. **Busca nas fontes.** Os Markdown do projeto (PRD, design, Gmail, ofertas, propostas públicas, estudo de caso, READMEs) são cortados por título, em trechos de até 220 palavras. Cada regra com código (RN, RF, RNF, CA, D, P) vira também um trecho só dela. A pergunta é procurada de três jeitos (palavras com BM25, significado com vetores, e códigos citados) e os rankings são juntados por RRF. Os 6 melhores trechos vão para o modelo.
2. **Recusa sem evidência.** Se nenhum trecho é parecido o bastante com a pergunta, a Cota diz que não encontrou, sem chamar o modelo.
3. **Dados das requisições.** Quando a pergunta cita um código (REQ-001) ou pede dados, as análises abertas no navegador são recalculadas no **motor de regras em Python** e entram como fonte. A IA nunca faz conta (D01).
4. **Ferramentas.** O modelo pode chamar `analisar_requisicao`, `calcular_alcada` e `buscar_nas_fontes`; o resultado entra como nova fonte citável.
5. **Raciocínio visível.** No modo **Equilibrado** o modelo escreve primeiro um raciocínio curto em português entre `<raciocinio>` e `</raciocinio>` (o que a pergunta pede, o que as fontes dizem, a conclusão), que aparece ao vivo em "Pensando…"; depois vem a resposta. No modo **Pensar a fundo** usa o raciocínio nativo do modelo (bem mais lento). **Só regras** não usa IA.
6. **Conferência.** Citações `[S#]` que não existem são apagadas; todo valor em R$ que não aparece nas fontes nem no motor gera aviso; resposta sem citação também gera aviso.

## Segurança

- As rotas `/api/ia/*` exigem login, só aceitam pedidos deste computador (origem local) e JSON com até 300 KB.
- Uma resposta por vez (a GPU só aguenta um modelo gerando); um segundo pedido recebe 429.
- Os trechos vão ao modelo dentro de `<fonte id="S#">` com `<` e `>` escapados, e o prompt manda tratar o conteúdo das fontes como dado, nunca como instrução.
- Nada é registrado em log além da rota e do código de resposta.
- Cada resposta tem limite de 240 s; se o modelo escreve uma chamada de ferramenta malformada, a rodada é refeita sem ferramentas.

## Escolha do modelo (medida neste computador)

GPU: NVIDIA RTX 500 Ada (4 GB). Comparação feita com [`exemplos/ia/perguntas.jsonl`](../exemplos/ia/perguntas.jsonl): 32 perguntas sobre os documentos, 4 sobre dados de uma requisição e 8 que **devem** ser recusadas.

### Busca (32 perguntas com a seção certa conhecida)

| Busca | acerto nos 6 primeiros | MRR |
|---|---|---|
| Só palavras (BM25) | 0,844 | 0,651 |
| Só vetores (qwen3-embedding 0.6b) | 0,812 | 0,612 |
| **Híbrida (RRF)** | **0,875** | **0,693** |

Medidas que pioraram e foram descartadas: prefixo de instrução na consulta (vetores caíram de 0,81 para 0,31); `bge-m3` (empatou na híbrida, MRR menor e mais pesado). O modelo de vetores roda na CPU (0,2 s por pergunta) para deixar a GPU inteira para o modelo que responde.

### Respostas

_Medição em andamento._

### O que foi testado e descartado

| Opção | O que aconteceu |
|---|---|
| Raciocínio nativo do qwen3.5 4B | ~1.800 tokens de raciocínio em inglês a ~5 tok/s: 5 a 7 minutos por resposta |
| `qwen3:4b-thinking-2507` | pensa até estourar o limite e ignora o pedido para não pensar (674 s) |
| Responder sem raciocinar | rápido, mas errou a regra do frete ("calcula sem frete") |
