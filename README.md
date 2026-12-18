<div align="center">

<img src="docs/img/banner.webp" alt="ProcureRisk: toda compra começa numa caixa de entrada bagunçada" width="100%">

### A Cota lê · o motor decide · a pessoa aprova

Os e-mails dos fornecedores viram uma decisão de compra clara:<br>
custo real, risco de atraso e quem aprova, com a origem de cada número.

![Cota](https://img.shields.io/badge/agente%20Cota-96%25%20de%20acerto-12C2B9?style=flat-square)
![Inventados](https://img.shields.io/badge/valores%20inventados-0-0E9F9A?style=flat-square)
![Testes](https://img.shields.io/badge/testes-490%20pytest%20%C2%B7%2022%20aceite-22C55E?style=flat-square)
![Regras](https://img.shields.io/badge/regras-v2.0-3A55EE?style=flat-square)
![Sem build](https://img.shields.io/badge/HTML%20%C2%B7%20CSS%20%C2%B7%20JS%20%C2%B7%20Python-sem%20build-0B1638?style=flat-square)

<table>
<tr>
<td align="center" width="25%"><a href="#demo"><img src="docs/identidade/icone-ia.png" width="44" alt=""><br><b>Veja funcionando</b></a><br><sub>vídeo de 2 min com narração</sub></td>
<td align="center" width="25%"><a href="docs/ProcureRisk-Apresentacao.pdf"><img src="docs/identidade/icone-email.png" width="44" alt=""><br><b>Apresentação</b></a><br><sub>PDF de 12 páginas</sub></td>
<td align="center" width="25%"><a href="docs/plataforma.md"><img src="docs/identidade/icone-balanca.png" width="44" alt=""><br><b>O que temos hoje</b></a><br><sub>tela por tela</sub></td>
<td align="center" width="25%"><a href="site/proposta.html"><img src="docs/identidade/icone-pessoas.png" width="44" alt=""><br><b>A proposta</b></a><br><sub>a dor e os números</sub></td>
</tr>
</table>

</div>

> ⚠️ **Não é open source.** Proibido copiar, modificar ou usar o código sem autorização das autoras. [Direitos autorais](#direitos-autorais)

---

<a id="demo"></a>

## ▶️ Veja funcionando

https://github.com/user-attachments/assets/96e6d5e3-c37d-46c3-8736-b5e81ff8b46d

<sub>Vídeo de 1min53 com narração: a Cota lê as propostas que chegam no Gmail, o Nexus liga cada número ao trecho de onde saiu, o Chronos mostra a história da compra, a IA roda no próprio computador, os dados reais vêm do governo e da Receita, e o relatório indica quem aprova.

---

## 😩 O problema → 😌 A resposta

| Hoje, na caixa de entrada | Com o ProcureRisk |
|---|---|
| ⌨️ Cada proposta é redigitada numa planilha | 🤖 A **Cota** lê sozinha e preenche, com o trecho de origem |
| 🎲 Frete "a combinar" vira zero sem ninguém ver | ⬜ O que não está escrito fica **em branco** e vira pergunta ao fornecedor |
| ⏱️ O mais barato entrega tarde ou atrasa | ⚖️ O **motor** elimina quem passa do prazo e mostra o custo com risco |
| 🧾 Ninguém sabe de onde saiu cada número | 🌳 O **Nexus** liga cada valor ao e-mail e ao anexo original |

> 8 em cada 10 cotações ainda correm por e-mail e planilha (Globality, 2022, divulgada pela SCMR; há viés, porque a empresa vende software).

---

## 🧩 Como funciona

<table>
<tr>
<td align="center" width="25%" valign="top">
<img src="docs/identidade/cota-mascote.png" width="84" alt=""><br>
<h3>Cota lê</h3>
Agente de IA local que lê cada e-mail ou PDF assim que chega e cita o trecho de cada valor. Responde perguntas com RAG, citando a fonte.<br>
<sub><a href="docs/ia-local.md">como ela funciona →</a></sub>
</td>
<td align="center" width="25%" valign="top">
<img src="site/assets/img/logo-simbolo.png" width="84" alt=""><br>
<h3>Nexus mostra</h3>
A requisição vira uma árvore: cada fornecedor é um galho com evidências, anexo e simulação.<br>
<sub><a href="docs/plataforma.md#6-tela-por-tela">ver a árvore →</a></sub>
</td>
<td align="center" width="25%" valign="top">
<img src="docs/identidade/icone-balanca.png" width="84" alt=""><br>
<h3>Motor decide</h3>
Regras fixas calculam custo direto, risco, ranking e alçada. <b>A IA nunca faz conta.</b><br>
<sub><a href="#regras">ver as regras →</a></sub>
</td>
<td align="center" width="25%" valign="top">
<img src="docs/identidade/icone-pessoas.png" width="84" alt=""><br>
<h3>Pessoa aprova</h3>
O comprador confere e confirma. Até R$ 5 mil o comprador, até R$ 20 mil o gerente, acima a diretoria.<br>
<sub><a href="docs/prd.md">ver o PRD →</a></sub>
</td>
</tr>
</table>

**O exemplo que resume tudo:** o fornecedor C cobra R$ 8.000, mas entrega em 15 dias e é eliminado (o prazo máximo é 10). A cobra R$ 10.000 com 30% de chance de atraso; B cobra R$ 12.000 com 5%. Se um atraso custa R$ 20.000, o custo esperado de A é R$ 16.000 e o de B é **R$ 13.000**: B é recomendado e quem aprova é o **gerente**.

---

## 📊 Em números

<table>
<tr>
<td align="center"><h2>96%</h2><sub>de acerto da Cota<br>(regras: 90%)</sub></td>
<td align="center"><h2>0</h2><sub>valores inventados<br>(regras: 1)</sub></td>
<td align="center"><h2>0 de 4</h2><sub>golpes escondidos<br>no e-mail obedecidos</sub></td>
<td align="center"><h2>490</h2><sub>testes automáticos<br>+ 22 de aceite</sub></td>
<td align="center"><h2>0</h2><sub>e-mails que saem<br>do computador</sub></td>
</tr>
</table>

<details>
<summary><b>Acerto por campo nos 30 e-mails anotados</b></summary>

| Campo | Leitura por regras | Cota |
|---|:---:|:---:|
| Preço | 90% | **97%** |
| Frete | 87% | **97%** |
| Prazo | 87% | **93%** |
| Quantidade | 97% | **97%** |
| **Geral** | 90% | **96%** |

Quando não tem certeza, a Cota deixa o campo em branco: nos 120 campos, deixou 5 em branco e não chutou nenhum. Leva de 25 a 75 s por e-mail numa GPU de notebook. Para repetir: `python -m cotacao.avaliar exemplos/corpus --extrator cota`. Também testado com 80 ofertas em PDF e CSV e 15 propostas reais publicadas por órgãos públicos.

</details>

---

## 🖼️ Por dentro

| | |
|:---:|:---:|
| <img src="docs/img/nexus.webp" alt="Nexus"><br>**Nexus:** a árvore da requisição | <img src="docs/img/agente.webp" alt="Cota"><br>**Cota · agente:** o que ela leu e corrigiu |
| <img src="docs/img/propostas.webp" alt="Propostas"><br>**Propostas:** cada valor com a origem | <img src="docs/img/relatorio.webp" alt="Relatório"><br>**Relatório:** recomendação e alçada |

<sub>Todas as telas, inclusive a versão para celular, estão em <a href="docs/plataforma.md">O que temos hoje</a>.</sub>

---

## 🚀 Como rodar

```bash
git clone https://github.com/vaz-123ale/ProcureRisk.git
cd ProcureRisk/site
python servidor.py          # abra http://127.0.0.1:8000
```

No Início, clique em **Exemplo do PRD** ou em **E-mails difíceis** para ver o fluxo inteiro em segundos.

| Versão | O que tem |
|---|---|
| 💻 **Local** (`servidor.py`) | Login, Gmail, Cota ao vivo, Nexus com anexos originais, preços públicos |
| 🌍 **Demo online** ([procurerisk.vercel.app](https://procurerisk.vercel.app), pasta `site/`) | Site, proposta e plataforma como visitante, nos modos Simulados e Reais: leituras gravadas da Cota e uma cópia pública do banco (preços, empresas e e-mails). Local: `app.html?demo=1` |
| ⌨️ **Linha de comando** (`python -m cotacao`) | As mesmas regras, em Python, só com a biblioteca padrão |

<details>
<summary><b>🤖 Ligar a Cota (IA local)</b></summary>

Instale o [Ollama](https://ollama.com) e baixe os modelos:

```bash
ollama pull qwen3.5:4b-q4_K_M
ollama pull qwen3-embedding:0.6b
```

A Cota passa a ler sozinha cada proposta importada e, na tela **Cota · agente**, responde perguntas usando só as fontes do projeto, com RAG: busca os trechos por palavra (BM25) e por significado (vetores), junta os melhores e cita cada um; sem evidência, diz que não encontrou. Tudo roda na GPU do computador. Sem o Ollama, a plataforma segue com a leitura por regras. Detalhes e medições em [`docs/ia-local.md`](docs/ia-local.md).

</details>

<details>
<summary><b>🔐 Login e contas</b></summary>

No primeiro uso, `/entrar.html` pede para criar a conta de administrador; ela cria as outras na tela **Usuários** (comprador, aprovador, administrador). As contas ficam em `~/.procurerisk/usuarios.json`, fora do repositório, com a senha só como hash scrypt. A sessão usa cookie `HttpOnly`/`SameSite=Strict`, cai após 2 h sem uso (máximo 8 h) e o login bloqueia por 5 min após 5 senhas erradas. Pelo terminal: `python -m cotacao.acesso criar LOGIN --nome "Nome" --papel admin`.

</details>

<details>
<summary><b>📬 Gmail e Nexus</b></summary>

A **Caixa de propostas** varre o Gmail no período escolhido (somente leitura), lê os orçamentos em texto, PDF e CSV e liga cada um à requisição pelo código no assunto ou na conversa. E-mail já importado ganha o botão **Ver árvore**, que abre o **Nexus**: lá, cada fornecedor mostra os trechos destacados e o anexo original, buscado no Gmail sob demanda e sem gravar em disco. Configuração em [`docs/gmail.md`](docs/gmail.md). Teste visual do Nexus: `python tests/visual_nexus.py pasta-de-capturas` (Edge + Playwright).

</details>

<details>
<summary><b>🌍 Publicar a demo no Vercel</b></summary>

A pasta `site/` é publicada como site estático ([`vercel.json`](vercel.json)): `npx vercel` na raiz do projeto, ou importe o repositório no painel do Vercel. As leituras gravadas da Cota saem de `python -m cotacao.demo_cota`. A cópia pública do banco (preços do robô, empresas e e-mails públicos e fictícios, com nomes de pessoa e telefones omitidos) sai de `python -m cotacao.demo_banco`; as análises de quem usa nunca entram. Cada push na `main` atualiza o site.

</details>

<details>
<summary><b>⌨️ Linha de comando, agentes P1–P7 e testes</b></summary>

```bash
# Cotação Certa (só custo direto)
python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails

# Com premissas de risco e relatório em JSON
python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails --riscos exemplos/prd/riscos.json --saida resultado.json

# Propostas em PDF (pip install -e ".[pdf]")
python -m cotacao exemplos/pdf/requisicao.json exemplos/pdf/emails --riscos exemplos/pdf/riscos.json

# Agentes (detalhes em docs/propostas-ia.md)
python -m cotacao.avaliar exemplos/corpus [--extrator cota|ia]  # P1: exatidão, inventados, injeções
python -m cotacao.pendencias resultado.json [--ia]             # P3: rascunhos de esclarecimento
python -m cotacao.mcp_server                                   # P4: servidor MCP
python -m cotacao.resumo resultado.json [--ia]                 # P5: resumo para o aprovador
python -m cotacao.negociacao resultado.json --catmat 464619    # P6: argumentos de negociação
python -m cotacao.sinais 33.000.167/0001-01                    # P7: fatos públicos do fornecedor

# Testes
python -m pip install -r requirements.txt pypdf
python -m pytest -q         # 490 testes (os 71 do banco pedem DATABASE_URL_TESTE); no Windows, dois cliques em testar.cmd ou, com o servidor ligado, http://localhost:8000/testes-ao-vivo.html
python tests/simular_conversas.py   # 1000 conversas com erros de digitação passando pela Cota
```

Bases de teste: [30 e-mails anotados](exemplos/corpus), [estudo de caso](docs/estudo-de-caso.md) com 30 ofertas, [80 ofertas](docs/ofertas.md) em PDF e CSV e [15 propostas públicas reais](docs/publicas.md) com dados pessoais mascarados. Os testes de aceite CA01–CA21 rodam no navegador em `site/testes.html` (22 de 22).

</details>

---

## 📚 Documentação

| | Documento | Para quê |
|:---:|---|---|
| <img src="docs/identidade/icone-email.png" width="28" alt=""> | [Apresentação (PDF)](docs/ProcureRisk-Apresentacao.pdf) | A ideia em 12 páginas, com capa e telas |
| <img src="docs/identidade/icone-balanca.png" width="28" alt=""> | [O que temos hoje](docs/plataforma.md) | Mapa completo: telas, regras, segurança, testes |
| 📐 | [Spec](docs/spec.md) · [Constituição](docs/constituicao.md) · [Plano](docs/plano.md) · [Revisão](docs/revisao.md) | Fluxo SDD: o quê, princípios, como, e as decisões contra o agente com a saída do pytest |
| <img src="docs/identidade/icone-pessoas.png" width="28" alt=""> | [PRD](docs/prd.md) · [Tech Design](docs/design.md) | Requisitos, critérios de aceite e arquitetura |
| <img src="docs/identidade/icone-ia.png" width="28" alt=""> | [IA local](docs/ia-local.md) · [Propostas de IA](docs/propostas-ia.md) | A Cota, as medições e os agentes P1–P7 |
| <img src="site/assets/img/logo-simbolo.png" width="28" alt=""> | [Gmail](docs/gmail.md) · [Dados públicos](docs/publicas.md) | Integrações e fontes reais |
| 🗄️ | [Banco de dados](docs/banco/README.md) · [Dicionário de dados](docs/banco/dicionario-de-dados.md) | PostgreSQL, DER, robô de coleta, LGPD e segurança |

<a id="banco"></a>

### 🤖 Robô de coleta e banco de dados

O **robô de coleta** é um programa em Python que traz dados reais para o ProcureRisk. **Ele só usa dados públicos e abertos**, que o próprio governo publica para qualquer pessoa consultar: o Portal de Dados Abertos do Compras.gov.br e o cadastro público de empresas (CNPJ) da Receita Federal, acessado pela BrasilAPI. Antes de gravar, ele tira os dados pessoais, seguindo os cuidados da LGPD.

**Os dados se atualizam a cada coleta:** o robô roda sozinho 3 vezes por semana no GitHub e, cada vez, traz o que é novo, renova a data do que já existia e não repete nada. Até agora ele trouxe **48 preços reais**, **34 empresas** e **164 e-mails** (15 públicos reais e 149 fictícios, criados para teste).

<details>
<summary><b>Como o robô trabalha (5 passos)</b></summary>

1. Busca no **Compras.gov.br** os preços que órgãos públicos pagaram por um item (pelo código CATMAT).
2. Consulta na **BrasilAPI** o cadastro de cada empresa que vendeu: situação na Receita, porte e atividade.
3. Lê os **e-mails de propostas** do projeto, junto com o texto dos anexos em PDF.
4. **Tira os dados pessoais**: CPF, nome de pessoa física, sócios, telefones e e-mail pessoal.
5. **Grava tudo no banco**, com a fonte e a data de cada dado, sem duplicar.

</details>

Tudo fica num banco **PostgreSQL** opcional, com 13 tabelas: no seu computador (pgAdmin) ou na nuvem (Supabase), para a dupla ver os mesmos dados. Com o banco ligado, a análise que uma pessoa salva chega sozinha na outra, e os e-mails guardados pelo robô podem ser importados direto no passo **2 Propostas**.

<details>
<summary><b>Como rodar</b></summary>

Antes, coloque o endereço do banco na linha `DATABASE_URL` do arquivo `.env`.

```bash
pip install -e ".[banco]"                        # acesso ao banco
python -m cotacao.banco migrar                   # cria as tabelas
python -m cotacao.coleta precos 464619 255181    # robô: preços públicos
python -m cotacao.coleta fornecedores            # robô: empresas
python -m cotacao.acesso criar seu.login --nome "Seu Nome" --papel admin   # sua conta (login sem @)
cd site
python servidor.py                               # abra http://localhost:8000/app.html
```

O passo a passo completo, no computador ou no Supabase, está na [documentação do banco](docs/banco/README.md#12-como-montar-e-rodar-o-banco).

</details>

| Documento | O que mostra |
|---|---|
| [Robô de coleta](docs/coleta-dados-publicos.md) | Como o robô funciona e o que ele coleta |
| [Documentação do banco](docs/banco/README.md) | Tudo sobre o banco: regras, dicionário de dados, LGPD e segurança |
| [DER](docs/banco/README.md#3-der) | O desenho das tabelas e das ligações |

<a id="regras"></a>
<details>
<summary><b>🧮 Regras de negócio</b></summary>

| Regra | O que define |
|---|---|
| **RN01** | `D = P × Q + F`, em centavos exatos, com arredondamento HALF_UP |
| **RN02** | Prazo acima do máximo ou requisito incompatível elimina. Campo essencial desconhecido deixa pendente |
| **RN03** | Desempate por D, depois prazo, nome e identificador |
| **RN04** | `E = D + p × L`, com p entre 0 e 1 e L ≥ 0 |
| **RN05** | O ranking econômico só aparece se todas as válidas tiverem p, L e fonte |
| **RN06** | Com proposta pendente, a recomendação é **provisória** |
| **RN07** | Alçada pelo custo direto: Comprador ≤ R$ 5.000,00 < Gerente ≤ R$ 20.000,00 < Diretoria |

</details>

<details>
<summary><b>🌐 Dados públicos reais</b></summary>

| Fonte | O que traz |
|---|---|
| [Compras.gov.br · Dados Abertos](https://dadosabertos.compras.gov.br/) | Preços pagos por órgãos públicos para um código CATMAT (mediana, mínimo, máximo, órgão, fornecedor), pelo `servidor.py` com cache de 10 min. Com o banco ligado, preços vistos na fonte há até 7 dias saem do banco |
| [BrasilAPI · CNPJ](https://brasilapi.com.br/) | Situação cadastral, atividade, porte e município. Os sócios não são exibidos |

Para testar: CATMAT `464619` (termo-higrômetro) e `255181` (pirômetro). Os dados públicos são **referência, nunca regra**: não mudam o ranking (D08).

O **robô de coleta** grava esses dados no banco, com a fonte e a data de cada registro, e a plataforma passa a usar o banco nos preços: o que vem da API fica guardado e serve de reserva quando ela está fora do ar ([Banco de dados](#banco)).

</details>

<details>
<summary><b>🧭 Decisões do projeto</b></summary>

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

Contexto, alternativas e consequências estão na aba **Decisões** da plataforma.

</details>

<details>
<summary><b>🎨 Atividade da Aula 04: protótipo clicável</b></summary>

Protótipo desktop no **Claude Design**: [abrir o protótipo](https://claude.ai/artifact/RjuBVnvudp957LrZYSJH4s) (acesso restrito às pessoas com quem foi compartilhado). O código-fonte exportado está em [`docs/prototipo/claude-design`](docs/prototipo/claude-design/README.md).

> **Prompt usado, a partir do modelo do professor:** Com base no PRD do meu projeto, crie um protótipo clicável para **DESKTOP** com o fluxo completo: 1. **o comprador cadastra a requisição e envia os e-mails dos fornecedores** 2. **revisa os dados extraídos, compara as propostas e simula o risco de atraso** 3. **relatório com a recomendação e a alçada de aprovação**. Inclua os estados: **pasta sem propostas (vazio)**, **IA indisponível com entrada manual (erro)**, **resultado provisório com proposta pendente (CA20)**. Crie duas alternativas para **"como mostrar custo direto vs. custo esperado?"**, cada uma em uma prancheta separada. Não desenhe **login, envio de pedido, aprovação automática, integração com ERP, pagamentos, upload de PDF ou imagem, múltiplos itens ou moedas**.

| O que o professor pediu | No protótipo | Na plataforma |
|---|---|---|
| ✅ Fluxo principal completo | Requisição → Extração → Comparação → Risco → Relatório | Nova análise, passos 1 a 5 |
| ✅ Pelo menos três estados extras | Vazio (CA09), Erro da IA com entrada manual (CA18), Provisório (CA20) | Painel vazio, aviso de arquivo inválido e "Digitar manualmente", faixa "Resultado provisório" |
| ✅ Duas alternativas lado a lado | `AltA` (rankings lado a lado) e `AltB` (recomendação em destaque) | A no passo Risco; B no "Resumo para o aprovador" |
| ✅ Nota na prancheta com uma decisão | Nota "DECISÃO — 10/12/2026" no canvas | Aba **Decisões**, registro D06 |

</details>

<details>
<summary><b>📁 Estrutura do repositório</b></summary>

```text
ProcureRisk/
├── cotacao/            # Python: regras, Cota (extrator_ia.py, ia.py), Gmail, agentes P1–P7, CLI
├── site/               # site, proposta, plataforma e servidor.py
│   └── assets/js/app/  # regras.js · extrator.js · agente.js (Cota) · nexus.js · app.js · inicio.js
├── tests/              # pytest (490), simulador de conversas e testes visuais
├── exemplos/           # PRD, corpus de 30 e-mails, estudo de caso, 80 ofertas, 15 propostas públicas
├── banco/migracoes/    # esquema do banco PostgreSQL, em migrações SQL numeradas
├── docs/               # PDF, mapa da plataforma, PRD, Tech Design, IA local, identidade, imagens
└── vercel.json         # publicação da demo (pasta site/)
```

</details>

---

<a id="direitos-autorais"></a>

## ⚖️ Direitos autorais

© 2026 Alessandra Vaz e Isadora Militão Neves. Todos os direitos reservados.

Repositório público só para consulta e avaliação acadêmica, **sem licença de código aberto**. Sem autorização das autoras, é proibido copiar, modificar, publicar ou usar o projeto, no todo ou em parte.

👁️ Repositório acompanhado pelas autoras, incluindo forks e acessos.

---

<div align="center">

<img src="site/assets/img/logo-simbolo.png" width="40" alt="">

**Alessandra Vaz** · [@vaz-123ale](https://github.com/vaz-123ale) &nbsp;|&nbsp; **Isadora** · [@isadora-cmn](https://github.com/isadora-cmn)

<sub>Projeto da disciplina Especificar e Construir com IA. O módulo Cotação Certa e o banco de dados reúnem a contribuição de Isadora.</sub>

</div>
