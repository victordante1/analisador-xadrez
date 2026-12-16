# Guia do Analisador de Partidas

Site estático (HTML + CSS + JS puro) que analisa partidas de xadrez com o Stockfish rodando no navegador.

## Como abrir

- **Mais simples:** dê dois cliques em `index.html`.
- **Se o motor não carregar** abrindo direto: dê dois cliques em `iniciar-servidor.bat` (usa o Python) e acesse http://localhost:8000.

Precisa de internet: o chess.js, o Stockfish e as fontes vêm de CDNs (cdnjs, unpkg e Google Fonts).

## Estrutura

```
index.html        estrutura da página + navbar fixa (ícones e tooltips)
sw.js             service worker: sempre a versão nova de cada arquivo depois de publicar, e o app abre offline
design-system.html referência visual dos tokens e componentes
css/style.css     todo o visual; cores e fontes ficam nos tokens do :root
js/data.js        peças (cburnett), tabela de aberturas e partida de exemplo
js/online.js      busca de partidas no Lichess e no Chess.com (APIs públicas)
js/backup.js      backup automático: banco do navegador (IndexedDB) e arquivo numa pasta
js/config.js      endereço e chave pública do projeto Supabase (sincronização)
js/sync.js        sincronização entre aparelhos: conta, envio e recebimento (Supabase)
supabase/         schema.sql: a tabela e as regras de acesso do banco da sincronização
js/sound.js       sons sintetizados na hora (Web Audio): peças e interface
sounds/           gravações reais usadas pelo sound.js (página virando)
js/analysis.js    leitura de PGN, classificação dos lances, precisão e fases
js/engine.js      Stockfish num Web Worker: 19 completo → 19 Lite → 10 (o primeiro que carregar)
js/board.js       desenho do tabuleiro e do gráfico de avaliação (SVG)
js/app.js         roteador, telas e a fila de análise
```

## Telas (rotas)

| Rota | Tela |
|---|---|
| `#/` | Início: só o tabuleiro repassando a última partida analisada (clique abre a análise) |
| `#/nova` | Nova análise: buscar partidas de qualquer jogador no Lichess ou no Chess.com (filtro por ritmo, várias de uma vez), colar PGN ou enviar arquivo |
| `#/analisando` | Progresso da análise |
| `#/partida/:id` | Revisão lance a lance (`/detalhes` = gráfico e resumo) |
| `#/partidas` | Livros (partidas e posições) |
| `#/posicao/:id` | Uma posição salva no tabuleiro de análise, com o Stockfish ao vivo |
| `#/estatisticas` | Estatísticas: contam só as partidas jogadas com os seus nomes (usuário principal, Lichess e Chess.com) |
| `#/config` | Configurações |

## Motor

O site sempre tenta o **Stockfish 19 completo** (rede neural grande, ~95 MB, vem do unpkg). Na primeira vez a tela mostra o download; depois o navegador guarda o arquivo (no servidor local ele fica no Cache Storage). Se ele não carregar, o site usa o Stockfish 19 Lite e, por último, o Stockfish 10. Cada partida guarda qual motor a analisou (`rec.engine`), e isso aparece na Revisão, nos Detalhes e no livro. Partidas analisadas antes disso aparecem como Stockfish 10.

## Livros

- `#/partidas` é a **estante**: o livro **Coleção completa** (sempre lá, com todas as partidas analisadas e todas as posições salvas) e os livros temáticos que você criar em **Novo livro** (nome, cor e, se quiser, uma foto na capa).
- `#/partidas/<id>` abre o livro: folha de rosto à esquerda (número de partidas e de posições, sua precisão média, ações) e o **Índice** à direita, com busca. Com os dois tipos no livro, o índice mostra as partidas e, embaixo, as posições (miniatura do tabuleiro, título e comentário).
- Para pôr uma partida num livro: botão **Livros** no índice ou na barra da partida (dá para criar um livro novo ali mesmo), **Escolher partidas e posições** dentro do livro, ou escolher o livro em **Nova análise → Salvar no livro**.
- **Tirar do livro** só tira daquele livro; **Excluir** (na Coleção completa) apaga a partida ou a posição e a tira de todos os livros. Excluir um livro não apaga nada do que está nele.
- **Foto da capa:** em Novo livro ou **Renomear ou trocar capa**, escolha uma foto do computador (ou arraste uma para a capa) e arraste a foto na prévia para escolher a parte que aparece. Ela é recortada em 3:4, reduzida para 480×640 e guardada como JPEG dentro do próprio livro (`cover`), então entra no backup e na base exportada. **Tirar foto** volta para a capa só com a cor. O nome é opcional: sem nome, a capa fica só com a foto (ou a cor), como a capa de um livro de verdade; fora da capa ele aparece como “Livro sem título”.
- Os livros ficam em `xa-books` (`[{ id, name, color, ids, pos, folders, cover? }]`: `ids` são as partidas e `pos` as posições). A base exportada agora é `{ games, books, positions }`; bases antigas (só a lista de partidas, ou sem posições) continuam sendo importadas.

### Posições

- **Salvar posição** (ícone de marcador na barra do tabuleiro): guarda a posição que está no tabuleiro, da partida ou de um lance que você testou, com título e comentário opcionais e os livros onde ela entra. Ela lembra de onde veio (a partida e o lance) e o link leva de volta para lá.
- **Adicionar posição** (dentro de um livro) abre o **editor de tabuleiro** (`boardEditor` em `js/app.js`), que começa na posição inicial:
  - arraste as peças da paleta (pretas em cima, brancas embaixo) para o tabuleiro, ou de uma casa para outra; soltar fora do tabuleiro tira a peça;
  - ou clique numa peça da paleta e depois nas casas (clicar na mesma peça tira; clicar de novo na paleta para de pôr); **Apagar** tira com um clique, e o botão direito também;
  - só existe um rei de cada cor: pôr outro rei move o que já estava;
  - **Vez de jogar**, **Roques ainda possíveis** (só aparecem quando o rei e a torre estão nas casas de origem), **Posição inicial**, **Limpar** (ficam só os reis) e **Girar**.
- O campo **FEN** embaixo acompanha o editor, e colar um FEN ali (do Lichess, do Chess.com…) monta o tabuleiro. Dá para colar só a parte das peças. O site confere a posição (reis, peões na última fileira, xeque impossível) antes de salvar.
- Abrir uma posição (`#/posicao/<id>`) usa o mesmo tabuleiro da Revisão: o Stockfish ao vivo, a seta do melhor lance e os lances testados, avaliados como numa partida. O tabuleiro abre do lado de quem joga. Ali dá para editar o título e o comentário, copiar o FEN e escolher os livros.
- A mesma posição não é salva duas vezes: salvar de novo só abre os livros dela.
- Ficam em `xa-positions` (`[{ id, fen, title, note, createdAt, src? }]`). Apagar a partida de onde a posição saiu não apaga a posição; só o link some.
### Pastas e selos

- **Pastas** (só nos livros temáticos): **Nova pasta** no índice cria uma pasta (um tema). Clique no cabeçalho da pasta para abrir ou recolher, e o site lembra como ela ficou. As partidas que não estão em nenhuma pasta aparecem em **Sem pasta**.
- Para pôr uma partida numa pasta: arraste a linha da partida até a pasta (ou até "Sem pasta"), ou use o botão de pasta da partida (dá para criar a pasta ali mesmo). Uma partida fica em uma pasta só dentro de cada livro.
- Passando o mouse no cabeçalho aparecem **Renomear** e **Excluir pasta**. Excluir uma pasta não tira as partidas do livro: elas voltam para "Sem pasta".
- Com uma busca ativa, as pastas com resultado abrem sozinhas e as vazias somem. O nome da pasta também entra na busca.
- **Selo**: o botão de selo da partida marca a partida com uma peça (peão, bispo, cavalo, torre, dama ou rei), desenhada preenchida num círculo de cor própria. O selo é da partida, então aparece em todos os livros onde ela está, e o nome do selo entra na busca (ex.: "dama").
- Ficam em `b.folders` (`[{ id, name, ids, closed? }]`) e em `rec.seal` (`P`, `B`, `N`, `R`, `Q` ou `K`); entram no backup e na base exportada.
- Ao abrir uma partida ela começa sempre no primeiro lance; trocar entre Revisão e Detalhes mantém o lance.

## Revisão do livro

Na folha de rosto de qualquer livro, **Revisar livro** (`#/revisao/<id>`, código em `js/revisao.js`) abre um jogo de perguntas: o tabuleiro mostra uma posição e você joga o lance que acha melhor (clicando ou arrastando).

- **De onde vêm as perguntas:** dos erros e erros graves das partidas do livro ("Qual era o melhor lance?", na posição antes do erro, e "Como punir o erro?", na posição logo depois) e das posições salvas no livro. No máximo 4 por partida, as dos erros que mais custaram.
- **Correção:** vale o lance do Stockfish. Outro lance também vale se o motor confirmar que ele perde menos de 3 pontos de chance de vitória ("Também vale!"). As posições salvas são calculadas na hora (profundidade 16).
- **Pontos:** 100 por acerto, 50 com **Dica** (marca a peça que deve se mexer), +10 por acerto seguido (até +50). **Não sei, mostrar** pula a pergunta.
- Escolha 5, 10, 20 ou todas as perguntas. No fim aparecem acertos, pontos, maior sequência e recorde, com links para cada lance na partida.
- O progresso fica em `xa-revisao` (recorde, última rodada e perguntas erradas). As erradas voltam primeiro na rodada seguinte, e dá para refazer só elas.

## Promoção do peão

Quando um peão chega à última fileira (na análise, ao fazer os lances, contra o computador ou na revisão do livro), abre uma barra horizontal na fileira da promoção, em cima da casa do peão (`promotionPicker` em `js/board.js`): a dama fica na própria casa e cavalo, torre e bispo seguem para o centro do tabuleiro (para a direita nas colunas a–d, para a esquerda nas colunas e–h). Clique na peça (ou ← → e Enter; as setas param na ponta da barra); clique fora ou Esc cancela o lance.

## Publicação e uso offline

O `sw.js` (service worker) pede de novo ao servidor cada arquivo do site a cada abertura (um 304 rápido quando não mudou). O GitHub Pages guarda os arquivos em cache por 10 minutos, um por um, e sem isso uma versão nova podia carregar misturada com arquivos antigos. Sem internet, ele entrega a última cópia: o app abre, e as partidas, os livros e a revisão funcionam; a análise com o Stockfish, a busca de partidas e a sincronização esperam a conexão. As bibliotecas das CDNs (chess.js, Supabase, fonte, Stockfish) ficam guardadas e se atualizam em segundo plano. A lista `CORE` do `sw.js` diz o que é guardado já na instalação; ao mudar algo que quebre o cache antigo, troque o nome em `CACHE`.

## Fazer os lances no tabuleiro

Em **Nova análise → Fazer os lances** (ou `#/tabuleiro`), dá para analisar uma partida sem PGN, jogada num tabuleiro de verdade: você reproduz os lances das brancas e das pretas no mesmo tabuleiro da análise (clique ou arraste, com promoção e sons) e toca em **Analisar**.

- Enquanto você faz os lances, nada do motor aparece: sem barra, seta, notas ou Stockfish ao vivo.
- **Desfazer** tira o último lance. Para corrigir um lance do meio, volte com ← (ou clicando no lance) e jogue outro no lugar: os lances depois dele saem.
- Os nomes, o resultado (ou "Pelo tabuleiro", que reconhece xeque-mate e empate) e o seu lado vão para o PGN (`entryPGN()`). A profundidade e o livro vêm da Configuração da análise da Nova análise; o botão **Analisar** de lá também funciona nessa aba.
- O rascunho fica salvo no aparelho (`xa-entry`): dá para sair, recarregar ou fechar o navegador e continuar depois. Ele é apagado ao analisar ou em **Começar de novo**.

## Análise sem motor e o que aparece na análise

Na barra de controles, além de girar o tabuleiro, o botão **⋯ (Mais ações)** abre, com nomes, as outras ações: jogar contra o computador, salvar a posição, livros, baixar o PGN (ou copiar o FEN) e trocar o tema do tabuleiro. No celular e no tablet, a barra de navegação some na análise: volta-se pela seta no alto do painel.

No alto do painel da direita (nas abas Revisão e Detalhes) fica a chave **Análise sem motor** e o menu **Exibir** (`engineView()` em `js/app.js`).

- **Exibir** liga e desliga cada parte: **barra de avaliação**, **seta do melhor lance**, **feedback dos lances** (a nota no tabuleiro, as marcas no histórico, o cartão do lance e os lances-chave) e **Stockfish ao vivo**. Ficam salvas nas configurações (`evalbar`, `arrow`, `feedback`, `live`) e sincronizam entre aparelhos.
- **Análise sem motor** (`noEngine`) esconde tudo isso de uma vez, sem mexer nas escolhas do Exibir, para estudar a partida sem "pescar" lances: sem barra, seta, notas, lances-chave, motor ao vivo e, na aba Detalhes, sem precisão, gráficos e erros. Os lances testados no tabuleiro também não recebem nota. No cartão do lance aparece **Ver a nota deste lance**, que mostra só a nota do lance atual e some ao mudar de lance.
- Jogar contra o computador continua funcionando nos dois modos.

## Lances impulsivos

Na aba **Detalhes**, o cartão **Lances impulsivos** conta, para cada jogador, os lances feitos em menos de 10 segundos (`IMPULSE_SEC` em `js/analysis.js`) e quantos deles viraram imprecisão ou erro. Embaixo, um gráfico mostra o tempo de cada lance (brancas para cima, pretas para baixo, em escala de raiz): laranja é impulsivo, vermelho é impulsivo que virou erro, e a faixa tracejada marca os 10 s. Clique ou arraste no gráfico para navegar, como no de avaliação.

- Só vale para **partidas rápidas** com relógio no PGN (`[%clk]`). O ritmo vem da cadência (`TimeControl`): tempo estimado = base + 40 × incremento; no Chess.com, rápida a partir de 10 min; no Lichess e no resto, de 8 a 25 min. Nas outras partidas, o cartão diz por que não aparece.
- Não contam os lances da **abertura** (a mesma fase "Abertura" da precisão por fase) nem os **lances forçados** (só havia um lance legal).

## Seus comentários

- Na **Revisão**, abaixo do veredito, **Comentar** abre um campo para escrever sobre o lance exibido. **Salvar** (ou Ctrl+Enter) guarda; lances com comentário ganham um ponto no histórico.
- Em **Detalhes**, o card **Suas impressões da partida** guarda o que você achou da partida e lista os comentários dos lances (clique para ir ao lance).
- Ficam em `rec.notes` (`{ lance: texto }`) e `rec.impressions`, saem no JSON exportado, entram na busca do livro e vão como `{comentários}` no PGN baixado.
- Texto não salvo fica como rascunho enquanto você navega pela partida. Ao sair dela com algo pendente, o site pergunta: salvar e sair, sair sem salvar ou continuar editando.

## Configurações

As mudanças só valem ao clicar em **Salvar configurações** (ou Ctrl+S). Aparência e tema do tabuleiro aparecem na hora como prévia. Ao sair da tela com mudanças pendentes, o site pergunta antes; ao fechar ou recarregar a aba, o navegador avisa.

A seta do melhor lance, a barra de avaliação, o feedback dos lances, o Stockfish ao vivo e a análise sem motor não ficam aqui: ficam na própria análise (veja "Análise sem motor e o que aparece na análise").

## Sons

Em **Configurações → Sons**: **Todos** (peças e interface), **Só peças** ou **Desligados**, mais o volume e o botão **Ouvir** (amostra de lance, captura, roque, xeque e mate). Fica salvo com as outras configurações.

Quase tudo é sintetizado: `js/sound.js` gera cada som na hora com a Web Audio API (ruído filtrado + osciladores curtos), no estilo seco e discreto dos sons de sistema da Apple e do chess.com. **Tudo é clique, nenhum som tem nota musical**. A exceção é a página virando, que é uma gravação real (`sounds/page-turn.mp3`, domínio público); o trecho usado e o ganho ficam em `REC` no `js/sound.js`: o que muda a intenção é a força, o brilho (abafado ou estalado) e o ritmo dos toques.

| Som | Quando toca |
| --- | --- |
| `move` | lance comum (toque de madeira); também ao saltar vários lances |
| `capture` | captura (toque mais firme e brilhante) |
| `castle` | roque: as peças são arrastadas na madeira (chiado com micro-estalos), o rei pousa e a torre pousa logo depois, mais grave |
| `check` | xeque: o toque e um estalo agudo e seco logo depois |
| `promote` | promoção (o toque e um segundo, mais leve e alto); também ao pôr um selo numa partida |
| `mate` | xeque-mate: dois toques firmes e rápidos |
| `end` | empate (afogamento, repetição etc.): os mesmos dois toques, mais leves e graves |
| `takeback` | voltar um lance (toque mais baixo e suave) |
| `illegal` | soltar uma peça numa casa onde ela não pode ir (duas batidas abafadas) |
| `tap` | clique em botões e links (só no modo Todos) |
| `on` / `off` | chaves liga/desliga (estalo brilhante / abafado) |
| `open` / `close` | abrir e recolher uma pasta (clique que sobe / desce de brilho) |
| `drop` | mover uma partida para uma pasta |
| `page` | abrir um livro da estante: gravação real de uma página virando (`sounds/page-turn.mp3`, trecho de ~0,33 s); se o arquivo não carregar, uma versão sintetizada (`makePage()`) |
| `success` / `error` | análise concluída (dois estalos leves) ou com falha (duas batidas abafadas); configurações salvas |

Para tocar um som no código: `Sfx.play('move')`. Os sons de lance saem de `moveSound()` no tabuleiro da revisão; a recapitulação automática da home fica muda. O navegador só libera o áudio depois do primeiro clique ou tecla.

## Testar lances com o Stockfish ao vivo

Na aba **Revisão** de uma partida, clique ou arraste qualquer peça para jogar um lance a partir da posição exibida.

- Se for o lance que aconteceu na partida, a revisão só avança. Se for outro, começa uma **variante** (aparece em cima, com "Voltar à partida").
- O card **Stockfish ao vivo** mostra a avaliação e as 3 melhores linhas enquanto o motor aprofunda (até a profundidade 26). Clique numa linha para jogar o primeiro lance dela. A chave do card liga e desliga a análise (fica salva).
- Cada lance testado ganha a mesma nota da análise da partida (cor, símbolo e precisão), calculada na mesma profundidade da análise, para as notas serem comparáveis.
- Setas ← → andam dentro da variante; Home/End, os lances-chave ou clicar num lance da partida voltam para ela.

### Continuar contra o computador

O botão com o chip, na barra de ferramentas da aba **Revisão** (ao lado de "Girar tabuleiro"), começa uma partida contra o Stockfish **a partir da posição do tabuleiro**: de um lance da partida, de um lance testado ou de uma posição salva.

- Na janela você escolhe a sua cor (o padrão é quem tem a vez) e o nível: **Iniciante**, **Casual**, **Médio**, **Avançado** ou **Máximo**. O último nível usado fica salvo.
- O tabuleiro gira para a sua cor ficar embaixo; em cima aparece "Stockfish (nível)", sem relógio.
- Enquanto você joga, a análise fica escondida: sem seta do melhor lance, sem barra de avaliação, sem notas nos lances e sem o card do Stockfish ao vivo. Só dá para mover as suas peças, na sua vez.
- O card **Contra o computador** mostra de quem é a vez, "O computador está pensando…" e o resultado (xeque-mate, afogamento, material insuficiente, 50 lances). **Desfazer lance** volta o seu último lance e a resposta do computador.
- ← → andam pelos lances da partida nova. Jogar a partir de um lance anterior desfaz os seguintes.
- **Encerrar e analisar** termina a partida. Os lances continuam na variante e voltam a ser analisados e classificados como qualquer lance testado. Clicar num lance da partida original ou em "Voltar à partida" também encerra.

Por dentro: o computador usa o mesmo motor da análise ao vivo (`LiveAnalyzer.bestMove()` em `js/engine.js`), com o `Skill Level` do Stockfish e um limite de profundidade e de tempo por nível (`BOT_LEVELS` em `js/app.js`). A análise volta sempre com força total. O estado da partida fica em `rv.game`.

### Setas e casas marcadas (botão direito)

- **Arrastar com o botão direito** de uma casa para outra desenha uma seta (em "L" no salto do cavalo). **Clicar com o botão direito** numa casa marca a casa.
- Cores: sem tecla, seta laranja e casa vermelha; **Shift** verde, **Ctrl/⌘** vermelho, **Alt** azul. Repetir a mesma marcação apaga; com outra tecla, troca a cor.
- Um clique esquerdo no tabuleiro, Esc ou mudar de posição apagam as marcações.

### Animações do tabuleiro

- As peças deslizam ao avançar ou voltar lances (inclusive o roque); na captura, a peça capturada encolhe e some por baixo, e reaparece ao voltar o lance. Funciona em qualquer mudança de um lance: setas, teclado, clique, linhas do Stockfish.
- A peça é pega já no clique (sem esperar o mouse andar): sai da casa, cresce um pouco e encaixa no cursor em ~100 ms. No ar ela fica "pendurada": inclina conforme a velocidade do mouse, balança de leve ao parar e tem um vaivém suave. A casa de origem fica com a peça transparente e a casa embaixo do cursor ganha um contorno. Soltando num lance válido a peça assenta no lugar; soltando fora, ela volta deslizando.
- Para desistir no meio do arraste (como no chess.com): clique com o **botão direito** sem soltar o esquerdo, ou aperte **Esc**. A peça volta para a casa de origem e nenhum lance é jogado.
- Durante o arraste o tabuleiro não é redesenhado (só a seleção e o contorno mudam, com `paintSelection` e `setHoverSquare`), e a física usa o tempo real, então fica igual em telas de 60, 120 ou 144 Hz.
- Tudo em `animateBoard()` (`js/board.js`) e no trecho "Tabuleiro" de `viewPartida` (`js/app.js`). Quem prefere menos movimento no sistema (prefers-reduced-motion) não vê as animações.

Por dentro: `LiveAnalyzer` em `js/engine.js` é um segundo Stockfish (separado do que analisa as partidas) que cancela a busca a cada mudança de posição. A regra de nota é `classifyMove()` em `js/analysis.js`, usada pelos dois. O motor ao vivo é encerrado ao sair da página da partida.

## Onde os dados ficam

Em cada aparelho, em três lugares, para o progresso não se perder (`js/backup.js`):

1. **localStorage** do navegador (`xa-games`, `xa-books`, `xa-positions` e `xa-settings`): é de onde o app lê ao abrir.
2. **Banco do navegador (IndexedDB)**: uma cópia completa (partidas, livros e configurações) feita sozinha a cada alteração. O site pede ao navegador armazenamento persistente para ele não apagar os dados sozinho. Ao abrir, se essa cópia for mais nova que o localStorage (dados limpos, armazenamento cheio, aba fechada no meio), ela é restaurada.
3. **Arquivo numa pasta do seu computador** (Chrome e Edge): em **Configurações → Dados → Escolher pasta do backup**, o site passa a gravar `analisador-xadrez-backup.json` a cada alteração, mais uma cópia por dia (`analisador-xadrez-backup-AAAA-MM-DD.json`). Uma pasta sincronizada com o Google Drive ou o OneDrive leva a cópia para a nuvem. Se o navegador pedir permissão de novo numa próxima visita, aparece um aviso com o botão **Reativar**.

Para recuperar tudo num navegador novo ou depois de limpar os dados: **Configurações → Importar base** com o arquivo de backup (traz partidas, livros e, se você ainda não tiver configurado seus nomes, as configurações).

### Sincronização entre aparelhos

Com a conta conectada (**Configurações → Sincronização**), as partidas, as posições, os livros, as configurações e a pontuação da revisão também ficam no Supabase, e o computador e o celular mostram os mesmos dados (`js/sync.js`). Como configurar: [SINCRONIZACAO.md](SINCRONIZACAO.md).

- Cada partida e cada posição é uma linha da tabela `xa_items`; livros, configurações e revisão são um documento cada. Só sobe o que mudou: o app guarda a impressão digital (hash) da última versão sincronizada de cada item em `xa-sync-meta`.
- Sincroniza alguns segundos depois de cada alteração, ao abrir o site, ao voltar para a aba, quando a internet volta e a cada minuto com a aba aberta. Sem internet, tudo continua funcionando e as alterações sobem depois.
- Ao entrar pela primeira vez num aparelho, o que já está nele é juntado com o que está na conta (nada é apagado), e as configurações da conta passam a valer nele.
- Se o mesmo item mudou em dois aparelhos antes de sincronizar: partidas, posições e configurações ficam com a última versão enviada; livros e revisão juntam os dois lados.
- O que chega de outro aparelho redesenha a tela no Início, nos Livros, nas Estatísticas e nas Configurações; numa partida, numa análise ou na revisão, aparece na próxima tela.
- Sair da conta não apaga nada deste aparelho; só para de sincronizar.

**Tela de entrada.** Com a sincronização configurada, quem ainda não entrou vê primeiro a tela de entrada (`viewEntrar` em `js/sync.js`): foto à esquerda, sozinha (`img/login.webp`), e à direita a marca e a caixa de **Entrar** / **Criar conta** (no celular, a foto vira uma faixa curta no alto). Tem **Esqueci minha senha** (o link do e-mail volta para o site e pede a senha nova) e **Usar sem conta neste aparelho**, que guarda `xa-sem-conta` e libera o app só neste aparelho. Depois de entrar, abre a tela que estava no endereço. Sem internet na abertura (o Supabase não carrega), o app abre direto, sem a tela de entrada.

Importar não apaga nada: uma partida que já existe é atualizada com a do arquivo, mas os comentários, as impressões e o selo que só existem aqui continuam. Cada registro do arquivo é conferido antes de entrar (tipos, ids, foto da capa, configurações); o que não estiver no formato que o próprio app exporta é descartado, para que um arquivo de outra pessoa não consiga pôr código na página.

## Design system

O visual segue o sistema da Apple (HIG e kit iOS 26 "Liquid Glass"), em verde e creme, as cores do tabuleiro de vinil de torneio (o do Fischer):

- **Cores semânticas:** `--tint` (destaque único, #007AFF), `--label` / `--label-2..4` (texto), `--fill-1..4` (preenchimentos), `--bg` e `--bg-elevated` (fundo agrupado e cartões), `--destructive` (só em ações de apagar).
- **Fonte:** Inter (sans serif próxima da SF Pro) em tudo, via `--font-display` e `--font-body`.
- **Tipo:** escala do Dynamic Type (`--t-large-title` … `--t-caption-2`, com `--ls-*` para o espaçamento entre letras). Use `font: var(--t-body) var(--font-body)` ou as classes `.type-*`.
- **Grade de 8 pt:** `--sp-1` (4 px) a `--sp-12` (48 px); alvo de toque mínimo `--tap` (44 px).
- **Raios:** `--r-xs` a `--r-sheet` (34 px) e `--r-pill`.
- **Vidro:** `--glass-bg`, `--glass-blur`, `--glass-rim`, `--glass-shadow` ou a classe `.glass` (navbar, aviso e folha de ação usam).
- **Dark mode (padrão):** os mesmos tokens com outros valores em `:root[data-appearance="dark"]`. Em **Configurações → Aparência** dá para escolher Dark mode, Light mode ou Automático (segue o sistema). Ao criar um componente, use só tokens (nada de `#fff` fixo) e ele funciona nos dois temas.
- **Animações:** cada ícone da navbar tem a sua ao clicar (`.nav-btn.tap`); as páginas entram deslizando (`page-fwd` / `page-back`) ou subindo (`page-tab`), escolhido em `render()` no `js/app.js`.
- **Navbar:** fixa embaixo em todas as telas. Na página de uma partida a tela tem altura fixa (`body.game-page`): os controles do jogo ficam presos no painel e só o miolo rola, então nada se desloca ao passar os lances.
- **Cor da classificação:** cada uma tem a sua cor de sistema da Apple (`--c-book` marrom, `--c-best` verde, `--c-good` menta, `--c-inacc` amarelo, `--c-mistake` laranja, `--c-blunder` vermelho; o texto por cima usa `--on-c-*`). Aparece na bolinha antes de cada lance na lista e selo no canto da casa de destino no tabuleiro (`.bd-*`).
- **Movimento:** `--dur-fast` / `--dur` / `--dur-slow` e a curva de mola `--ease-spring`.

Abra `design-system.html` para ver todos os tokens e componentes (botões, campos, segmentado, chave, etiquetas, vidro, folha de ação).

## Trocar cores e fontes

Edite os tokens no topo de `css/style.css`. Para trocar a paleta inteira, basta mudar a escala `--green-*` e `--tint`; para usar só a fonte do sistema (SF Pro no Mac/iPhone), tire `"Inter",` do começo de `--font-display` e `--font-body`.

## Créditos

Stockfish.js 19 (GPLv3) · chess.js 0.10.3 (BSD) · peças cburnett (CC BY-SA 3.0) · Inter (Google Fonts) · som de página "Turning a page", de planish (pdsounds.org, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg), domínio público).
