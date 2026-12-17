# Tech Design — ProcureRisk | Cotação Certa

Versão 2.0 — 09/12/2026 | Referência: `prd.md` | Proposta não implementada

## 1. Contexto e objetivos
Entregar um núcleo executável por CLI que interprete e-mails de fornecedores e aplique regras auditáveis de cotação, prazo, risco econômico e alçada. Preservar o escopo simples do Cotação Certa e preparar a evolução do ProcureRisk sem construir infraestrutura web prematuramente.

## 2. Arquitetura
Monólito modular local, Python 3.11+ proposto, com adaptador de IA substituível. O motor de regras não depende de rede ou de modelo generativo.

```mermaid
flowchart TD
 A[Requisição JSON + e-mails TXT] --> B[CLI e leitura]
 B --> C[Adaptador IA: extração]
 C --> D[Validação e confirmação humana]
 B --> D
 D --> E[Cotação Certa: custo direto e elegibilidade]
 E --> F[Ranking-base]
 E --> G[ProcureRisk: cenários e custo esperado]
 F --> H[Seleção por regras]
 G --> H
 H --> I[Alçada sobre custo direto]
 I --> J[Relatório local]
```

| Componente | Responsabilidade | Requisitos |
|---|---|---|
| CLI/ingestão | Ler arquivos, mostrar erros, coordenar revisão | RF01/03/08 |
| Extrator | Interpretar texto em JSON estruturado com trechos de origem | RF02 |
| Validador | Tipos, campos, requisitos técnicos e prazo | RF03/05/09 |
| Cotação Certa | Custo direto, filtro e ranking-base | RF04–06 |
| Motor ProcureRisk | Cenários, custo esperado e sensibilidade | RF09–11 |
| Alçada | Identificar papel aprovador pelo custo direto | RF07 |
| Relatório | Resultado explicável e exportação local | RF12 |

## 3. Tecnologias e estrutura proposta
- Python, argparse (CLI), pathlib/json (arquivos), Decimal (dinheiro), Pydantic (schemas), pytest e mocks (testes), logging (eventos).
- API de modelo de linguagem por adaptador; provedor ainda a definir. Testes usam FakeExtractor e não enviam dados pela rede.
- Sem banco de dados ou servidor na etapa de laboratório. Interface futura React/TypeScript, FastAPI e PostgreSQL somente após validação.

```text
cotacao/
  __main__.py
  cli.py
  schemas.py
  extractors.py
  validation.py
  pricing.py
  risk.py
  approval.py
  reporting.py
  observability.py
tests/
  test_pricing.py
  test_validation.py
  test_risk.py
  test_approval.py
  test_extraction.py
  test_cli.py
docs/
  prd.md
  design.md
  prototipo/exemplos.md
```

## 4. Contratos de dados
| Entidade | Campos |
|---|---|
| Requisição | id, item, quantidade (int > 0), prazo_maximo_dias (int >= 0), requisitos opcionais |
| Proposta | id, fornecedor, preco_unitario, frete, prazo_dias, item/quantidade confirmados, pagamento opcional, evidencias por campo, status |
| Evidência | campo, trecho literal, origem do arquivo, valor confirmado, origem da confirmação (IA revisada/manual) |
| Risco | proposta_id, probabilidade_atraso decimal [0,1], perda_condicional decimal >= 0, fonte, natureza hipotetica/historica |
| Resultado | id_execucao, versao_regras, entradas confirmadas, elegiveis, excluidas, pendentes, ranking_base, ranking_economico opcional, recomendacao, provisoria, alcada, premissas |

Valores monetários serializados como strings decimais; campos desconhecidos são null, nunca zero. Arquivos de saída locais não são logs. IDs únicos por execução; propostas não são fundidas pelo nome.

Comando planejado (ainda não implementado):

```bash
python -m cotacao requisicao.json emails/ --riscos riscos.json --saida resultado.json
```

Sem `--riscos`, a aplicação opera como Cotação Certa. Com riscos incompletos, continua comparando custo direto e sinaliza limitação. Revisão interativa no terminal; falha de IA permite digitação manual. Cancelamento não produz recomendação final.

## 5. Algoritmo e decisões
1. Validar requisição e ler arquivos de texto com limite proposto de 100 KB por e-mail e até 20 propostas por execução.
2. Extrair campos com adaptador de IA; validar JSON e conferir trechos de evidência no texto original. Solicitar revisão de todos os campos essenciais. Dados inválidos ficam pendentes.
3. Excluir prazo prometido acima do máximo ou incompatibilidade confirmada. Pendências não entram em ranking e tornam o resultado provisório.
4. Calcular D = round_half_up(Q × P + F, 2). Ordenar por D, prazo, nome normalizado, ID.
5. Se todas as elegíveis têm parâmetros válidos e confirmados, calcular E = round_half_up(D + p × L, 2). Ordenar por E, D, prazo, nome normalizado, ID. Caso contrário, ranking econômico = indisponível.
6. Selecionar primeira do ranking econômico quando disponível; senão, ranking-base. Sem elegíveis, não selecionar. Não confundir cenário hipotético com previsão.
7. Aplicar alçada sobre D da recomendada, independentemente de E. Se pendências, sinalizar alçada indicativa sem encaminhamento.
8. Gerar justificativas determinísticas (templates) e relatório JSON/texto com versão das regras e fontes. Nenhuma compra é executada.

Exemplo fictício: A D=10.000, p=0,30, L=20.000 → E=16.000; B D=12.000, p=0,05, L=20.000 → E=13.000. Ambas dentro do prazo. A lidera por D, B por E; gerente é a alçada de B. Diferença de E=3.000, não economia garantida.

## 6. Uso de IA e fronteiras de confiança
O extrator recebe texto mínimo necessário, marcado como conteúdo não confiável, e devolve esquema estrito de campos com trechos literais e null para ausências. Não concede acesso a ferramentas nem executa instruções encontradas em e-mails. Resposta inválida ou sem evidência exige revisão; nenhuma probabilidade é inferida da linguagem comercial. O motor determinístico calcula valores, ranking e alçada; o usuário confirma informações e decide. Timeout proposto de 30 s, uma nova tentativa opcional e fallback manual. Provedor/modelo e condições de tratamento de dados ainda pendentes.

## 7. Alternativas consideradas e trade-offs
| Decisão | Alternativa | Ganhos da escolha | Perdas / mitigação |
|---|---|---|---|
| CLI primeiro | Web completa | Menor esforço, testes focados, atende laboratório | Menor usabilidade; protótipo visual separado se exigido |
| Regras determinísticas | LLM decide vencedora e alçada | Reprodutibilidade e auditoria | Menor flexibilidade; parâmetros explícitos |
| IA extrai texto | Regex apenas | Flexibilidade em e-mails heterogêneos | Custo, latência, erros; validação e fallback manual |
| JSON local | PostgreSQL | Simplicidade e ausência de servidor | Sem colaboração e histórico central; exportação local controlada |
| Risco informado | ML preditivo | Não exige histórico inexistente | Cenários não calibrados; rotular premissas e validar futuramente |
| Custo esperado monetário | Score ponderado arbitrário | Resultado interpretável em reais | Depende de p e L; análise de sensibilidade e ranking-base |
| Dois rankings | Apenas custo direto ou apenas risco | Mantém contribuição original e evidencia mudança de decisão | Mais informação a interpretar; mostrar recomendação e motivo em destaque |

## 8. Segurança, privacidade e observabilidade (transversais)
- Entrada: restringir leitura a arquivos TXT regulares dentro da pasta escolhida, sem seguir links simbólicos; limitar tamanho/quantidade e validar UTF-8/JSON. Nenhum anexo executável.
- Extração: dados fictícios por padrão; dados reais somente com autorização e avaliação do provedor; minimizar/redigir informações pessoais antes de envio; segredos em variáveis de ambiente, nunca no repositório.
- Regras: validação estrita e revisão humana, sem ações externas; saída com justificativas e rastreabilidade.
- Armazenamento: relatório somente local, permissões restritas quando suportadas, não versionar arquivos comerciais reais; retenção/exclusão definida antes de uso real. Sem promessa de conformidade jurídica automática.
- Observabilidade: logs estruturados com ID de execução, etapa, duração, sucesso/erro e contagem de propostas/pendências; não registrar textos, valores comerciais, credenciais ou resposta integral da IA. Medir latência de extração separadamente do motor. Falhas devem ter mensagem útil e código de saída não zero para entradas fatais.
- Evolução web: autenticação, autorização por organização, TLS, armazenamento privado e política de retenção serão requisitos antes de implantação multiempresa, não capacidades atuais.

## 9. Estratégia de testes e rastreabilidade
| Grupo | Critérios do PRD |
|---|---|
| pricing/ranking | CA01, CA02, CA04, CA07 |
| validation/cli | CA03, CA08, CA09, CA16, CA20 |
| approval | CA05, CA06, CA17, CA21 |
| extraction/fallback | CA10, CA11, CA18 |
| risk | CA12, CA13, CA14, CA15 |
| reporting | CA19 |

Adicionar testes de arredondamento meio para cima, frete zero explícito, entradas NaN/infinito rejeitadas, empate completo, injeção em e-mail, ausência de segredo/log sensível e relatório sem ranking econômico quando incompleto. Testes com FakeExtractor validam integração e regras, mas não demonstram acurácia real da IA. Avaliar extração em corpus anotado separado e medir acerto por campo; avaliar tempo manual vs assistido em tarefas equivalentes, alternando ordem. Metas do PRD ainda não verificadas.

## 10. Plano de tarefas (testes primeiro)
1. Definir schemas e fixtures fictícias; escrever testes CA01–CA09 e CA17.
2. Implementar ingestão, validação, custo, ranking e alçada até testes passarem.
3. Criar contrato do extrator e testes CA10/11/18; implementar adaptador e fallback.
4. Escrever testes de risco CA12–15/21 e implementar simulação.
5. Implementar validação técnica, pendências e relatório (CA16/19/20).
6. Verificar privacidade, observabilidade, desempenho e documentação de exemplos.
7. Validar com a dupla os limites, provedor e requisitos de apresentação; preparar protótipo visual futuro se solicitado.

## 11. Decisões pendentes
Provedor e modelo de IA, política de dados reais, limites de alçada, fonte de históricos, divisão de responsabilidades e formato final de demonstração. Este documento é a versão de 09/12 (Aula 03). Desde então o projeto foi implementado e testado: a arquitetura atual está em [`plano.md`](plano.md) e a contagem de testes, no README.