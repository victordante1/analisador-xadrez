# Analisador de Partidas

Site para analisar partidas de xadrez direto no navegador, com o Stockfish. Feito em HTML, CSS e JavaScript puro, sem build.

- Busque as partidas de qualquer jogador no Lichess ou no Chess.com e escolha quais analisar, ou cole um PGN / envie um arquivo
- Veja a classificação de cada lance, a precisão de cada jogador e o gráfico de avaliação
- Teste outros lances no tabuleiro com o Stockfish analisando ao vivo
- Desenhe setas e marque casas com o botão direito
- Livro de partidas, estatísticas, dark mode e light mode

## Como usar

Abra o `index.html` no navegador. Se o motor não carregar, rode o `iniciar-servidor.bat` (precisa do Python) e acesse http://localhost:8000.

Precisa de internet: o chess.js, o Stockfish e a fonte vêm de CDNs (o Stockfish 19 vem do jsDelivr, ~1,8 MB na primeira vez).

Mais detalhes sobre a estrutura, as telas e o design system no [GUIA.md](GUIA.md).

## Créditos

Stockfish.js 19 (GPLv3) · chess.js 0.10.3 (BSD) · peças cburnett (CC BY-SA 3.0) · fonte Inter (Google Fonts).
