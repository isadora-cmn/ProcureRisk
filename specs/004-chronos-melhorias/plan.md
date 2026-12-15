# Plano — SPEC-004

## Onde cada melhoria mora

| Melhoria | Arquivos |
|----------|----------|
| M1 resumo | `site/assets/js/app/tempo.js` (`resumo`, `causa`), `nexus-espacial.js` (topo e painel) |
| M2 régua | `chronos-cena.js` (linhas, rótulos, prioridade sobre rótulos dos nós), `nexus-espacial.js` (`marcasRegua`, valores em BigInt) |
| M3 comandos | `site/assets/js/app/chronos-comandos.js` (novo), `inicio.js` (conversa da Cota), `nexus-espacial.js` (caixa "Pedir à Cota", `PRChronos.comando`) |
| M4 banco | `banco/migracoes/008_eventos.sql`, `cotacao/eventos.py`, `site/servidor.py` (`GET/POST /api/eventos`), `tempo.js` (`sincronizar`) |
| M5 referência | `nexus-espacial.js` (`carregarReferencia`, `medianaCentavos`, `painelRef`) usando `PRFontes.consultarPrecos`; `chronos-cena.js` (disco e rótulo) |
| M6 exportar | `nexus-espacial.js` (`exportar`, `dadosJSON`, `relatorioHTML`), `chronos-cena.js` (`capturar`) |
| M7 exemplos | `dados.js` (`chegadas` por exemplo), `app.js` (`abrirExemplo`: `recebidaEm`, `exemplo`, `criadaEm`), `tempo.js` (data de chegada), `nexus-historico.js` |

## Decisões

- **Datas dos exemplos fora do objeto do e-mail.** `cotacao/demo_cota.py` lê os e-mails de `dados.js` com um padrão fixo
  (`{ arquivo, texto }`); as datas ficam num mapa `chegadas` ao lado, para não mexer nesse leitor.
- **Data de conhecimento = data de chegada só quando a origem é `demonstracao`.** Com dados reais isso seria inventar
  que a plataforma sabia antes de salvar.
- **Banco como cópia, não como fonte.** O navegador envia em lotes de até 50 eventos, guarda até qual `seq` já foi
  enviado (`procurerisk.eventos.sync.v1`) e fica quieto quando não há servidor, login ou banco (`file://`, demonstração online).
- **Excluir uma análise no navegador não apaga o banco** (a tabela é só de acréscimo: serve de auditoria).
- **Comandos sem IA.** Fora do Chronos, a Cota só trata como comando o que é claramente sobre o tempo ("quando a X…",
  datas, ou frases que citam o Chronos/linha do tempo), para não roubar perguntas comuns.

## Como conferir

```
python -m pytest tests/test_tempo.py tests/test_eventos.py
python tests/visual_espacial.py
python -m cotacao.banco migrar    # aplica a 008 no banco da empresa
```
