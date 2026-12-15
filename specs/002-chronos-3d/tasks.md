# Tarefas: Chronos 3D

**Baseado em:** `plan.md`
**Protocolo:** Red → Green → Diff → Commit. O teste de tela (`tests/visual_chronos.py`) é escrito antes da tela.

- [x] **T01: Teste de tela (vermelho)**: escrever `tests/visual_chronos.py` com os critérios da spec. Deve falhar porque a aba ainda não existe.
- [x] **T02: Aba e rota**: aba "Chronos 3D" na barra do Nexus e rota `#/nexus/chronos`, sem mexer nas outras abas.
- [x] **T03: Linha do tempo**: momentos, análise a cada momento, diário e mudança de líder (CA-01.x, CA-03.1).
- [x] **T04: Cena 3D**: espiral, câmera (arrastar, roda, teclado, vistas prontas) e painel de detalhes (CA-02.x).
- [x] **T05: Auditoria**: reduzir movimento, celular, suíte inteira (`pytest`) e os testes de tela do Nexus verdes.
