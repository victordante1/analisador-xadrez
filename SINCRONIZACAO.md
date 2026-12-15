# Sincronização entre aparelhos

Para usar as mesmas partidas, posições, livros e configurações no computador e no celular. O site fica online no GitHub Pages, e os dados ficam numa conta sua no Supabase, que é grátis para esse uso.

São três partes, feitas uma vez só: criar o banco no Supabase, preencher o `js/config.js` e publicar o site.

## 1. Criar o banco no Supabase

1. Entre em [supabase.com](https://supabase.com) (dá para usar a conta do GitHub) e crie um projeto (**New project**). Escolha a região **South America (São Paulo)** e anote a senha do banco (o app não usa essa senha, mas o Supabase pede).
2. No menu do projeto, abra o **SQL Editor**, crie uma consulta nova, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**. Isso cria a tabela `xa_items` e as regras que deixam cada conta ver só os próprios dados.
3. Em **Authentication → URL Configuration**, coloque em **Site URL** o endereço do site no GitHub Pages (passo 3): `https://victordante1.github.io/analisador-xadrez/`. É para lá que o link de confirmação do e-mail leva.
4. Opcional: em **Authentication → Sign In / Providers → Email**, desligue **Confirm email** para a conta funcionar na hora, sem precisar clicar no link do e-mail.

## 2. Ligar o app ao seu projeto

1. No Supabase, abra **Project Settings → API** (ou **Data API** e **API Keys**, conforme a versão do painel) e copie:
   - o **Project URL** (`https://xxxx.supabase.co`);
   - a chave **anon public** (ou a **publishable key**, que começa com `sb_publishable_`).
2. Cole os dois em [`js/config.js`](js/config.js):

   ```js
   const SUPABASE_URL = 'https://xxxx.supabase.co';
   const SUPABASE_ANON_KEY = 'eyJ...';
   ```

   Essa chave é pública de propósito e pode ir para o GitHub: quem protege os dados são as regras do `schema.sql`. **Nunca** use a chave `service_role` / `secret`.
3. Faça o commit e o push.

## 3. Publicar no GitHub Pages

1. No GitHub, abra o repositório → **Settings → Pages**.
2. Em **Source**, escolha **Deploy from a branch**, a branch **main** e a pasta **/ (root)**, e clique em **Save**.
3. Em um ou dois minutos o site abre em `https://victordante1.github.io/analisador-xadrez/`. Cada push na `main` atualiza o site sozinho.

No celular, abra esse endereço e use **Adicionar à tela inicial** para ele ficar com cara de app.

## 4. Entrar nos aparelhos

Em cada aparelho: **Configurações → Sincronização**, com o mesmo e-mail e a mesma senha. Na primeira vez, use **Criar conta**; nos outros aparelhos, **Entrar**.

Ao entrar, o que já está salvo no aparelho é juntado com o que está na conta: nada é apagado.

### Trazer as partidas que você já tem

O navegador guarda os dados separados por endereço. As partidas salvas abrindo o `index.html` direto, ou pelo `localhost:8000`, não aparecem sozinhas no endereço do GitHub Pages. Para levá-las para a conta, use um dos dois jeitos:

- **Pelo endereço antigo:** abra o app como você abria antes (no mesmo navegador), já com o `js/config.js` preenchido, e entre na conta em **Configurações → Sincronização**. Tudo sobe para a conta, e depois aparece em qualquer aparelho.
- **Por arquivo:** no endereço antigo, use **Configurações → Exportar base**. No GitHub Pages, entre na conta e use **Importar base** com esse arquivo.

## Como funciona

- O app sincroniza alguns segundos depois de cada alteração, ao abrir, ao voltar para a aba, quando a internet volta e a cada minuto com a aba aberta. O botão **Sincronizar agora** força na hora.
- Sem internet, o app continua funcionando com o que está no aparelho, e as alterações sobem quando a conexão volta. Só a análise com o Stockfish e a busca de partidas precisam de internet, como antes.
- Se você mexer na mesma coisa em dois aparelhos sem internet, ao sincronizar as partidas, as posições e as configurações ficam com a última versão enviada, e os livros e a pontuação da revisão juntam os dois lados.
- O backup do navegador e o backup em arquivo continuam funcionando em cada aparelho, como antes.
- **Sair da conta** não apaga nada do aparelho; só para de sincronizar.

Detalhes técnicos estão no [GUIA.md](GUIA.md#sincronização-entre-aparelhos).
