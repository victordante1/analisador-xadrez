/* =========================================================
   Analisador de Partidas — app (roteador, telas e fila de análise)
   Rotas (hash):
     #/                 Início
     #/nova             Nova análise (importar PGN)
     #/analisando       Progresso da análise
     #/partida/:id      Revisão da partida   (#/partida/:id/detalhes = aba Detalhes)
     #/partidas         Livro de partidas
     #/estatisticas     Estatísticas
     #/config           Configurações
   ========================================================= */
'use strict';

/* ---------- Utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};

const ICON = {
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M5 20v-6M12 20V9M19 20V4"/>',
  flip: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  theme: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  first: '<path d="M6 5v14M18 6l-7 6 7 6"/>',
  prevKey: '<path d="M12 6l-6 6 6 6M19 6l-6 6 6 6"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  nextKey: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>',
  last: '<path d="M18 5v14M6 6l7 6-7 6"/>',
  review: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  pawn: '<circle cx="12" cy="6.5" r="3"/><path d="M9.5 10.5h5l1.2 5.5H8.3zM6.5 20.5h11l-1.2-4.5H7.7z"/>',
};
const icon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

const DEPTHS = [[8, '8 · rápida'], [10, '10 · leve'], [12, '12 · padrão'], [14, '14 · mais precisa'], [16, '16 · forte'], [18, '18 · muito forte (lenta)'], [20, '20 · máxima (bem lenta)']];
const SEC_PER_POS = { 8: 0.03, 10: 0.05, 12: 0.08, 14: 0.12, 16: 0.3, 18: 0.8, 20: 1.5 }; // estimativa grosseira (Stockfish 19)
/* Temas do tabuleiro: [valor, nome, casa clara, casa escura] (as cores de verdade ficam no css) */
const BOARD_THEMES = [['normal', 'Normal', '#ebe4cc', '#4f8b5d'], ['claro', 'Claro', '#f4f0e2', '#a8c8a2'], ['contraste', 'Contraste', '#e8e1c8', '#2f6e40']];
const DEFAULTS = { username: '', lichess: '', chesscom: '', depth: 12, arrow: true, evalbar: true, theme: 'normal', coords: true, orientation: 'mine', appearance: 'dark', live: true };

function fmtDuration(s) {
  if (!isFinite(s)) return '—';
  if (s < 60) return `≈ ${Math.max(1, Math.round(s))} s`;
  return `≈ ${Math.round(s / 60)} min`;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}
function downloadFile(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/* Folha de ação no padrão iOS: título, mensagem e ações empilhadas (a confirmação primeiro). */
function confirmModal({ title, text, confirm = 'Confirmar', cancel = 'Cancelar', destructive = true }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-text">
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2><p id="modal-text">${esc(text)}</p></div>
      <div class="actions"><button class="btn ${destructive ? 'btn-danger' : 'btn-primary'}" data-r="1">${esc(confirm)}</button><button class="btn" data-r="0">${esc(cancel)}</button></div>
    </div></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKey);
    $('.modal-backdrop', root).addEventListener('click', e => {
      if (e.target.classList.contains('modal-backdrop')) return close(false);
      const b = e.target.closest('[data-r]');
      if (b) close(b.dataset.r === '1');
    });
    // Em ações destrutivas o foco inicial fica em "Cancelar", como no iOS.
    $(`[data-r="${destructive ? 0 : 1}"]`, root).focus();
  });
}

/* ---------- Estado ---------- */
const state = {
  games: store.get('xa-games', []).filter(r => r && r.id && r.pgn && Array.isArray(r.evals)),
  settings: { ...DEFAULTS, ...store.get('xa-settings', {}) },
  ui: { novaTab: 'buscar', pgnText: '', depth: null, side: 'both', q: '', statsUser: null },
};
/* O resumo salvo é derivado das avaliações: recalcula quando a regra de classificação muda. */
const SUMMARY_VERSION = 2;
function refreshSummaries() {
  let changed = false;
  for (const r of state.games) {
    if (r.sv === SUMMARY_VERSION && r.summary) continue;
    try { r.summary = summaryOf(analyzeRecord(r)); r.sv = SUMMARY_VERSION; changed = true; } catch (e) { /* PGN inválido: mantém */ }
  }
  if (changed) saveGames();
}
// Temas antigos (azuis) que não existem mais viram o Normal
if (!BOARD_THEMES.some(t => t[0] === state.settings.theme)) state.settings.theme = 'normal';
const saveSettings = () => { store.set('xa-settings', state.settings); applyTheme(); };
function saveGames() {
  if (!store.set('xa-games', state.games)) toast('Não foi possível salvar: o armazenamento do navegador está cheio.');
}
function saveGame(rec) {
  state.games = state.games.filter(g => g.id !== rec.id);
  state.games.push(rec);
  saveGames();
}
const sortedGames = () => [...state.games].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
/* Aparência: "auto" segue o sistema; o CSS lê :root[data-appearance]. */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => {
  document.body.dataset.board = state.settings.theme;
  const a = state.settings.appearance;
  document.documentElement.dataset.appearance = a === 'dark' || (a === 'auto' && darkQuery.matches) ? 'dark' : 'light';
};
darkQuery.addEventListener('change', applyTheme);

const analysisCache = new Map();
function getAnalysis(rec) {
  const k = rec.id + ':' + rec.evals.length;
  if (!analysisCache.has(k)) {
    try { analysisCache.set(k, analyzeRecord(rec)); } catch (e) { analysisCache.set(k, null); }
  }
  return analysisCache.get(k);
}
const headerSubset = h => {
  const o = {};
  for (const k of ['Event', 'Site', 'Date', 'White', 'Black', 'Result', 'WhiteElo', 'BlackElo', 'TimeControl']) o[k] = h[k] && h[k] !== '?' ? h[k] : '';
  if (/\?/.test(o.Date)) o.Date = '';
  return o;
};
const nameOf = (h, c) => (c === 'w' ? h.White : h.Black) || (c === 'w' ? 'Brancas' : 'Pretas');
const isMe = name => !!state.settings.username && String(name || '').toLowerCase() === state.settings.username.toLowerCase();

/* ---------- Fila de análise ---------- */
let engine = null;
const job = { running: false, done: false, stopRequested: false, pgns: [], index: 0, total: 0, ply: 0, positions: 0, depth: 12, side: 'both', steps: {}, readInfo: '', game: null, rec: null, errors: [], savedIds: [], error: null, evalStart: 0, evalCount: 0 };

async function startJob(pgns, depth, side) {
  if (job.running) return;
  Object.assign(job, {
    running: true, done: false, stopRequested: false, pgns, index: 0, total: pgns.length, ply: 0, positions: 0, depth, side,
    steps: { engine: engine ? 'done' : 'cur', read: 'todo', eval: 'todo', classify: 'todo', save: 'todo' },
    readInfo: '', game: null, rec: null, errors: [], savedIds: [], error: null, evalStart: 0, evalCount: 0,
  });
  notify();
  try {
    if (!engine) { const e = new Engine(); await e.init(); engine = e; }
    job.steps.engine = 'done';
    job.evalStart = Date.now();
    for (let gi = 0; gi < pgns.length && !job.stopRequested; gi++) {
      Object.assign(job.steps, { read: 'cur', eval: 'todo', classify: 'todo', save: 'todo' });
      job.index = gi;
      let g;
      try { g = parseGame(pgns[gi]); } catch (e) { job.errors.push(`partida ${gi + 1}: PGN inválido`); continue; }
      if (!g.moves.length) { job.errors.push(`partida ${gi + 1}: sem lances`); continue; }
      const evals = [];
      job.game = g; job.positions = g.fens.length; job.ply = 0;
      job.readInfo = `PGN lido: ${g.moves.length} lances, ${g.fens.length} posições`;
      job.rec = { id: 'atual', pgn: pgns[gi], evals, depth, side, headers: headerSubset(g.headers), opening: g.opening };
      Object.assign(job.steps, { read: 'done', eval: 'cur' });
      notify();
      for (let i = 0; i < g.fens.length && !job.stopRequested; i++) {
        const fen = g.fens[i], c = new Chess(fen);
        if (c.in_checkmate()) evals.push([c.turn() === 'w' ? -10000 : 10000, null, null]);
        else if (c.in_stalemate() || c.insufficient_material()) evals.push([0, null, null]);
        else {
          const r = await engine.evaluate(fen, depth);
          if (job.stopRequested) break;
          const sg = c.turn() === 'w' ? 1 : -1, l = r.last || ['cp', 0];
          evals.push(l[0] === 'cp' ? [l[1] * sg, null, r.best] : [null, l[1] * sg, r.best]);
        }
        job.ply = i + 1; job.evalCount++;
        notify();
      }
      if (job.stopRequested) break;
      Object.assign(job.steps, { eval: 'done', classify: 'cur' });
      notify();
      const headers = headerSubset(g.headers);
      const rec = {
        id: 'g' + hashStr([headers.White, headers.Black, headers.Date, g.moves.map(m => m.lan).join(' ')].join('|')),
        pgn: pgns[gi], headers, opening: g.opening, depth, side, evals, createdAt: Date.now(),
      };
      rec.summary = summaryOf(analyzeRecord(rec));
      rec.sv = SUMMARY_VERSION;
      Object.assign(job.steps, { classify: 'done', save: 'cur' });
      saveGame(rec);
      job.savedIds.push(rec.id);
      job.steps.save = 'done';
      notify();
    }
  } catch (e) {
    job.error = 'Não foi possível carregar o motor Stockfish. Ele vem da internet (jsDelivr/cdnjs): confira a conexão e tente de novo.';
    if (engine) engine.terminate();
    engine = null;
  }
  job.running = false;
  job.done = true;
  notify(true);
  const r = parseRoute();
  const watching = r.name === 'analisando' || (r.name === 'partida' && r.parts[1] === 'atual');
  if (watching && !job.error && !job.stopRequested && job.savedIds.length) location.hash = '#/partida/' + job.savedIds[job.savedIds.length - 1];
}
function stopJob() {
  if (!job.running) return;
  job.stopRequested = true;
  if (engine) engine.stop();
}
const jobPct = () => {
  if (job.done && !job.stopRequested && !job.error) return 100;
  if (!job.total) return 0;
  return Math.round(((job.index + (job.positions ? job.ply / job.positions : 0)) / job.total) * 100);
};

let notifyQueued = false;
function notify(force) {
  if (notifyQueued) return;
  notifyQueued = true;
  requestAnimationFrame(() => {
    notifyQueued = false;
    const r = parseRoute();
    if (r.name === 'analisando') updateAnalisando();
    else if (r.name === 'partida' && r.parts[1] === 'atual' && (force || job.ply % 6 === 0)) render();
    else if (r.name === 'home' || r.name === '') updateHomeJob();
  });
}

/* ---------- Roteador ---------- */
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || 'home', parts, params: new URLSearchParams(qs || '') };
}
const NAV_OF = { home: 'home', nova: 'home', analisando: 'home', partidas: 'book', partida: 'book', estatisticas: 'stats', config: 'settings' };
/* Profundidade dentro de cada aba: decide se a transição avança ou volta. */
const DEPTH_OF = { home: 0, nova: 1, analisando: 2, partidas: 0, partida: 1, estatisticas: 0, config: 0 };
let cleanup = null, lastRouteKey = '', lastSubKey = '', lastRoute = null;

function render() {
  const r = parseRoute();
  if (cleanup) { cleanup(); cleanup = null; }
  const app = $('#app');
  app.className = 'app';
  const name = NAV_OF[r.name] ? r.name : 'home';
  for (const a of $$('.nav-btn')) a.classList.toggle('active', a.dataset.nav === NAV_OF[name]);
  // Na página de uma partida a tela tem altura fixa (ver body.game-page no CSS).
  document.body.classList.toggle('game-page', name === 'partida');
  // O Stockfish ao vivo só existe na página de uma partida.
  if (name !== 'partida' && liveSF) { liveSF.terminate(); liveSF = null; }
  const views = { home: viewHome, nova: viewNova, analisando: viewAnalisando, partida: viewPartida, partidas: viewPartidas, estatisticas: viewEstatisticas, config: viewConfig };
  views[name](app, r);

  // Transição: só quando a página muda, não quando a mesma tela se redesenha.
  const key = r.parts.slice(0, 2).join('/'), subKey = r.parts.slice(0, 3).join('/');
  if (key !== lastRouteKey) {
    window.scrollTo(0, 0);
    let anim = 'page-tab';
    if (lastRoute && NAV_OF[lastRoute] === NAV_OF[name] && DEPTH_OF[lastRoute] !== DEPTH_OF[name]) {
      anim = DEPTH_OF[name] > DEPTH_OF[lastRoute] ? 'page-fwd' : 'page-back';
    }
    playOnce(app, anim);
  } else if (subKey !== lastSubKey) {
    const panel = $('.panel', app); // Revisão ↔ Detalhes
    if (panel) playOnce(panel, 'page-sub');
  }
  lastRouteKey = key; lastSubKey = subKey; lastRoute = name;
}
/* Aplica uma classe de animação e a remove ao terminar. */
function playOnce(el, cls) {
  el.classList.add(cls);
  el.addEventListener('animationend', function done(e) {
    if (e.target !== el) return;
    el.classList.remove(cls);
    el.removeEventListener('animationend', done);
  });
}

/* Animação de cada ícone da navbar ao clicar (o CSS define o movimento de cada um). */
$('.navbar').addEventListener('click', e => {
  const b = e.target.closest('.nav-btn');
  if (!b) return;
  b.classList.remove('tap');
  void b.offsetWidth; // reinicia a animação em cliques seguidos
  b.classList.add('tap');
  clearTimeout(b.tapTimer);
  b.tapTimer = setTimeout(() => b.classList.remove('tap'), 750);
});

/* ---------- Início ---------- */
function gameCard(r) {
  const h = r.headers || {}, s = r.summary || {};
  return `<a class="game-card" href="#/partida/${esc(r.id)}">
    <b>${esc(h.White || 'Brancas')} × ${esc(h.Black || 'Pretas')}</b>
    <span class="small muted">${esc(h.Result || '*')} · ${esc(r.opening)}</span>
    <span class="small faint">Precisão ${fmt1(s.w && s.w.acc)} / ${fmt1(s.b && s.b.acc)}</span>
  </a>`;
}
function viewHome(app) {
  const recent = sortedGames().slice(0, 3);
  app.innerHTML = `<section class="home">
    <div class="home-title"><h1>Analisador de Partidas</h1><p>Cole uma partida, deixe o Stockfish trabalhar e veja onde a vantagem mudou de lado.</p></div>
    <div class="home-board">${boardSVG(new Chess().fen(), { coords: state.settings.coords })}</div>
    <div class="row" style="justify-content:center">
      <a class="btn btn-primary btn-lg btn-display" href="#/nova">Nova análise</a>
      <a class="btn btn-soft btn-lg" href="#/analisando" id="home-job" hidden></a>
    </div>
    ${recent.length ? `<div class="recent"><div class="between"><h3>Últimas partidas</h3><a class="small" href="#/partidas">Ver todas</a></div><div class="recent-list">${recent.map(gameCard).join('')}</div></div>` : ''}
  </section>`;
  updateHomeJob();
}
function updateHomeJob() {
  const b = $('#home-job');
  if (!b) return;
  b.hidden = !job.running;
  if (job.running) b.textContent = `Análise em andamento · ${jobPct()}%`;
}

/* ---------- Nova análise ---------- */
function viewNova(app) {
  const s = state.settings, u = state.ui;
  if (u.depth == null) u.depth = s.depth;
  app.innerHTML = `
  <a class="back-link" href="#/">${icon('back')} Voltar para o início</a>
  <header class="page-head"><h1>Nova análise</h1><p class="lead">Busque partidas no Lichess ou no Chess.com, cole o PGN ou envie um arquivo.</p></header>
  <div class="nova-grid">
    <div class="stack" style="gap:12px">
      <div class="seg inline" role="group" aria-label="Origem da partida" id="src-tabs">
        <button type="button" data-tab="buscar">Buscar online</button><button type="button" data-tab="colar">Colar PGN</button><button type="button" data-tab="arquivo">Enviar arquivo</button>
      </div>
      <div class="stack" style="gap:8px" data-pane="colar">
        <textarea id="pgn" class="pgn-area" spellcheck="false" placeholder="${esc('[Event "Partida casual"]\n[White "fulaninhodetal"]\n[Black "jaymemiranda"]\n[Result "0-1"]\n\n1. d4 Nf6 2. c4 c5 3. d5 e6 …')}"></textarea>
        <div class="status-row"><span>Cole um ou mais PGNs — várias partidas são analisadas em sequência.</span><b id="pgn-count"></b></div>
        <div class="dropzone" data-drop>${icon('upload')}<span>Arraste um arquivo .pgn aqui ou</span><label class="btn btn-sm" for="file">Escolher arquivo</label></div>
      </div>
      <div data-pane="arquivo">
        <div class="dropzone big" data-drop>${icon('upload')}<b>Arraste um ou mais arquivos .pgn</b><span class="small">ou</span><label class="btn" for="file">Escolher arquivo</label></div>
      </div>
      <div class="card stack" data-pane="buscar">
        <div class="srch-top">
          <div class="seg inline" id="srch-site" role="group" aria-label="Site">
            <button type="button" data-site="lichess">Lichess</button><button type="button" data-site="chesscom">Chess.com</button>
          </div>
          <div class="seg inline srch-speed" id="srch-speed" role="group" aria-label="Ritmo">
            ${SPEEDS.map(([v, l]) => `<button type="button" data-speed="${v}">${l}</button>`).join('')}
          </div>
        </div>
        <form class="srch-bar" id="srch-form">
          <input id="srch-user" class="input" placeholder="Usuário ou link de uma partida do Lichess" autocomplete="off" spellcheck="false" aria-label="Usuário">
          <button type="submit" class="btn btn-primary" id="srch-go">Buscar</button>
        </form>
        <p class="small muted" id="srch-status" aria-live="polite"></p>
        <ul class="srch-list" id="srch-list"></ul>
        <div class="srch-foot" id="srch-foot" hidden>
          <div class="row"><button type="button" class="btn btn-sm" id="srch-more">Carregar mais</button><button type="button" class="btn btn-sm" id="srch-all">Selecionar todas</button></div>
          <button type="button" class="btn btn-soft" id="srch-add" disabled>Adicionar à análise</button>
        </div>
      </div>
      <input type="file" id="file" accept=".pgn,.txt,text/plain" multiple hidden>
    </div>
    <aside class="card stack">
      <h2>Configuração da análise</h2>
      <div class="field">
        <label class="label" for="depth">Profundidade do motor</label>
        <select id="depth" class="select">${DEPTHS.map(([v, l]) => `<option value="${v}"${v === +u.depth ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <span class="help">Mais profundidade deixa a análise mais precisa e mais lenta.</span>
      </div>
      <div class="field">
        <span class="label">Seu lado na partida</span>
        <div class="seg" id="side"><button type="button" data-side="w">Brancas</button><button type="button" data-side="b">Pretas</button><button type="button" data-side="both">Ambos</button></div>
      </div>
      <hr class="divider">
      <div class="stack-sm">
        <div class="kv"><span>Motor</span><b>Stockfish 19 (no navegador)</b></div>
        <div class="kv"><span>Partidas detectadas</span><b id="kv-games">0</b></div>
        <div class="kv"><span>Tempo estimado</span><b id="kv-time">—</b></div>
      </div>
      <button type="button" class="btn btn-primary btn-lg btn-block btn-display" id="go">Analisar partida</button>
      <button type="button" class="btn btn-block" id="sample">Usar partida de exemplo</button>
      <p class="help">O motor carrega da internet na primeira análise e depois roda todo no seu aparelho.</p>
      <p class="small err" id="go-err"></p>
    </aside>
  </div>`;

  const ta = $('#pgn');
  ta.value = u.pgnText;
  const setTab = t => {
    u.novaTab = t;
    for (const b of $$('#src-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === t));
    for (const p of $$('[data-pane]')) p.hidden = p.dataset.pane !== t;
  };
  const setSide = v => { u.side = v; for (const b of $$('#side button')) b.setAttribute('aria-pressed', String(b.dataset.side === v)); };
  const refresh = () => {
    const pgns = splitPgns(ta.value);
    let positions = 0, bad = 0;
    for (const p of pgns) { try { positions += parseGame(p).fens.length; } catch (e) { bad++; } }
    const ok = pgns.length - bad;
    $('#pgn-count').innerHTML = !pgns.length ? '' : bad ? `<span class="err">${ok} pronta(s), ${bad} com erro</span>` : `${ok} partida${ok > 1 ? 's' : ''} pronta${ok > 1 ? 's' : ''}`;
    $('#kv-games').textContent = ok;
    $('#kv-time').textContent = ok ? fmtDuration(positions * (SEC_PER_POS[u.depth] || 0.4)) : '—';
  };
  const addText = (text, msg) => {
    ta.value = (ta.value.trim() ? ta.value.trim() + '\n\n' : '') + text.trim();
    u.pgnText = ta.value;
    setTab('colar');
    refresh();
    if (msg) toast(msg);
  };
  const readFiles = async files => {
    let t = '';
    for (const f of files) t += (t ? '\n\n' : '') + (await f.text()).trim();
    if (t) addText(t, `${files.length} arquivo(s) carregado(s)`);
  };

  setTab(u.novaTab);
  setSide(u.side);
  refresh();
  $('#src-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('#side').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setSide(b.dataset.side); });
  ta.addEventListener('input', () => { u.pgnText = ta.value; refresh(); });
  $('#depth').addEventListener('change', e => { u.depth = +e.target.value; refresh(); });
  $('#file').addEventListener('change', e => { readFiles([...e.target.files]); e.target.value = ''; });
  for (const z of $$('[data-drop]')) {
    z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); readFiles([...e.dataTransfer.files]); });
  }
  $('#sample').addEventListener('click', () => { ta.value = ''; addText(SAMPLE_PGN, 'Partida de exemplo carregada'); });

  /* ---------- Buscar online (js/online.js) ----------
     O estado fica em state.ui.srch para a lista continuar lá ao trocar de página. */
  const sr = u.srch || (u.srch = { site: s.lichess || !s.chesscom ? 'lichess' : 'chesscom', speed: 'all', user: '', items: [], sel: new Set(), src: null, busy: false, msg: '', err: false });
  const srStatus = (msg, err) => {
    sr.msg = msg; sr.err = !!err;
    const el = $('#srch-status');
    if (el) { el.textContent = msg; el.className = 'small ' + (err ? 'err' : 'muted'); }
  };
  const defaultUser = site => (site === 'chesscom' ? s.chesscom : s.lichess) || s.username || '';
  const userInput = $('#srch-user');
  userInput.value = sr.user || defaultUser(sr.site);
  const pressed = (sel, attr, v) => { for (const b of $$(sel + ' button')) b.setAttribute('aria-pressed', String(b.dataset[attr] === v)); };
  const fmtDate = ms => {
    const d = new Date(ms), now = new Date();
    const o = d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
    return d.toLocaleDateString('pt-BR', o).replace(/\./g, '');
  };
  const RES = { win: ['Vitória', 'r-win'], loss: ['Derrota', 'r-loss'], draw: ['Empate', 'r-draw'] };
  const renderSearch = () => {
    if (!$('#srch-list')) return;
    pressed('#srch-site', 'site', sr.site);
    pressed('#srch-speed', 'speed', sr.speed);
    $('#srch-go').disabled = sr.busy;
    const saved = pgnLinks(state.games.map(g => g.pgn).join('\n')), listed = pgnLinks(ta.value);
    $('#srch-list').innerHTML = sr.items.map((g, i) => {
      const [rl, rc] = RES[g.result];
      const key = normUrl(g.url);
      const flag = listed.has(key) ? 'Na lista' : saved.has(key) ? 'Já analisada' : '';
      const meta = [g.speed + (g.clock ? ' ' + g.clock : ''), g.opening, g.moves ? g.moves + ' lances' : ''].filter(Boolean).join(' · ');
      return `<li><button type="button" class="srch-item" data-i="${i}" aria-pressed="${sr.sel.has(i)}">
        <span class="srch-check" aria-hidden="true"></span>
        <span class="srch-side ${g.me}" title="${esc(g.mine.name)} jogou de ${g.me === 'w' ? 'brancas' : 'pretas'}"></span>
        <span class="srch-main"><b>${esc(g.opp.name)}${g.opp.rating ? ` <span class="pelo">(${g.opp.rating})</span>` : ''}</b><span class="srch-meta">${esc(meta)}</span></span>
        <span class="srch-end"><span class="tag ${rc}">${rl}</span><span class="small ${flag ? 'srch-flag' : 'faint'}">${flag || fmtDate(g.date)}</span></span>
      </button></li>`;
    }).join('');
    $('#srch-foot').hidden = !sr.items.length;
    $('#srch-more').hidden = !sr.src || sr.src.done;
    $('#srch-more').disabled = sr.busy;
    $('#srch-more').textContent = sr.busy ? 'Carregando…' : 'Carregar mais';
    $('#srch-all').textContent = sr.items.length && sr.sel.size === sr.items.length ? 'Limpar seleção' : 'Selecionar todas';
    const n = sr.sel.size;
    $('#srch-add').disabled = !n;
    $('#srch-add').textContent = n ? `Adicionar ${n} partida${n > 1 ? 's' : ''}` : 'Adicionar à análise';
    srStatus(sr.msg, sr.err);
  };
  const siteName = () => (sr.site === 'chesscom' ? 'Chess.com' : 'Lichess');
  const loadPage = async () => {
    const src = sr.src;
    sr.busy = true;
    renderSearch();
    try {
      const page = await src.next();
      if (sr.src !== src) return; // outra busca começou no meio
      sr.items.push(...page);
      const n = sr.items.length;
      srStatus(n ? `${n} partida${n > 1 ? 's' : ''} de ${sr.user} no ${siteName()}. Toque nas que quiser analisar.` : `Nenhuma partida de ${sr.user} nesse ritmo.`);
    } catch (e) {
      if (sr.src !== src) return;
      srStatus(e instanceof OnlineError ? e.message : 'Não foi possível buscar as partidas.', true);
    } finally {
      if (sr.src === src) { sr.busy = false; renderSearch(); }
    }
  };
  const search = async () => {
    const q = userInput.value.trim();
    if (!q) { srStatus(`Digite um usuário do ${siteName()}.`, true); return userInput.focus(); }
    // Link de uma partida do Lichess: importa direto
    const id = lichessGameId(q);
    if (id) {
      srStatus('Buscando a partida…');
      try {
        const res = await fetch(`https://lichess.org/game/export/${id}?clocks=true&evals=false&opening=true`, { headers: { Accept: 'application/x-chess-pgn' } });
        if (!res.ok) throw new Error(res.status);
        const pgn = await res.text();
        srStatus('');
        userInput.value = sr.user;
        addText(pgn, 'Partida importada do Lichess');
      } catch (e) { srStatus('Não foi possível buscar essa partida no Lichess.', true); }
      return;
    }
    if (/chess\.com\//i.test(q)) return srStatus('O Chess.com não libera uma partida pelo link. Busque pelo usuário de um dos jogadores.', true);
    if (/[^\w-]/.test(q)) return srStatus('Usuário inválido: use só letras, números, - e _.', true);
    sr.user = q; sr.items = []; sr.sel = new Set();
    sr.src = createSource(sr.site, q, sr.speed);
    srStatus(`Buscando partidas de ${q} no ${siteName()}…`);
    await loadPage();
  };
  $('#srch-form').addEventListener('submit', e => { e.preventDefault(); search(); });
  $('#srch-site').addEventListener('click', e => {
    const b = e.target.closest('[data-site]');
    if (!b || b.dataset.site === sr.site) return;
    // Troca o usuário sugerido se o campo ainda estiver vazio ou com o do outro site
    const typed = userInput.value.trim();
    if (!typed || typed === defaultUser(sr.site)) userInput.value = defaultUser(b.dataset.site);
    sr.site = b.dataset.site; sr.items = []; sr.sel = new Set(); sr.src = null; sr.busy = false; sr.user = '';
    srStatus('');
    renderSearch();
    if (userInput.value.trim()) search();
  });
  $('#srch-speed').addEventListener('click', e => {
    const b = e.target.closest('[data-speed]');
    if (!b || b.dataset.speed === sr.speed) return;
    sr.speed = b.dataset.speed;
    if (sr.user) { userInput.value = sr.user; search(); } else renderSearch();
  });
  $('#srch-list').addEventListener('click', e => {
    const b = e.target.closest('.srch-item');
    if (!b) return;
    const i = +b.dataset.i;
    if (sr.sel.has(i)) sr.sel.delete(i); else sr.sel.add(i);
    renderSearch();
  });
  $('#srch-more').addEventListener('click', () => { if (sr.src && !sr.busy) loadPage(); });
  $('#srch-all').addEventListener('click', () => {
    sr.sel = sr.sel.size === sr.items.length ? new Set() : new Set(sr.items.map((_, i) => i));
    renderSearch();
  });
  $('#srch-add').addEventListener('click', () => {
    const picked = [...sr.sel].sort((a, b) => a - b).map(i => sr.items[i]);
    if (!picked.length) return;
    const listed = pgnLinks(ta.value);
    const fresh = picked.filter(g => !listed.has(normUrl(g.url)));
    sr.sel = new Set();
    if (!fresh.length) { toast('Essas partidas já estão na lista'); return renderSearch(); }
    // Se todas foram jogadas com a mesma cor, já marca "Seu lado na partida"
    const sides = new Set(fresh.map(g => g.me));
    if (sides.size === 1) setSide([...sides][0]);
    const n = fresh.length;
    addText(fresh.map(g => g.pgn).join('\n\n'), `${n} partida${n > 1 ? 's' : ''} de ${sr.user} adicionada${n > 1 ? 's' : ''}`);
  });
  renderSearch();
  // Ao voltar para a aba, atualiza as marcas "Na lista" (o PGN pode ter mudado)
  $("#src-tabs").addEventListener("click", () => { if (u.novaTab === "buscar") renderSearch(); });

  $('#go').addEventListener('click', () => {
    const err = $('#go-err');
    if (job.running) { location.hash = '#/analisando'; return; }
    const pgns = splitPgns(ta.value).filter(p => { try { return parseGame(p).moves.length > 0; } catch (e) { return false; } });
    if (!pgns.length) { err.textContent = ta.value.trim() ? 'Nenhum PGN válido encontrado. Confira o texto colado.' : 'Cole um PGN ou carregue a partida de exemplo primeiro.'; return; }
    err.textContent = '';
    u.pgnText = '';
    startJob(pgns, +u.depth, u.side);
    location.hash = '#/analisando';
  });
}

/* ---------- Analisando ---------- */
function viewAnalisando(app) {
  if (!job.running && !job.done) {
    app.innerHTML = `<header class="page-head"><h1>Analisando partida</h1></header>
      <div class="empty"><h3>Nenhuma análise em andamento</h3><p>Comece colando o PGN de uma partida.</p><a class="btn btn-primary btn-display" href="#/nova">Nova análise</a></div>`;
    return;
  }
  app.innerHTML = `
  <a class="back-link" href="#/nova">${icon('back')} Nova análise</a>
  <header class="page-head"><h1 id="an-title">Analisando partida</h1><p class="lead" id="an-sub"></p></header>
  <div class="anal-grid">
    <div>
      <div class="anal-board"><div class="evalbar" id="an-evalbar"><i></i></div><div id="an-board"></div></div>
      <p class="small faint" style="margin:8px 0 0 24px" id="an-cap">Posição atual da análise</p>
    </div>
    <div class="stack">
      <div class="card-soft stack">
        <div class="between"><h3 id="an-count"></h3><h3 id="an-pct" class="num"></h3></div>
        <div class="progress"><i id="an-bar"></i></div>
        <p class="small muted" id="an-line"></p>
        <ul class="steps" id="an-steps"></ul>
        <div class="row" id="an-actions"></div>
        <p class="small err" id="an-err"></p>
      </div>
      <div class="card stack" style="padding:20px;gap:12px">
        <div class="between"><h3 style="font-size:15px">Prévia da avaliação</h3><span class="small muted" id="an-prev"></span></div>
        <div id="an-chart"></div>
      </div>
    </div>
  </div>`;
  $('#an-actions').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'stop') stopJob();
    if (b.dataset.act === 'partial') location.hash = '#/partida/atual';
  });
  const onResize = () => updateAnalisando();
  window.addEventListener('resize', onResize);
  cleanup = () => window.removeEventListener('resize', onResize);
  updateAnalisando();
}
function updateAnalisando() {
  if (!$('#an-title')) return;
  const g = job.game, pct = jobPct();
  $('#an-title').textContent = job.running ? 'Analisando partida' : job.error ? 'Falha na análise' : job.stopRequested ? 'Análise interrompida' : 'Análise concluída';
  $('#an-sub').textContent = g ? `${nameOf(g.headers, 'w')} × ${nameOf(g.headers, 'b')} · ${g.headers.Result || '*'} · ${g.opening}` : 'Preparando o motor…';
  $('#an-count').textContent = `Partida ${Math.min(job.index + 1, job.total)} de ${job.total}`;
  $('#an-pct').textContent = pct + '%';
  $('#an-bar').style.width = pct + '%';
  const left = (job.positions - job.ply) + (job.total - job.index - 1) * job.positions;
  const rate = job.evalCount ? (Date.now() - job.evalStart) / 1000 / job.evalCount : SEC_PER_POS[job.depth] || 0.4;
  $('#an-line').textContent = job.running
    ? (g ? `Posição ${job.ply} de ${job.positions} · profundidade ${job.depth} · ${fmtDuration(left * rate).replace('≈', 'cerca de')} restantes` : 'Carregando o motor Stockfish (só na primeira vez)…')
    : `${job.savedIds.length} partida(s) analisada(s) e salva(s).${job.errors.length ? ' Problemas: ' + job.errors.join('; ') : ''}`;
  const st = job.steps, label = {
    engine: st.engine === 'done' ? `Motor carregado${engine && engine.kind ? ': ' + ENGINE_LABEL[engine.kind] : ''}` : 'Carregando o motor Stockfish…',
    read: job.readInfo || 'Lendo o PGN',
    eval: 'Avaliando posições…',
    classify: 'Classificando lances e calculando a precisão',
    save: 'Salvando no livro de partidas',
  };
  $('#an-steps').innerHTML = Object.keys(label).map(k => `<li class="${st[k] || 'todo'}">${esc(label[k])}</li>`).join('');
  const last = job.savedIds[job.savedIds.length - 1];
  $('#an-actions').innerHTML = job.running
    ? `<button class="btn" data-act="stop">Parar análise</button><button class="btn btn-soft" data-act="partial"${job.rec && job.rec.evals.length > 1 ? '' : ' disabled'}>Ver resultado parcial</button>`
    : `${last ? `<a class="btn btn-primary btn-display" href="#/partida/${last}">Ver partida</a>` : ''}<a class="btn" href="#/nova">Nova análise</a>${job.savedIds.length > 1 ? '<a class="btn" href="#/partidas">Livro de partidas</a>' : ''}`;
  $('#an-err').textContent = job.error || '';
  // tabuleiro e gráfico
  if (g && job.rec) {
    const ev = job.rec.evals, p = Math.max(0, Math.min(ev.length - 1, g.fens.length - 1));
    const m = p > 0 ? g.moves[p - 1] : null;
    $('#an-board').innerHTML = boardSVG(g.fens[p], { last: m, coords: state.settings.coords });
    const e = ev[p];
    $('#an-evalbar i').style.height = (e ? winPct(cpOf(e)) : 50) + '%';
    $('#an-cap').textContent = m ? `Posição ${p} · ${Math.ceil(p / 2)}${m.color === 'w' ? '.' : '…'} ${m.san} · ${fmtEval(e)}` : 'Posição inicial';
    $('#an-prev').textContent = `${ev.length} de ${g.fens.length} posições`;
    const box = $('#an-chart');
    let rows = [];
    try { rows = analyzeRecord(job.rec).rows; } catch (err) { /* parcial */ }
    box.innerHTML = chartSVG(ev.map(cpOf), g.fens.length, rows, null, { w: box.clientWidth || 600, h: 100, short: true });
  } else {
    $('#an-board').innerHTML = boardSVG(new Chess().fen(), { coords: state.settings.coords });
  }
}

/* ---------- Revisão da partida ---------- */
/* Estado da revisão. rv.var = null (seguindo a partida) ou uma variante de lances testados:
   { base: lance da partida de onde saiu, nodes: [{ san, lan, from, to, color, fen, grade }], idx: posição atual (0 = base) }.
   rv.cache: avaliações conhecidas por posição (chave fkey), da partida e da análise ao vivo. */
const rv = { id: null, ply: 0, flip: false, var: null, cache: new Map() };
/* Stockfish da análise ao vivo (criado ao abrir uma partida, encerrado ao sair dela). */
let liveSF = null;
/* Chave de posição: peças, vez, roques e en passant (ignora os contadores de lances). */
const fkey = fen => fen.split(' ').slice(0, 4).join(' ');

function viewPartida(app, route) {
  const id = route.parts[1], tab = route.parts[2] === 'detalhes' ? 'detalhes' : 'revisao';
  const live = id === 'atual';
  const rec = live ? job.rec : state.games.find(g => g.id === id);
  if (!rec) {
    app.innerHTML = `<div class="empty"><h3>Partida não encontrada</h3><p>Ela pode ter sido excluída do livro.</p><a class="btn btn-primary" href="#/partidas">Livro de partidas</a></div>`;
    return;
  }
  let a = null;
  try { a = live ? analyzeRecord(rec) : getAnalysis(rec); } catch (e) { a = null; }
  if (!a) {
    app.innerHTML = `<div class="empty"><h3>Não foi possível abrir esta partida</h3><p>O PGN salvo está inválido.</p><a class="btn" href="#/partidas">Voltar</a></div>`;
    return;
  }
  const { g, ev, rows, S } = a;
  const nPos = g.fens.length - 1;
  if (rv.id !== id) {
    rv.id = id;
    rv.ply = 0;
    rv.var = null;
    rv.cache = new Map();
    const mineBlack = rec.side === 'b' || (isMe(g.headers.Black) && !isMe(g.headers.White));
    rv.flip = state.settings.orientation === 'mine' && mineBlack;
  }
  rv.ply = Math.max(0, Math.min(nPos, rv.ply));
  // Lances testados só existem na aba Revisão; em Detalhes volta para o lance de onde a variante saiu.
  if (tab === 'detalhes' && rv.var) { rv.ply = rv.var.base; rv.var = null; }
  // Avaliações conhecidas por posição (as da partida + as calculadas ao vivo)
  g.fens.forEach((f, i) => { if (ev[i] && !rv.cache.has(fkey(f))) rv.cache.set(fkey(f), ev[i]); });
  const h = g.headers;
  const hasClock = g.moves.some(m => m.clk != null);
  const keyPlies = rows.map((r, i) => (KEY_CLASSES.includes(r.cls) ? i + 1 : null)).filter(v => v != null);

  app.className = 'app wide';
  app.innerHTML = `<div class="review">
    <div class="board-col">
      <div class="player-strip" id="ps-top"></div>
      <div class="board-row"${state.settings.evalbar ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}>
        <div class="evalbar" id="rv-evalbar"${state.settings.evalbar ? '' : ' hidden'}><i></i><small></small></div>
        <div class="board-wrap"><div id="rv-board"></div></div>
      </div>
      <div class="player-strip" id="ps-bot"></div>
    </div>
    <div class="panel">
      <div class="tabs" role="tablist">
        <a class="tab-back" href="#/partidas" aria-label="Voltar ao livro de partidas" title="Livro de partidas">${icon('back')}</a>
        <a role="tab" class="tab" href="#/partida/${esc(id)}" aria-selected="${tab === 'revisao'}">${icon('review')}<span>Revisão</span></a>
        <a role="tab" class="tab" href="#/partida/${esc(id)}/detalhes" aria-selected="${tab === 'detalhes'}">${icon('info')}<span>Detalhes</span></a>
      </div>
      ${live ? `<p class="small muted">${job.running ? `Resultado parcial · análise em andamento (${jobPct()}%) · <a href="#/analisando">ver progresso</a>` : 'Resultado parcial da última análise.'}</p>` : ''}
      <div id="rv-content" class="panel"></div>
      <div class="playback">
        <div class="ctrls">
          <button class="ctrl" data-go="first" title="Início (Home)" aria-label="Início">${icon('first')}</button>
          <button class="ctrl" data-go="prevKey" title="Lance-chave anterior" aria-label="Lance-chave anterior">${icon('prevKey')}</button>
          <button class="ctrl" data-go="prev" title="Lance anterior (←)" aria-label="Lance anterior">${icon('prev')}</button>
          <button class="ctrl" data-go="next" title="Próximo lance (→)" aria-label="Próximo lance">${icon('next')}</button>
          <button class="ctrl" data-go="nextKey" title="Próximo lance-chave" aria-label="Próximo lance-chave">${icon('nextKey')}</button>
          <button class="ctrl" data-go="last" title="Fim (End)" aria-label="Fim">${icon('last')}</button>
        </div>
        <div class="tools">
          <button class="tool" data-tool="tab" title="${tab === 'revisao' ? 'Ver detalhes' : 'Ver revisão'}" aria-label="Alternar aba">${icon('chart')}</button>
          <button class="tool" data-tool="flip" title="Girar tabuleiro" aria-label="Girar tabuleiro">${icon('flip')}</button>
          <button class="tool" data-tool="pgn" title="Baixar PGN" aria-label="Baixar PGN">${icon('download')}</button>
          <button class="tool" data-tool="theme" title="Trocar tema do tabuleiro" aria-label="Trocar tema do tabuleiro">${icon('theme')}</button>
        </div>
      </div>
    </div>
  </div>`;

  const content = $('#rv-content');
  if (tab === 'revisao') {
    content.innerHTML = `
      <div class="cur-moves" id="rv-cur"></div>
      <div class="opening-line">${icon('info')}<span>${esc(g.opening)}${g.bookLen ? ` · teoria até o lance ${Math.ceil(g.bookLen / 2)}` : ''}${rec.depth ? ` · profundidade ${rec.depth}` : ''}</span></div>
      <div class="live" id="rv-live">
        <div class="live-head"><span class="live-dot" id="live-dot"></span><h3>Stockfish ao vivo</h3><span class="small muted num" id="live-depth"></span>
          <label class="switch"><input type="checkbox" id="live-toggle"${state.settings.live !== false ? ' checked' : ''} aria-label="Stockfish ao vivo"><span></span></label></div>
        <div class="live-lines" id="live-lines"></div>
      </div>
      <div class="verdict" id="rv-verdict"></div>
      <button class="btn btn-primary btn-block btn-key" id="rv-key"${keyPlies.length ? '' : ' disabled'}>${icon('key')} ${keyPlies.length ? 'Próximo lance-chave' : 'Nenhum erro encontrado'}</button>
      <div class="history" id="rv-hist">${historyHTML(g, rows)}</div>`;
  } else {
    content.innerHTML = detailsHTML(rec, a);
  }

  const canPlay = tab === 'revisao'; // lances testados só na aba Revisão
  const gradeDepth = rec.depth || 12; // mesma profundidade da análise, para as notas serem comparáveis
  const liveOn = () => state.settings.live !== false;
  const ui = {
    sel: null, targets: [], drag: null, hover: null, returning: null, dropped: false, // jogar no tabuleiro
    marks: { squares: [], arrows: [] }, rdrag: null, // marcações do botão direito
    shownFen: null, badgeKey: '', // o que está desenhado (para animar a próxima mudança)
    live: null, liveKey: null, liveDone: false, arrow: null, error: null,
  };

  /* ---------- Posição exibida ---------- */
  const varFen = i => (i === 0 ? g.fens[rv.var.base] : rv.var.nodes[i - 1].fen);
  const curFen = () => (rv.var ? varFen(rv.var.idx) : g.fens[rv.ply]);
  const shownPly = () => (rv.var ? rv.var.base : rv.ply); // lance da partida em destaque

  /* Nota de um lance testado: precisa da avaliação antes e depois (na profundidade da análise). */
  const gradeNode = k => {
    const n = rv.var.nodes[k - 1];
    if (!n.grade) {
      const before = rv.cache.get(fkey(varFen(k - 1))), after = rv.cache.get(fkey(n.fen));
      if (before && after) n.grade = classifyMove(before, after, n.color, n.lan);
    }
    return n.grade || null;
  };
  /* Avaliação da posição atual: ao vivo quando houver, senão a guardada. */
  const currentEval = () => {
    const key = fkey(curFen());
    if (!rv.var && ev[rv.ply]) return ev[rv.ply];
    if (ui.live && ui.liveKey === key && ui.live.lines[0]) return ui.live.lines[0].ev;
    return rv.cache.get(key) || null;
  };
  const liveBest = () => {
    const key = fkey(curFen());
    if (ui.live && ui.liveKey === key && ui.live.lines[0]) return ui.live.lines[0].pv[0];
    const c = rv.cache.get(key);
    return c ? c[2] : null;
  };

  const strip = c => {
    const name = nameOf(h, c), elo = c === 'w' ? h.WhiteElo : h.BlackElo;
    let clk = null;
    for (let i = shownPly() - 1; i >= 0; i--) { const m = g.moves[i]; if (m.color === c && m.clk != null) { clk = m.clk; break; } }
    if (clk == null && hasClock) { const tc = (h.TimeControl || '').match(/^(\d+)/); clk = tc ? +tc[1] : null; }
    const initials = name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || (c === 'w' ? 'BR' : 'PR');
    return `<div class="player"><span class="avatar">${esc(initials)}</span><span class="pname">${esc(name)}</span>${elo && elo !== '?' ? `<span class="pelo">(${esc(elo)})</span>` : ''}${isMe(name) || rec.side === c ? '<span class="tag t-you">você</span>' : ''}</div>
      <span class="clock${clk == null ? ' no-clock' : ''}">${icon('clock')}${fmtClock(clk)}</span>`;
  };

  const drawBoard = () => {
    let last = null, best = null, badge = null;
    if (rv.var) {
      const i = rv.var.idx, n = i > 0 ? rv.var.nodes[i - 1] : null, base = rv.var.base;
      last = n || (base > 0 ? g.moves[base - 1] : null);
      if (n) { const gr = gradeNode(i); if (gr) badge = { sq: n.to, cls: gr.cls }; }
      else if (base > 0 && rows[base - 1]) badge = { sq: last.to, cls: rows[base - 1].cls };
      best = liveBest();
    } else {
      const ply = rv.ply, m = ply > 0 ? g.moves[ply - 1] : null, e = ev[ply], row = ply > 0 ? rows[ply - 1] : null;
      last = m; best = e ? e[2] : null;
      badge = m && row ? { sq: m.to, cls: row.cls } : null;
    }
    ui.arrow = best;
    const fen = curFen();
    // Animação: só quando a posição mudou por um lance (à frente ou voltando)
    const anim = animFor(ui.shownFen, fen);
    if (anim && ui.dropped) anim.settle = true; // soltou arrastando: a peça já está no destino
    ui.dropped = false;
    ui.shownFen = fen;
    // O selo só "pula" quando muda; redesenhos por seleção ou arraste não repetem a animação
    const badgeKey = badge ? fkey(fen) + badge.sq + badge.cls : '';
    const popBadge = badgeKey !== ui.badgeKey;
    ui.badgeKey = badgeKey;
    const rd = ui.rdrag, dragging = ui.drag && ui.drag.moved;
    const marks = {
      squares: ui.marks.squares,
      arrows: rd && rd.to !== rd.from ? [...ui.marks.arrows, { from: rd.from, to: rd.to, color: rd.color || 'o', preview: true }] : ui.marks.arrows,
    };
    $('#rv-board').innerHTML = boardSVG(fen, {
      flip: rv.flip, last, best: state.settings.arrow ? best : null, coords: state.settings.coords, badge, popBadge,
      playable: canPlay, sel: ui.sel, targets: ui.targets, marks,
      held: ui.drag ? ui.drag.from : ui.returning, hover: dragging ? ui.hover : null,
    });
    if (anim) animateBoard($('#rv-board svg'), anim, rv.flip);
  };
  /* Lance que leva de uma posição à outra (ou null). */
  const moveBetween = (fromFen, toFen) => {
    const c = new Chess(fromFen), k = fkey(toFen);
    for (const m of c.moves({ verbose: true })) {
      c.move({ from: m.from, to: m.to, promotion: m.promotion });
      const ok = fkey(c.fen()) === k;
      c.undo();
      if (ok) return m;
    }
    return null;
  };
  /* Dados da animação entre a posição desenhada antes e a nova (peça, captura, roque). */
  const animFor = (prev, next) => {
    if (!prev || fkey(prev) === fkey(next)) return null;
    let m = moveBetween(prev, next), reverse = false;
    if (!m) { m = moveBetween(next, prev); reverse = true; }
    if (!m) return null; // saltou vários lances: sem animação
    const rank = m.color === 'w' ? '1' : '8';
    return {
      from: m.from, to: m.to, reverse,
      captured: m.captured ? { sq: m.flags.includes('e') ? m.to[0] + m.from[1] : m.to, piece: (m.color === 'w' ? 'b' : 'w') + m.captured.toUpperCase() } : null,
      rook: m.flags.includes('k') ? { from: 'h' + rank, to: 'f' + rank } : m.flags.includes('q') ? { from: 'a' + rank, to: 'd' + rank } : null,
    };
  };

  const setEvalbar = e => {
    const bar = $('#rv-evalbar');
    const wp = e ? winPct(cpOf(e)) : 50;
    bar.classList.toggle('flip', rv.flip);
    $('i', bar).style.height = wp + '%';
    const lab = $('small', bar), whiteAdv = wp >= 50, atBottom = whiteAdv !== rv.flip;
    lab.textContent = e ? fmtEval(e).replace('+', '') : '';
    lab.style.top = atBottom ? 'auto' : '4px';
    lab.style.bottom = atBottom ? '4px' : 'auto';
    lab.style.color = whiteAdv ? 'var(--green-900)' : '#fff';
  };

  /* ---------- Variante (lances testados) ---------- */
  const varLineHTML = () => {
    const v = rv.var, bm = v.base > 0 ? g.moves[v.base - 1] : null;
    const from = bm ? `${moveNum(v.base, bm.color)} ${esc(bm.san)}` : 'posição inicial';
    let moves = '';
    v.nodes.forEach((n, i) => {
      const ply = v.base + i + 1;
      const num = n.color === 'w' ? `${Math.ceil(ply / 2)}.` : i === 0 ? `${Math.ceil(ply / 2)}…` : '';
      const gr = n.grade;
      moves += `${num ? `<em>${num}</em>` : ''}<button class="mv${v.idx === i + 1 ? ' on' : ''}" data-v="${i + 1}">${clsDot(gr)}${esc(n.san)}${gr && CLS_SYM[gr.cls] ? `<sup class="s-${gr.cls}">${CLS_SYM[gr.cls]}</sup>` : ''}</button>`;
    });
    return `<div class="var-head"><span class="small muted">Testando a partir de <b>${from}</b></span><button class="btn btn-soft btn-sm" data-act="exit-var">${icon('back')} Voltar à partida</button></div>
      <div class="var-moves">${moves || '<span class="small muted">Mova uma peça no tabuleiro.</span>'}</div>`;
  };
  const varVerdictHTML = () => {
    const v = rv.var;
    if (v.idx === 0) {
      return `<div class="verdict-head"><span class="vbadge">${icon('pawn')}</span><h3>Teste seus lances</h3></div>
        <p class="desc">Clique ou arraste uma peça para jogar. Cada lance é avaliado como na análise da partida.</p>`;
    }
    const n = v.nodes[v.idx - 1], num = moveNum(v.base + v.idx, n.color), gr = gradeNode(v.idx);
    if (!gr) {
      return `<div class="verdict-head"><span class="vbadge">…</span><h3>${num} ${esc(n.san)}</h3></div>
        <p class="desc">${liveOn() ? 'Avaliando o lance…' : 'Ligue o Stockfish ao vivo para avaliar este lance.'}</p>`;
    }
    const before = rv.cache.get(fkey(varFen(v.idx - 1))), after = rv.cache.get(fkey(n.fen));
    return verdictCard({ cls: gr.cls, num, san: n.san, bs: uciToSan(varFen(v.idx - 1), gr.best), e0: before, e1: after, acc: gr.acc, wb: gr.wb, wa: gr.wa, tested: true });
  };

  /* Joga um lance a partir da posição exibida. Segue a partida se for o próximo lance dela. */
  const doMove = (from, to, promo) => {
    const c = new Chess(curFen());
    const piece = c.get(from);
    if (!piece) return false;
    if (!promo && piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      if (!c.moves({ square: from, verbose: true }).some(m => m.to === to)) return false;
      askPromotion(piece.color).then(p => { if (p) doMove(from, to, p); else drawBoard(); });
      return true;
    }
    const mv = c.move({ from, to, promotion: promo || 'q' });
    if (!mv) return false;
    const lan = from + to + (mv.promotion || '');
    const base = rv.var ? rv.var.base : rv.ply;
    const atGame = !rv.var || rv.var.idx === 0;
    if (atGame && base < nPos && g.moves[base].lan === lan) { go(base + 1); return true; }
    if (!rv.var) rv.var = { base: rv.ply, nodes: [], idx: 0 };
    else {
      const next = rv.var.nodes[rv.var.idx];
      if (next && next.lan === lan) { varGo(rv.var.idx + 1); return true; }
      rv.var.nodes.length = rv.var.idx; // novo lance substitui o resto da variante
    }
    const fen = c.fen();
    if (c.in_checkmate()) rv.cache.set(fkey(fen), [c.turn() === 'w' ? -10000 : 10000, null, null]);
    else if (c.game_over()) rv.cache.set(fkey(fen), [0, null, null]);
    rv.var.nodes.push({ san: mv.san, lan, from, to, color: mv.color, fen });
    rv.var.idx = rv.var.nodes.length;
    refresh();
    return true;
  };
  const askPromotion = color => new Promise(res => {
    const el = document.createElement('div');
    el.className = 'promo';
    el.innerHTML = `<div class="promo-box glass" role="dialog" aria-label="Promover o peão para">${['q', 'r', 'b', 'n'].map(p =>
      `<button type="button" data-p="${p}" aria-label="${{ q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }[p]}"><img src="${PIECES[color + p.toUpperCase()]}" alt=""></button>`).join('')}</div>`;
    const done = p => { el.remove(); res(p); };
    el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); done(b ? b.dataset.p : null); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } });
    $('.board-wrap', app).appendChild(el);
    $('button', el).focus();
  });

  /* ---------- Stockfish ao vivo ---------- */
  const pvSan = (fen, pv) => {
    const c = new Chess(fen);
    let n = +fen.split(' ')[5] || 1, out = '';
    for (const [i, u] of pv.slice(0, 10).entries()) {
      const white = c.turn() === 'w';
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
      if (!m) break;
      if (white) out += `<em>${n}.</em> `; else if (i === 0) out += `<em>${n}…</em> `;
      out += esc(m.san) + ' ';
      if (!white) n++;
    }
    return out.trim();
  };
  const paintLive = () => {
    const box = $('#live-lines');
    if (!box) return;
    const on = liveOn(), c = new Chess(curFen());
    const thinking = on && !c.game_over() && !ui.error && !ui.liveDone;
    $('#live-dot').classList.toggle('on', thinking);
    $('#live-depth').textContent = on && ui.live && ui.liveKey === fkey(curFen()) ? `prof. ${ui.live.depth}` : '';
    let body;
    if (!on) body = '<p class="small muted">Ligue para ver as melhores continuações enquanto testa lances.</p>';
    else if (c.game_over()) body = `<p class="small muted">${c.in_checkmate() ? 'Xeque-mate.' : 'Empate.'} Não há lances para analisar.</p>`;
    else if (ui.error) body = `<p class="small err">Não foi possível carregar o Stockfish: ${esc(ui.error)}</p>`;
    else if (!ui.live || ui.liveKey !== fkey(curFen()) || !ui.live.lines.length) {
      body = `<p class="small muted">${liveSF && liveSF.engine && liveSF.engine.kind ? 'Calculando…' : 'Carregando o Stockfish…'}</p>`;
    } else {
      body = ui.live.lines.map(l => `<button type="button" class="pv-line" data-pv="${esc(l.pv[0])}" title="Jogar ${esc(uciToSan(curFen(), l.pv[0]) || '')}"><b>${fmtEval(l.ev)}</b><span>${pvSan(curFen(), l.pv)}</span></button>`).join('');
    }
    box.innerHTML = body;
  };
  let raf = 0;
  const schedulePaint = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      paintLive();
      if (rv.var) setEvalbar(currentEval());
      if (rv.var && !ui.drag && liveBest() !== ui.arrow) drawBoard();
    });
  };
  /* Uma avaliação nova pode completar a nota do lance testado. */
  const afterCache = () => {
    if (!rv.var || rv.var.idx === 0) return;
    const had = !!rv.var.nodes[rv.var.idx - 1].grade;
    if (had || !gradeNode(rv.var.idx)) return;
    $('#rv-verdict').innerHTML = varVerdictHTML();
    $('#rv-cur').innerHTML = varLineHTML();
    if (!ui.drag) drawBoard();
  };
  const startLive = () => {
    if (!canPlay) return;
    const fen = curFen(), key = fkey(fen);
    ui.live = null; ui.liveKey = key; ui.liveDone = false;
    if (!liveOn() || new Chess(fen).game_over()) { if (liveSF) liveSF.stop(); paintLive(); return; }
    if (!liveSF) liveSF = new LiveAnalyzer({ lines: 3, maxDepth: 26 });
    const pre = [];
    if (rv.var && rv.var.idx > 0) { const bf = varFen(rv.var.idx - 1); if (!rv.cache.has(fkey(bf))) pre.push(bf); }
    paintLive();
    liveSF.analyze(fen, {
      pre, preDepth: gradeDepth,
      onPre: (f, e) => { rv.cache.set(fkey(f), e); afterCache(); },
      onInfo: info => {
        if (ui.liveKey !== key) return;
        ui.live = info;
        if (info.depth >= gradeDepth && info.lines[0] && !rv.cache.has(key)) { rv.cache.set(key, info.lines[0].ev); afterCache(); }
        schedulePaint();
      },
    }).then(() => { if (ui.liveKey === key) ui.liveDone = true; schedulePaint(); }).catch(err => { ui.error = err.message || String(err); paintLive(); });
  };

  /* ---------- Navegação ---------- */
  const refresh = () => {
    ui.sel = null; ui.targets = [];
    if (fkey(curFen()) !== fkey(ui.shownFen || '')) ui.marks = { squares: [], arrows: [] }; // marcações valem para uma posição
    drawBoard();
    $('#ps-top').innerHTML = strip(rv.flip ? 'w' : 'b');
    $('#ps-bot').innerHTML = strip(rv.flip ? 'b' : 'w');
    setEvalbar(currentEval());
    const ply = shownPly(), v = rv.var;
    const dis = v
      ? { first: false, prev: false, next: v.idx >= v.nodes.length, last: v.idx >= v.nodes.length }
      : { first: ply === 0, prev: ply === 0, next: ply === nPos, last: ply === nPos };
    dis.prevKey = !keyPlies.some(k => k < ply);
    dis.nextKey = !keyPlies.some(k => k > ply);
    for (const [k, d] of Object.entries(dis)) { const b = $(`[data-go="${k}"]`); if (b) b.disabled = d; }
    if (tab === 'revisao') {
      $('#rv-cur').innerHTML = v ? varLineHTML() : curMovesHTML(g, rows, ply);
      $('#rv-verdict').innerHTML = v ? varVerdictHTML() : verdictHTML(a, ply);
      for (const b of $$('#rv-hist .mv.on')) b.classList.remove('on');
      const cur = $(`#rv-hist .mv[data-i="${ply}"]`);
      if (cur) {
        cur.classList.add('on');
        const box = $('#rv-hist'), top = cur.offsetTop - box.offsetTop;
        if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 2;
      }
      startLive();
    } else drawDetailsChart(a, ply);
  };
  /* go: navega na partida (sai da variante); varGo: navega dentro da variante. */
  const go = p => { rv.var = null; rv.ply = Math.max(0, Math.min(nPos, p)); refresh(); };
  const varGo = i => { rv.var.idx = Math.max(0, Math.min(rv.var.nodes.length, i)); refresh(); };
  const step = d => {
    if (!rv.var) return go(rv.ply + d);
    if (d < 0 && rv.var.idx === 0) return go(rv.var.base);
    varGo(rv.var.idx + d);
  };

  const nextKey = () => keyPlies.find(k => k > shownPly()) ?? keyPlies[0];
  $('.review', app).addEventListener('click', e => {
    const mv = e.target.closest('.mv[data-i]');
    if (mv) return go(+mv.dataset.i);
    const vm = e.target.closest('.mv[data-v]');
    if (vm) return varGo(+vm.dataset.v);
    if (e.target.closest('[data-act="exit-var"]')) return go(rv.var ? rv.var.base : rv.ply);
    const pv = e.target.closest('[data-pv]');
    if (pv) { const u = pv.dataset.pv; return doMove(u.slice(0, 2), u.slice(2, 4), u[4]); }
    const c = e.target.closest('[data-go]');
    if (c) {
      const act = c.dataset.go, ply = shownPly();
      if (act === 'first') go(0);
      else if (act === 'prev') step(-1);
      else if (act === 'next') step(1);
      else if (act === 'last') { if (rv.var) varGo(rv.var.nodes.length); else go(nPos); }
      else if (act === 'nextKey') { const k = keyPlies.find(k2 => k2 > ply); if (k != null) go(k); }
      else if (act === 'prevKey') { const k = [...keyPlies].reverse().find(k2 => k2 < ply); if (k != null) go(k); }
      return;
    }
    if (e.target.closest('#rv-key')) { const k = nextKey(); if (k != null) go(k); return; }
    const t = e.target.closest('[data-tool]');
    if (t) {
      const tool = t.dataset.tool;
      if (tool === 'tab') location.hash = `#/partida/${id}${tab === 'revisao' ? '/detalhes' : ''}`;
      else if (tool === 'flip') { rv.flip = !rv.flip; refresh(); }
      else if (tool === 'pgn') downloadFile(`${nameOf(h, 'w')}-vs-${nameOf(h, 'b')}.pgn`.replace(/[^\w.\-]+/g, '_'), rec.pgn, 'application/x-chess-pgn');
      else if (tool === 'theme') {
        const order = BOARD_THEMES.map(t => t[0]);
        state.settings.theme = order[(order.indexOf(state.settings.theme) + 1) % order.length];
        saveSettings();
        toast('Tema do tabuleiro: ' + Object.fromEntries(BOARD_THEMES)[state.settings.theme]);
      }
    }
  });
  $('.review', app).addEventListener('change', e => {
    if (e.target.id !== 'live-toggle') return;
    state.settings.live = e.target.checked;
    store.set('xa-settings', state.settings);
    if (!e.target.checked && liveSF) liveSF.stop();
    startLive();
    if (rv.var) $('#rv-verdict').innerHTML = varVerdictHTML();
  });

  /* ---------- Tabuleiro: jogar (clicar ou arrastar) e marcar com o botão direito ---------- */
  const boardEl = $('#rv-board');
  const sqAt = (x, y) => {
    const svg = $('svg', boardEl);
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const col = Math.floor(((x - r.left) / r.width) * 8), row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return FILES[rv.flip ? 7 - col : col] + (8 - (rv.flip ? 7 - row : row));
  };
  const select = sq => {
    const c = new Chess(curFen()), p = sq && c.get(sq);
    if (!p || p.color !== c.turn()) { ui.sel = null; ui.targets = []; return false; }
    ui.sel = sq;
    const seen = new Set();
    ui.targets = c.moves({ square: sq, verbose: true })
      .filter(m => !seen.has(m.to) && seen.add(m.to))
      .map(m => ({ sq: m.to, capture: !!m.captured }));
    return true;
  };
  const tryMove = (from, to) => { ui.sel = null; ui.targets = []; if (!doMove(from, to)) { ui.dropped = false; drawBoard(); } };

  /* Marcações: Shift = verde, Ctrl/⌘ = vermelho, Alt = azul; sem tecla, seta laranja e casa vermelha.
     Repetir a mesma marcação com a mesma cor apaga; com outra cor, troca a cor. */
  const markColor = e => (e.shiftKey ? 'g' : e.ctrlKey || e.metaKey ? 'r' : e.altKey ? 'b' : null);
  const toggleMark = (from, to, color) => {
    const list = from === to ? ui.marks.squares : ui.marks.arrows;
    const c = color || (from === to ? 'r' : 'o');
    const i = list.findIndex(m => (from === to ? m.sq === from : m.from === from && m.to === to));
    if (i >= 0 && list[i].color === c) list.splice(i, 1);
    else if (i >= 0) list[i].color = c;
    else list.push(from === to ? { sq: from, color: c } : { from, to, color: c });
  };

  /* ---------- Peça segurada ----------
     É pega no próprio clique (sem esperar o mouse andar) e segue o cursor a cada quadro.
     Duas camadas: o contêiner só anda (posição), a imagem dentro só cresce e balança;
     assim uma animação nunca segura a outra. Durante o arraste o tabuleiro não é
     redesenhado: só a seleção e o contorno da casa mudam (paintSelection / setHoverSquare). */
  const EASE_OUT = 'cubic-bezier(.2, .8, .25, 1)';
  const LIFT = 1.12; // quanto a peça cresce no ar
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const boardSvg = () => $('svg', boardEl);
  const squareCenter = sq => {
    const r = boardSvg().getBoundingClientRect(), s = r.width / 8, p = sqXY(sq);
    return { x: r.left + ((rv.flip ? 7 - p.f : p.f) + 0.5) * s, y: r.top + ((rv.flip ? 7 - p.r : p.r) + 0.5) * s };
  };
  const repaintSelection = () => paintSelection(boardSvg(), { flip: rv.flip, sel: ui.sel, targets: ui.targets, held: ui.drag ? ui.drag.from : ui.returning });
  const at = (d, x, y) => `translate3d(${x - d.size / 2}px, ${y - d.size / 2}px, 0)`;

  const startGhost = (d, e) => {
    d.size = boardSvg().getBoundingClientRect().width / 8;
    const p = new Chess(curFen()).get(d.from);
    d.ghost = document.createElement('div');
    d.ghost.className = 'drag-ghost';
    d.ghost.style.width = d.ghost.style.height = d.size + 'px';
    d.img = Object.assign(document.createElement('img'), { src: PIECES[p.color + p.type.toUpperCase()], alt: '' });
    d.ghost.appendChild(d.img);
    // Começa exatamente sobre a casa e "encaixa" no cursor em poucos quadros, sem travar o movimento
    const c = squareCenter(d.from);
    d.px = e.clientX; d.py = e.clientY; d.lastX = d.px;
    d.offX = c.x - d.px; d.offY = c.y - d.py;
    d.scale = 1; d.ang = 0; d.angV = calm ? 0 : 2.2; // um leve "tranco" ao levantar
    d.t0 = performance.now();
    d.ghost.style.transform = at(d, c.x, c.y);
    document.body.appendChild(d.ghost);
    document.body.classList.add('dragging');
    d.alive = true;
    let last = performance.now();
    const frame = now => {
      if (!d.alive) return;
      // k = quadros de 60 Hz que se passaram: a física fica igual em telas de 60, 120 ou 144 Hz
      const k = Math.min(4, Math.max(0.25, (now - last) / (1000 / 60)));
      last = now;
      // posição: segue o cursor; o deslocamento inicial some rápido (~100 ms)
      const f = Math.pow(0.5, k);
      d.offX *= f; d.offY *= f;
      d.ghost.style.transform = at(d, d.px + d.offX, d.py + d.offY);
      // crescer ao levantar
      d.scale += (LIFT - d.scale) * (1 - Math.pow(0.65, k));
      if (!calm) {
        // balanço: uma mola puxada pela velocidade horizontal (a peça "fica para trás", como pendurada)
        const vx = (d.px - d.lastX) / k; d.lastX = d.px;
        const target = Math.max(-16, Math.min(16, vx * 0.9));
        d.angV += (target - d.ang) * 0.16 * k;
        d.angV *= Math.pow(0.74, k);
        d.ang += d.angV * k;
      }
      // e um vaivém bem leve enquanto está no ar
      const sway = calm ? 0 : Math.sin((now - d.t0) / 260) * 1.6;
      d.img.style.transform = `scale(${d.scale.toFixed(3)}) rotate(${(d.ang + sway).toFixed(2)}deg)`;
      d.raf = requestAnimationFrame(frame);
    };
    d.raf = requestAnimationFrame(frame);
  };
  const stopGhost = d => { d.alive = false; if (d.raf) cancelAnimationFrame(d.raf); };
  const removeGhost = d => { stopGhost(d); if (d.ghost) d.ghost.remove(); document.body.classList.remove('dragging'); };
  /* A peça volta deslizando para a casa de origem e "pousa" (perde o balanço). */
  const returnPiece = d => {
    stopGhost(d);
    const c = squareCenter(d.from);
    ui.returning = d.from;
    repaintSelection();
    d.img.animate([{ transform: d.img.style.transform }, { transform: 'scale(1) rotate(0deg)' }], { duration: 180, easing: EASE_OUT, fill: 'forwards' });
    const back = d.ghost.animate([{ transform: d.ghost.style.transform }, { transform: at(d, c.x, c.y) }], { duration: 180, easing: EASE_OUT, fill: 'forwards' });
    // Termina uma vez só: no fim da animação, por um tempo-limite, ou se outra peça for pega no meio
    let done = false, timer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      back.cancel();
      removeGhost(d);
      if (ui.returning === d.from) ui.returning = null;
      ui.finishReturn = null;
      repaintSelection();
    };
    timer = setTimeout(finish, 400);
    back.onfinish = finish;
    ui.finishReturn = finish;
  };
  /* Cancela o arraste (botão direito ou Esc enquanto segura a peça), como no chess.com:
     a peça volta para a origem e sai da seleção. O botão esquerdo continua apertado,
     mas os próximos movimentos são ignorados porque ui.drag fica vazio. */
  const cancelDrag = () => {
    const d = ui.drag;
    if (!d) return false;
    ui.drag = null; ui.hover = null;
    ui.sel = null; ui.targets = [];
    setHoverSquare(boardSvg(), null);
    ui.noMenuUntil = performance.now() + 800; // o clique direito não abre o menu do navegador
    returnPiece(d);
    return true;
  };
  // Durante o arraste o cursor pode estar fora do tabuleiro: o menu do botão direito é bloqueado na página toda
  const onMenu = e => { if (ui.drag || performance.now() < (ui.noMenuUntil || 0)) e.preventDefault(); };
  // Com o esquerdo apertado, o navegador não dispara pointerdown para o direito; o mousedown serve de reserva
  const onMouseDown = e => { if (e.button === 2 && ui.drag) { e.preventDefault(); cancelDrag(); } };
  document.addEventListener('contextmenu', onMenu, true);
  document.addEventListener('mousedown', onMouseDown, true);

  if (canPlay) {
    boardEl.addEventListener('contextmenu', e => e.preventDefault());
    boardEl.addEventListener('pointerdown', e => {
      if ($('.promo', app)) return;
      if (ui.finishReturn) ui.finishReturn(); // uma peça ainda voltando pousa na hora, e o clique novo vale
      const sq = sqAt(e.clientX, e.clientY);
      if (!sq) return;
      if (e.button === 2) { // botão direito: começa uma seta (arrastando) ou marca a casa (clicando)
        ui.rdrag = { from: sq, to: sq, color: markColor(e), id: e.pointerId };
        boardEl.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      const hadMarks = ui.marks.squares.length || ui.marks.arrows.length;
      ui.marks = { squares: [], arrows: [] }; // clique esquerdo apaga as marcações, como no chess.com
      if (ui.sel && ui.targets.some(t => t.sq === sq)) return tryMove(ui.sel, sq);
      const wasSel = ui.sel === sq;
      if (select(sq)) {
        ui.drag = { from: sq, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, wasSel };
        boardEl.setPointerCapture(e.pointerId);
        e.preventDefault();
        if (hadMarks) drawBoard(); else repaintSelection();
        startGhost(ui.drag, e); // a peça sai do tabuleiro já no clique
        return;
      }
      if (hadMarks) drawBoard(); else repaintSelection();
    });
    boardEl.addEventListener('pointermove', e => {
      const rd = ui.rdrag;
      if (rd && e.pointerId === rd.id) {
        const sq = sqAt(e.clientX, e.clientY) || rd.to;
        if (sq !== rd.to) { rd.to = sq; drawBoard(); }
        return;
      }
      const d = ui.drag;
      if (!d || e.pointerId !== d.id) return;
      // Outro botão apertado com o esquerdo (o direito chega aqui como mudança de botões): cancela
      if (e.buttons & 2) { cancelDrag(); return; }
      d.px = e.clientX; d.py = e.clientY; // o quadro seguinte usa a posição mais recente
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) d.moved = true;
      if (d.moved) {
        const sq = sqAt(e.clientX, e.clientY);
        if (sq !== ui.hover) { ui.hover = sq; setHoverSquare(boardSvg(), sq, rv.flip); }
      }
    });
    const endPointer = (e, cancel) => {
      const rd = ui.rdrag;
      if (rd && e.pointerId === rd.id) {
        ui.rdrag = null;
        if (!cancel) toggleMark(rd.from, sqAt(e.clientX, e.clientY) || rd.to, rd.color);
        drawBoard();
        return;
      }
      const d = ui.drag;
      if (!d || e.pointerId !== d.id) return;
      ui.drag = null; ui.hover = null;
      setHoverSquare(boardSvg(), null);
      if (d.moved) {
        const sq = cancel ? null : sqAt(e.clientX, e.clientY);
        if (sq && ui.targets.some(t => t.sq === sq)) { removeGhost(d); ui.dropped = true; return tryMove(d.from, sq); }
        return returnPiece(d); // soltou fora de um lance válido
      }
      // Foi só um clique: a peça volta para a casa e fica selecionada (ou sai da seleção se já estava)
      removeGhost(d);
      if (d.wasSel) { ui.sel = null; ui.targets = []; }
      repaintSelection();
    };
    boardEl.addEventListener('pointerup', e => endPointer(e, false));
    boardEl.addEventListener('pointercancel', e => endPointer(e, true));
  }

  const onKey = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('#modal-root').children.length || $('.promo', app)) return;
    if (ui.drag) { if (e.key === 'Escape') cancelDrag(); return; } // segurando uma peça: só o Esc vale
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(nPos); }
    else if (e.key === 'Escape') { ui.sel = null; ui.targets = []; ui.marks = { squares: [], arrows: [] }; drawBoard(); }
  };
  document.addEventListener('keydown', onKey);
  let ro = null;
  if (tab === 'detalhes') {
    const box = $('#rv-chart');
    const pick = ev2 => { const r = box.getBoundingClientRect(); go(Math.round(((ev2.clientX - r.left) / r.width) * nPos)); };
    box.addEventListener('pointerdown', ev2 => { pick(ev2); box.setPointerCapture(ev2.pointerId); });
    box.addEventListener('pointermove', ev2 => { if (ev2.buttons) pick(ev2); });
    ro = new ResizeObserver(() => drawDetailsChart(a, rv.ply));
    ro.observe(box);
  }
  cleanup = () => {
    document.removeEventListener('keydown', onKey);
    if (ro) ro.disconnect();
    if (raf) cancelAnimationFrame(raf);
    if (ui.drag && ui.drag.ghost) { ui.drag.alive = false; ui.drag.ghost.remove(); }
    document.body.classList.remove('dragging');
    document.removeEventListener('contextmenu', onMenu, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    if (liveSF) liveSF.stop();
  };
  if (tab === 'detalhes' && liveSF) liveSF.stop();
  refresh();
}

const moveNum = (ply, color) => `${Math.ceil(ply / 2)}${color === 'w' ? '.' : '…'}`;
function mvButton(g, rows, j) {
  const m = g.moves[j];
  if (!m) return '<span></span>';
  const r = rows[j];
  return `<button class="mv" data-i="${j + 1}">${clsDot(r)}${esc(m.san)}${r && CLS_SYM[r.cls] ? `<sup class="s-${r.cls}">${CLS_SYM[r.cls]}</sup>` : ''}</button>`;
}
/* Bolinha com a cor da classificação do lance. */
function clsDot(r) {
  return r ? `<i class="mk mk-${r.cls}" title="${CLS_LABEL[r.cls]}"></i>` : '';
}
function historyHTML(g, rows) {
  let out = '';
  for (let i = 0; i < g.moves.length; i += 2) out += `<div class="hrow"><em>${i / 2 + 1}.</em>${mvButton(g, rows, i)}${mvButton(g, rows, i + 1)}</div>`;
  return out || '<p class="small muted">Partida sem lances.</p>';
}
function curMovesHTML(g, rows, ply) {
  const n = Math.max(1, Math.ceil(ply / 2));
  const line = k => {
    if (k < 1 || (k - 1) * 2 >= g.moves.length) return '';
    const w = g.moves[(k - 1) * 2], b = g.moves[(k - 1) * 2 + 1];
    const sym = j => (rows[j] && CLS_SYM[rows[j].cls] ? ' ' + CLS_SYM[rows[j].cls] : '');
    const on = ply === (k - 1) * 2 + 1 || ply === (k - 1) * 2 + 2;
    const wi = (k - 1) * 2, bi = wi + 1;
    return `<div class="mline${on ? ' on' : ''}"><em>${k}.</em><span>${w ? clsDot(rows[wi]) + esc(w.san) + sym(wi) : ''}</span><span>${b ? clsDot(rows[bi]) + esc(b.san) + sym(bi) : ''}</span></div>`;
  };
  return line(n - 1) + line(n) || '<div class="mline"><em>—</em><span class="muted">Posição inicial</span><span></span></div>';
}
function verdictHTML(a, ply) {
  const { g, ev, rows } = a;
  const e = ev[ply];
  if (ply === 0) {
    const bs = e ? uciToSan(g.fens[0], e[2]) : null;
    return `<div class="verdict-head"><span class="vbadge">${icon('pawn')}</span><h3>Posição inicial</h3>${e ? `<span class="eval-pill">${fmtEval(e)}</span>` : ''}</div>
      <p class="desc">${e ? `Avaliação ${fmtEval(e)}${bs ? ` · o motor começaria com <b>${esc(bs)}</b>` : ''}.` : 'Ainda sem análise.'}</p>
      <p class="small faint">Use as setas ← → do teclado, os controles abaixo ou clique num lance para navegar. Para testar outra ideia, clique ou arraste uma peça no tabuleiro.</p>`;
  }
  const m = g.moves[ply - 1], r = rows[ply - 1], num = moveNum(ply, m.color);
  if (!r) return `<div class="verdict-head"><span class="vbadge">…</span><h3>${num} ${esc(m.san)}</h3></div><p class="desc">Ainda sem análise para este lance.</p>`;
  const mover = v => (m.color === 'w' ? winPct(v) : 100 - winPct(v));
  return verdictCard({
    cls: r.cls, num, san: m.san, bs: uciToSan(g.fens[ply - 1], r.best), e0: ev[ply - 1], e1: ev[ply],
    acc: r.acc, wb: mover(a.cps[ply - 1]), wa: mover(a.cps[ply]), spent: m.spent, lastBook: ply === g.bookLen,
  });
}
/* Cartão com o veredito de um lance (da partida ou testado no tabuleiro). */
function verdictCard({ cls, num, san, bs, e0, e1, acc, wb, wa, spent = null, lastBook = false, tested = false }) {
  const titles = {
    book: lastBook ? 'é o último lance teórico' : 'é um lance teórico',
    best: 'é o melhor lance', good: 'é um bom lance', inacc: 'é uma imprecisão', mistake: 'é um erro', blunder: 'é um erro grave',
  };
  const texts = {
    book: 'Lance conhecido da teoria de aberturas.',
    best: 'Exatamente o que o motor recomendava.',
    good: 'Mantém o equilíbrio da posição.',
    inacc: `Perde um pouco da vantagem.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
    mistake: `Deixa escapar boa parte da vantagem.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
    blunder: `Muda o rumo da partida.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
  };
  const badge = { book: icon('pawn'), best: '!', good: '✓', inacc: '?!', mistake: '?', blunder: '??' }[cls];
  const showCmp = bs && cls !== 'best' && cls !== 'book' && bs !== san;
  return `<div class="verdict-head"><span class="vbadge t-${cls}">${badge}</span><h3>${num} ${esc(san)} ${titles[cls]}</h3><span class="eval-pill">${fmtEval(e1)}</span></div>
    ${tested ? '<span class="small muted">Lance testado por você</span>' : ''}
    <p>${texts[cls]}</p>
    <p class="desc small">Avaliação ${fmtEval(e0)} → <b>${fmtEval(e1)}</b> · precisão do lance ${fmt0(acc)}%${spent != null ? ` · ${fmtClock(spent)} gastos` : ''}</p>
    <div class="compare">
      <span class="small muted">Chance de vitória de quem jogou</span>
      ${showCmp ? `<div class="cmp best"><span>Melhor: <b>${esc(bs)}</b></span><div class="bar"><i style="width:${wb.toFixed(1)}%"></i></div><b>${Math.round(wb)}%</b></div>` : ''}
      <div class="cmp${showCmp ? '' : ' best'}"><span>${tested ? 'Testado' : 'Jogado'}: <b>${esc(san)}</b></span><div class="bar"><i style="width:${wa.toFixed(1)}%"></i></div><b>${Math.round(wa)}%</b></div>
    </div>`;
}
function detailsHTML(rec, a) {
  const { g, S } = a, h = g.headers;
  const card = c => {
    const s = S[c], name = nameOf(h, c), elo = c === 'w' ? h.WhiteElo : h.BlackElo;
    return `<div class="sum-card">
      <div class="who"><span class="swatch ${c}"></span>${esc(name)}${elo && elo !== '?' ? `<span class="pelo">(${esc(elo)})</span>` : ''}</div>
      <div class="big">${fmt1(s.acc)}<small>% precisão</small></div>
      <div class="stack-sm">
        <div class="kv"><span>Perda média (ACPL)</span><b>${fmt0(s.acpl)}</b></div>
        <div class="kv"><span><i class="mk mk-book"></i>Lances teóricos</span><b>${s.book}</b></div>
        <div class="kv"><span><i class="mk mk-best"></i>Melhores lances</span><b>${s.best}</b></div>
        <div class="kv"><span><i class="mk mk-inacc"></i>Imprecisões</span><b>${s.inacc}</b></div>
        <div class="kv"><span><i class="mk mk-mistake"></i>Erros</span><b>${s.mistake}</b></div>
        <div class="kv"><span><i class="mk mk-blunder"></i>Erros graves</span><b>${s.blunder}</b></div>
        ${s.time != null ? `<div class="kv"><span>Tempo médio por lance</span><b>${fmtClock(s.time)}</b></div>` : ''}
      </div></div>`;
  };
  const pct = v => (v == null ? '—' : Math.round(v) + '%');
  const phase = k => `<div class="phase-row"><span class="muted">${PHASE_LABEL[k]}</span>
      <div class="bars"><div class="track"><i style="width:${S.w.ph[k] || 0}%"></i></div><div class="track b"><i style="width:${S.b.ph[k] || 0}%"></i></div></div>
      <b>${pct(S.w.ph[k])} · ${pct(S.b.ph[k])}</b></div>`;
  return `
    <div class="card stack" style="padding:20px;gap:12px">
      <div class="between"><h3 style="font-size:15px">Avaliação ao longo da partida</h3><span class="small muted" id="rv-chart-cap"></span></div>
      <div id="rv-chart"></div>
      <div class="legend"><span><i class="mk mk-inacc"></i>Imprecisão ?!</span><span><i class="mk mk-mistake"></i>Erro ?</span><span><i class="mk mk-blunder"></i>Erro grave ??</span><span class="faint">Clique ou arraste no gráfico para navegar</span></div>
    </div>
    <div class="game-title"><b>${esc(nameOf(h, 'w'))} × ${esc(nameOf(h, 'b'))}</b><span>${esc(h.Result || '*')} · ${esc(g.opening)}${h.Event && h.Event !== '?' ? ' · ' + esc(h.Event) : ''}${h.Date && !/\?/.test(h.Date) ? ' · ' + esc(fmtDate(h.Date)) : ''}${rec.depth ? ' · profundidade ' + rec.depth : ''}</span></div>
    <div class="sum-grid">${card('w')}${card('b')}</div>
    <div class="card stack" style="padding:16px;gap:10px">
      <div class="between"><h3 style="font-size:15px">Precisão por fase</h3><span class="legend"><span><i class="swatch w"></i>Brancas</span><span><i class="swatch b"></i>Pretas</span></span></div>
      ${phase('open')}${phase('mid')}${phase('end')}
    </div>`;
}
function drawDetailsChart(a, ply) {
  const box = $('#rv-chart');
  if (!box) return;
  box.innerHTML = chartSVG(a.cps, a.g.fens.length, a.rows, ply, { w: box.clientWidth || 520, h: 140 });
  const m = ply > 0 ? a.g.moves[ply - 1] : null;
  $('#rv-chart-cap').textContent = m ? `Lance atual: ${moveNum(ply, m.color)} ${m.san}` : 'Posição inicial';
}

/* ---------- Livro de partidas ---------- */
function viewPartidas(app, route) {
  if (route.params.has('q')) state.ui.q = route.params.get('q');
  app.innerHTML = `
    <header class="page-head"><h1>Livro de partidas</h1><p class="lead">Cada partida analisada fica salva aqui, com as avaliações lance a lance.</p></header>
    <div class="toolbar">
      <div class="input-icon">${icon('search')}<input id="q" class="input" type="search" placeholder="Buscar por jogador, abertura ou evento" value="${esc(state.ui.q)}"></div>
      <button class="btn" id="copy">${icon('copy')} Copiar base (JSON)</button>
    </div>
    <div id="book"></div>`;
  $('#q').addEventListener('input', e => { state.ui.q = e.target.value; renderBook(); });
  $('#copy').addEventListener('click', async () => {
    const json = JSON.stringify(sortedGames(), null, 1);
    try { await navigator.clipboard.writeText(json); toast('Base copiada para a área de transferência'); }
    catch (e) { downloadFile('livro-de-partidas.json', json, 'application/json'); toast('Base baixada como arquivo JSON'); }
  });
  $('#book').addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const r = state.games.find(g => g.id === del.dataset.del);
      if (!r) return;
      const ok = await confirmModal({
        title: 'Excluir partida?',
        text: `${r.headers.White || 'Brancas'} × ${r.headers.Black || 'Pretas'}${r.headers.Date ? ' (' + fmtDate(r.headers.Date) + ')' : ''} será removida do livro de partidas, junto com as avaliações lance a lance. Essa ação não pode ser desfeita.`,
        confirm: 'Excluir partida',
      });
      if (ok) { state.games = state.games.filter(g => g.id !== r.id); saveGames(); renderBook(); toast('Partida excluída'); }
      return;
    }
    const row = e.target.closest('[data-open]');
    if (row) location.hash = '#/partida/' + row.dataset.open;
  });
  renderBook();
}
function renderBook() {
  const box = $('#book');
  if (!box) return;
  const all = sortedGames();
  if (!all.length) {
    box.innerHTML = `<div class="empty"><h3>Seu livro ainda está vazio</h3><p>Analise uma partida e ela aparece aqui automaticamente.</p><a class="btn btn-primary btn-display" href="#/nova">Nova análise</a></div>`;
    return;
  }
  const q = state.ui.q.trim().toLowerCase();
  const list = all.filter(r => !q || [r.headers.White, r.headers.Black, r.opening, r.headers.Event].join(' ').toLowerCase().includes(q));
  const lastDate = new Date(all[0].createdAt || Date.now()).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  const who = n => (isMe(n) ? `<b>${esc(n)}</b>` : esc(n || '—'));
  box.innerHTML = `<div class="book-layout">
    <div>
      <div class="book-cover"><div class="page"></div><div class="page"></div>
        <div class="cover"><div><div class="kicker">Sua coleção</div><h2>Livro de partidas</h2></div>${icon('pawn', 'pawn')}
          <div class="count"><b>${String(all.length).padStart(2, '0')} partida${all.length > 1 ? 's' : ''}</b><span>analisadas e salvas</span></div></div>
      </div>
      <p class="book-meta">Última análise: ${esc(lastDate)}</p>
    </div>
    <div>
      <div class="tbl-card">
        <div class="tbl-head"><h2>Partidas analisadas <span class="pill">${String(all.length).padStart(2, '0')}</span></h2><span class="small faint">Sua base de partidas</span></div>
        <div class="tbl-scroll"><table>
          <thead><tr><th>Data</th><th>Brancas</th><th>Pretas</th><th>Resultado</th><th>Abertura</th><th class="n">Precisão B / P</th><th class="n">Ações</th></tr></thead>
          <tbody>${list.length ? list.map(r => {
            const h = r.headers, s = r.summary || {};
            return `<tr class="clickable" data-open="${esc(r.id)}"><td class="num">${esc(fmtDate(h.Date))}</td><td>${who(h.White)}</td><td>${who(h.Black)}</td><td>${esc(h.Result || '*')}</td><td>${esc(r.opening)}</td>
              <td class="n">${fmt1(s.w && s.w.acc)} / ${fmt1(s.b && s.b.acc)}</td>
              <td class="n"><div class="row-actions"><a class="btn btn-soft btn-sm" href="#/partida/${esc(r.id)}">Abrir</a><button class="btn btn-sm" data-del="${esc(r.id)}">Excluir</button></div></td></tr>`;
          }).join('') : '<tr><td colspan="7" class="muted" style="text-align:center">Nada encontrado para essa busca.</td></tr>'}</tbody>
        </table></div>
        <div class="tbl-foot"><span>Exibindo ${list.length} de ${all.length} partidas</span><span>Avaliações lance a lance</span></div>
      </div>
      <p class="note">${icon('info')} Abra uma partida para rever os lances e as avaliações.</p>
    </div>
  </div>`;
}

/* ---------- Estatísticas ---------- */
function scoreFor(result, side) {
  if (result === '1-0') return side === 'w' ? 1 : 0;
  if (result === '0-1') return side === 'b' ? 1 : 0;
  if (result === '1/2-1/2') return 0.5;
  return null;
}
function collectEntries(user) {
  const u = (user || '').trim().toLowerCase(), out = [];
  for (const rec of state.games) {
    if (!rec.summary) continue;
    const h = rec.headers || {};
    let sides;
    if (u) sides = ['w', 'b'].filter(c => String((c === 'w' ? h.White : h.Black) || '').toLowerCase() === u);
    else sides = rec.side === 'w' || rec.side === 'b' ? [rec.side] : ['w', 'b'];
    for (const c of sides) out.push({ rec, side: c, s: rec.summary[c], score: scoreFor(h.Result, c) });
  }
  return out;
}
function viewEstatisticas(app) {
  if (state.ui.statsUser == null) state.ui.statsUser = state.settings.username;
  app.innerHTML = `
    <header class="page-head"><h1>Estatísticas</h1><p class="lead">Conheça os números das suas partidas e encontre oportunidades para evoluir.</p></header>
    <div class="filter-row">
      <label class="label" for="me">Seu usuário</label>
      <input id="me" class="input" placeholder="ex.: victordante" value="${esc(state.ui.statsUser)}" autocomplete="off">
      <button class="btn btn-soft" id="apply">Aplicar filtro</button>
      <span class="scope" id="scope"></span>
    </div>
    <p class="help" style="margin-top:8px">Em branco, usa o lado escolhido em cada análise (ou os dois lados).</p>
    <div id="stats"></div>
    <div class="calc-notes"><b>Como os indicadores são calculados</b>
      <span>Precisão calculada pela fórmula de chance de vitória do Lichess, em versão simplificada. Imprecisão, erro e erro grave = perda de 5, 10 e 15 pontos de chance de vitória.</span>
      <span>Motor: Stockfish.js 19 (GPLv3) · Regras: chess.js (BSD) · Peças: cburnett (CC BY-SA 3.0)</span></div>`;
  const apply = () => { state.ui.statsUser = $('#me').value.trim(); renderStats(); };
  $('#apply').addEventListener('click', apply);
  $('#me').addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
  $('#stats').addEventListener('click', e => { const r = e.target.closest('[data-q]'); if (r) location.hash = '#/partidas?q=' + encodeURIComponent(r.dataset.q); });
  renderStats();
}
function renderStats() {
  const user = state.ui.statsUser, E = collectEntries(user);
  const games = new Set(E.map(x => x.rec.id));
  $('#scope').textContent = `${user ? 'Usuário ' + user : 'Base completa'}  /  ${games.size} partida${games.size === 1 ? '' : 's'}`;
  const box = $('#stats');
  if (!E.length) {
    box.innerHTML = `<div class="empty" style="margin-top:28px"><h3>${state.games.length ? 'Nenhuma partida encontrada para esse usuário' : 'Ainda não há partidas analisadas'}</h3><p>${state.games.length ? 'Confira se o nome está igual ao do PGN.' : 'Os indicadores aparecem depois da primeira análise.'}</p><a class="btn btn-primary btn-display" href="#/nova">Nova análise</a></div>`;
    return;
  }
  const avg = f => mean(E.map(f).filter(v => v != null));
  const acc = avg(x => x.s.acc), acpl = avg(x => x.s.acpl), bl = avg(x => x.s.blunder);
  const ph = k => avg(x => x.s.ph && x.s.ph[k]);
  const per = k => avg(x => x.s[k]);
  const errs = [['Imprecisões', per('inacc')], ['Erros', per('mistake')], ['Erros graves', per('blunder')]];
  const maxErr = Math.max(1, ...errs.map(e => e[1] || 0));
  const bySide = c => E.filter(x => x.side === c);
  const accSide = c => mean(bySide(c).map(x => x.s.acc).filter(v => v != null));
  const scoreSide = c => { const v = bySide(c).map(x => x.score).filter(v2 => v2 != null); return v.length ? mean(v) * 100 : null; };
  const pct = v => (v == null ? '—' : v.toFixed(1) + '%');
  const bar = (label, v, w) => `<div class="barrow"><span class="muted">${label}</span><div class="track"><i style="width:${Math.max(0, Math.min(100, w ?? v ?? 0))}%"></i></div><b>${typeof v === 'number' ? (w == null ? pct(v) : v.toFixed(1)) : '—'}</b></div>`;
  const ops = new Map();
  for (const x of E) {
    const k = x.rec.opening || 'Outra abertura';
    if (!ops.has(k)) ops.set(k, { ids: new Set(), score: [], acc: [] });
    const o = ops.get(k);
    o.ids.add(x.rec.id);
    if (x.score != null) o.score.push(x.score);
    if (x.s.acc != null) o.acc.push(x.s.acc);
  }
  const opRows = [...ops.entries()].sort((a, b) => b[1].ids.size - a[1].ids.size);
  box.innerHTML = `
    <div class="kpis">
      <div class="kpi"><label>Partidas</label><span class="big">${games.size}</span><small>analisadas na base</small></div>
      <div class="kpi"><label>Precisão média</label><span class="big">${acc == null ? '—' : acc.toFixed(1) + '%'}</span><small>${user ? 'média das suas partidas' : 'média dos lados considerados'}</small></div>
      <div class="kpi"><label>Perda média (ACPL)</label><span class="big">${fmt0(acpl)}</span><small>centipeões por lance</small></div>
      <div class="kpi"><label>Erros graves por partida</label><span class="big">${bl == null ? '—' : bl.toFixed(1)}</span><small>média por partida</small></div>
    </div>
    <div class="stat-cards">
      <div class="card stack"><h3>Precisão por fase da partida</h3>${bar('Abertura', ph('open'))}${bar('Meio-jogo', ph('mid'))}${bar('Final', ph('end'))}</div>
      <div class="card stack"><h3>Erros por partida</h3>${errs.map(([l, v]) => bar(l, v, v == null ? 0 : (v / maxErr) * 100)).join('')}</div>
      <div class="card stack"><h3>Por cor</h3>${bar('Brancas', accSide('w'))}${bar('Pretas', accSide('b'))}
        <p class="help">Aproveitamento: brancas ${scoreSide('w') == null ? '—' : Math.round(scoreSide('w')) + '%'} · pretas ${scoreSide('b') == null ? '—' : Math.round(scoreSide('b')) + '%'}</p></div>
    </div>
    <div class="tbl-card">
      <div class="tbl-head"><div><h2>Aberturas</h2><span class="small muted">Desempenho agregado por abertura · clique para ver as partidas</span></div></div>
      <div class="tbl-scroll"><table><thead><tr><th>Abertura</th><th class="n">Jogos</th><th class="n">Aproveitamento</th><th class="n">Precisão</th></tr></thead>
      <tbody>${opRows.map(([k, o]) => `<tr class="clickable" data-q="${esc(k)}"><td>${esc(k)}</td><td class="n">${o.ids.size}</td><td class="n">${o.score.length ? Math.round(mean(o.score) * 100) + '%' : '—'}</td><td class="n">${o.acc.length ? mean(o.acc).toFixed(1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div>
    </div>`;
}

/* ---------- Configurações ---------- */
function viewConfig(app) {
  const s = state.settings;
  const last = sortedGames()[0];
  const swatch = (a, b) => Array.from({ length: 16 }, (_, i) => `<i style="background:${(Math.floor(i / 4) + (i % 4)) % 2 ? b : a}"></i>`).join('');
  app.innerHTML = `
  <header class="page-head"><h1>Configurações</h1><p class="lead">Ajuste o motor de análise, o tabuleiro e os dados salvos no seu aparelho.</p></header>
  <div class="cfg-grid">
    <div class="stack" style="gap:24px">
      <section class="card stack"><h2>Perfil</h2>
        <div class="field"><label class="label" for="c-user">Seu usuário</label><input id="c-user" class="input" data-k="username" value="${esc(s.username)}" placeholder="ex.: victordante" autocomplete="off"><span class="help">Usado para separar as suas partidas nas estatísticas e orientar o tabuleiro.</span></div>
        <div class="row" style="flex-wrap:nowrap;align-items:start">
          <div class="field" style="flex:1"><label class="label" for="c-li">Lichess</label><input id="c-li" class="input" data-k="lichess" value="${esc(s.lichess)}" placeholder="não conectado" autocomplete="off"></div>
          <div class="field" style="flex:1"><label class="label" for="c-cc">Chess.com</label><input id="c-cc" class="input" data-k="chesscom" value="${esc(s.chesscom)}" placeholder="não conectado" autocomplete="off"></div>
        </div>
      </section>
      <section class="card stack"><h2>Motor de análise</h2>
        <div class="field"><label class="label" for="c-depth">Profundidade padrão</label><select id="c-depth" class="select" data-k="depth">${DEPTHS.map(([v, l]) => `<option value="${v}"${v === +s.depth ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="opt"><div><b>Mostrar seta do melhor lance</b><span>Desenha no tabuleiro o lance sugerido pelo motor.</span></div><label class="switch"><input type="checkbox" data-k="arrow"${s.arrow ? ' checked' : ''} aria-label="Mostrar seta do melhor lance"><span></span></label></div>
        <div class="opt"><div><b>Barra de avaliação</b><span>Exibe a vantagem ao lado do tabuleiro.</span></div><label class="switch"><input type="checkbox" data-k="evalbar"${s.evalbar ? ' checked' : ''} aria-label="Barra de avaliação"><span></span></label></div>
      </section>
    </div>
    <div class="stack" style="gap:24px">
      <section class="card stack"><h2>Aparência</h2>
        <div class="seg" id="appearance" role="group" aria-label="Aparência">${[['dark', 'Dark mode'], ['light', 'Light mode'], ['auto', 'Automático']].map(([v, l]) => `<button type="button" data-a="${v}" aria-pressed="${s.appearance === v}">${l}</button>`).join('')}</div>
        <p class="small muted">Dark mode é o padrão. Automático acompanha o tema do sistema.</p>
      </section>
      <section class="card stack"><h2>Tabuleiro</h2>
        <div class="field"><span class="label">Tema do tabuleiro</span>
          <div class="themes" id="themes">
            ${BOARD_THEMES.map(([v, l, light, dark]) => `<button type="button" class="theme" data-theme="${v}" aria-pressed="${s.theme === v}"><span class="sw">${swatch(light, dark)}</span>${l}</button>`).join('')}
          </div>
          <p class="small muted">Verde e creme do tabuleiro de torneio. Normal é o meio-termo; Contraste é o vinil clássico, verde fechado.</p></div>
        <div class="opt"><div><b>Coordenadas nas bordas</b></div><label class="switch"><input type="checkbox" data-k="coords"${s.coords ? ' checked' : ''} aria-label="Coordenadas nas bordas"><span></span></label></div>
        <div class="field"><span class="label">Orientação padrão</span>
          <div class="seg" id="orient"><button type="button" data-o="white" aria-pressed="${s.orientation === 'white'}">Brancas embaixo</button><button type="button" data-o="mine" aria-pressed="${s.orientation === 'mine'}">Minha cor embaixo</button></div></div>
      </section>
      <section class="card stack"><h2>Dados</h2>
        <p class="small muted">${state.games.length} partida${state.games.length === 1 ? '' : 's'} salva${state.games.length === 1 ? '' : 's'} neste navegador${last ? ' · última análise em ' + new Date(last.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}</p>
        <div class="row"><button class="btn" id="export">Exportar base (JSON)</button><label class="btn" for="import">Importar base</label><input type="file" id="import" accept=".json,application/json" hidden></div>
        <div><button class="btn btn-danger" id="wipe"${state.games.length ? '' : ' disabled'}>Apagar todas as partidas</button></div>
      </section>
    </div>
  </div>
  <p class="credits">Motor: <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener">Stockfish.js 19</a> (GPLv3) · Regras: <a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noopener">chess.js</a> (BSD) · Peças: cburnett (CC BY-SA 3.0) · Fonte: Inter.</p>`;

  const saved = () => { saveSettings(); toast('Configurações salvas'); };
  for (const el of $$('[data-k]')) {
    el.addEventListener('change', () => {
      const k = el.dataset.k;
      s[k] = el.type === 'checkbox' ? el.checked : k === 'depth' ? +el.value : el.value.trim();
      if (k === 'depth') state.ui.depth = s.depth;
      if (k === 'username') state.ui.statsUser = null;
      saved();
    });
  }
  $('#themes').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]');
    if (!b) return;
    s.theme = b.dataset.theme;
    for (const t of $$('#themes .theme')) t.setAttribute('aria-pressed', String(t === b));
    saved();
  });
  $('#appearance').addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    s.appearance = b.dataset.a;
    for (const t of $$('#appearance button')) t.setAttribute('aria-pressed', String(t === b));
    saved();
  });
  $('#orient').addEventListener('click', e => {
    const b = e.target.closest('[data-o]');
    if (!b) return;
    s.orientation = b.dataset.o;
    for (const t of $$('#orient button')) t.setAttribute('aria-pressed', String(t === b));
    rv.id = null;
    saved();
  });
  $('#export').addEventListener('click', () => downloadFile('livro-de-partidas.json', JSON.stringify(sortedGames(), null, 1), 'application/json'));
  $('#import').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list = (Array.isArray(data) ? data : []).filter(r => r && r.id && r.pgn && Array.isArray(r.evals) && r.headers);
      if (!list.length) throw new Error('vazio');
      for (const r of list) { try { r.summary = summaryOf(analyzeRecord(r)); r.sv = SUMMARY_VERSION; } catch (err) { continue; } saveGame(r); }
      toast(`${list.length} partida(s) importada(s)`);
      render();
    } catch (err) { toast('Arquivo inválido: use um JSON exportado por este app.'); }
  });
  $('#wipe').addEventListener('click', async () => {
    const ok = await confirmModal({ title: 'Apagar todas as partidas?', text: `As ${state.games.length} partidas salvas neste navegador serão removidas. Exporte a base antes se quiser guardar uma cópia. Essa ação não pode ser desfeita.`, confirm: 'Apagar tudo' });
    if (!ok) return;
    state.games = [];
    saveGames();
    analysisCache.clear();
    toast('Todas as partidas foram apagadas');
    render();
  });
}

/* ---------- Início do app ---------- */
applyTheme();
window.addEventListener('hashchange', render);
if (typeof Chess !== 'function') {
  $('#app').innerHTML = '<div class="empty"><h3>Não foi possível carregar as regras do xadrez</h3><p>O arquivo chess.js vem da internet (cdnjs). Confira a conexão e recarregue a página.</p></div>';
} else {
  refreshSummaries();
  render();
}
