# Protótipo clicável — ProcureRisk | Cotação Certa

Protótipo desktop feito no Claude (design em canvas), com base no [PRD](../../prd.md) e nos [exemplos de uso](../exemplos.md). Dados fictícios.

**Abrir e testar:** https://claude.ai/artifact/RjuBVnvudp957LrZYSJH4s (acesso restrito às pessoas com quem foi compartilhado). Abra a tela "1 · Requisição" e clique em **Play** para navegar.

Os arquivos desta pasta são o código-fonte do canvas, exportados em 10/12/2026. Eles dependem do runtime do Claude (`support.js`) e não abrem sozinhos no navegador; servem como registro versionado da entrega.

## O que o protótipo contém

| Requisito da atividade | Onde está |
|---|---|
| Fluxo principal completo | `Main` (Requisição) → `Extracao` (revisão da extração) → `Comparacao` (ranking-base) → `Risco` (simulação) → `Relatorio` (relatório e alçada) |
| Pelo menos três estados extras | `EstadoVazio` (pasta sem propostas, CA09), `EstadoErro` (IA indisponível e entrada manual, CA18), `EstadoProvisorio` (proposta pendente, CA20) |
| Duas alternativas lado a lado | Pergunta em aberto: como mostrar custo direto vs. custo esperado? `AltA` (rankings lado a lado) e `AltB` (recomendação em destaque) |
| Nota registrando uma decisão | Nota "DECISÃO — 10/12/2026" no canvas, ao lado das alternativas (em `canvas.json`, nota `decisao`) |

Critérios de aceite que podem ser testados no protótipo: CA08 (quantidade inválida na Requisição), CA12 e CA13 (botões de cenário na Simulação de risco), CA14 (p fora de 0 a 1), CA20 (confirmar frete ou excluir B no estado provisório).

Fora do escopo e não desenhado: login, envio de pedido, aprovação automática, integração com ERP ou marketplace, pagamentos, upload de PDF/imagem, múltiplos itens ou moedas.
