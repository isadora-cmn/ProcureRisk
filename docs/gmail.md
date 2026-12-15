# Receber propostas pelo Gmail

**Permissão usada:** só o escopo `gmail.readonly` do Google (somente leitura). A plataforma lê os e-mails e anexos, mas não envia, não apaga e não altera nada na caixa.

A plataforma lê o Gmail **só para leitura**, de dois jeitos, no passo **Propostas**:

1. **Varredura por período** (principal). Você escolhe as datas, e opcionalmente uma palavra-chave, e clica em **Varrer Gmail**. O sistema procura na caixa de entrada os e-mails que parecem orçamento: PDF anexo, ou as palavras orçamento, cotação, proposta, proforma. Ele lê os documentos e mostra uma lista com o que extraiu (fornecedor, preço, frete, prazo). Os que têm preço já vêm marcados; você confere e clica em **Importar selecionadas**. O que já foi importado aparece como "já importada".
2. **Recebimento automático.** As respostas com o código da requisição no assunto, por exemplo `Re: Cotação REQ-001`, entram sozinhas: a cada minuto a plataforma confere se chegou algo novo.

**E-mail sem o código da requisição.** Nem todo fornecedor mantém o código no assunto. Na varredura, cada e-mail recebe uma marca:

| Marca | Quando | O que acontece |
|---|---|---|
| `REQ-304` (verde) | O código está no assunto ou no texto | Entra normalmente |
| `REQ-304 pela conversa: confirmar` | O e-mail não tem o código, mas responde ao pedido de cotação que tinha o código: mesma conversa do Gmail, ou o cabeçalho `In-Reply-To`/`References` aponta para ele (mesmo que o fornecedor tenha trocado o assunto) | A proposta entra com o aviso **Confirme a requisição**. Ela só pode ser confirmada depois que você clicar em **Sim, é da REQ-304** (ou remover) |
| `Sem código válido` | Nenhum código no e-mail nem na conversa | A proposta **entra na comparação**, com o aviso de quando chegou e de qual empresa é. Você confere se é desta requisição |

Por isso vale mandar o pedido de cotação **com o código no assunto**: quando o fornecedor só clica em Responder, o código volta sozinho.

**Alertas.** Depois de importar, a plataforma avisa quando:
- a mesma empresa aparece duas vezes com os mesmos valores (**proposta repetida**), por exemplo um reenvio;
- a mesma empresa mandou propostas com valores diferentes (**propostas diferentes da mesma empresa**), por exemplo um orçamento revisado. O alerta mostra as diferenças.

"Mesma empresa" é decidido por CNPJ, pelo domínio do e-mail do remetente (ou pelo endereço inteiro, em Gmail, Hotmail e outros e-mails pessoais) ou pelo nome. CNPJs diferentes nunca são juntados. Os alertas não mudam o cálculo: você decide qual proposta vale e exclui as outras.

Em ambos os modos:

- anexo PDF (com texto) ou `.txt`: cada anexo vira uma proposta;
- sem anexo: vale o texto do e-mail, sem o pedido original citado na resposta.

Cada proposta continua precisando da revisão do comprador. O sistema não envia, não apaga e não marca e-mails.

> Use uma **conta Gmail de teste** e dados fictícios. Ler e-mails reais de fornecedores esbarra na política de dados do PRD (RNF04).

## 1. Criar o acesso no Google Cloud (uma vez)

Faça logado na conta Gmail de teste:

1. Abra o [Google Cloud console](https://console.cloud.google.com/) e crie um projeto, por exemplo `procurerisk-teste`.
2. Em **APIs e serviços › Biblioteca**, procure **Gmail API** e clique em **Ativar**.
3. Em **Google Auth Platform**:
   - **Branding:** nome do app (`ProcureRisk teste`) e o seu e-mail de suporte;
   - **Público (Audience):** tipo **Externo**, status **Teste**, e em **Usuários de teste** adicione a conta Gmail de teste;
   - **Clientes:** **Criar cliente**, tipo **App para computador**, nome `ProcureRisk local`. Baixe o JSON.
4. Renomeie o arquivo baixado para `credentials.json` e coloque em:
   - Windows: `C:\Users\<seu usuário>\.procurerisk\credentials.json`
   - macOS/Linux: `~/.procurerisk/credentials.json`

   Essa pasta fica **fora do repositório** de propósito. Nunca coloque o `credentials.json` dentro do projeto.

## 2. Instalar e fazer o login

```bash
python -m pip install -e ".[gmail,pdf]"
python -m cotacao.gmail login
```

O navegador abre. Escolha a conta de teste e autorize a leitura. Como o app não é verificado pelo Google, aparece o aviso "O Google não verificou este app": clique em **Avançado › Acessar ProcureRisk teste (não seguro)**. Isso é esperado num app em teste.

O login fica salvo em `~/.procurerisk/token.json`. **No modo de teste do Google, ele vale 7 dias**; depois rode `login` de novo. Para desconectar, apague o `token.json`.

## 3. Testar

1. Abra a plataforma pelo servidor: `cd site` e `python servidor.py`, depois `http://127.0.0.1:8000/app.html`.
2. Crie uma análise com o código `REQ-001` e vá ao passo **Propostas**.
3. Clique em **Ligar recebimento pelo Gmail**.
4. De outra conta, envie para a conta de teste um e-mail com `REQ-001` no assunto, por exemplo:
   - texto: `Fornecedor A — 100 sensores, R$ 99,00 cada, frete R$ 100,00, entrega em 8 dias.`
   - ou anexe `exemplos/pdf/emails/b-orcamento.pdf`.
5. Em até um minuto a proposta aparece, ou clique em **Verificar agora**.

Pelo terminal, sem a plataforma:

```bash
python -m cotacao.gmail varrer 2026-12-01 2026-12-13       # orçamentos no período
python -m cotacao.gmail varrer 2026-12-01 2026-12-13 --codigo REQ-001   # e diz se cada um tem o código
python -m cotacao.gmail listar REQ-001
python -m cotacao.gmail baixar REQ-001 respostas/
python -m cotacao exemplos/prd/requisicao.json respostas/
```

## Como funciona e limites

- **Varredura:** `in:inbox after:<início> before:<fim + 1 dia> ({orçamento orcamento cotação cotacao proposta proforma} OR filename:pdf)`, até 50 mensagens e período de até 1 ano. Com palavra-chave, ela substitui esse filtro.
- **Código pela conversa:** para cada e-mail sem o código, a plataforma lê só o **assunto** das outras mensagens da conversa (`threads.get`) e das mensagens citadas em `In-Reply-To`/`References` (`rfc822msgid:`). Não lê o texto delas.
- **Automático:** `in:inbox subject:"REQ-001" newer_than:30d`, até 20 mensagens. Mensagens já lidas não são baixadas de novo.
- **Verificação a cada minuto (polling):** notificação instantânea exigiria um endereço público na internet e o Google Cloud Pub/Sub, o que não faz sentido num servidor local.
- **Segurança:** a rota `/api/gmail/` do `servidor.py` só responde a pedidos vindos do próprio computador (`localhost` / `127.0.0.1`), para que outros sites abertos no navegador não consigam ler os e-mails.
- **Privacidade:** o log do servidor não registra assunto, remetente nem conteúdo. O texto das propostas fica no `localStorage` do navegador, como as outras propostas.
- **Produção:** para outras pessoas usarem, o app precisaria passar pela verificação do Google para o escopo restrito `gmail.readonly`. Isso está fora do escopo do laboratório.

## Referências

- [Gmail API · Python quickstart](https://developers.google.com/workspace/gmail/api/quickstart/python)
- [Configurar a tela de consentimento OAuth](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [Validade de 7 dias do token em apps em teste](https://developers.google.com/identity/protocols/oauth2)
- [Notificações push do Gmail](https://developers.google.com/workspace/gmail/api/guides/push)
