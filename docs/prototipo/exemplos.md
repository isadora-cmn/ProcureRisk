# Exemplos de uso — ProcureRisk / Cotação Certa

Exemplos fictícios, escritos em 09/12 para planejar a CLI. Hoje a CLI existe e reproduz estes resultados: `python -m cotacao exemplos/prd/requisicao.json exemplos/prd/emails --riscos exemplos/prd/riscos.json --confirmar-tudo`.

## Entrada
`requisicao.json`
```json
{"id":"REQ-001","item":"Sensor industrial","quantidade":100,"prazo_maximo_dias":10}
```
`emails/a.txt`: Fornecedor A: 100 sensores, R$ 99,00 cada, frete R$ 100,00, entrega em 8 dias.

`emails/b.txt`: Fornecedor B: 100 sensores, R$ 119,00 cada, frete R$ 100,00, entrega em 5 dias.

`emails/c.txt`: Fornecedor C: 100 sensores, R$ 80,00 cada, frete grátis, entrega em 15 dias.

## Cotação Certa (sem risco)
```text
Campos extraídos: confirme item, quantidade, preço, frete e prazo.
A: R$ 10.000,00 | 8 dias
B: R$ 12.000,00 | 5 dias
C: R$ 8.000,00 | 15 dias | ELIMINADA: prazo acima de 10 dias
Ranking-base: A, B
Recomendação por custo direto: A
Alçada: gerente (não constitui aprovação).
```

## ProcureRisk (com cenário hipotético)
`riscos.json`
```json
{"A":{"p":"0.30","L":"20000.00","fonte":"hipótese de demonstração"},"B":{"p":"0.05","L":"20000.00","fonte":"hipótese de demonstração"}}
```
```text
Ranking-base: A, B
Ranking econômico: B (R$ 13.000,00), A (R$ 16.000,00)
Recomendação no cenário: B
Diferença esperada: R$ 3.000,00
Alçada pelo custo direto de B (R$ 12.000,00): gerente.
Premissas hipotéticas: não representam previsão validada.
```

## Falhas e pendências
- Frete ausente: solicitar confirmação, sem presumir gratuidade.
- API indisponível: oferecer preenchimento manual.
- Risco ausente em uma proposta elegível: manter ranking-base e sinalizar indisponibilidade do ranking econômico.
- Todas fora do prazo: nenhuma recomendação.