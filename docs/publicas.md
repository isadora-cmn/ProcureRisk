# 15 propostas reais e públicas

Propostas **reais** de 15 empresas, tiradas de documentos que órgãos públicos já publicaram na internet.
Servem para testar a plataforma com documentos do mundo real, que são muito mais bagunçados que os
fictícios.

**Regras seguidas (RNF04 do PRD):**
- Só documentos que um órgão público publicou. A fonte e as páginas de cada um estão em
  `exemplos/publicas/fontes.json`.
- **Dados pessoais mascarados** com tarja preta e removidos do texto do PDF: nomes de vendedores,
  contatos e signatários, CPF, celulares e e-mails pessoais.
- Nomes de empresas, CNPJs e contatos comerciais (como vendas@empresa) foram mantidos, porque são dados
  de empresas, não de pessoas.
- As páginas que eram só prints de lojas online ou cartas sem preço ficaram de fora.

## As propostas

| Id | Empresa | Item cotado | Fonte |
|---|---|---|---|
| r01 | WEG | Transformador a seco 500 kVA | UFES |
| r02 | Gradilcolor | Poste e gradil | UFES |
| r03 | Telas Vitória | Estrutura de gradil | UFES |
| r04 | Usinox | Guarda-corpo em aço inox | UFES |
| r05 | Serra Mar Madeiras | Assoalho de madeira | UFES |
| r06 | Villa Madeiras | Assoalho de ipê | UFES |
| r07 | Oliverbrise | Brise de alumínio | UFES |
| r08 | Sulmetais | Revestimento metálico de fachada | UFES |
| r09 | White Martins | Gases especiais | UFES |
| r10 | A&G Engenharia | Usina solar fotovoltaica | UFES |
| r11 | Bissolar | Gerador solar fotovoltaico | UFES |
| r12 | Comtrafo | Transformador a seco 350 kVA | UFES |
| r13 | Romagnole | Transformador a seco 500 kVA | UFES |
| r14 | Didatech | Chassi CompactDAQ | UFSCar |
| r15 | Proline Material Hospitalar | Luva cirúrgica (par) | Governo de Rondônia |

r01, r12 e r13 cotam o mesmo tipo de produto (transformador a seco) e podem virar uma requisição de
verdade para comparar preços.

**Fontes:**
- [UFES – Anexo V-D-01, cotações de mercado](https://comprasecontratacoes.ufes.br/sites/comprasecontratacoes.ufes.br/files/field/anexo/anexo_v-d-01_-_cotacoes_de_mercado.pdf)
- [UFSCar – processo SEI 23112.018480/2021-36](https://www.soc.ufscar.br/coad/2021/arquivos/coad-pauta-da-60a-reuniao-ordinaria-12-11-2021/23112-018480_2021_36demec.pdf)
- [Governo de Rondônia – proposta no Pregão Eletrônico 409/2022](https://rondonia.ro.gov.br/wp-content/uploads/2022/10/proposta_merged__2_.pdf)

## Resultado com o extrator local (sem IA)

O gabarito (`exemplos/publicas/gabarito.json`) traz os valores do **primeiro item com preço** de cada
proposta.

| Campo | Fictícias (REQ-301 a 304) | Reais |
|---|---|---|
| Acerto geral | 91% a 99% | **40%** |
| Preço | quase sempre certo | 1 de 15 certo, 12 sem valor, **2 errados** |
| Valores inventados | 0 | 1 (quantidade) |

**O que isso mostra:**
1. **Propostas reais são difíceis.** São documentos com vários itens, tabelas em que o texto sai picado,
   preços por m³ e por carga, preço de tabela e preço líquido, prazo em faixa ("60 a 70 dias").
2. **Na maioria dos casos o sistema não chuta.** Ele deixa a proposta **pendente**, que é o comportamento
   seguro (D04: valor ausente nunca vira zero).
3. **Erros que precisam de atenção:**
   - White Martins: o preço lido foi o do cilindro (R$ 2.832,98), não o do gás (R$ 93,50 por m³).
   - A&G Engenharia: o preço lido foi o "preço por kWp" (R$ 4.218,64), não o preço do kit.
   - Várias quantidades lidas erradas, e uma inventada ("20", da White Martins).

   Em todos esses casos a evidência aparece na tela, e o comprador confirma ou corrige antes da decisão.
4. **Próximos passos:** ler tabelas de itens (uma linha por item) e usar o extrator com IA nesses
   documentos, comparando com o mesmo gabarito.

## Como usar

```powershell
python -m cotacao.avaliar exemplos/publicas      # extração × gabarito
python exemplos/estudo-de-caso/enviar.py --pasta exemplos/publicas                          # só simula
python exemplos/estudo-de-caso/enviar.py --pasta exemplos/publicas --enviar --via-google    # envia
```

Na plataforma, faça a varredura do Gmail com a palavra-chave `REQ-PUB`.
