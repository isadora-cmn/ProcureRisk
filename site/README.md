# Site institucional — ProcureRisk

Site estático (HTML, CSS e JavaScript puros, sem dependências nem build).

- `index.html`: página inicial escura com hero, cubo 3D girando, soluções, como funciona, simulador de custo esperado e chamada final.
- `empresa.html`: "Conheça nossa empresa", tema claro.
- `assets/css/style.css`, `assets/js/main.js`, `assets/img/` (imagens da marca otimizadas).

## Como abrir

Dê dois cliques em `index.html`, ou sirva a pasta localmente:

```bash
cd site
python -m http.server 8000
# abra http://localhost:8000
```

## Detalhes

- **Cubo 3D:** feito em CSS (`.cube`), com seis faces: Cotação, Risco, Fornecedores, Alçada, Relatório e o símbolo. Ele gira sozinho, desacelera quando o mouse passa por cima e inclina acompanhando o ponteiro. O tamanho é controlado por `--cube` em `style.css`.
- **Onda de partículas:** desenhada em `<canvas>` e animada só enquanto o hero está visível.
- **Simulador:** usa a regra do PRD, E = D + p × L, com o exemplo fictício de A e B; a alçada é calculada sempre sobre o custo direto (RN07).
- **Acessibilidade:** navegação por teclado, menu "Soluções" fecha com Esc e quem prefere movimento reduzido vê o cubo parado.
- **"Entrar na plataforma":** abre o protótipo clicável no Claude (acesso restrito às pessoas com quem foi compartilhado).
