# Analisador de Partidas

Site para analisar partidas de xadrez direto no navegador, com o Stockfish. Feito em HTML, CSS e JavaScript puro, sem build.

- Busque as partidas de qualquer jogador no Lichess ou no Chess.com e escolha quais analisar, ou cole um PGN / envie um arquivo
- Veja a classificação de cada lance, a precisão de cada jogador e o gráfico de avaliação
- Teste outros lances no tabuleiro com o Stockfish analisando ao vivo
- Continue a partida contra o computador a partir de qualquer posição, em cinco níveis, e depois analise os lances
- Organize partidas e posições em livros por tema (tudo fica também na Coleção completa); salve uma posição direto do tabuleiro ou colando um FEN
- Revise um livro como um jogo: responda qual é o melhor lance nos momentos-chave das partidas e nas posições dele, com pontos, dicas e sequência de acertos
- Comente os lances com as suas palavras e guarde as suas impressões da partida junto com a análise
- Desenhe setas e marque casas com o botão direito
- Sons minimalistas para os lances e a interface, sintetizados no navegador (dá para trocar o volume ou desligar)
- Livros, estatísticas, dark mode e light mode
- Backup automático: cópia no banco do navegador e, no Chrome/Edge, num arquivo numa pasta do seu computador
- Sincronização entre aparelhos: entre com a sua conta na tela de entrada e use as mesmas partidas no computador e no celular (Supabase; veja o [SINCRONIZACAO.md](SINCRONIZACAO.md))

## Como usar

Online: publique no GitHub Pages (passo a passo no [SINCRONIZACAO.md](SINCRONIZACAO.md)) e abra o endereço em qualquer aparelho.

No computador: abra o `index.html` no navegador. Se o motor não carregar, rode o `iniciar-servidor.bat` (precisa do Python) e acesse http://localhost:8000.

Precisa de internet: o chess.js, o Stockfish e a fonte vêm de CDNs. O Stockfish 19 completo vem do unpkg e tem ~95 MB: o primeiro carregamento demora; depois o navegador guarda o arquivo.

Mais detalhes sobre a estrutura, as telas e o design system no [GUIA.md](GUIA.md).

## Créditos

Stockfish.js 19 (GPLv3) · chess.js 0.10.3 (BSD) · peças cburnett (CC BY-SA 3.0) · fonte Inter (Google Fonts) · Supabase JS (MIT) · foto da tela de entrada de Edwin Splisser (Unsplash) · som de página "Turning a page", de planish (pdsounds.org, via Wikimedia Commons, domínio público).
