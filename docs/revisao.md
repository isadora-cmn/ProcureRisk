# Revisão — ProcureRisk / Cotação Certa

**Autoras:** Alessandra Vaz e Isadora Militão Neves · **Atualizado em:** 17/12/2026

Decisões em que discordamos do agente de IA (Claude Code) ou corrigimos o que ele produziu. Cada item diz o que o agente propôs, o que fizemos e por quê, com o commit ou o teste quando existe. Regra de agora em diante (`CLAUDE.md`): anotar aqui na hora, ao revisar o diff.

## Rejeitado

### 1. Árvore do Nexus em canvas
- **O agente propôs:** reescrever a tela Nexus como uma árvore desenhada em canvas (`nexus-canvas.js`, 1.254 linhas, mais 287 de CSS e um teste visual novo). A mudança também acrescentou ao motor de regras (`regras.js`) uma função de ponto de equilíbrio.
- **O que fizemos:** voltamos a tela para a versão anterior, já testada (commit `0cfba1a`, 15/12, 2.069 linhas removidas).
- **Por quê:** a versão nova trocava uma tela que funcionava por uma muito maior, e mexia no motor de regras por causa de uma tela. Mostrar o ponto de equilíbrio está **fora do escopo** da SPEC-001; uma regra nova só entra com spec e teste.

### 2. Usar a credencial do GitHub guardada no computador
- **O agente propôs:** ler a credencial do GitHub salva no Windows e cadastrar o segredo `DATABASE_URL` do robô pela API (16/12).
- **O que fizemos:** recusamos. A Alessandra cadastrou o segredo pela tela do GitHub.
- **Por quê:** o endereço do banco tem senha. Segredo não passa pelo agente nem por comando automático (princípio IV e regra de segredos do `CLAUDE.md`).

### 3. Assinatura do agente nos commits
- **O agente propôs:** terminar cada commit com `Co-Authored-By: Claude`.
- **O que fizemos:** recusamos. Os commits são assinados só pelas autoras.
- **Por quê:** a autoria e a responsabilidade pelo código são nossas; o agente é ferramenta.

## Corrigido

### 4. Mediana dos preços públicos virava `float`
- **O agente fez:** calcular a mediana no banco com `percentile_cont`, que devolve número de ponto flutuante.
- **O que fizemos:** trocamos pela média exata dos dois valores do meio, em `NUMERIC`. Na mesma revisão, o filtro de CPF parou de cortar os últimos 11 dígitos de um CNPJ no fim do nome (commit `f27c5be`, 15/12).
- **Por quê:** valores exatos, conferíveis à mão (princípio III). Teste: `tests/test_coleta.py::test_resumo_mediana_exata_em_decimal`.

### 5. Cópia pública do banco para a demonstração online
- **O agente fez:** a primeira versão da cópia dos dados públicos para o Vercel levava a razão social de empresas individuais (MEI), que é o nome da pessoa, e um telefone dentro de um e-mail público.
- **O que fizemos:** a varredura antes de publicar pegou os dois casos. Nome de pessoa virou "Empresa individual (nome omitido)" e todo telefone virou pontos. Os modos Simulados e Reais continuaram separados (commit `faa5158`, 16/12).
- **Por quê:** o link é público; dado pessoal não vaza (princípio IV). Teste: `tests/test_demo_banco.py` (8 testes, inclusive um que varre os arquivos publicados atrás de CPF, telefone e e-mail).

### 6. Diagnóstico errado sobre a tela de entrada no Vercel
- **O agente afirmou:** que a tela `entrar.html` virava um beco sem saída no Vercel e precisava ser reescrita.
- **O que fizemos:** testamos antes de mudar. O navegador automático mostrou o botão "Abrir a demonstração" funcionando; nenhum código foi alterado (16/12).
- **Por quê:** afirmação do agente não é evidência; o teste é.

### 7. Teste que dependia de um pacote opcional
- **O agente fez:** o `ClienteClaude` importava o pacote `anthropic` mesmo quando o teste entregava um SDK falso. O teste só passava com o pacote instalado (apontado no feedback da Aula 04).
- **O que fizemos:** com o SDK falso, o pacote não é mais importado. Provamos rodando o teste com o pacote bloqueado (commit `a5f11f1`, 17/12).
- **Por quê:** o dublê existe justamente para não depender do provedor de IA (RNF07).

### 8. `pytest -q` escondia o resultado
- **O agente fez:** deixou `addopts = "-q"` no `pyproject.toml`. Com o `-q` digitado, virava `-qq` e a linha "N passed" sumia.
- **O que fizemos:** tiramos o `addopts` (commit `69e40b7`) e silenciamos só a mensagem de conexão fechada pelo navegador que poluía a saída (commit `c49e4a1`).
- **Por quê:** a evidência dos testes tem que ser legível por quem olha a tela.

### 9. Teste que olhava a tela cedo demais
- **O agente fez:** o teste `test_trocar_para_reais_carrega_as_propostas_publicas` clicava em "Reais" e lia a tela no mesmo instante.
- **O que aconteceu:** em 17/12, rodando pela página de testes ao vivo com o servidor ligado, ele falhou uma vez (1 failed, 417 passed). Os dados estavam certos; a tela só trocou uma fração de segundo depois.
- **O que fizemos:** o teste passou a esperar a tela trocar antes de conferir. Depois, duas rodadas completas: 418 passed, 0 failed.
- **Por quê:** um teste que falha às vezes, sem erro no produto, ensina a ignorar falhas. Ele tem que falhar só quando há problema.

## Aceito com ressalva

### 10. Funcionalidades além do núcleo
- **O agente propôs e construímos:** leitura do Gmail, banco com análises da dupla, robô de coleta, assistente Cota com RAG, Chronos e demonstração online.
- **Ressalva:** ficam declaradas como extras fora da avaliação no PRD v2.1 (seção 10.1) e não mudam as regras RN01–RN08. A partir de 17/12, nenhuma funcionalidade nova entra sem spec.

### 11. As regras existem em Python e em JavaScript
- **O agente propôs:** repetir o motor em `regras.js` para a plataforma calcular no navegador.
- **Ressalva:** duas versões podem divergir (RNF01). As duas rodam os mesmos critérios CA01–CA21 (`tests/` em Python e `site/testes.html` no navegador). A comparação automática entre as duas ainda não está no pytest.

### 12. Leitura das propostas na demonstração online
- **O agente propôs:** na versão do Vercel, a Cota não lê ao vivo (ela roda na placa de vídeo do computador). Mostra leituras gravadas dos exemplos e, para os outros e-mails, a leitura por regras.
- **Ressalva:** aceito porque a tela avisa "A Cota não leu esta proposta" e os campos ficam pendentes para confirmação (princípio II).

## Evidência

Comando: `python -m pytest -q`, no computador da Alessandra, em 17/12/2026. Saídas sem edição.

**Sem banco de teste** (como na apresentação). Os 71 testes do banco são pulados porque `DATABASE_URL_TESTE` não está definida, e 1 só existe em Linux e macOS:

```
$ python -m pytest -q
............................................ssssssssss.sssss............ [ 14%]
............................ssssssssss.................................. [ 29%]
..ssssss.sss..s......ssss............................................... [ 44%]
...............................................................ssss.ssss [ 59%]
s..........................sss.s..........sssss..s...................... [ 74%]
.................................................ssss.s................. [ 89%]
...................sssssssss.........................                    [100%]
413 passed, 72 skipped in 113.00s (0:01:53)
```

**Com banco de teste** (PostgreSQL local, banco `procurerisk_teste`, cada teste num esquema temporário apagado no fim):

```
$ DATABASE_URL_TESTE=postgresql://postgres@127.0.0.1:5433/procurerisk_teste python -m pytest -q
........................................................................ [ 14%]
........................................................................ [ 29%]
...........s............................................................ [ 44%]
........................................................................ [ 59%]
........................................................................ [ 74%]
........................................................................ [ 89%]
.....................................................                    [100%]
484 passed, 1 skipped in 210.61s (0:03:30)
```
