# ProcureRisk | Cotação Certa

Projeto da disciplina **Especificar e Construir com IA**.

## Equipe
- Alessandra Vaz — [@vaz-123ale](https://github.com/vaz-123ale)
- Isadora — [@isadora-cmn](https://github.com/isadora-cmn)

## Proposta
O ProcureRisk apoia decisões de compras corporativas B2B:

- extrai os dados das propostas dos fornecedores;
- compara custo direto e prazo;
- simula o risco econômico de atraso;
- indica a alçada de aprovação por regras determinísticas.

O módulo Cotação Certa reúne a contribuição de Isadora ao projeto.

## Como abrir

```bash
cd site
python servidor.py      # abra http://127.0.0.1:8000
```

Sem Python, dê dois cliques em `site/index.html`. Tudo funciona, exceto a consulta de preços públicos, que precisa do servidor.

| Página | Conteúdo |
|---|---|
| `site/index.html` | Site institucional com o cubo 3D. "Entrar na plataforma" leva à plataforma. |
| `site/app.html` | Plataforma funcional (detalhes abaixo) |
| `site/testes.html` | Testes de aceite CA01–CA21 (22 de 22 passam) |
| `site/empresa.html` | Conheça nossa empresa |

## Atividade da Aula 04: protótipo clicável

Protótipo no Claude Design: https://claude.ai/artifact/RjuBVnvudp957LrZYSJH4s (acesso restrito às pessoas com quem foi compartilhado). O código-fonte exportado está em [docs/prototipo/claude-design](docs/prototipo/claude-design/README.md).

**Prompt usado, a partir do modelo do professor:**

> Com base no PRD do meu projeto, crie um protótipo clicável para **DESKTOP** com o fluxo completo: 1. **o comprador cadastra a requisição e envia os e-mails dos fornecedores** 2. **revisa os dados extraídos, compara as propostas e simula o risco de atraso** 3. **relatório com a recomendação e a alçada de aprovação**. Inclua os estados: **pasta sem propostas (vazio)**, **IA indisponível com entrada manual (erro)**, **resultado provisório com proposta pendente (CA20)**. Crie duas alternativas para **"como mostrar custo direto vs. custo esperado?"**, cada uma em uma prancheta separada. Não desenhe **login, envio de pedido, aprovação automática, integração com ERP, pagamentos, upload de PDF ou imagem, múltiplos itens ou moedas**.

| O que o professor pediu | Onde está no protótipo | Onde está na plataforma |
|---|---|---|
| Fluxo principal completo | Requisição → Extração → Comparação → Risco → Relatório | Nova análise, passos 1 a 5 |
| Pelo menos três estados extras | Vazio (CA09), Erro da IA com entrada manual (CA18), Provisório (CA20) | Painel sem análises, aviso de arquivo inválido e "Digitar manualmente", faixa "Resultado provisório" |
| Duas alternativas lado a lado | `AltA` (rankings lado a lado) e `AltB` (recomendação em destaque) | A no passo Risco; B no "Resumo para o aprovador" do Relatório |
| Nota na prancheta com uma decisão | Nota "DECISÃO — 10/12/2026" no canvas | Aba **Decisões**, registro D06 |

## Plataforma

A plataforma implementa o fluxo do PRD com as regras RN01–RN08. Os valores são calculados em centavos exatos, com arredondamento HALF_UP, e cada execução registra a versão das regras (v2.0).

- **Painel:** análises salvas, indicadores e dois exemplos prontos: o do PRD e um com pendências e texto suspeito.
- **Nova análise:** os cinco passos acima. Cada valor extraído mostra o trecho de origem e só entra na conta depois de confirmado.
- **Fornecedores:** consulta de CNPJ em dados públicos reais (BrasilAPI / Receita Federal). Tem exemplos de empresas abertas: Petrobras, Vale e WEG.
- **Preços de referência:** preços realmente pagos por órgãos públicos para um código CATMAT (API de Dados Abertos do Compras.gov.br). Mostra mediana, mínimo, máximo, distribuição e a comparação com o preço proposto. Também traz links para o Painel de Preços, o PNCP e o Portal da Transparência.
- **Decisões:** registro das decisões do projeto (D01–D08) e das decisões de compra tomadas na plataforma, com contexto, alternativas e consequências. Pode ser exportado em Markdown.
- **Ajuda:** guia de uso, cobertura dos critérios de aceite e privacidade.

Os dados públicos servem só como referência e nunca mudam o ranking. Os dados das análises ficam apenas no navegador. Mais detalhes em [site/README.md](site/README.md).

## Documentação
- [PRD](docs/prd.md)
- [Tech Design](docs/design.md)
- [Exemplos de uso](docs/prototipo/exemplos.md)
- [Protótipo clicável (Claude Design)](docs/prototipo/claude-design/README.md)
- [Site e plataforma](site/README.md)

## Estado
Já estão prontos:

- especificação v2.0;
- protótipo clicável desktop;
- site institucional;
- plataforma web funcional, com testes de aceite no navegador.

A CLI em Python prevista no Tech Design ainda não foi feita. A plataforma web veio antes dela (decisão D07, que ainda depende da confirmação da dupla). Os exemplos usam dados fictícios; apenas as consultas de CNPJ e de preços públicos trazem dados reais.

Repositório privado para desenvolvimento acadêmico da dupla e avaliação pelo professor. Não divulgar sem autorização das autoras.
