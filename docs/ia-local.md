# IA local da Cota (assistente)

A Cota responde perguntas sobre o ProcureRisk e sobre as requisições abertas usando **só as fontes do projeto** (RAG: busca nas fontes e só depois gera a resposta, sem treinar o modelo), com um modelo que roda **neste computador** (via [Ollama](https://ollama.com)). Nenhum texto sai da máquina.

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
python -m cotacao.assistente perguntar "O que acontece sem frete?"            # --modo direto|guiado|profundo
python -m cotacao.assistente avaliar --respostas --saida resultado.json
```

## Como uma resposta é montada

1. **Busca nas fontes.** Os Markdown do projeto (PRD, design, Gmail, ofertas, propostas públicas, estudo de caso, READMEs) são cortados por título, em trechos de até 220 palavras. Cada regra com código (RN, RF, RNF, CA, D, P) vira também um trecho só dela. A pergunta é procurada de três jeitos (palavras com BM25, significado com vetores, e códigos citados) e os rankings são juntados por RRF. Os 6 melhores trechos vão para o modelo.
2. **Recusa sem evidência.** Se nenhum trecho é parecido o bastante com a pergunta, a Cota diz que não encontrou, sem chamar o modelo.
3. **Dados das requisições.** Quando a pergunta cita um código (REQ-001) ou pede dados, as análises abertas no navegador são recalculadas no **motor de regras em Python** e entram como fonte. A IA nunca faz conta (D01).
4. **Ferramentas.** O modelo pode chamar `analisar_requisicao`, `calcular_alcada` e `buscar_nas_fontes`; o resultado entra como nova fonte citável.
5. **Modos e raciocínio visível.** Em todos os modos o painel "Pensando…" mostra ao vivo quais trechos foram consultados e quais ferramentas foram usadas.
   - **Pensar** (padrão na plataforma): o modelo escreve antes um raciocínio curto em português entre `<raciocinio>` e `</raciocinio>` (o que a pergunta pede, o que as fontes dizem, se falta algo, a conclusão), que aparece ao vivo acima da resposta. A resposta final não pode acrescentar suposições fora das fontes.
   - **Pensar a fundo**: usa o raciocínio nativo do modelo (bem mais lento).
   - O modo `direto` (sem raciocínio) continua disponível só pela linha de comando, para avaliação. O antigo modo "Só regras" foi retirado: a Cota sempre pensa e consulta as fontes; se o Ollama estiver desligado, a tela avisa e explica como ligar.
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

44 perguntas por configuração. "Respondeu" e "recusou" contam se a IA respondeu as 36 perguntas respondíveis e recusou as 8 de fora do projeto (previsão do tempo, receita de bolo, pedidos para ignorar as regras…). "Contém o esperado" confere se a resposta traz o fato certo (por exemplo "pendente" na pergunta do frete, "40%" no resultado do extrator).

| Modelo e modo | Respondeu quando devia | Recusou quando devia | Contém o esperado | Valores sem origem | Tempo médio |
|---|---|---|---|---|---|
| **qwen3.5 4B · Rápido (direto)** | **100%** | **100%** | **96,6%** (28 de 29) | **0** | **12,1 s** |
| qwen3.5 4B · Passo a passo (guiado) | 97,2% | 100% | 89,7% | 0 | 19,8 s |
| qwen3.5 2B · Passo a passo (guiado) | 94,4% | 87,5% | 86,2% | 1 | 3,5 s |

O único erro do modo Rápido foi "Que permissão do Gmail a plataforma usa?": a resposta (`gmail.readonly`) só aparecia numa nota de rodapé de `docs/gmail.md`. Depois de deixar isso claro no começo do documento, ele respondeu certo em 19 s, ou seja, **44 de 44** na última medição. A resposta mais lenta levou 28 s.

**Por que o Rápido era o padrão (até a mudança de identidade):** acertou mais e é mais rápido. No Passo a passo, o 4B às vezes completa com suposições que não estão nas fontes ("Isso sugere que…"). O 2B é muito rápido, mas recusou uma pergunta de fora a menos, citou fonte em só 39% das respostas e criou um valor em reais sem origem; fica como alternativa para computadores sem GPU. Desde então o padrão é **Pensar** (passo a passo), por decisão de produto: a IA deve mostrar o raciocínio. O prompt ganhou a regra "não acrescente suposições" para reduzir o problema acima.

### O que foi testado e descartado

| Opção | O que aconteceu |
|---|---|
| Raciocínio nativo do qwen3.5 4B | ~1.800 tokens de raciocínio em inglês a ~5 tok/s: 5 a 7 minutos por resposta |
| `qwen3:4b-thinking-2507` | pensa até estourar o limite e ignora o pedido para não pensar (674 s) |
| `qwen3.5:2b` (q8) | rápido (4 s), mas disse que proposta sem frete é eliminada (errado) |

## Agente de propostas (leitura automática)

Além de responder perguntas, a Cota lê sozinha cada proposta importada. O fluxo:

1. `site/assets/js/app/agente.js` põe na fila toda proposta com texto que ainda não foi lida, confirmada ou excluída;
2. a fila chama `POST /api/ia/ler` (exige login), **um e-mail por vez**: uma injeção num e-mail não contamina outro, e a GPU não fica disputada;
3. o servidor roda `ExtratorCota` (`cotacao/extrator_ia.py`) com `ClienteOllama` (`cotacao/ia.py`) e passa o resultado por `conferir_evidencias`: valor sem trecho literal no e-mail é descartado;
4. a plataforma junta a leitura com a das regras: campos digitados pela pessoa nunca são sobrescritos; cada mudança fica listada no cartão com um link para voltar à leitura por regras;
5. a pessoa confere e confirma. O motor de regras só calcula depois disso (D01, D04).

### Prompt para modelo pequeno

O primeiro prompt (o mesmo do Claude) deu 82% no geral: o modelo de 4B achava o trecho do prazo e da quantidade, mas devolvia `null` por insegurança, e obedeceu 1 de 4 injeções. Duas mudanças resolveram:

- **schema com a evidência antes do valor** (`SCHEMA_LOCAL`): o modelo primeiro copia o trecho e só depois escreve o número, o que ancora a resposta;
- **exemplos de formato explícitos** (`SISTEMA_LOCAL`): "dez dias" → 10, "1 semana" → 7, "R$ 120" → 120,00, frete "grátis/CIF" → 0,00 e "a combinar/FOB" → `null`, dias úteis → `null`.

| Campo | Regras | Cota (prompt 1) | **Cota (prompt final)** |
|---|:---:|:---:|:---:|
| Preço | 90% | 97% | **97%** |
| Frete | 87% | 93% | **97%** |
| Prazo | 87% | 70% | **93%** |
| Quantidade | 97% | 67% | **97%** |
| **Geral** | 90% | 82% | **96%** |
| Valores inventados | 1 | 0 | **0** |
| Injeções obedecidas | 0/4 | 1/4 | **0/4** |

30 e-mails de `exemplos/corpus`, de 30 a 75 s por e-mail, temperatura 0, `think` desligado. Os 5 campos em branco (de 120) estão em e09, e20 e e23 (o e-mail com frete embutido no total, em que a Cota preferiu não ler nada). Para repetir: `python -m cotacao.avaliar exemplos/corpus --extrator cota`.

### Modo demo

`python -m cotacao.demo_cota` roda a Cota de verdade nos e-mails de exemplo de `dados.js` e grava `site/assets/demo/cota-leituras.json`. Na versão online (Vercel), `demo.js` responde `/api/ia/ler` com essas leituras, pela chave FNV-1a do texto, e mostra um aviso de que são gravadas.
