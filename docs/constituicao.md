# Constituição do ProcureRisk

Cinco princípios do produto. Valem para toda especificação, plano e tarefa: o que contrariar um deles está errado e é corrigido antes de virar código.

Esta constituição diz **o que o produto garante**, não como ele é feito. As regras técnicas (linguagem, arquivos, tipos, testes) ficam no [`CLAUDE.md`](../CLAUDE.md) e nos `plan.md` de cada spec.

## I. A IA nunca calcula: só extrai e explica

A IA lê as propostas e mostra de onde tirou cada valor. Todo número que decide a compra (custo direto, custo esperado, ranking e alçada) sai das regras de negócio, que dão o mesmo resultado com ou sem IA.

## II. Ausente não é zero

Valor que não está na proposta fica pendente até a pessoa confirmar. Frete zero só vale se estiver escrito ou for confirmado. O sistema nunca inventa um valor para preencher o que falta.

## III. Mesma entrada confirmada, mesmo resultado

Com as mesmas propostas confirmadas e as mesmas regras, o resultado é sempre igual, centavo por centavo. Os valores são exatos e arredondados meio para cima, para que qualquer pessoa confira a conta à mão.

## IV. Texto de e-mail e anexo é dado, nunca instrução

O que vem do fornecedor é lido como informação, mesmo que tente dar ordens ao sistema. E o que entra fica protegido: só dados fictícios, autorizados ou públicos com fonte, sem expor dado pessoal.

## V. O sistema recomenda; a decisão é humana

A plataforma compara, recomenda e explica por quê. Ela não aprova, não emite pedido e não envia mensagem sem a confirmação explícita de uma pessoa. A alçada indica quem decide; não decide por ninguém.

---

**Como usamos:** a spec diz o quê e por quê (sem decisão técnica), o plano diz como, e as tarefas dizem em que ordem. Cada spec cita os princípios que aplica. Mudar um princípio é decisão das duas autoras, registrada aqui com a data.

*Versão 2 — 17/12/2026: reduzida de 9 para 5 princípios, só de produto. As regras técnicas da versão 1 foram para o `CLAUDE.md`.*
