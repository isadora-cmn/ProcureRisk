# PRD — ProcureRisk | Cotação Certa

Versão 2.1 — 17/12/2026 | Especificar e construir com IA — Aulas 03 a 10

> **O que mudou na v2.1:** o escopo passou a refletir o produto construído (interface web, PDF e CSV, leitura do Gmail e banco entraram no escopo ou viraram extras declarados na seção 10.1); a seção 4.1 aponta para o protótipo e registra a D06; as perguntas em aberto já resolvidas foram fechadas. A spec do produto, no formato SDD, está em [`spec.md`](spec.md).

## 1. Dados do projeto
- Produto: ProcureRisk — inteligência de compras corporativas B2B.
- Módulo inicial: Cotação Certa — extração, comparação e recomendação de propostas.
- Equipe: Alessandra Vaz (@vaz-123ale) e Isadora Militão Neves (@isadora-cmn).
- Responsáveis: Alessandra (plataforma web, IA local e Gmail) e Isadora (módulo Cotação Certa, banco de dados e robô de coleta); as duas revisam as duas partes.
- Público-alvo: compradores, gestores de suprimentos e aprovadores de empresas, inicialmente de materiais industriais e eletrônicos.
- Estado: implementado e testado (pytest e testes de aceite CA01–CA21 no navegador).

## 2. Contexto e problema
Propostas B2B chegam em e-mails heterogêneos. A comparação manual exige transcrição e pode ignorar frete, prazo, alçada e consequências econômicas de atrasos. O menor preço unitário não é necessariamente o menor custo total, e o menor custo total pode não ser a melhor escolha quando há risco operacional. A ausência de regras explícitas prejudica a justificativa da seleção.

O ProcureRisk integra a proposta Cotação Certa da dupla como núcleo de cotação: extrair dados, validar, ordenar propostas e sinalizar alçada. Acrescenta uma camada de análise econômica de riscos, sem substituir a decisão humana. A inspiração é o fluxo B2B do Mercado Eletrônico, sem pressupor integração ou vínculo comercial com a empresa.

## 3. Objetivos e métricas
- Reduzir o tempo mediano de comparação em 30% frente à tarefa manual, em teste controlado.
- Atingir 90% de exatidão por campo obrigatório na extração antes de revisão humana, em conjunto anotado.
- Garantir que todos os resultados de teste apresentem custos, critérios, exclusões e alçada de forma reproduzível.
- Demonstrar situações em que a recomendação por custo esperado difere da seleção por custo direto.
- Cobrir todos os critérios de aceite com testes automatizados, simulando a IA nos testes de regras.

Metas propostas, ainda não medidas. Não se promete redução real de prejuízos sem validação com dados empresariais.

## 4. Público e jornada
| Papel | Necessidade | Representação no laboratório |
|---|---|---|
| Comprador | Comparar propostas e justificar escolha | Usuário da plataforma web (ou da CLI) |
| Aprovador | Verificar compras acima da alçada | Papel indicado pelas regras, sem aprovação real |
| Fornecedor | Ter sua oferta considerada corretamente | E-mail de entrada |
| Analista financeiro | Avaliar cenários de perda | Premissas de risco informadas na plataforma (ou na CLI) |

Jornada: informar requisição → ler e-mails → extrair dados → confirmar/corrigir → filtrar por prazo e requisitos → comparar custo direto → simular risco quando disponível → indicar recomendação e alçada → emitir relatório local.

### 4.1 Interação e design
- Protótipo: [`prototipo/claude-design/`](prototipo/claude-design/) (fluxo Requisição → Extração → Comparação → Risco → Relatório, com os estados vazio, erro da IA com entrada manual e resultado provisório).
- **D06 (10/12/2026):** a tela de risco mostra os dois rankings lado a lado (Alternativa A); a recomendação em destaque (Alternativa B) fica como resumo para o aprovador; a alçada usa sempre o custo direto.
- Estado de carregamento: cada proposta mostra "Na fila da Cota", "Cota lendo…" e "Lida pela Cota" com o tempo; se a leitura falhar ou passar do limite, aparece "Cota indisponível" e os campos ficam pela leitura por regras, para confirmação.

## 5. Premissas, limitações e escopo
- Laboratório: plataforma web e CLI Python, um item por requisição, moeda BRL; propostas em texto de e-mail, PDF ou CSV; mínimo de uma proposta.
- Quantidade inteira positiva; preço unitário positivo; frete não negativo; prazo inteiro não negativo em dias corridos, a partir da mesma data de referência.
- Propostas devem corresponder ao item e quantidade solicitados; requisitos técnicos obrigatórios, quando definidos, devem ser confirmados pelo comprador.
- Frete zero precisa estar explicitamente informado ou confirmado; ausência não significa zero.
- Probabilidades e perdas são fornecidas pelo usuário com origem e natureza (hipótese ou histórico). Nenhuma probabilidade é inventada pela IA.
- Prazo prometido acima do máximo é desclassificação, independentemente do risco. O risco mede a chance de descumprir o prazo prometido.
- Condições de pagamento podem ser registradas como informação adicional; não alteram o ranking nesta versão.
- Produto futuro: integração com ERP, histórico próprio de atrasos por fornecedor e vários itens por requisição.

## 6. Requisitos funcionais
| ID | Requisito |
|---|---|
| RF01 | Receber requisição JSON com item, quantidade, prazo máximo e requisitos opcionais, e pasta com textos de propostas identificadas por fornecedor. |
| RF02 | Extrair preço unitário, frete e prazo via IA, com trecho de origem; registrar condições de pagamento se presentes. |
| RF03 | Solicitar confirmação/correção humana de campos obrigatórios ausentes, incoerentes ou ambíguos; permitir confirmar manualmente todos os campos. |
| RF04 | Calcular custo direto por proposta com aritmética decimal. |
| RF05 | Eliminar propostas fora do prazo ou incompatíveis; marcar evidência insuficiente como pendência, sem tratar como válida. |
| RF06 | Ordenar válidas por custo direto, explicar escolha e desempate. |
| RF07 | Indicar alçada com base no custo direto da proposta recomendada, sem aprovar ou emitir pedido. |
| RF08 | Exibir erros claros para entradas inválidas, arquivos ausentes ou falhas de extração; oferecer preenchimento manual. |
| RF09 | Receber probabilidade e perda condicional por fornecedor, com fonte, e validar intervalos. |
| RF10 | Calcular custo esperado e ranking por risco quando todas as elegíveis tiverem premissas confirmadas. |
| RF11 | Permitir simular diferentes premissas e exibir diferenças frente à escolha por custo direto. |
| RF12 | Emitir relatório local com entradas confirmadas, ranking, exclusões, pendências, fontes, premissas, alçada e versão das regras. |

## 7. Requisitos não funcionais
| ID | Requisito |
|---|---|
| RNF01 | Reprodutibilidade: mesma entrada confirmada e mesma versão de regras geram mesmos rankings e valores. |
| RNF02 | Valores monetários em Decimal, arredondamento HALF_UP para centavos. |
| RNF03 | Segurança: chave de IA em variável de ambiente; texto de e-mail tratado como dado não confiável; sem execução de instruções externas. |
| RNF04 | Privacidade: usar dados fictícios, autorizados ou públicos (publicados por órgão público, com a fonte indicada e os dados pessoais mascarados); não registrar e-mails, preços, chaves ou dados pessoais nos logs operacionais. |
| RNF05 | Observabilidade: identificador da execução, etapa, duração, contagem de pendências e categoria de erro, sem conteúdo sensível. |
| RNF06 | Meta: cálculo determinístico em até 2 segundos para 20 propostas após confirmação, excluída a latência da IA. |
| RNF07 | Testabilidade: regras independentes do provedor de IA e testes com extrator simulado. |

## 8. Regras de negócio
- RN01: custo direto D = preço unitário × quantidade + frete, arredondado para centavos (HALF_UP).
- RN02: prazo maior que o máximo ou incompatibilidade confirmada elimina a proposta. Campos essenciais desconhecidos mantêm a proposta pendente. O relatório diferencia eliminadas e pendentes.
- RN03: ranking-base das válidas por menor D; desempate por menor prazo, depois nome do fornecedor em ordem alfabética normalizada e identificador estável.
- RN04: custo esperado E = D + p × L, com p entre 0 e 1 e L >= 0 (perda incremental condicionada ao atraso, sem duplicar D). Arredondar E para centavos.
- RN05: ranking econômico somente quando todas as propostas elegíveis tiverem p, L e origem confirmados; desempate por menor D, menor prazo, nome e identificador. Sem esses dados, apresentar ranking-base e informar que não é uma conclusão sobre risco. Cenários hipotéticos são rotulados como tais.
- RN06: recomendação principal é a primeira do ranking econômico quando disponível; caso contrário, primeira do ranking-base. Se houver proposta pendente, recomendação é provisória e exige resolver ou excluir explicitamente a pendência antes de encaminhar para aprovação.
- RN07: alçada pelo D da recomendada (não E): até R$ 5.000,00 comprador; de R$ 5.000,01 até R$ 20.000,00 gerente; acima de R$ 20.000,00 diretoria. Valores configuráveis propostos pela dupla. Indicação de papel não equivale a aprovação.
- RN08: sem proposta válida, informar ausência de recomendação e motivos. Não enviar pedidos.

## 9. Histórias de usuário e critérios de aceite
| ID / história | Dado | Quando | Então |
|---|---|---|---|
| CA01 / Como comprador, quero calcular o total real | Preço 10,00, quantidade 100 e frete 50,00 | Calculo | Total 1.050,00 (RF04) |
| CA02 / Como comprador, quero comparar custos | Duas válidas com totais distintos, sem risco informado | Comparo | Menor total lidera ranking-base, mesmo com preço unitário maior (RF06) |
| CA03 / Como comprador, quero respeitar prazo | Prazo prometido maior que o máximo | Valido | Proposta eliminada com motivo (RF05) |
| CA04 / Como comprador, quero desempate previsível | Duas válidas com D igual | Comparo | Menor prazo vence; se igual, nome e ID resolvem empate (RF06) |
| CA05 / Como comprador, quero conhecer alçada | D da recomendada = 5.000,00 | Consulto | Comprador (RF07) |
| CA06 / Como gerente, quero conhecer alçada | D = 5.000,01 | Consulto | Gerente (RF07) |
| CA07 / Como comprador, quero saber quando nenhuma atende | Todas fora do prazo | Comparo | Nenhuma recomendação; motivos listados (RF05/06) |
| CA08 / Como comprador, quero erros claros | Quantidade zero, negativa ou fracionária | Leio requisição | Erro sem traceback ao usuário (RF01/08) |
| CA09 / Como comprador, quero tratar arquivos inválidos | Arquivo inexistente ou vazio | Leio | Mensagem clara (RF08) |
| CA10 / Como comprador, quero evitar transcrição | E-mail com preço, frete e prazo explícitos | Extraio | Campos e origem apresentados para confirmação; IA simulada no teste (RF02) |
| CA11 / Como comprador, quero evitar invenções | Frete ausente ou prazo ilegível | Extraio | Solicita confirmação, sem valor inventado (RF03) |
| CA12 / Como analista, quero considerar risco | A: D=10.000, p=0,30; B: D=12.000, p=0,05; L=20.000 para ambas, elegíveis | Simulo | E de A=16.000 e B=13.000; B recomendada, diferença esperada 3.000 e alçada gerente (RF09–11) |
| CA13 / Como analista, quero testar sensibilidade | Cenário CA12 | Altero L para zero em ambas | A lidera com 10.000 (RF11) |
| CA14 / Como analista, quero premissas válidas | p fora de [0,1] ou L negativo | Simulo | Entrada rejeitada (RF09) |
| CA15 / Como comprador, quero reconhecer incerteza | Uma elegível sem p ou L | Comparo | Ranking-base disponível; ranking econômico indisponível (RF10) |
| CA16 / Como comprador, quero evitar incompatibilidade | Requisito 24 V, oferta 12 V | Valido | Eliminada; se tensão desconhecida, pendente (RF05) |
| CA17 / Como diretoria, quero alçada correta | D=20.000,00 ou 20.000,01 | Consulto | Gerente no primeiro; diretoria no segundo (RF07) |
| CA18 / Como comprador, quero continuar em falha | API de IA indisponível | Extraio | Erro claro e entrada manual sem perda das outras propostas (RF08) |
| CA19 / Como aprovador, quero evidências | Análise concluída | Gero relatório | Entradas, fontes, cálculos, ranking, alçada e versão registrados (RF12) |
| CA20 / Como comprador, quero evitar decisão incompleta | Uma proposta válida e outra pendente | Comparo | Resultado provisório até confirmação ou exclusão explícita (RF03/05/12) |
| CA21 / Como aprovador, quero alçada sobre desembolso | D=4.900, E=7.000 | Consulto | Comprador; risco exibido separadamente (RF07) |

## 10. Fora do escopo
Integração com ERP ou marketplace, envio de pedidos ou de e-mails, aprovação automática, pagamentos, crédito, imagens escaneadas sem texto, múltiplos itens/moedas, impostos, desconto por volume, cálculo de valor presente, treinamento de IA e previsão estatística sem histórico validado. São limites do laboratório, não renúncia à visão futura do produto.

### 10.1 Extras construídos fora da avaliação
Existem no repositório, seguem a constituição, mas **não mudam as regras RN01–RN08** e não são critério de aceite desta versão: login local com papéis; leitura do Gmail só com permissão de leitura; banco PostgreSQL (local ou Supabase) com análises da dupla; robô de coleta de preços públicos (Compras.gov.br) e dados da Receita; assistente Cota com RAG; Chronos (specs 002 a 004); ponto de equilíbrio (spec 001); demonstração online no Vercel.

## 11. Perguntas em aberto
Confirmação dos limites de alçada e desempate com uma empresa real; disponibilidade de históricos de atraso; definição de perda condicional em diferentes setores; validação de demanda comercial.

**Resolvidas na v2.1:** provedor e modelo de IA (IA local, Qwen 3.5 4B no Ollama; ver `ia-local.md`); nomes e responsáveis da dupla (seção 1); protótipo visual na Aula 04 (feito no Claude Design, seção 4.1).

## 12. Referências internas
PRD Cotação Certa da colega, pp. 1–5 (extração, regras, alçada e laboratório); PRD ProcureRisk v1 (análise de risco econômico); orientações de PRD e Tech Design da Aula 03. A versão integrada resolve o conflito entre menor custo direto e menor custo esperado mantendo ambos os rankings.