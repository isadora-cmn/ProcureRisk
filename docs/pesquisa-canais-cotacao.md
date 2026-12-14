# Como as propostas de fornecedores chegam ao comprador

Pesquisa de 13/12/2026 | Motivo: o PRD assume que a proposta chega como texto no corpo do e-mail. Esta nota verifica essa premissa.

## Conclusão

**Não existe estatística pública confiável** sobre a fatia de cada canal de cotação no Brasil: corpo do e-mail, PDF anexo, planilha, WhatsApp ou portal. A premissa do PRD não é confirmada nem refutada por números.

O que as fontes sustentam:

- **O e-mail continua sendo o canal principal, mas em geral como veículo de um documento anexo** (PDF ou planilha), não como texto no corpo.
- **Grandes empresas** usam também portais de compras (SAP Ariba, Coupa, Mercado Eletrônico), que já entregam os dados organizados.
- **Pequenas empresas** usam muito o WhatsApp, mas as pesquisas medem vendas e comunicação, não o recebimento de cotações.
- **Setor público:** a cotação direta por e-mail é admitida, mas é residual. Na dispensa eletrônica, a proposta é enviada dentro do sistema oficial.

## Evidências

1. **IN SEGES/ME nº 65/2021, art. 5º, IV** (pesquisa de preços no setor público). Admite "pesquisa direta com, no mínimo, 3 (três) fornecedores, mediante solicitação formal de cotação, por meio de ofício ou e-mail".
   - O §2º, II, exige na proposta: descrição do objeto, valor unitário e total, CPF ou CNPJ, endereços e telefone, data de emissão e responsável.
   - O §1º manda priorizar os sistemas oficiais e as contratações similares.
   - A norma não fixa o formato, mas esses campos tendem a gerar um documento formal, normalmente em PDF.
2. **IN SEGES/ME nº 67/2021** (dispensa eletrônica): a proposta e os lances são feitos no Sistema de Dispensa Eletrônica (Compras.gov.br). Fonte conferida: comentário da Zênite, não o texto oficial.
3. **Pesquisa Globality, Q4/2022** (354 profissionais de compras e 100 fornecedores): 8 em cada 10 RFPs ainda correm por "e-mails e planilhas". Há viés, porque a empresa vende software.
4. **Ardent Partners, 2015:** 48% das equipes de sourcing usavam ferramenta de e-sourcing. O dado é antigo, mas mostra que muitas cotações não passam por portal.
5. **Documentação do ERPNext:** "o fornecedor pode devolver um PDF ou um e-mail em vez de usar o portal", e os valores são redigitados. É descrição de produto, não estatística.
6. **Faturas (analogia, não cotações):** cerca de metade ainda chega por meio "manual", o que inclui PDF e anexo de e-mail (Ardent, 2024, via Bottomline).
7. **WhatsApp:**
   - 82% das MEI, micro e pequenas empresas o têm como principal canal de comunicação e vendas (Sebrae Pulso 2026, mais de 8,2 mil empreendedores).
   - 79% das empresas com internet têm conta no WhatsApp ou Telegram (TIC Empresas 2025, Cetic.br).
   - Nenhuma pesquisa mede o WhatsApp como canal de recebimento de cotações.
8. **PDF digitalizado × PDF com texto:** não há dado confiável. Os números que circulam (70–80% digitalizados) vêm de fornecedores, sem fonte primária, e **não devem ser usados**.

## Fontes

| Fonte | O que diz | Confiabilidade | Página conferida? |
|---|---|---|---|
| [IN SEGES/ME 65/2021](https://www.gov.br/transferegov/pt-br/legislacao/instrucoes-normativas/instrucao-normativa-seges-me-no-65-de-7-de-julho-de-2021-1) | Cotação direta "por meio de ofício ou e-mail"; campos mínimos | Alta (norma) | Sim |
| [Zênite sobre a IN 67/2021](https://zenite.blog.br/quais-as-novidades-do-procedimento-de-dispensa-eletronica-definido-pela-in-seges-me-no-67-2021/) | Dispensa eletrônica com proposta no sistema | Média-alta | Sim |
| [SCMR sobre a pesquisa Globality](https://www.scmr.com/article/manual_procurement_process_costs_businesses_billions_in_revenue/Procurement) | 8 em 10 RFPs por e-mail e planilha | Média, com viés de fornecedor | Sim |
| [Ardent Partners via CPO Rising (2015)](https://cporising.com/2015/12/07/research-preview-the-state-of-strategic-sourcing-2015-esourcing/) | 48% usam e-sourcing | Média; dado antigo | Sim |
| [ERPNext: Request for Quotation](https://docs.frappe.io/erpnext/user/manual/en/request-for-quotation) | Fornecedor devolve PDF ou e-mail | Alta como descrição de produto | Sim |
| [Bottomline sobre Ardent 2024](https://www.bottomline.com/resources/blog/ardent-2024-epayables-study-automation-ai-earning-ap-a-seat-at-the-strategy-table) | 51,2% das faturas digitais | Média; trata de faturas | Sim |
| [Agência Sebrae, Pulso 2026](https://agenciasebrae.com.br/dados/whatsapp-se-consolida-nas-vendas-on-line-enquanto-facebook-e-lojas-proprias-perdem-folego/) | 82% das MPE têm o WhatsApp como principal canal | Alta; mede vendas | Sim |
| [TIC Empresas 2025, via Jornal de Barueri](https://jornaldebarueri.com.br/tecnologia/aplicativos-de-mensagens-ja-estao-em-79-das-empresas) | 79% das empresas usam WhatsApp ou Telegram | Alta, via fonte secundária | Sim |

## O que isso muda no ProcureRisk

- **Premissa corrigida:** o e-mail é o principal veículo, mas a proposta costuma vir em **anexo**. O corpo do e-mail continua sendo um caso válido, sobretudo em pequenas empresas.
- **Formatos, por prioridade (inferência, sem dado de participação):**
  1. PDF com texto. ✅ Implementado.
  2. Corpo do e-mail. ✅ Já existia.
  3. Planilha (.xlsx/.csv).
  4. PDF digitalizado ou foto, que exige OCR ou leitura de imagem pela IA.
  5. .docx.
  6. Texto exportado do WhatsApp.
- **Portais** já entregam dados estruturados; ficam fora do escopo ou viram uma entrada estruturada separada.
- **No trabalho:** declarar que não há estatística pública sobre os canais. Se quiserem evidência própria, façam uma pequena enquete com compradores.
