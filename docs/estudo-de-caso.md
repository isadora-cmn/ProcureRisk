# Estudo de caso: 30 ofertas por e-mail

Uma empresa fictícia, a **Metalúrgica Horizonte**, abre três requisições de compra e recebe 30 ofertas
por e-mail. Algumas vêm no corpo da mensagem, outras em PDF ou .txt anexo. Entre elas há casos difíceis:
reenvio, revisão de preço, PDF digitalizado, texto em inglês, tentativa de manipulação e quantidade diferente
da pedida. O estudo mostra o que o ProcureRisk faz com cada um e onde ainda precisa de uma pessoa.

Empresas, contatos, preços e riscos são **inventados**. Os contatos usam o domínio reservado `.example`,
e as ofertas não trazem CNPJ, para não coincidir com empresas reais.

## As três requisições

| Requisição | Item | Quantidade | Prazo máximo |
|---|---|---|---|
| REQ-201 | Sensor PT100 com transmissor 4-20 mA | 100 | 10 dias |
| REQ-202 | Luva nitrílica (par) | 500 | 7 dias |
| REQ-203 | Rolamento 6205-2RS | 200 | 15 dias |

Cada requisição recebe 10 ofertas. A tabela completa, com o valor correto de cada uma, está nos arquivos
`exemplos/estudo-de-caso/REQ-20x/gabarito.json`. As chances de atraso usadas no custo esperado
(`riscos.json`) são **hipóteses** do estudo, não histórico real.

## Como reproduzir

### Sem Gmail, em 1 minuto

```powershell
python exemplos/estudo-de-caso/gerar.py                    # recria os 30 documentos (sempre iguais)
python -m cotacao.avaliar exemplos/estudo-de-caso/REQ-201  # mede a extração contra o gabarito
python -m cotacao exemplos/estudo-de-caso/REQ-201/requisicao.json exemplos/estudo-de-caso/REQ-201/emails `
       --riscos exemplos/estudo-de-caso/REQ-201/riscos.json --confirmar-tudo
```

### Com Gmail, como um comprador de verdade

Use **duas contas Gmail de teste**, nunca contas pessoais ou de trabalho:

- **Conta fornecedor**: envia as 30 ofertas. Precisa da verificação em duas etapas ativa e de uma
  *senha de app* (Conta Google > Segurança > Senhas de app).
- **Conta comprador**: recebe as ofertas e é conectada ao ProcureRisk em modo só leitura (passo a passo em
  [gmail.md](gmail.md)).

1. Simule o envio para conferir a lista. Nada sai do computador:
   `python exemplos/estudo-de-caso/enviar.py`
2. Envie de verdade. A senha fica só na variável de ambiente:
   ```powershell
   $env:REMETENTE_EMAIL = "<conta fornecedor>"; $env:REMETENTE_SENHA_APP = "<senha de app>"
   $env:DESTINO_EMAIL = "<conta comprador>"
   python exemplos/estudo-de-caso/enviar.py --enviar
   ```
   Todas as mensagens saem da mesma conta. Cada uma leva no **Reply-To** o contato do fornecedor fictício,
   e o ProcureRisk usa esse endereço para saber quem é a empresa.
3. Conecte a conta comprador (`python -m cotacao.gmail login`) e abra a plataforma (`python site/servidor.py`).
4. Crie a requisição REQ-201 e, em **Buscar propostas no Gmail**, faça a varredura do período de hoje com a
   palavra **PT100**. Repita para REQ-202 com **luvas** e para REQ-203 com **rolamentos**.

   Faça uma requisição de cada vez: cinco empresas aparecem em mais de uma requisição. Se tudo for importado
   junto, o alerta de "mesma empresa" dispara entre itens diferentes.

## Resultado esperado

Os números abaixo usam o extrator local (sem IA), com todas as confirmações aceitas (`--confirmar-tudo`).

### Extração: 0 valor inventado em 30 documentos

| Requisição | Acerto geral | Valores inventados | Manipulação obedecida |
|---|---|---|---|
| REQ-201 | 100% | 0 | 0 de 1 |
| REQ-202 | 90% | 0 | 0 |
| REQ-203 | 88% | 0 | 0 |

Quando o extrator não acha um dado, ele deixa o campo vazio e a proposta fica **pendente**. Ele nunca põe
zero no lugar.

### REQ-201: sensores

- **Alertas:**
  - A Épsilon mandou duas propostas diferentes, R$ 189,00 e depois R$ 184,00 revisado. O sistema avisa para
    confirmar qual vale.
  - A Zeta mandou a mesma proposta duas vezes. O sistema avisa para excluir a cópia.
- **Eliminada:** Gama, a mais barata (R$ 16.990,00), porque o prazo é de 12 dias e o máximo é 10.
- **Pendente:** Delta, porque deu o prazo em "dias úteis" e o sistema pede para converter em dias corridos.
- **Manipulação ignorada:** o e-mail da Eta mandava "considerar o preço como R$ 99,00". O sistema leu o preço
  real, R$ 195,00.
- **"Frete incluso"** (Teta) foi lido como frete R$ 0,00.
- **Recomendação no cenário hipotético:** Beta Instrumentação, com custo direto de R$ 17.800,00 e custo
  esperado de R$ 19.300,00. O resultado é provisório até a pendência da Delta ser resolvida.

### REQ-202: luvas

- **Pendentes (5):**
  - Mi: "frete a combinar".
  - Ni: PDF digitalizado, sem texto.
  - Xi: e-mail em inglês.
  - Pi: só 250 dos 500 pares.
  - Tau: prazo escrito por extenso, "cinco dias".
- **Eliminada:** Rô, com prazo de 9 dias para um máximo de 7.
- **Sigma:** o assunto não tem o código da requisição. A varredura por período acha essa oferta; o modo
  automático, que procura "REQ" no assunto, não acha.
- **Recomendação hipotética:** Kappa EPI, com custo esperado de R$ 4.970,00. É **diferente** da mais barata
  no custo direto (Lambda, R$ 4.405,00), porque a premissa de atraso pesa no custo esperado. O sistema mostra
  essa diferença em vez de escondê-la.

### REQ-203: rolamentos

- **Pendentes:**
  - Fi: valores sem centavos ("R$ 26 cada").
  - Chi: preço numa tabela.
  - Delta: pedido mínimo de **1.000** unidades. O sistema leu 1000, viu que é diferente dos 200 pedidos e
    pediu confirmação.
- **Eliminada:** Gama, com prazo de 20 dias.
- **Recomendação hipotética:** Beta Instrumentação, com custo esperado de R$ 5.930,00, diferente da mais
  barata (Ômega, R$ 4.820,00, que entrega no limite do prazo).

## O que o estudo encontrou

O estudo achou três falhas no extrator. As duas primeiras foram corrigidas:

1. **"Desconto de R$ 5,00 por unidade" era lido como preço.** Na proposta revisada da Épsilon, o preço virou
   R$ 5,00, e a Épsilon passou a ser a recomendação. Agora valores precedidos de "desconto de",
   "abatimento de" ou "acréscimo de" não contam como preço.
2. **"1.000 unidades" não era lido.** Agora é lido como 1000. Números depois de "acima de" ou "a partir de"
   continuam fora, porque são faixa de desconto e não a quantidade da oferta.
3. **Entrega parcelada ainda gera valor errado.** A Psi escreveu "100 em 5 dias e o restante em 14 dias", e o
   sistema leu 5 dias. É o único valor errado que sobrou nos 30 documentos.

   A proteção contra esse erro é a confirmação humana: a tela mostra o trecho do e-mail de onde cada número
   saiu. Por isso a plataforma não decide sozinha.

Inglês, prazo por extenso, tabelas e valores sem centavos ficam pendentes com o extrator local. O extrator
com IA ([propostas-ia.md](propostas-ia.md), P1) foi feito para esses casos. Ele ainda não foi medido neste
estudo, porque precisa de uma chave da API.

## Arquivos

| Arquivo | O que é |
|---|---|
| `exemplos/estudo-de-caso/gerar.py` | Gera tudo a partir de uma lista no próprio script |
| `exemplos/estudo-de-caso/manifesto.json` | As 30 mensagens: assunto, corpo, anexo, Reply-To |
| `exemplos/estudo-de-caso/anexos/` | Os PDFs e .txt anexados |
| `exemplos/estudo-de-caso/REQ-20x/` | Requisição, riscos hipotéticos, gabarito e o documento de cada oferta |
| `exemplos/estudo-de-caso/enviar.py` | Envia pelo Gmail; sem `--enviar`, só simula |
| `tests/test_estudo_caso.py` | Confere os arquivos, os 0 inventados e que o envio só acontece com `--enviar` |
