# SPEC-003 — Fundação temporal e Chronos Espacial

**Status:** implementada e aprovada; substituiu o Chronos 3D da SPEC-002 (15/12/2026)
**Origem:** "ProcureRisk — Spatial Intelligence", §4 (Chronos) e §18 Etapas 1 e 2
**Constituição:** princípios I (a IA nunca calcula), II (ausente não é zero), III (mesma entrada, mesmo resultado) e IV (entradas são dados; privacidade) de `docs/constituicao.md`. Regras técnicas no `CLAUDE.md`.

## Problema
A plataforma guarda só o estado atual de cada requisição. Não dá para responder "o que sabíamos no dia 8?",
"quando a Alfa baixou o preço?" ou "o que mudou entre a semana passada e hoje?". O Chronos 3D (SPEC-002) reordena
as propostas pela data do e-mail, mas usa os valores já revisados (informação do futuro) e não tem registro de eventos.

## O que entra
1. **Registro de eventos** só de acréscimo, por requisição, com: id, sequência, tipo, entidade (requisição,
   proposta, risco, análise), campo, estado antes e depois, data efetiva, data de conhecimento, data incerta,
   documento de origem, trecho de evidência, autor, versão das regras e origem (registrado, reconstruído, demonstração).
2. **Registro automático** a cada salvamento, sem mudar quem salva (acréscimo ao `PRDados.salvarAnalise`).
3. **Reconstrução sem inventar** para requisições salvas antes do registro: só a data do e-mail, o texto do documento
   recebido (relido pelo mesmo extrator) e o registro salvo. O que não tem hora exata fica no último momento certo.
4. **Quadros (snapshots)**: estado e resultado do motor de regras depois de cada evento.
5. **Sem vazamento do futuro**: o estado no instante t usa só eventos com data de conhecimento ≤ t.
6. **Comparação de dois momentos**: propostas que chegaram/saíram, mudanças de preço, frete, prazo, situação,
   posição, custo direto, premissas de risco, requisição e recomendação.
7. **Chronos Espacial** (nova aba da Nexus): cena 3D em WebGL, linha do tempo com marcadores, reproduzir/pausar,
   para trás, passo a passo, próximo/anterior relevante, velocidades 0,5×–10×, ir para data, período,
   pular períodos vazios, voltar ao presente, comparar A × B, clique em evento (antes/depois, diferença absoluta e %,
   documento, evidência, impacto), clique em nó, Chronos global (todas as requisições), versão em texto.
8. **Demonstração** com dados fictícios, identificada na tela, nunca salva e nunca misturada a dados reais.
9. **Comandos para a Cota** (§4.8): API só de navegação (`window.PRChronos`), sem alterar dados.

## O que não entra (agora)
Cota chamando os comandos por linguagem natural (Etapa 7), Prism, Trace, Atlas, Horizon, Oracle, Constellation, City.
Registro no PostgreSQL (o registro fica no navegador, como as análises).

## Critérios de aceitação
- **CA-01** Nova requisição salva gera `requisicao_criada`; proposta do Gmail gera `proposta_recebida` com a data do e-mail como data efetiva.
- **CA-02** Alterar o preço gera `preco_alterado` com antes e depois; salvar sem mudança de dados não gera evento.
- **CA-03** Reproduzir todos os eventos chega exatamente ao estado salvo (registrado e reconstruído).
- **CA-04** Requisição antiga é reconstruída só de fontes reais; correção humana aparece como revisão com data incerta.
- **CA-05** Primeiro salvamento de requisição antiga guarda o estado anterior real (`estado_conhecido`, data do último salvamento).
- **CA-06** Em nenhum quadro aparece proposta ou valor conhecido depois daquele momento.
- **CA-07** Na demonstração, a sequência de líderes segue o motor de regras: nenhuma → Alfa → Beta → Alfa → Beta → Épsilon.
- **CA-08** Comparar A × B lista Épsilon como nova, preço da Alfa −R$ 31,00 (−7,6%), Delta válida → excluída, 4 premissas.
- **CA-09** Excluir a requisição apaga o registro dela; registro ilegível nunca impede salvar nem é sobrescrito.
- **CA-10** Trecho de evidência com HTML aparece como texto e não executa.
- **CA-11** Sair da tela libera a cena (sem canvas, sem `PRChronos`); celular sem rolagem horizontal; versão em texto funciona sem 3D.
