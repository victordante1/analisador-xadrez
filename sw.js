/* =========================================================
   Service worker do Analisador de Partidas
   O GitHub Pages manda o navegador guardar cada arquivo por 10 minutos, um por um. Depois de
   publicar uma versão nova, a página podia juntar um app.js novo com um style.css antigo.
   Aqui, todo arquivo do próprio site é pedido de novo ao servidor (cache: 'no-cache': se não
   mudou, a resposta é um 304 rápido), então a página carrega sempre a mesma versão de tudo.
   Sem internet, entrega a última cópia guardada: o app abre offline (a análise com o Stockfish,
   a busca de partidas e a sincronização continuam precisando de conexão).
   Bibliotecas das CDNs (chess.js, Supabase, fonte Inter, Stockfish): usa a cópia guardada e
   atualiza em segundo plano. Supabase, Lichess e Chess.com (dados) passam direto, sem cache.
   ========================================================= */
const CACHE = 'analisador-v2';
/* O essencial para abrir sem internet. Arquivo novo do site? Ele entra no cache na primeira vez que
   for usado; só precisa estar aqui se o app não abrir sem ele. */
const CORE = ['./', 'index.html', 'css/style.css', 'favicon.svg', 'js/data.js', 'js/analysis.js', 'js/engine.js', 'js/board.js',
  'js/online.js', 'js/backup.js', 'js/config.js', 'js/sync.js', 'js/sound.js', 'js/revisao.js', 'js/app.js'];
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Um por um: se algum falhar, os outros entram mesmo assim
    await Promise.all(CORE.map(u => fetch(u, { cache: 'no-cache' }).then(r => (r.status === 200 ? cache.put(new URL(u, self.registration.scope).href, r) : null)).catch(() => null)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(fresh(req, url));
  else if (CDN_HOSTS.includes(url.hostname)) e.respondWith(cdn(req, e));
  // outros sites (Supabase, Lichess, Chess.com...): o navegador cuida
});

/* CDN: responde com a cópia guardada (se houver) e atualiza em segundo plano */
async function cdn(req, e) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const update = fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  if (hit) { e.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

async function fresh(req, url) {
  const cache = await caches.open(CACHE);
  const root = new URL('./', self.registration.scope).href;
  const key = req.mode === 'navigate' || url.href === root + 'index.html' ? root : url.href.split('#')[0];
  try {
    // Pela URL (um pedido de navegação não pode ser copiado com opções novas)
    const res = await fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.status === 200) cache.put(key, res.clone()).catch(() => { /* sem espaço: segue sem guardar */ });
    return res;
  } catch (err) {
    const hit = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    throw err;
  }
}
