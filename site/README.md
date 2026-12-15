# Site e plataforma — ProcureRisk

Tudo em HTML, CSS e JavaScript puros. Não há dependências nem etapa de build.

| Arquivo | O que é |
|---|---|
| `index.html` | Página inicial (tema escuro): hero com o cubo 3D, soluções, como funciona, simulador e chamada final |
| `empresa.html` | "Conheça nossa empresa" (tema claro) |
| `entrar.html` | **Login** da plataforma; no primeiro uso, cria a conta de administrador |
| `app.html` | **Plataforma** com menu em três grupos: Principal (Início, Caixa de propostas, Requisições), Inteligência (Assistente IA, Fornecedores, Preços de referência) e Governança (Decisões, Ajuda); busca rápida com Ctrl+K |
| `testes.html` | Testes de aceite CA01–CA21 rodando no navegador, com as regras reais da plataforma |
| `servidor.py` | Servidor local que entrega o site e faz a ponte com a API pública do Compras.gov.br |
| `assets/js/app/` | `regras.js` (motor de regras), `extrator.js` (leitura dos e-mails), `dados.js` (armazenamento local e decisões), `fontes.js` (dados públicos), `pdf.js` (texto de propostas em PDF), `alertas.js` (propostas repetidas/divergentes), `app.js` (telas da análise) e `inicio.js` (Início, Caixa, Assistente com IA local e busca Ctrl+K) e `conta.js` (menu da conta, troca de senha e usuários) |
| `assets/js/vendor/pdfjs/` | [pdf.js](https://mozilla.github.io/pdf.js/) 3.11.174 (Mozilla, licença Apache 2.0), carregado só quando chega um PDF. Funciona sem internet |

## Como abrir

**Com o servidor (recomendado: tudo funciona, inclusive os preços públicos):**

```bash
cd site
python servidor.py
# abra http://127.0.0.1:8000
```

**Sem servidor:** dê dois cliques em `index.html`. A plataforma funciona normalmente. Só a aba Preços de referência pede o servidor, porque a API do governo não aceita chamadas feitas direto do navegador.

## Plataforma (`app.html`)

1. **Requisição:** informe item, quantidade, prazo máximo, código CATMAT (opcional) e requisitos técnicos.
2. **Propostas:** envie os e-mails em `.txt` ou as propostas em `.pdf` (pode arrastar), cole o texto ou digite os dados. Do PDF só o texto é lido; PDF digitalizado (só imagem) pede digitação manual. Cada campo extraído aparece com o trecho de origem e precisa ser confirmado. Um frete ausente nunca vira zero, e instruções escritas dentro do e-mail são ignoradas.
3. **Comparação:** situação de cada proposta (válida, pendente, eliminada ou excluída), ranking pelo custo direto D = P × Q + F e comparação com a mediana dos preços públicos.
4. **Risco:** informe p (chance de atraso), L (perda se atrasar) e a fonte. A tela mostra o ranking por custo direto e o ranking por custo esperado E = D + p × L lado a lado (Alternativa A) e permite testar L = 0.
5. **Relatório:** versão completa ou resumo para o aprovador (Alternativa B), exportação em JSON, impressão em PDF e registro da decisão de compra (justificativa obrigatória quando ela diverge da recomendação).

As outras abas:

- **Fornecedores:** consulta de CNPJ.
- **Preços de referência:** preços pagos em compras públicas.
- **Decisões:** registro das decisões do projeto e das compras, com exportação em Markdown.
- **Ajuda:** guia de uso, cobertura dos critérios de aceite e privacidade.

Os dados ficam só no `localStorage` do navegador. Não há login nem banco de dados.

## Dados reais

| Fonte | Uso | Acesso |
|---|---|---|
| [BrasilAPI · CNPJ](https://brasilapi.com.br/) (dados públicos da Receita Federal) | Situação cadastral, atividade, porte e município do fornecedor. Os dados de sócios não são exibidos. | Direto do navegador |
| [Compras.gov.br · Dados Abertos](https://dadosabertos.compras.gov.br/) (Pesquisa de Preço e Catálogo de Materiais) | Preços unitários pagos por órgãos públicos para um código CATMAT: mediana, mínimo, máximo e as compras individuais | Pelo `servidor.py` (cache de 10 min) |

Os dados públicos são uma **referência** e nunca alteram o ranking (decisão D08). Se uma fonte estiver fora do ar, a análise continua funcionando.

## Testes

Abra `testes.html`. São 22 verificações: os CA01–CA21 do PRD e mais uma de determinismo. Todas executam o mesmo `regras.js` e `extrator.js` usados pela plataforma.

## Detalhes do site

- **Cubo 3D:** feito em CSS (`.cube`), com seis faces (Cotação, Risco, Fornecedores, Alçada, Relatório e o símbolo). Ele gira sem parar e não reage ao mouse nem a cliques. O tamanho é controlado por `--cube` em `style.css`.
- **Onda de partículas:** desenhada em `<canvas>` e animada só enquanto o hero está na tela.
- **Responsivo:** em telas pequenas o cubo vai para cima do texto e o menu vira um botão.
- **Acessibilidade:** navegação por teclado, o menu fecha com Esc, e quem prefere movimento reduzido vê o cubo parado.
- **"Entrar na plataforma"** abre `app.html`. O protótipo feito no Claude Design continua disponível no rodapé.
