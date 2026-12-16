# D10: Banco compartilhado na nuvem (Supabase)

| | |
|---|---|
| Data | 16/12/2026 |
| Situação | Adotada |
| Responsável | Isadora (@isadora-cmn) |
| Combinada com | Alessandra Vaz (@vaz-123ale) |
| Complementa | [D09: Banco de dados PostgreSQL local](D09-banco-postgresql.md) |

## Contexto

Com a D09, cada pessoa tem o seu banco PostgreSQL no próprio computador. O que o robô grava num banco, a outra pessoa não vê. Cada uma precisa rodar o robô na sua máquina, e os dados podem ficar diferentes.

## Decisão

1. Usar um banco PostgreSQL na nuvem, no **Supabase** (plano grátis), como banco compartilhado da dupla.
2. O código não muda: o Supabase é PostgreSQL, e a conexão continua vindo da `DATABASE_URL`, no `.env`.
3. Conectar pelo **Session pooler**, que funciona em qualquer internet, com `sslmode=require` para a conexão ser sempre criptografada.
4. Usar a região **South America (São Paulo)**, para os dados ficarem no Brasil.
5. Não usar a **Data API** do Supabase: ela fica desligada, ou com RLS ativo em todas as tabelas.
6. O banco local da D09 continua valendo para os testes e para quem quiser trabalhar sem internet.

## Regras que continuam

As regras da D09 valem igual: sem dados pessoais, dinheiro em centavos, campo não informado é `NULL`, e senha, dumps e backups nunca vão para o Git.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Só o banco local de cada uma (D09) | Dados diferentes em cada computador, e o robô roda duas vezes |
| Outro PostgreSQL grátis na nuvem (como o Neon) | Também serviria; a dupla escolheu o Supabase |
| Servidor próprio na nuvem | Dá mais trabalho para manter e pode ter custo |

## Consequências

- As duas veem os mesmos dados, e o robô só precisa rodar uma vez.
- O plano grátis tem até 500 MB, pausa o projeto depois de 1 semana sem uso e não faz backup automático. O robô automático no GitHub Actions roda 3 vezes por semana e deixa o projeto ativo. O backup continua sendo com `pg_dump`, fora do Git.
- O endereço com a senha é passado só por mensagem privada e fica no `.env`, nunca no Git.

## Documentação

O passo a passo está na [seção 12 da documentação do banco](../banco/README.md#12-como-montar-e-rodar-o-banco).
