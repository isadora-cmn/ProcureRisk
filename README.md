<div align="center">

<img src="site/assets/img/logo-simbolo.png" width="88" alt="Cubo ProcureRisk">

# ProcureRisk

[Árvore documental](#procurerisk-nexus) · [Gmail](docs/gmail.md) · [Plataforma](site/README.md)

<img src="docs/img/banner.webp" alt="ProcureRisk: toda compra começa numa caixa de entrada bagunçada" width="100%">

### A Cota lê · o motor decide · a pessoa aprova

Transforme os e-mails dos fornecedores numa decisão de compra clara:<br>
custo real, risco de atraso e quem aprova, com a origem de cada número.

![HTML, CSS e JS](https://img.shields.io/badge/HTML%20%C2%B7%20CSS%20%C2%B7%20JS-sem%20build-0B1033?style=flat-square)
![Python](https://img.shields.io/badge/servidor-Python%203-2EE6D6?style=flat-square&logo=python&logoColor=white)
![Testes](https://img.shields.io/badge/testes-22%20aceite%20%C2%B7%20197%20pytest-22C55E?style=flat-square)
![Regras](https://img.shields.io/badge/regras-v2.0-8B5CF6?style=flat-square)
![Cota](https://img.shields.io/badge/agente%20Cota-96%25%20de%20acerto%20%C2%B7%200%20inventados-12C2B9?style=flat-square)
![Dados](https://img.shields.io/badge/dados-Compras.gov.br%20%C2%B7%20BrasilAPI-1F5FD6?style=flat-square)

[**A proposta**](site/proposta.html) · [**Cota, o agente**](#-cota-o-agente-de-propostas) · [**Como rodar**](#-como-rodar) · [**Demo online**](#-demo-online-vercel) · [**Funcionalidades**](#-funcionalidades) · [**Telas**](#telas) · [**Dados reais**](#-dados-públicos-reais) · [**Atividade da Aula 04**](#-atividade-da-aula-04-protótipo-clicável) · [**PRD**](docs/prd.md) · [**Tech Design**](docs/design.md)

<br>

<table>
<tr>
<td align="center" width="33%"><a href="docs/ProcureRisk-Apresentacao.pdf"><b>📕 Apresentação em PDF</b></a><br><sub>a ideia em 12 páginas, com capa e telas</sub></td>
<td align="center" width="33%"><a href="docs/plataforma.md"><b>🗺️ O que temos hoje</b></a><br><sub>mapa completo da plataforma</sub></td>
<td align="center" width="33%"><a href="site/proposta.html"><b>🌐 A proposta</b></a><br><sub>a dor, o custo de errar e os números</sub></td>
</tr>
</table>

<img src="docs/img/site.webp" alt="Página inicial do ProcureRisk com o cubo da identidade visual" width="100%">

</div>

## ProcureRisk Nexus

![Árvore da requisição REQ-001 com três propostas de demonstração](docs/img/nexus.png)

**Da caixa à decisão.** Em **Caixa de propostas**, faça a varredura, confira a requisição e importe. Selecione **Ver árvore** e clique no fornecedor para consultar o resumo, conferir os trechos destacados ou abrir o anexo. Para testar sem Gmail, use **Início → Exemplo do PRD**, revise os dados e abra **Nexus – Árvore**.

- **Documentos** — O servidor local autenticado recupera PDF, TXT e CSV do Gmail sob demanda. Mensagens sem anexo têm link para o Gmail. Importações anteriores ao Nexus conservam o texto disponível, sem vínculo retroativo. As miniaturas usam trechos do texto extraído.
- **Cálculo** — O custo direto soma preço unitário × quantidade e frete. O esperado acrescenta probabilidade de atraso × impacto. O motor só calcula o ranking econômico com premissas completas para todas as propostas válidas.
- **Simulação** — Altere as premissas em **Simular risco**. Abra **Resumo** para conferir o ranking e clique em **Restaurar** para voltar. A simulação é temporária. O relatório usa o cenário salvo e a aprovação continua humana.
- **Validação** — Com Edge e Playwright para Python, execute `python tests/visual_nexus.py pasta-de-capturas` na raiz. O teste usa mensagens simuladas e um navegador isolado. Execute `python -m pytest -q` para a suíte Python.



---

## 💡 Sobre o projeto

Em compras B2B, a proposta mais barata nem sempre é a melhor. O frete muda o total, um prazo longo pode desclassificar a proposta e um atraso pode custar caro. O **ProcureRisk** organiza essa decisão:

1. **lê** os e-mails dos fornecedores com a **Cota**, um agente de IA local, e mostra de onde veio cada número;
2. **compara** o custo direto real de cada proposta: `D = preço × quantidade + frete`;
3. **simula** o risco de atraso: `E = D + p × L`;
4. **indica** quem precisa aprovar a compra (comprador, gerente ou diretoria).

A IA só **lê**. Toda conta é feita por regras determinísticas e versionadas: a mesma entrada sempre gera o mesmo resultado. E quem aprova é sempre uma pessoa.

> 📄 **A proposta em uma página:** [`site/proposta.html`](site/proposta.html) conta a dor (a segunda-feira da Ana com 5 e-mails em 5 formatos), o custo de errar, como a Cota trabalha e os números medidos.

Projeto da disciplina **Especificar e Construir com IA**. O módulo *Cotação Certa* reúne a contribuição de Isadora.

---

## 🤖 Cota, o agente de propostas

<img src="docs/identidade/cota-mascote.png" alt="Cota" width="120" align="right">

A Cota **não é um chat**. Ela trabalha sozinha enquanto as propostas chegam:

1. cada e-mail ou PDF importado entra numa **fila**;
2. a Cota lê **um por vez**, num modelo aberto rodando na placa de vídeo do computador (Qwen 3.5 4B no [Ollama](https://ollama.com)), e devolve preço, frete, prazo, quantidade, CNPJ e pagamento, **cada um com o trecho exato** do e-mail;
3. todo valor cujo trecho não existe literalmente no e-mail é **descartado** antes de aparecer;
4. o cartão da proposta mostra o selo *"Lida pela Cota"*, o que ela mudou em relação à leitura por regras e o que falta no e-mail; um clique volta à leitura por regras;
5. a pessoa confere e confirma. Só então o motor de regras calcula.

O painel **Cota · agente** mostra propostas lidas, campos preenchidos, correções, dados que faltam e o tempo médio, com o histórico das últimas leituras.

### Medido em 30 e-mails anotados

| Campo | Leitura por regras | **Cota** |
|---|:---:|:---:|
| Preço | 90% | **97%** |
| Frete | 87% | **97%** |
| Prazo | 87% | **93%** |
| Quantidade | 97% | **97%** |
| **Geral** | 90% | **96%** |
| Valores inventados | 1 | **0** |
| Instruções escondidas obedecidas | 0 de 4 | **0 de 4** |

Quando não tem certeza, a Cota deixa o campo em branco: nos 120 campos, deixou 5 em branco e não chutou nenhum. De 30 a 75 s por e-mail numa GPU de notebook, enquanto você faz outra coisa. Para repetir: `python -m cotacao.avaliar exemplos/corpus --extrator cota`.

Nenhum texto de e-mail sai do computador. Sem o Ollama, a plataforma segue com a leitura por regras e avisa no cartão.

---

## ✨ Funcionalidades

<table>
<tr>
<td width="72" align="center"><img src="site/assets/img/icone-ia.png" width="56" alt=""></td>
<td><b>Leitura das propostas</b><br>Envie os e-mails em <code>.txt</code> ou as propostas em <code>.pdf</code>, cole o texto ou digite os dados. Cada campo aparece com o trecho de origem e só conta depois de confirmado. Um frete ausente nunca vira zero, e instruções escondidas no e-mail são ignoradas.</td>
</tr>
<tr>
<td align="center"><img src="site/assets/img/icone-proposito.png" width="56" alt=""></td>
<td><b>Comparação por custo direto</b><br>Cada proposta é classificada como válida, pendente, eliminada ou excluída, com o motivo. O ranking usa o custo direto, com desempate previsível. A comparação com a mediana de preços pagos pelo governo aparece ao lado.</td>
</tr>
<tr>
<td align="center"><img src="site/assets/img/icone-risco.png" width="56" alt=""></td>
<td><b>Simulação de risco</b><br>Você informa a chance de atraso (p), a perda (L) e a fonte. A tela mostra o ranking por custo direto e o por custo esperado lado a lado, com quem sobe e quem desce, e tem um teste de sensibilidade com L = 0.</td>
</tr>
<tr>
<td align="center"><img src="site/assets/img/icone-decisao.png" width="56" alt=""></td>
<td><b>Alçada e relatório</b><br>A alçada é sempre calculada sobre o custo direto: até R$ 5 mil é o comprador, até R$ 20 mil o gerente, acima disso a diretoria. O relatório pode ser completo ou um resumo para o aprovador, exportado em JSON ou impresso em PDF. Também é possível registrar a decisão de compra.</td>
</tr>
<tr>
<td align="center"><img src="site/assets/img/icone-transparencia.png" width="56" alt=""></td>
<td><b>Dados públicos e decisões</b><br>Consulta de CNPJ e preços reais de compras públicas. Registro das decisões do projeto e das compras, com contexto, alternativas e consequências.</td>
</tr>
</table>

### Fluxo de uma análise

```mermaid
flowchart LR
    A["1 · Requisição<br/>item, quantidade, prazo"] --> B["2 · Propostas<br/>extração + confirmação"]
    B --> C["3 · Comparação<br/>custo direto D"]
    C --> D["4 · Risco<br/>custo esperado E"]
    D --> E["5 · Relatório<br/>recomendação + alçada"]
    E --> F[("Decisões")]
    P[["Compras.gov.br<br/>preços públicos"]] -. referência .-> C
    R[["BrasilAPI<br/>CNPJ"]] -. referência .-> B
```

---

<a id="telas"></a>

## 🖼️ Telas

| | |
|:---:|:---:|
| <img src="docs/img/agente.webp" alt="Cota, agente"><br>**Cota · agente:** propostas lidas, correções e últimas leituras | <img src="docs/img/propostas.webp" alt="Propostas"><br>**Propostas:** lidas pela Cota, cada valor com o trecho de origem |
| <img src="docs/img/painel.webp" alt="Início"><br>**Início:** o que precisa de atenção e o fluxo das compras | <img src="docs/img/proposta.webp" alt="A proposta"><br>**A proposta:** a dor, o custo de errar e os números |
| <img src="docs/img/comparacao.webp" alt="Comparação"><br>**Comparação:** situação, motivos e ranking-base | <img src="docs/img/risco.webp" alt="Risco"><br>**Risco:** dois rankings lado a lado (CA12) |
| <img src="docs/img/relatorio.webp" alt="Relatório"><br>**Relatório:** recomendação, alçada e evidências | <img src="docs/img/fornecedores.webp" alt="Fornecedores"><br>**Fornecedores:** CNPJ em base pública |
| <img src="docs/img/caixa.webp" alt="Caixa de propostas"><br>**Caixa de propostas:** orçamentos do Gmail, só leitura | <img src="docs/img/precos.webp" alt="Preços de referência"><br>**Preços de referência:** compras públicas reais |
| <img src="docs/img/cota-lendo.webp" alt="Cota lendo"><br>**Cota trabalhando:** selo "Cota lendo…" na proposta | <img src="docs/img/requisicoes.webp" alt="Requisições"><br>**Requisições:** situação, recomendação e alçada |

<p align="center">
<img src="docs/img/celular-site.webp" width="200" alt="Site no celular">&nbsp;&nbsp;
<img src="docs/img/celular-proposta.webp" width="200" alt="Proposta no celular">&nbsp;&nbsp;
<img src="docs/img/celular-inicio.webp" width="200" alt="Plataforma no celular">
</p>

### 🎨 Identidade visual v4

<table>
<tr>
<td align="center" width="20%"><img src="docs/identidade/cubo.png" width="120" alt=""><br><sub><b>Cubo</b><br>cotação, risco e fornecedores</sub></td>
<td align="center" width="20%"><img src="docs/identidade/cota-mascote.png" width="96" alt=""><br><sub><b>Cota</b><br>a agente que lê as propostas</sub></td>
<td align="center" width="15%"><img src="docs/identidade/icone-email.png" width="56" alt=""><br><sub>receber</sub></td>
<td align="center" width="15%"><img src="docs/identidade/icone-balanca.png" width="56" alt=""><br><sub>comparar</sub></td>
<td align="center" width="15%"><img src="docs/identidade/icone-pessoas.png" width="56" alt=""><br><sub>aprovar</sub></td>
<td align="center" width="15%"><img src="docs/identidade/icone-ia.png" width="56" alt=""><br><sub>IA</sub></td>
</tr>
</table>

Fundo claro `#F2F6FC`, texto `#0B1638`, degradê `#12C2B9 → #1E88EE → #3A55EE`, destaque amarelo `#FFC21A`. Títulos em **Outfit**, texto em **Inter**. As artes originais estão em [`docs/identidade/`](docs/identidade/).

---

## 🌐 Dados públicos reais

| Fonte | O que traz | Como acessa |
|---|---|---|
| [**Compras.gov.br · Dados Abertos**](https://dadosabertos.compras.gov.br/) | Preços unitários pagos por órgãos públicos para um código CATMAT, com mediana, mínimo, máximo, órgão, UF e fornecedor vencedor | Pelo `servidor.py`, com cache de 10 min |
| [**BrasilAPI · CNPJ**](https://brasilapi.com.br/) | Dados da Receita Federal: situação cadastral, atividade principal, porte, município e capital social. Os sócios não são exibidos. | Direto do navegador |

Exemplos para testar:

- **Preços (CATMAT):** `464619` termo-higrômetro digital, `255181` pirômetro óptico.
- **Empresas de capital aberto:** Petrobras, Vale e WEG.

Também há links para o [Painel de Preços](https://paineldeprecos.planejamento.gov.br/), o [PNCP](https://pncp.gov.br/) e o [Portal da Transparência](https://portaldatransparencia.gov.br/).

> Os dados públicos são **referência**, nunca regra: eles não mudam o ranking (decisão D08). Se uma fonte estiver fora do ar, a análise continua funcionando.

---

## 🚀 Como rodar

```bash
git clone https://github.com/vaz-123ale/ProcureRisk.git
cd ProcureRisk/site
python servidor.py
# abra http://127.0.0.1:8000
```

| Endereço | O que é |
|---|---|
| `/` | Site institucional (produto, como funciona, IA, segurança, perguntas) |
| `/entrar.html` | **Login** |
| `/app.html` | **Plataforma** (exige login) |
| `/testes.html` | Testes de aceite |
| `/empresa.html` | Conheça nossa empresa |
| `/proposta.html` | **A proposta**: a dor, o custo de errar, a Cota e os números |

**Login.** No primeiro uso, `/entrar.html` pede para criar a conta de administrador; ela cria as outras na tela **Usuários** (papéis: comprador, aprovador, administrador). As contas ficam em `~/.procurerisk/usuarios.json`, fora do repositório, com a senha guardada só como hash scrypt. A sessão usa cookie `HttpOnly`/`SameSite=Strict`, cai após 2 h sem uso (máximo 8 h) e o login bloqueia por 5 min após 5 senhas erradas. Pelo terminal: `python -m cotacao.acesso criar LOGIN --nome "Nome" --papel admin`.

**Cota (IA local).** Com o [Ollama](https://ollama.com) instalado (`ollama pull qwen3.5:4b-q4_K_M` e `ollama pull qwen3-embedding:0.6b`), a Cota lê sozinha cada proposta importada e, na tela **Cota · agente**, também responde perguntas sobre o projeto e as suas requisições usando só as fontes do projeto, com o raciocínio visível e cada trecho citado. Tudo roda no computador, na GPU. Sem o Ollama, a plataforma segue com a leitura por regras. Detalhes e medições em [`docs/ia-local.md`](docs/ia-local.md).

Sem Python dá para abrir `site/index.html` no navegador, mas a plataforma, o Gmail, a IA e a busca de preços públicos precisam do `servidor.py`.

**Dica:** no Início, clique em **"Exemplo do PRD"** para ver o fluxo inteiro com o cenário dos sensores A, B e C.

### 🌍 Demo online (Vercel)

A pasta `site/` é publicada como site estático (veja [`vercel.json`](vercel.json)). Na versão online:

- o site, a página da proposta e a plataforma abrem **sem login**, como *Visitante*;
- o motor de regras, os exemplos e os testes de aceite funcionam igual, no navegador;
- a Cota mostra **leituras gravadas** dos e-mails de exemplo (feitas com o modelo real por `python -m cotacao.demo_cota`); clique em **"E-mails difíceis"** no Início para vê-la trabalhar;
- login, Gmail, IA ao vivo e preços públicos ficam só na versão local (`servidor.py`).

Para publicar: `npx vercel` na raiz do projeto (ou importe o repositório no painel do Vercel). Para ver o modo demo localmente: `http://127.0.0.1:8000/app.html?demo=1`.

### CLI em Python (Tech Design)

Usa as mesmas regras da plataforma, só com a biblioteca padrão (Python 3.10+):

```bash
# Cotação Certa (só custo direto)
python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails

# ProcureRisk (com premissas de risco) e relatório em JSON
python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails --riscos exemplos/prd/riscos.json --saida resultado.json

# Propostas em PDF misturadas com e-mails (precisa do extra pdf: pip install -e ".[pdf]")
python -m cotacao exemplos/pdf/requisicao.json exemplos/pdf/emails --riscos exemplos/pdf/riscos.json
```

**Gmail:** a plataforma varre a caixa de entrada no período escolhido, lê os orçamentos (texto e PDF) e você escolhe quais importar. Também pode receber sozinha as respostas com o código da requisição no assunto. Avisa quando a mesma empresa manda propostas repetidas ou com valores diferentes. Acesso somente leitura. Configuração em [`docs/gmail.md`](docs/gmail.md).

**Estudo de caso:** 30 ofertas fictícias para 3 requisições, enviadas de uma conta Gmail de teste para outra, com gabarito e resultado esperado. Veja [`docs/estudo-de-caso.md`](docs/estudo-de-caso.md).

**80 propostas completas (41 PDF + 39 CSV):** 59 empresas fictícias, PDFs de página inteira em 10 modelos inspirados em propostas reais, e uma requisição (REQ-304) só com propostas que divergem entre si: revisões de preço, reemissões, matriz e filial, nome abreviado, entrega parcial e preço por rolo. Serve de base para funções futuras. Veja [`docs/ofertas.md`](docs/ofertas.md).

**15 propostas reais e públicas:** propostas que UFES, UFSCar e o Governo de Rondônia publicaram, com a fonte indicada e os dados pessoais mascarados. Mostram o limite do leitor sem IA em documentos do mundo real (40% de acerto, quase tudo vira pendente, sem chute). Veja [`docs/publicas.md`](docs/publicas.md).

PDF com texto é lido e passa pela mesma revisão dos e-mails. PDF digitalizado (só imagem) não tem texto: a proposta fica com aviso para digitar os dados.

A revisão dos dados extraídos é interativa no terminal. `--confirmar-tudo` faz o mesmo que o botão "Confirmar todas" da plataforma. `--json` imprime o relatório em JSON, e `--log INFO` mostra logs operacionais sem conteúdo comercial. Os formatos de entrada estão em [`schemas/`](schemas/).

```bash
python -m pip install -r requirements.txt   # só o pytest
python -m pip install pypdf                  # para os testes de PDF
python -m pytest                            # 196 testes: CA01–CA21, CLI, PDF, CSV, Gmail, login, alertas, estudo de caso, 80 ofertas, injeção, logs, IA com dublês, agente Cota
```

### IA e agentes (P1–P7)

Detalhes e justificativas em [`docs/propostas-ia.md`](docs/propostas-ia.md). Em todos, a IA só extrai ou redige; a recomendação continua vindo só das regras, e todo texto da IA passa por um verificador que descarta números ou nomes que não estejam no relatório.

```bash
python -m pip install -e ".[ia,mcp]"        # opcionais: anthropic e mcp
ant auth login                              # ou defina ANTHROPIC_API_KEY

python -m cotacao.avaliar exemplos/corpus [--extrator cota|ia]  # P1: exatidão, valores inventados, injeções
python -m cotacao ... --extrator ia                            # P2: extração com Claude (evidência conferida)
python -m cotacao.pendencias resultado.json [--ia]             # P3: rascunhos de esclarecimento (nunca enviados)
python -m cotacao.mcp_server                                   # P4: servidor MCP (stdio)
python -m cotacao.resumo resultado.json [--ia]                 # P5: resumo para o aprovador, auditado
python -m cotacao.negociacao resultado.json --catmat 464619    # P6: argumentos de negociação
python -m cotacao.sinais 33.000.167/0001-01                    # P7: fatos públicos (CEIS/CNEP pedem TRANSPARENCIA_API_KEY)
```

Para usar as ferramentas no Claude Code: `claude mcp add procurerisk -- python -m cotacao.mcp_server` (na pasta do projeto, com o `.venv` ativo).

---

## 🧮 Regras de negócio (v2.0)

| Regra | O que define |
|---|---|
| **RN01** | `D = P × Q + F`, em centavos exatos, com arredondamento HALF_UP |
| **RN02** | Prazo acima do máximo ou requisito incompatível elimina a proposta. Campo essencial desconhecido deixa a proposta pendente |
| **RN03** | Desempate por D, depois prazo, depois nome, depois identificador |
| **RN04** | `E = D + p × L`, com p entre 0 e 1 e L ≥ 0 |
| **RN05** | O ranking econômico só aparece se todas as válidas tiverem p, L e fonte |
| **RN06** | Se houver proposta pendente, a recomendação é **provisória** |
| **RN07** | Alçada pelo custo direto: Comprador ≤ R$ 5.000,00 < Gerente ≤ R$ 20.000,00 < Diretoria |

## ✅ Testes

<img src="docs/img/testes.webp" alt="Testes de aceite" width="560" align="right">

`site/testes.html` executa os critérios de aceite **CA01 a CA21** do PRD e um teste de determinismo. Eles usam o mesmo `regras.js` e `extrator.js` da plataforma.

**Resultado: 22 de 22 passam.**

Alguns exemplos:

- **CA01:** 10,00 × 100 + 50,00 = **1.050,00**
- **CA12:** E(A) = 16.000 e E(B) = 13.000, então B é recomendada, com alçada Gerente
- **CA17:** 20.000,00 vai para o Gerente; 20.000,01 vai para a Diretoria
- **CA20:** com uma proposta pendente, o resultado fica provisório

<br clear="right">

---

## 🎨 Atividade da Aula 04: protótipo clicável

Protótipo desktop no **Claude Design**: [abrir o protótipo](https://claude.ai/artifact/RjuBVnvudp957LrZYSJH4s) (acesso restrito às pessoas com quem foi compartilhado). O código-fonte exportado está em [`docs/prototipo/claude-design`](docs/prototipo/claude-design/README.md).

<details>
<summary><b>Prompt usado, a partir do modelo do professor</b></summary>

> Com base no PRD do meu projeto, crie um protótipo clicável para **DESKTOP** com o fluxo completo: 1. **o comprador cadastra a requisição e envia os e-mails dos fornecedores** 2. **revisa os dados extraídos, compara as propostas e simula o risco de atraso** 3. **relatório com a recomendação e a alçada de aprovação**. Inclua os estados: **pasta sem propostas (vazio)**, **IA indisponível com entrada manual (erro)**, **resultado provisório com proposta pendente (CA20)**. Crie duas alternativas para **"como mostrar custo direto vs. custo esperado?"**, cada uma em uma prancheta separada. Não desenhe **login, envio de pedido, aprovação automática, integração com ERP, pagamentos, upload de PDF ou imagem, múltiplos itens ou moedas**.

</details>

| O que o professor pediu | No protótipo | Na plataforma |
|---|---|---|
| ✅ Fluxo principal completo | Requisição → Extração → Comparação → Risco → Relatório | Nova análise, passos 1 a 5 |
| ✅ Pelo menos três estados extras | Vazio (CA09), Erro da IA com entrada manual (CA18), Provisório (CA20) | Painel vazio, aviso de arquivo inválido e "Digitar manualmente", faixa "Resultado provisório" |
| ✅ Duas alternativas lado a lado | `AltA` (rankings lado a lado) e `AltB` (recomendação em destaque) | A no passo Risco; B no "Resumo para o aprovador" |
| ✅ Nota na prancheta com uma decisão | Nota "DECISÃO — 10/12/2026" no canvas | Aba **Decisões**, registro D06 |

---

## 🧭 Decisões do projeto

| # | Decisão | Situação |
|---|---|---|
| D01 | Regras determinísticas; a IA só extrai | Adotada |
| D02 | Manter dois rankings: custo direto e custo esperado | Adotada |
| D03 | Alçada sempre pelo custo direto | Adotada |
| D04 | Campo ausente nunca vira zero | Adotada |
| D05 | Premissas de risco informadas pelo usuário, com fonte | Adotada |
| D06 | Tela de risco com rankings lado a lado (Alternativa A) | Adotada |
| D07 | Plataforma web de demonstração antes da CLI | Proposta |
| D08 | Dados públicos reais como referência, nunca como regra | Proposta |

Contexto, alternativas e consequências de cada uma estão na aba **Decisões** da plataforma.

---

## 📁 Estrutura

```text
ProcureRisk/
├── cotacao/                    # CLI em Python: mesmas regras de regras.js (python -m cotacao)
├── tests/                      # pytest: CA01–CA21, CLI, extração, agente, logs
├── vercel.json                 # publicação estática da pasta site/ (demo)
├── exemplos/                   # PRD, pendências, pdf/ (orçamento em PDF), corpus/ (30 e-mails + gabarito do P1) estudo-de-caso/ (30 ofertas + envio pelo Gmail) ofertas/ (41 PDF + 39 CSV) e publicas/ (15 propostas reais)
├── schemas/                    # JSON Schema da requisição e das premissas de risco
├── docs/
│   ├── ProcureRisk-Apresentacao.pdf  # apresentação da ideia (12 páginas)
│   ├── plataforma.md           # o que temos hoje: mapa completo
│   ├── apresentacao/           # fonte HTML do PDF e do banner
│   ├── prd.md                  # requisitos, regras e critérios de aceite
│   ├── design.md               # Tech Design
│   ├── propostas-ia.md         # propostas de IA e agentes (P1–P7)
│   ├── ia-local.md             # Cota com IA local (Ollama): agente, busca, raciocínio, medições
│   ├── identidade/             # artes originais da identidade visual v4
│   ├── img/                    # imagens deste README
│   └── prototipo/
│       ├── exemplos.md         # cenários de uso fictícios
│       └── claude-design/      # protótipo da Aula 04 (fonte exportada)
└── site/
    ├── index.html              # site institucional
    ├── empresa.html            # conheça nossa empresa
    ├── app.html                # plataforma
    ├── proposta.html           # a proposta: dor, custo, Cota e números
    ├── testes.html             # testes de aceite CA01–CA21
    ├── servidor.py             # servidor local + ponte para o Compras.gov.br
    └── assets/
        ├── css/                # style.css (site) e app.css (plataforma)
        ├── img/                # logo, ícones e artes da marca
        └── js/
            ├── main.js         # site: cubo, onda, simulador
            ├── demo.js         # modo demo (Vercel): respostas locais no lugar do servidor
            ├── app/            # regras.js · extrator.js · agente.js (Cota) · dados.js · fontes.js · pdf.js · app.js
            └── vendor/pdfjs/   # pdf.js 3.11.174 (Mozilla, Apache 2.0) para ler PDF no navegador
```

## 📌 Estado

| Item | Situação |
|---|---|
| Especificação (PRD + Tech Design) | ✅ v2.0 |
| Protótipo clicável desktop | ✅ Aula 04 |
| Site institucional | ✅ |
| Plataforma web com dados públicos | ✅ |
| Testes de aceite | ✅ 22/22 no navegador · 196 no pytest |
| CLI em Python (Tech Design) | ✅ `python -m cotacao` |
| IA e agentes (P1–P7) | ✅ implementados na CLI |
| Cota, agente de propostas | ✅ fila automática, evidência conferida, 96% de acerto medido (P1) |
| Página da proposta | ✅ `site/proposta.html` |
| Demo online | ✅ pronta para o Vercel (`vercel.json`, modo demo) |
| Login e contas | ✅ sessões no servidor, papéis, bloqueio por tentativas |
| Assistente com IA local | ✅ Ollama na GPU, busca híbrida, raciocínio visível, citações conferidas |

Os exemplos usam **dados fictícios**. Só as consultas de CNPJ e de preços públicos trazem dados reais.

## 👩‍💻 Equipe

| | |
|---|---|
| **Alessandra Vaz** | [@vaz-123ale](https://github.com/vaz-123ale) |
| **Isadora** | [@isadora-cmn](https://github.com/isadora-cmn) |

<sub>Repositório privado para desenvolvimento acadêmico da dupla e avaliação pelo professor. Não divulgar sem autorização das autoras.</sub>
