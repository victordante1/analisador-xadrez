/* =========================================================
   Analisador de Partidas — app (roteador, telas e fila de análise)
   Rotas (hash):
     #/                 Início
     #/nova             Nova análise (importar PGN)
     #/tabuleiro        Nova análise fazendo os lances da partida no tabuleiro
     #/analisando       Progresso da análise
     #/partida/:id      Revisão da partida   (#/partida/:id/detalhes = aba Detalhes)
     #/partidas         Livros (partidas e posições)
     #/posicao/<id>     Uma posição salva
     #/revisao/<livro>  Revisão do livro: perguntas sobre o melhor lance (js/revisao.js)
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
  set(k, v) {
    let ok = true;
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { ok = false; }
    // Cada gravação também agenda a cópia de segurança (js/backup.js): banco do navegador + arquivo
    if (typeof backupNoteWrite === 'function' && k.startsWith('xa-')) backupNoteWrite(k, ok);
    // ...e a sincronização com a conta, se estiver conectada (js/sync.js)
    if (typeof syncNoteWrite === 'function') syncNoteWrite(k);
    return ok;
  },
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
  prevKey: '<path d="M14 6l-6 6 6 6"/><circle cx="18.5" cy="12" r="2.2"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  nextKey: '<path d="M10 6l6 6-6 6"/><circle cx="5.5" cy="12" r="2.2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  last: '<path d="M18 5v14M6 6l7 6-7 6"/>',
  review: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5z"/><path d="M5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  bolt: '<path d="M13 2.5 5 13.5h6.2L10.5 21.5 19 10.2h-6.3z"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V16h5v-.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  folder: '<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  seal: '<circle cx="12" cy="9.5" r="5.5"/><path d="M8.8 14.2 7.5 21l4.5-2.4 4.5 2.4-1.3-6.8"/>',
  pawn: '<circle cx="12" cy="6.5" r="3"/><path d="M9.5 10.5h5l1.2 5.5H8.3zM6.5 20.5h11l-1.2-4.5H7.7z"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3"/>',
};

/* Jogar contra o computador: níveis de força. skill = Skill Level do Stockfish (0–20);
   a busca para no que vier primeiro, depth ou movetime (ms). */
const BOT_LEVELS = [
  { id: 'iniciante', label: 'Iniciante', cfg: { skill: 0, depth: 1, movetime: 150 }, desc: 'Erra bastante. Bom para treinar finais e testar ideias.' },
  { id: 'casual', label: 'Casual', cfg: { skill: 4, depth: 3, movetime: 300 }, desc: 'Joga lances razoáveis, mas deixa escapar táticas.' },
  { id: 'medio', label: 'Médio', cfg: { skill: 8, depth: 6, movetime: 500 }, desc: 'Um adversário de clube: pune os erros simples.' },
  { id: 'avancado', label: 'Avançado', cfg: { skill: 14, depth: 10, movetime: 900 }, desc: 'Forte, com poucas imprecisões.' },
  { id: 'maximo', label: 'Máximo', cfg: { skill: 20, depth: 16, movetime: 1500 }, desc: 'O Stockfish com força total.' },
];
const botLevel = id => BOT_LEVELS.find(l => l.id === id) || BOT_LEVELS[2];
const icon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

const DEPTHS = [[8, '8 · rápida'], [10, '10 · leve'], [12, '12 · padrão'], [14, '14 · mais precisa'], [16, '16 · forte'], [18, '18 · muito forte (lenta)'], [20, '20 · máxima (bem lenta)']];
const SEC_PER_POS = { 8: 0.04, 10: 0.06, 12: 0.1, 14: 0.2, 16: 0.6, 18: 1.3, 20: 2.3 }; // estimativa grosseira (Stockfish 19 completo)
/* Temas do tabuleiro: [valor, nome, casa clara, casa escura] (as cores de verdade ficam no css) */
const BOARD_THEMES = [['normal', 'Normal', '#ebe4cc', '#4f8b5d'], ['claro', 'Claro', '#f4f0e2', '#a8c8a2'], ['contraste', 'Contraste', '#e8e1c8', '#2f6e40']];
/* Motor que analisou uma partida. Análises antigas, de antes de registrar o motor, foram feitas com o Stockfish 10. */
const engineOf = r => (r && r.engine ? ENGINE_LABEL[r.engine] || r.engine : 'Stockfish 10');
const DEFAULTS = { username: '', lichess: '', chesscom: '', depth: 12, arrow: true, evalbar: true, feedback: true, noEngine: false, theme: 'normal', coords: true, orientation: 'mine', appearance: 'dark', live: true, sound: 'all', volume: 70 };

/* ---------- Dados de fora ----------
   Partidas, livros, posições e configurações também chegam de bases importadas (JSON), do backup e do
   próprio localStorage. Antes de entrar no estado, cada registro é conferido: campo com tipo errado é
   corrigido ou descartado, para que nada vindo de um arquivo vire HTML na tela nem quebre as telas. */
const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const okId = v => typeof v === 'string' && /^[\w-]{1,80}$/.test(v); // ids do app: letras, números, - e _
/* Foto de capa: só JPEG, PNG ou WebP em base64 (sem nada depois), até ~1,5 MB */
const isCoverData = v => typeof v === 'string' && v.length < 1.5e6 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const numIn = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
function cleanGame(r) {
  if (!isObj(r) || !okId(r.id) || typeof r.pgn !== 'string' || !Array.isArray(r.evals)) return null;
  r.headers = Object.fromEntries(Object.entries(isObj(r.headers) ? r.headers : {})
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => [k, String(v)]));
  if (r.depth !== undefined) { if (numIn(+r.depth, 1, 99)) r.depth = Math.round(+r.depth); else delete r.depth; }
  for (const k of ['engine', 'opening', 'impressions']) if (r[k] !== undefined && typeof r[k] !== 'string') delete r[k];
  if (r.side !== undefined && !['w', 'b', 'both'].includes(r.side)) delete r.side;
  if (r.seal !== undefined && !/^[PBNRQK]$/.test(r.seal)) delete r.seal;
  if (r.createdAt !== undefined && !numIn(r.createdAt, 0, 1e14)) delete r.createdAt;
  if (r.notes !== undefined) r.notes = Object.fromEntries(Object.entries(isObj(r.notes) ? r.notes : {}).filter(([k, v]) => /^\d+$/.test(k) && typeof v === 'string'));
  if (r.summary !== undefined && !isObj(r.summary)) { delete r.summary; delete r.sv; }
  return r;
}
function cleanBook(b) {
  if (!isObj(b) || !okId(b.id) || typeof b.name !== 'string' || !Array.isArray(b.ids)) return null;
  b.name = b.name.slice(0, 60);
  b.ids = b.ids.filter(okId);
  b.pos = arr(b.pos).filter(okId); // livros antigos não tinham posições nem pastas
  b.folders = arr(b.folders).filter(f => isObj(f) && okId(f.id) && typeof f.name === 'string' && Array.isArray(f.ids))
    .map(f => ({ id: f.id, name: f.name.slice(0, 60), ids: f.ids.filter(okId), ...(f.closed ? { closed: true } : {}) }));
  if (b.cover !== undefined && !isCoverData(b.cover)) delete b.cover;
  if (b.createdAt !== undefined && !numIn(b.createdAt, 0, 1e14)) delete b.createdAt;
  return b;
}
function cleanPosition(p) {
  if (!isObj(p) || !okId(p.id) || typeof p.fen !== 'string') return null;
  p.title = typeof p.title === 'string' ? p.title.slice(0, 80) : '';
  p.note = typeof p.note === 'string' ? p.note.slice(0, 2000) : '';
  if (isObj(p.src)) {
    const s = p.src, src = {};
    if (okId(s.gid)) src.gid = s.gid;
    if (Number.isInteger(s.ply) && s.ply >= 0) src.ply = s.ply;
    if (typeof s.game === 'string') src.game = s.game.slice(0, 200);
    if (typeof s.after === 'string') src.after = s.after.slice(0, 40);
    if (s.var === true) src.var = true;
    p.src = src;
  } else delete p.src;
  if (p.createdAt !== undefined && !numIn(p.createdAt, 0, 1e14)) delete p.createdAt;
  return p;
}
/* Configurações: parte de base (as atuais ou as padrão) e só aceita de src os valores válidos. */
function cleanSettings(src, base = DEFAULTS) {
  const s = { ...DEFAULTS, ...base };
  if (!isObj(src)) return s;
  for (const k of ['username', 'lichess', 'chesscom']) if (typeof src[k] === 'string') s[k] = src[k].trim().slice(0, 80);
  for (const k of ['arrow', 'evalbar', 'feedback', 'noEngine', 'coords', 'live']) if (typeof src[k] === 'boolean') s[k] = src[k];
  const pick = (k, list) => { if (list.includes(src[k])) s[k] = src[k]; };
  pick('theme', BOARD_THEMES.map(t => t[0])); // temas antigos (azuis), que não existem mais, ficam no Normal
  pick('orientation', ['mine', 'white']);
  pick('appearance', ['dark', 'light', 'auto']);
  pick('sound', ['all', 'pieces', 'off']);
  pick('botLevel', BOT_LEVELS.map(l => l.id));
  if (numIn(src.depth, 1, 30)) s.depth = Math.round(src.depth);
  if (numIn(src.volume, 0, 100)) s.volume = Math.round(src.volume);
  return s;
}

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

/* Folha de ação com várias escolhas: actions = [{ label, value, cls }]. Esc ou clique fora devolvem null. */
function choiceModal({ title, text, actions, focus = 0 }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-text">
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2><p id="modal-text">${esc(text)}</p></div>
      <div class="actions">${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>
    </div></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    $('.modal-backdrop', root).addEventListener('click', e => {
      if (e.target.classList.contains('modal-backdrop')) return close(null);
      const b = e.target.closest('[data-i]');
      if (b) close(actions[+b.dataset.i].value);
    });
    $(`[data-i="${focus}"]`, root).focus();
  });
}

/* Janelas (#modal-root): enquanto uma está aberta, Tab e Shift+Tab circulam só dentro dela; ao fechar,
   o foco volta para onde estava antes (o botão que abriu a janela), se ele ainda estiver na tela. */
(() => {
  const root = $('#modal-root');
  let lastOutside = null;
  document.addEventListener('focusin', e => { if (!root.contains(e.target)) lastOutside = e.target; });
  // O clique (do mouse, ou Enter/Espaço num botão) chega antes do handler que abre a janela
  document.addEventListener('click', e => {
    const el = !root.contains(e.target) && e.target.closest && e.target.closest('button, a[href], input, select, textarea, [tabindex]');
    if (el) lastOutside = el;
  }, true);
  new MutationObserver(() => {
    if (root.children.length) return;
    const a = document.activeElement;
    if (lastOutside && lastOutside.isConnected && (!a || a === document.body)) lastOutside.focus({ preventScroll: true });
  }).observe(root, { childList: true });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !root.children.length) return;
    const items = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', root).filter(el => !el.disabled && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], a = document.activeElement;
    if (e.shiftKey ? a === first || !root.contains(a) : a === last || !root.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  });
})();

/* ---------- Estado ---------- */
const state = {
  games: arr(store.get('xa-games', [])).map(cleanGame).filter(Boolean),
  settings: cleanSettings(store.get('xa-settings', {})),
  ui: { novaTab: 'buscar', pgnText: '', depth: null, side: 'both', q: '', statsUser: null, cfgDraft: null },
};
/* ---------- Livros ----------
   state.books = [{ id, name, color, ids: [ids das partidas], pos: [ids das posições], createdAt, cover? }] em 'xa-books'.
   "Coleção completa" é um livro virtual (id 'todas') com todas as partidas e posições salvas. */
const ALL_BOOK = 'todas';
const BOOK_COLORS = [['verde', 'Verde', '#2f6e40'], ['vinho', 'Vinho', '#7a2638'], ['marinho', 'Azul-marinho', '#26406b'], ['couro', 'Couro', '#7c4a24'], ['grafite', 'Grafite', '#34383a'], ['mostarda', 'Mostarda', '#9a7419']];
const bookColor = c => (BOOK_COLORS.find(x => x[0] === c) || BOOK_COLORS[0])[2];
state.books = arr(store.get('xa-books', [])).map(cleanBook).filter(Boolean);
/* O nome é opcional: sem nome, a capa fica só com a foto (ou a cor), como a capa de um livro de verdade.
   Fora da capa (listas, títulos, avisos) aparece "Livro sem título". */
const bookTitle = b => b.name || 'Livro sem título';

/* Pastas: dentro de um livro temático, as partidas podem ficar em pastas (temas).
   b.folders = [{ id, name, ids: [ids das partidas], closed? }]; uma partida fica em no máximo uma pasta do livro,
   e as que não estão em nenhuma aparecem em "Sem pasta". closed guarda se a pasta está recolhida. */
function saveBooks() {
  for (const b of state.books) for (const f of b.folders) f.ids = [...new Set(f.ids)].filter(id => b.ids.includes(id));
  store.set('xa-books', state.books);
}
const newFolderId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
/* Selo de uma partida (rec.seal): uma peça, para marcar a partida do jeito que quiser (importância, tema, nível…). */
const SEALS = [['P', 'Peão'], ['B', 'Bispo'], ['N', 'Cavalo'], ['R', 'Torre'], ['Q', 'Dama'], ['K', 'Rei']];
const SEAL_NAME = Object.fromEntries(SEALS);
/* Peças simples e preenchidas, desenhadas para ler bem pequenas (24×24) */
const SEAL_PATH = {
  P: '<circle cx="12" cy="7" r="3.4"/><path d="M8.8 11.2h6.4l1.7 6.3H7.1z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
  B: '<circle cx="12" cy="3.6" r="1.5"/><path d="M12 5.2c2.9 2.2 4 4.4 4 6.5 0 1.6-1 2.8-1.8 3.5H9.8C9 14.5 8 13.3 8 11.7c0-2.1 1.1-4.3 4-6.5z"/><path d="M9.3 16h5.4l1.2 2.3H8.1z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
  N: '<path d="M7.5 17.5c0-3.4 1.6-5.4 3.8-7l-2.6.6-1.9-1.4 3.4-4.4c.6-1 1.7-1.9 3.2-1.9 3.2 0 5.3 3.3 5.3 7.4v6.7z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
  R: '<path d="M6.5 3.5h2.6v2.1h1.6V3.5h2.6v2.1h1.6V3.5h2.6v4.6l-1.8 1.7v7.7H8.3V9.8L6.5 8.1z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
  Q: '<circle cx="4.6" cy="7" r="1.6"/><circle cx="12" cy="4.4" r="1.6"/><circle cx="19.4" cy="7" r="1.6"/><path d="M4.8 8.6 7.4 17.5h9.2l2.6-8.9-4.4 3.4L12 6.3l-2.8 5.7z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
  K: '<path d="M11 2h2v2h2v2h-2v2.6h-2V6H9V4h2z"/><path d="M12 9.2c3.6 0 6.3 1.4 6.3 3.4 0 1.7-1.5 3.4-2.6 4.9H8.3C7.2 16 5.7 14.3 5.7 12.6c0-2 2.7-3.4 6.3-3.4z"/><rect x="5.5" y="18.3" width="13" height="3.2" rx="1.2"/>',
};
const sealSVG = (s, cls = 'seal-ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SEAL_PATH[s]}</svg>`;
const sealHTML = s => (SEAL_PATH[s] ? `<span class="seal seal-${s}" title="Selo: ${SEAL_NAME[s]}" aria-label="Selo: ${SEAL_NAME[s]}">${sealSVG(s)}</span>` : '');
const bookById = id => (id === ALL_BOOK ? { id: ALL_BOOK, name: 'Coleção completa', color: 'verde', all: true, ids: [], pos: [], folders: [] } : state.books.find(b => b.id === id) || null);
const bookGames = b => (b.all ? sortedGames() : sortedGames().filter(g => b.ids.includes(g.id)));
const booksOf = gid => state.books.filter(b => b.ids.includes(gid));
const bookPositions = b => (b.all ? sortedPositions() : sortedPositions().filter(p => b.pos.includes(p.id)));
const booksOfPos = pid => state.books.filter(b => b.pos.includes(pid));
/* "3 partidas · 2 posições" (só o que houver) */
function bookCount(b) {
  const n = bookGames(b).length, p = bookPositions(b).length;
  if (!n && !p) return 'Em branco';
  return [n ? plural(n, 'partida', 'partidas') : '', p ? plural(p, 'posição', 'posições') : ''].filter(Boolean).join(' · ');
}

/* ---------- Posições ----------
   state.positions = [{ id, fen, title, note, createdAt, src? }] em 'xa-positions'.
   src diz de onde a posição saiu: { gid, ply, game: 'Brancas × Pretas', after: '23. Cf3', var } (gid só de partidas salvas).
   Entram pelo botão "Salvar posição" do tabuleiro de análise ou colando um FEN ("Adicionar posição"). */
state.positions = arr(store.get('xa-positions', [])).map(cleanPosition).filter(Boolean);
const savePositions = () => store.set('xa-positions', state.positions);
const sortedPositions = () => [...state.positions].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const posTitle = p => p.title || (p.src && p.src.game) || 'Posição sem título';
const posTurn = fen => (fen.split(' ')[1] === 'b' ? 'Vez das pretas' : 'Vez das brancas');
/* Confere um FEN colado. Aceita só as peças (completa a vez, roques e contadores).
   Devolve { fen } (normalizado) ou { error } com o motivo em português. */
function fenCheck(raw) {
  let f = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!f) return { error: 'Cole o FEN da posição.' };
  const n = f.split(' ').length;
  if (n === 1) f += ' w - - 0 1';
  else if (n === 2) f += ' - - 0 1';
  else if (n === 3) f += ' - 0 1';
  else if (n === 4) f += ' 0 1';
  else if (n === 5) f += ' 1';
  if (!new Chess().validate_fen(f).valid) return { error: 'FEN inválido. Confira as peças, a vez de jogar e os roques.' };
  const rows = f.split(' ')[0].split('/');
  const count = c => (rows.join('').match(new RegExp(c, 'g')) || []).length;
  if (count('K') !== 1 || count('k') !== 1) return { error: 'A posição precisa ter exatamente um rei de cada cor.' };
  if (/[pP]/.test(rows[0] + rows[7])) return { error: 'Há um peão na primeira ou na última fileira.' };
  const t = f.split(' ');
  t[1] = t[1] === 'w' ? 'b' : 'w'; t[3] = '-';
  if (new Chess(t.join(' ')).in_check()) return { error: 'O lado que não joga está em xeque: essa posição não pode acontecer.' };
  return { fen: f };
}
function newPosition({ fen, title = '', note = '', src = null }) {
  const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), fen, title: String(title).trim().slice(0, 80), note: String(note).trim().slice(0, 2000), createdAt: Date.now() };
  if (src) p.src = src;
  state.positions.push(p);
  savePositions();
  return p;
}
function deletePosition(pid) {
  state.positions = state.positions.filter(p => p.id !== pid);
  for (const b of state.books) b.pos = b.pos.filter(x => x !== pid);
  savePositions(); saveBooks();
}
/* Uma posição aberta no tabuleiro de análise vira uma "partida" sem lances que começa nela. */
const posRecord = p => ({ id: 'pos:' + p.id, pgn: `[SetUp "1"]\n[FEN "${p.fen}"]\n\n*`, evals: [], headers: {}, notes: {} });
function newBook(name, color, cover) {
  const b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: String(name || '').trim().slice(0, 60), color, ids: [], pos: [], folders: [], createdAt: Date.now() };
  if (cover) b.cover = cover;
  state.books.push(b);
  saveBooks();
  return b;
}
function deleteGame(gid) {
  state.games = state.games.filter(g => g.id !== gid);
  for (const b of state.books) b.ids = b.ids.filter(x => x !== gid);
  // posições tiradas dela continuam salvas, só perdem o link
  for (const p of state.positions) if (p.src && p.src.gid === gid) delete p.src.gid;
  saveGames(); saveBooks(); savePositions();
}
/* Base exportada: { games, books, positions }. Bases antigas eram só a lista de partidas. */
const exportBase = () => JSON.stringify({ app: 'analisador-xadrez', version: 3, games: sortedGames(), books: state.books, positions: sortedPositions() }, null, 1);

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
const saveSettings = () => { store.set('xa-settings', state.settings); applyTheme(); };
/* Sons: nas configurações, a prévia usa o rascunho; no resto do app, o que está salvo */
Sfx.setPrefs(() => state.ui.cfgDraft || state.settings);
/* Clique suave nos botões e links. Fica de fora o que já tem som próprio: tabuleiro, navegação de lances,
   chaves (liga/desliga) e cabeçalhos de pasta. Captura: toca mesmo quando o handler para a propagação. */
document.addEventListener('click', e => {
  if (!e.isTrusted) return;
  const el = e.target.closest('button, a[href], label.btn, [role="button"]');
  if (!el || el.disabled || el.matches('[data-fold-toggle]') || el.closest('.board-wrap, [data-go], .mv, [data-pv], .switch, .promo')) return;
  Sfx.play(el.matches('a.bk') ? 'page' : 'tap'); // livro da estante: folhas passando
}, true);
document.addEventListener('change', e => { if (e.target.matches('.switch input')) Sfx.play(e.target.checked ? 'on' : 'off'); });
/* ---------- Alterações não salvas ----------
   Uma tela com edição pendente registra leaveGuard = { dirty(), stays(rota), save(), discard(), title, text }.
   Ao sair dela com algo pendente, o app pergunta antes; ao fechar ou recarregar a aba, o navegador avisa. */
let leaveGuard = null, shownHash = location.hash, askingLeave = false;
async function onHashChange() {
  const target = location.hash;
  const g = leaveGuard;
  if (g && g.dirty() && !g.stays(parseRoute())) {
    history.replaceState(null, '', shownHash || '#/'); // fica na tela até a pessoa decidir
    if (askingLeave) return;
    askingLeave = true;
    const v = await choiceModal({
      title: g.title, text: g.text, focus: 0,
      actions: [{ label: 'Salvar e sair', value: 'save', cls: 'btn-primary' }, { label: 'Sair sem salvar', value: 'discard', cls: 'btn-danger' }, { label: 'Continuar editando', value: null }],
    });
    askingLeave = false;
    if (!v) return;
    if (v === 'save') g.save(); else g.discard();
    leaveGuard = null;
    location.hash = target;
    return;
  }
  shownHash = target;
  render();
}
window.addEventListener('beforeunload', e => { if (leaveGuard && leaveGuard.dirty()) { e.preventDefault(); e.returnValue = ''; } });
function saveGames() {
  if (!store.set('xa-games', state.games)) toast(backup.db ? 'O armazenamento rápido do navegador encheu; a partida foi guardada no backup.' : 'Não foi possível salvar: o armazenamento do navegador está cheio.');
}
function saveGame(rec) {
  state.games = state.games.filter(g => g.id !== rec.id);
  state.games.push(rec);
  saveGames();
}
const sortedGames = () => [...state.games].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
/* Aparência: "auto" segue o sistema; o CSS lê :root[data-appearance]. */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const applyTheme = (src = state.settings) => {
  document.body.dataset.board = src.theme;
  const a = src.appearance;
  document.documentElement.dataset.appearance = a === 'dark' || (a === 'auto' && darkQuery.matches) ? 'dark' : 'light';
};
darkQuery.addEventListener('change', () => applyTheme(state.ui.cfgDraft || state.settings));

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
/* Seus nomes: o usuário principal e os do Lichess e do Chess.com (Configurações).
   Partidas de outras pessoas (por exemplo, buscadas pelo nome de outro jogador) não contam como suas. */
const myNames = () => [...new Set([state.settings.username, state.settings.lichess, state.settings.chesscom]
  .map(n => String(n || '').trim().toLowerCase()).filter(Boolean))];
const isMe = name => myNames().includes(String(name || '').trim().toLowerCase());

/* ---------- Fila de análise ---------- */
let engine = null;
const job = { running: false, done: false, stopRequested: false, pgns: [], index: 0, total: 0, ply: 0, positions: 0, depth: 12, side: 'both', steps: {}, readInfo: '', game: null, rec: null, errors: [], savedIds: [], error: null, evalStart: 0, evalCount: 0 };

async function startJob(pgns, depth, side, bookId = null) {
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
      job.rec = { id: 'atual', pgn: pgns[gi], evals, depth, engine: engine.kind, side, headers: headerSubset(g.headers), opening: g.opening };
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
        pgn: pgns[gi], headers, opening: g.opening, depth, engine: engine.kind, side, evals, createdAt: Date.now(),
      };
      // Se a classificação falhar, a partida é salva mesmo assim (as avaliações valem); o resumo é refeito ao abrir o app
      try { rec.summary = summaryOf(analyzeRecord(rec)); rec.sv = SUMMARY_VERSION; } catch (e) { /* sem resumo por enquanto */ }
      Object.assign(job.steps, { classify: 'done', save: 'cur' });
      saveGame(rec);
      const bk = bookId && bookById(bookId);
      if (bk && !bk.all && !bk.ids.includes(rec.id)) { bk.ids.push(rec.id); saveBooks(); }
      job.savedIds.push(rec.id);
      job.steps.save = 'done';
      notify();
    }
  } catch (e) {
    // Sem motor: falhou o carregamento. Com motor: ele parou no meio (as partidas já concluídas ficaram salvas).
    job.error = engine
      ? `O motor parou no meio da análise.${job.savedIds.length ? ' As partidas já concluídas ficaram salvas.' : ''} Tente de novo; se repetir, use uma profundidade menor.`
      : 'Não foi possível carregar o motor Stockfish. Ele vem da internet (unpkg/cdnjs): confira a conexão e tente de novo.';
    if (engine) engine.terminate();
    engine = null;
  }
  job.running = false;
  job.done = true;
  if (job.error) Sfx.play('error'); else if (!job.stopRequested && job.savedIds.length) Sfx.play('success');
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

onEngineLoad(() => notify());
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
  // Um "%" solto no endereço (ex.: link colado pela metade) não pode derrubar a navegação
  const parts = path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  return { name: parts[0] || 'home', parts, params: new URLSearchParams(qs || '') };
}
const NAV_OF = { home: 'home', nova: 'home', tabuleiro: 'home', analisando: 'home', partidas: 'book', partida: 'book', posicao: 'book', revisao: 'book', estatisticas: 'stats', config: 'settings' };
/* Profundidade dentro de cada aba: decide se a transição avança ou volta. */
const DEPTH_OF = { home: 0, nova: 1, tabuleiro: 2, analisando: 2, partidas: 0, partida: 1, posicao: 1, revisao: 1, estatisticas: 0, config: 0 };
let cleanup = null, lastRouteKey = '', lastSubKey = '', lastRoute = null;

function render() {
  const r = parseRoute();
  if (cleanup) { cleanup(); cleanup = null; }
  leaveGuard = null; // cada tela registra a sua de novo
  shownHash = location.hash;
  const app = $('#app');
  app.className = 'app';
  // Sem conta (com a sincronização configurada): a tela de entrada aparece antes de tudo.
  // A rota pedida fica no endereço e abre depois de entrar.
  const login = typeof syncNeedsLogin === 'function' && syncNeedsLogin();
  document.body.classList.toggle('auth-page', login);
  if (login) {
    document.body.classList.remove('game-page');
    if (liveSF) { liveSF.terminate(); liveSF = null; }
    viewEntrar(app);
    if (lastRoute !== 'entrar') playOnce(app, 'page-tab');
    lastRoute = 'entrar'; lastRouteKey = 'entrar'; lastSubKey = 'entrar';
    return;
  }
  const name = NAV_OF[r.name] ? r.name : 'home';
  for (const a of $$('.nav-btn')) a.classList.toggle('active', a.dataset.nav === NAV_OF[name]);
  // Na página de uma partida (ou de uma posição) a tela tem altura fixa (ver body.game-page no CSS).
  const board = name === 'partida' || name === 'posicao';
  document.body.classList.toggle('game-page', board);
  // O Stockfish ao vivo só existe na página de uma partida ou de uma posição.
  if (!board && liveSF) { liveSF.terminate(); liveSF = null; }
  // Fora das configurações não existe rascunho: volta a valer o que está salvo (inclusive a prévia do tema)
  if (name !== 'config' && state.ui.cfgDraft) { state.ui.cfgDraft = null; applyTheme(); }
  // Ao entrar numa partida (vindo de outra tela ou de outra partida) começa sempre do primeiro lance.
  // Trocar entre Revisão e Detalhes da mesma partida mantém o lance.
  if (board && !(lastRoute === name && lastRouteKey === r.parts.slice(0, 2).join('/'))) rv.id = null;
  const views = { home: viewHome, nova: viewNova, tabuleiro: viewPartida, analisando: viewAnalisando, partida: viewPartida, posicao: viewPartida, revisao: viewRevisao, partidas: viewPartidas, estatisticas: viewEstatisticas, config: viewConfig };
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
function viewHome(app) {
  const last = sortedGames()[0], a = last ? getAnalysis(last) : null;
  const replay = a && a.g.moves.length ? { rec: last, a } : null;
  // Partidas recentes (sem a que está passando no tabuleiro)
  const recent = sortedGames().slice(replay ? 1 : 0, replay ? 4 : 3);
  const res = r => { const x = r.headers.Result || '*'; return x === '1/2-1/2' ? '½-½' : x; };
  app.innerHTML = `<section class="home">
    <header class="home-brand"><img src="favicon.svg" alt="" width="40" height="40"><h1>Analisador de Partidas</h1></header>
    ${replay ? `<a class="home-board replay" id="home-board" href="#/partida/${esc(last.id)}" aria-label="Abrir a análise da última partida">${boardSVG(new Chess().fen(), { coords: state.settings.coords })}</a>
      <a class="home-caption" href="#/partida/${esc(last.id)}"><span class="muted">Última partida</span> <b>${esc(nameOf(last.headers, 'w'))} × ${esc(nameOf(last.headers, 'b'))}</b> <span class="muted">· ${esc(res(last))}</span> <span class="home-open">Abrir ${icon('chevron')}</span></a>`
      : `<div class="home-board">${boardSVG(new Chess().fen(), { coords: state.settings.coords })}</div>
      <p class="home-caption muted">Analise sua primeira partida: busque no Lichess ou no Chess.com, cole o PGN ou faça os lances no tabuleiro.</p>`}
    <div class="row" style="justify-content:center">
      <a class="btn btn-primary btn-lg btn-display" href="#/nova">Nova análise</a>
      <a class="btn btn-soft btn-lg" href="#/analisando" id="home-job" hidden></a>
    </div>
    ${recent.length ? `<nav class="home-recent" aria-label="Partidas recentes"><h2>Recentes</h2>
      ${recent.map(r => `<a href="#/partida/${esc(r.id)}"><b>${esc(nameOf(r.headers, 'w'))} × ${esc(nameOf(r.headers, 'b'))}</b><span>${esc(res(r))}${r.opening ? ' · ' + esc(r.opening) : ''}</span></a>`).join('')}
      <a class="home-all" href="#/partidas">Ver todas ${icon('chevron')}</a></nav>` : ''}
  </section>`;
  updateHomeJob();
  if (replay) startReplay(replay);
}
/* Recapitulação da última partida na home: só o tabuleiro, sem nomes, notas ou placar.
   Os lances passam sozinhos e recomeçam do início ao chegar no fim; clicar abre a análise.
   Pausa quando a aba não está visível. */
function startReplay({ rec, a }) {
  const { g } = a, n = g.moves.length;
  const mineBlack = rec.side === 'b' || (isMe(g.headers.Black) && !isMe(g.headers.White));
  const flip = state.settings.orientation === 'mine' && mineBlack;
  const STEP = 1100, HOLD_END = 3200, HOLD_START = 1400;
  let ply = 0, timer = 0, stopped = false;
  // Com "reduzir movimento" no sistema, a recapitulação não anda sozinha: mostra a posição final
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const box = $('#home-board');
    if (box) box.innerHTML = boardSVG(g.fens[n], { flip, last: g.moves[n - 1], coords: state.settings.coords });
    return;
  }
  const draw = animate => {
    const box = $('#home-board');
    if (!box) return;
    const m = ply > 0 ? g.moves[ply - 1] : null;
    box.innerHTML = boardSVG(g.fens[ply], { flip, last: m, coords: state.settings.coords });
    if (animate && m) {
      const mv = new Chess(g.fens[ply - 1]).move({ from: m.from, to: m.to, promotion: m.lan[4] });
      if (mv) {
        const rank = mv.color === 'w' ? '1' : '8';
        animateBoard($('svg', box), {
          from: mv.from, to: mv.to, reverse: false,
          captured: mv.captured ? { sq: mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to, piece: (mv.color === 'w' ? 'b' : 'w') + mv.captured.toUpperCase() } : null,
          rook: mv.flags.includes('k') ? { from: 'h' + rank, to: 'f' + rank } : mv.flags.includes('q') ? { from: 'a' + rank, to: 'd' + rank } : null,
        }, flip);
      }
    }
  };
  const tick = () => {
    if (stopped) return;
    if (document.hidden) { timer = setTimeout(tick, 600); return; }
    if (ply >= n) { ply = 0; draw(false); timer = setTimeout(tick, HOLD_START); return; }
    ply++;
    draw(true);
    timer = setTimeout(tick, ply >= n ? HOLD_END : STEP);
  };
  draw(false);
  timer = setTimeout(tick, HOLD_START);
  cleanup = () => { stopped = true; clearTimeout(timer); };
}
function updateHomeJob() {
  const b = $('#home-job');
  if (!b) return;
  b.hidden = !job.running;
  if (job.running) b.textContent = `Análise em andamento · ${jobPct()}%`;
}

/* ---------- Nova análise ---------- */
function viewNova(app, route) {
  const s = state.settings, u = state.ui;
  if (u.depth == null) u.depth = s.depth;
  if (route && route.params.has('livro')) u.bookTarget = route.params.get('livro');
  if (u.bookTarget && !bookById(u.bookTarget)) u.bookTarget = ALL_BOOK;
  app.innerHTML = `
  <header class="page-head"><h1>Nova análise</h1><p class="lead">Busque partidas no Lichess ou no Chess.com, cole o PGN, envie um arquivo ou faça os lances no tabuleiro.</p></header>
  <div class="nova-grid">
    <div class="stack" style="gap:12px">
      <div class="seg inline" role="group" aria-label="Origem da partida" id="src-tabs">
        <button type="button" data-tab="buscar">Buscar online</button><button type="button" data-tab="colar">Colar PGN</button><button type="button" data-tab="arquivo">Enviar arquivo</button><button type="button" data-tab="lances">Fazer os lances</button>
      </div>
      <div class="stack" style="gap:8px" data-pane="colar">
        <textarea id="pgn" class="pgn-area" spellcheck="false" placeholder="${esc('[Event "Partida casual"]\n[White "fulaninhodetal"]\n[Black "jaymemiranda"]\n[Result "0-1"]\n\n1. d4 Nf6 2. c4 c5 3. d5 e6 …')}"></textarea>
        <div class="status-row"><span>Cole um ou mais PGNs — várias partidas são analisadas em sequência.</span><b id="pgn-count"></b></div>
      </div>
      <div class="card stack entry-pane" data-pane="lances">
        <div class="entry-pane-art" aria-hidden="true">${boardSVG(entryFen(), { coords: false })}</div>
        <div class="stack-sm">
          <h2>Fazer os lances no tabuleiro</h2>
          <p class="muted">Para partidas jogadas num tabuleiro de verdade ou sem PGN: reproduza os lances das brancas e das pretas, um de cada vez, e analise no fim.</p>
          ${entryCount() ? `<p class="small"><b>${plural(entryCount(), 'lance feito', 'lances feitos')}</b> até agora.</p>` : ''}
        </div>
        <div class="row"><a class="btn btn-primary" href="#/tabuleiro">${entryCount() ? 'Continuar os lances' : 'Abrir o tabuleiro'}</a></div>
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
        <label class="label" for="book-target">Salvar no livro</label>
        <select id="book-target" class="select"><option value="${ALL_BOOK}">Só na Coleção completa</option>${state.books.map(b => `<option value="${esc(b.id)}"${u.bookTarget === b.id ? ' selected' : ''}>${esc(bookTitle(b))}</option>`).join('')}</select>
        <span class="help">Toda partida analisada entra na Coleção completa; escolha um livro para guardá-la também nele.</span>
      </div>
      <div class="field">
        <span class="label">Seu lado na partida</span>
        <div class="seg" id="side"><button type="button" data-side="w">Brancas</button><button type="button" data-side="b">Pretas</button><button type="button" data-side="both">Ambos</button></div>
      </div>
      <hr class="divider">
      <div class="stack-sm">
        <div class="kv"><span>Motor</span><b>${engine ? esc(engine.label) : 'Stockfish 19'} (no navegador)</b></div>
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
    if ($('#kv-games')) refresh();
  };
  const setSide = v => { u.side = v; for (const b of $$('#side button')) b.setAttribute('aria-pressed', String(b.dataset.side === v)); };
  const refresh = () => {
    if (u.novaTab === 'lances') { // Fazer os lances: conta a partida do tabuleiro
      const n = entryCount();
      $('#kv-games').textContent = n ? 1 : 0;
      $('#kv-time').textContent = n ? fmtDuration((n + 1) * (SEC_PER_POS[u.depth] || 0.4)) : '—';
      $('#go').textContent = n ? `Analisar ${plural(n, 'lance', 'lances')}` : 'Abrir o tabuleiro';
      $('#go').disabled = false;
      return;
    }
    $('#go').textContent = 'Analisar partida';
    $('#go').disabled = !job.running && !splitPgns(ta.value).length; // sem partida não há o que analisar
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
    let t = '', bad = 0;
    for (const f of files) {
      try { t += (t ? '\n\n' : '') + (await f.text()).trim(); } catch (e) { bad++; }
    }
    if (t) addText(t, `${files.length - bad} arquivo(s) carregado(s)${bad ? `; ${bad} não pôde ser lido` : ''}`);
    else if (bad) toast('Não foi possível ler o arquivo.');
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

  $('#book-target').addEventListener('change', e => { u.bookTarget = e.target.value; });
  $('#go').addEventListener('click', () => {
    const err = $('#go-err');
    if (job.running) { location.hash = '#/analisando'; return; }
    if (u.novaTab === 'lances') { // os lances feitos no tabuleiro (ou abre o tabuleiro, se ainda não há nenhum)
      if (!entryCount()) { location.hash = '#/tabuleiro'; return; }
      const pgn = entryPGN();
      state.ui.entry = null; entrySave(); rv.id = null;
      startJob([pgn], +u.depth, u.side, $('#book-target').value);
      location.hash = '#/analisando';
      return;
    }
    const pgns = splitPgns(ta.value).filter(p => { try { return parseGame(p).moves.length > 0; } catch (e) { return false; } });
    if (!pgns.length) { err.textContent = ta.value.trim() ? 'Nenhum PGN válido encontrado. Confira o texto colado.' : 'Cole um PGN ou carregue a partida de exemplo primeiro.'; return; }
    err.textContent = '';
    u.pgnText = '';
    startJob(pgns, +u.depth, u.side, $('#book-target').value);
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
    ? (g ? `Posição ${job.ply} de ${job.positions} · profundidade ${job.depth} · ${engine ? engine.label + ' · ' : ''}${fmtDuration(left * rate).replace('≈', 'cerca de')} restantes` : engineLoadText())
    : `${job.savedIds.length} partida(s) analisada(s) e salva(s).${job.errors.length ? ' Problemas: ' + job.errors.join('; ') : ''}`;
  const st = job.steps, label = {
    engine: st.engine === 'done' ? `Motor carregado${engine && engine.kind ? ': ' + engine.label : ''}` : engineLoadText(),
    read: job.readInfo || 'Lendo o PGN',
    eval: 'Avaliando posições…',
    classify: 'Classificando lances e calculando a precisão',
    save: 'Salvando nos livros',
  };
  $('#an-steps').innerHTML = Object.keys(label).map(k => `<li class="${st[k] || 'todo'}">${esc(label[k])}</li>`).join('');
  const last = job.savedIds[job.savedIds.length - 1];
  $('#an-actions').innerHTML = job.running
    ? `<button class="btn" data-act="stop">Parar análise</button><button class="btn btn-soft" data-act="partial"${job.rec && job.rec.evals.length > 1 ? '' : ' disabled'}>Ver resultado parcial</button>`
    : `${last ? `<a class="btn btn-primary btn-display" href="#/partida/${last}">Ver partida</a>` : ''}<a class="btn" href="#/nova">Nova análise</a>${job.savedIds.length > 1 ? '<a class="btn" href="#/partidas/todas">Ver no livro</a>' : ''}`;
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
const rv = { id: null, ply: 0, flip: false, var: null, game: null, cache: new Map(), drafts: new Map() };

/* ---------- Comentários seus ----------
   rec.notes = { [lance]: texto } (comentário de cada lance) e rec.impressions = texto (impressões da partida).
   Enquanto não são salvos, ficam como rascunho em rv.drafts (chave: número do lance ou 'geral'). */
const savedNote = (rec, k) => (k === 'geral' ? rec.impressions : (rec.notes || {})[k]) || '';
const noteOf = (rec, k) => (rv.drafts.has(k) ? rv.drafts.get(k) : savedNote(rec, k));
const notesDirty = rec => [...rv.drafts].some(([k, v]) => v.trim() !== savedNote(rec, k).trim());
function saveNotes(rec, only) {
  for (const [k, v] of [...rv.drafts]) {
    if (only != null && k !== only) continue;
    const t = v.trim();
    if (k === 'geral') { if (t) rec.impressions = t; else delete rec.impressions; }
    else {
      rec.notes = rec.notes || {};
      if (t) rec.notes[k] = t; else delete rec.notes[k];
      if (!Object.keys(rec.notes).length) delete rec.notes;
    }
    rv.drafts.delete(k);
  }
  saveGames();
}
/* PGN com os seus comentários entre chaves (e os relógios, se houver). Sem comentários, devolve o PGN original. */
function pgnWithNotes(rec, g) {
  if (!rec.impressions && !(rec.notes && Object.keys(rec.notes).length)) return rec.pgn;
  const clean = t => t.replace(/[{}]/g, m => (m === '{' ? '(' : ')')).replace(/\s+/g, ' ').trim();
  const clk = v => { v = Math.max(0, Math.round(v)); return `${Math.floor(v / 3600)}:${String(Math.floor(v / 60) % 60).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
  const tags = (rec.pgn.match(/^\s*\[[^\]]*\]\s*$/gm) || []).map(l => l.trim()).join('\n');
  let body = rec.impressions ? `{${clean(rec.impressions)}} ` : '';
  g.moves.forEach((m, i) => {
    if (m.color === 'w') body += `${i / 2 + 1}. `; else if (i === 0 || body.endsWith('} ')) body += `${Math.ceil((i + 1) / 2)}... `;
    body += m.san + ' ';
    const parts = [];
    if (m.clk != null) parts.push(`[%clk ${clk(m.clk)}]`);
    const n = (rec.notes || {})[i + 1];
    if (n) parts.push(clean(n));
    if (parts.length) body += `{${parts.join(' ')}} `;
  });
  body += g.headers.Result || '*';
  return `${tags}\n\n${body.replace(/(.{1,79})(\s|$)/g, '$1\n').trim()}\n`;
}
/* Stockfish da análise ao vivo (criado ao abrir uma partida, encerrado ao sair dela). */
let liveSF = null;
/* Chave de posição: peças, vez, roques e en passant (ignora os contadores de lances). */
const fkey = fen => fen.split(' ').slice(0, 4).join(' ');

/* O que a análise mostra do motor. "Análise sem motor" (noEngine) esconde tudo o que vem do Stockfish
   (barra, seta, notas dos lances, lances-chave, motor ao vivo e os números da aba Detalhes), para
   pensar sozinho sem "pescar" lances. As outras chaves ligam e desligam cada parte. */
function engineView() {
  const s = state.settings, off = !!s.noEngine;
  return { off, evalbar: !off && s.evalbar, arrow: !off && s.arrow, feedback: !off && s.feedback !== false, live: !off && s.live !== false };
}
const ENGINE_OPTS = [
  ['evalbar', 'Barra de avaliação', 'A vantagem ao lado do tabuleiro.'],
  ['arrow', 'Seta do melhor lance', 'Desenha no tabuleiro o lance sugerido.'],
  ['feedback', 'Feedback dos lances', 'A nota de cada lance, no tabuleiro, no histórico e no cartão do lance.'],
  ['live', 'Stockfish ao vivo', 'As melhores continuações enquanto você testa lances.'],
];
function engineBarHTML(E) {
  return `<div class="eng-bar${E.off ? ' off' : ''}">
    <label class="eng-off" title="Esconde avaliações, seta, notas e sugestões do Stockfish"><span class="eng-off-txt"><b>Análise sem motor</b>${E.off ? '<span>Avaliações escondidas</span>' : ''}</span>
      <span class="switch"><input type="checkbox" id="eng-off"${E.off ? ' checked' : ''} aria-label="Análise sem motor"><span></span></span></label>
    <div class="eng-opts-wrap">
      <button type="button" class="btn btn-soft btn-sm" id="eng-opts" aria-expanded="false" aria-controls="eng-pop"${E.off ? ' disabled title="Desligue a análise sem motor para escolher o que aparece"' : ''}>Exibir</button>
      <div class="eng-pop glass" id="eng-pop" role="group" aria-label="O que mostrar na análise" hidden>
        ${ENGINE_OPTS.map(([k, l, d]) => `<label class="opt"><div><b>${l}</b><span>${d}</span></div><span class="switch"><input type="checkbox" data-eng="${k}"${E[k] ? ' checked' : ''} aria-label="${l}"><span></span></span></label>`).join('')}
      </div>
    </div>
  </div>`;
}
/* ---------- Fazer os lances (#/tabuleiro) ----------
   Usa o tabuleiro da análise a partir da posição inicial, sem motor: os lances viram uma "variante"
   (rv.var) guardada em state.ui.entry até analisar. */
const ENTRY_POS = { id: 'tabuleiro', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', title: '', note: '' };
/* O rascunho fica salvo no aparelho (xa-entry): recarregar a página ou fechar o navegador não perde os lances */
const ENTRY_KEY = 'xa-entry';
function entryState() {
  if (state.ui.entry) return state.ui.entry;
  let e = null;
  try { e = JSON.parse(localStorage.getItem(ENTRY_KEY)); } catch (err) { e = null; }
  const ok = isObj(e) && (e.var === null || (isObj(e.var) && Array.isArray(e.var.nodes)));
  return (state.ui.entry = ok ? { var: e.var && e.var.nodes.length ? e.var : null, white: String(e.white || ''), black: String(e.black || ''), result: String(e.result || '') } : { var: null, white: '', black: '', result: '' });
}
function entrySave() {
  const e = state.ui.entry;
  try {
    if (!e || (!e.var && !e.white && !e.black && !e.result)) localStorage.removeItem(ENTRY_KEY);
    else localStorage.setItem(ENTRY_KEY, JSON.stringify(e));
  } catch (err) { /* sem espaço: fica só na memória */ }
}
const entryCount = () => { const v = entryState().var; return v ? v.nodes.length : 0; };
const entryFen = () => { const v = entryState().var; return v && v.nodes.length ? v.nodes[v.nodes.length - 1].fen : ENTRY_POS.fen; };
/* Resultado que o próprio tabuleiro diz (mate ou empate) ou '*' */
function entryAutoResult() {
  const c = new Chess(entryFen());
  if (c.in_checkmate()) return c.turn() === 'w' ? '0-1' : '1-0';
  if (c.in_draw() || c.in_stalemate() || c.in_threefold_repetition() || c.insufficient_material()) return '1/2-1/2';
  return '*';
}
function entryPGN() {
  const e = entryState(), v = e.var, d = new Date();
  const res = e.result || entryAutoResult();
  const tags = [['Event', 'Partida no tabuleiro'], ['Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`],
    ['White', e.white.trim() || '?'], ['Black', e.black.trim() || '?'], ['Result', res]];
  let moves = '';
  (v ? v.nodes : []).forEach((n, i) => { moves += (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + n.san + ' '; });
  return tags.map(([k, x]) => `[${k} "${String(x).replace(/["\\]/g, '')}"]`).join('\n') + '\n\n' + moves + res;
}
function viewPartida(app, route) {
  // #/posicao/<id>: uma posição salva no mesmo tabuleiro de análise (sem lances da partida, sem Detalhes)
  const entry = route.name === 'tabuleiro'; // fazendo os lances de uma partida nova
  const posMode = route.name === 'posicao' || entry;
  const id = entry ? ENTRY_POS.id : route.parts[1], tab = !posMode && route.parts[2] === 'detalhes' ? 'detalhes' : 'revisao';
  const live = !posMode && id === 'atual';
  const pos = entry ? ENTRY_POS : posMode ? state.positions.find(p => p.id === id) : null;
  const rec = posMode ? (pos ? posRecord(pos) : null) : live ? job.rec : state.games.find(g => g.id === id);
  if (!rec) {
    app.innerHTML = `<div class="empty"><h3>${posMode ? 'Posição não encontrada' : 'Partida não encontrada'}</h3><p>Ela pode ter sido excluída.</p><a class="btn btn-primary" href="#/partidas">Ver livros</a></div>`;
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
    rv.drafts = new Map();
    rv.game = null;
    const mineBlack = rec.side === 'b' || (isMe(g.headers.Black) && !isMe(g.headers.White));
    rv.flip = state.settings.orientation === 'mine' && mineBlack;
    if (entry) { rv.flip = false; rv.var = entryState().var; } // continua os lances de onde parou
    else if (posMode) rv.flip = pos.fen.split(' ')[1] === 'b'; // posição: do ponto de vista de quem joga
    else if (route.params.has('lance')) rv.ply = +route.params.get('lance') || 0; // vindo de uma posição salva
  }
  rv.ply = Math.max(0, Math.min(nPos, rv.ply));
  // Lances testados só existem na aba Revisão; em Detalhes volta para o lance de onde a variante saiu.
  if (tab === 'detalhes' && rv.var) { rv.ply = rv.var.base; rv.var = null; }
  if (!rv.var) rv.game = null;
  if (rv.game) rv.game.thinking = false; // voltou para a página: um cálculo antigo foi cancelado ao sair
  // Avaliações conhecidas por posição (as da partida + as calculadas ao vivo)
  g.fens.forEach((f, i) => { if (ev[i] && !rv.cache.has(fkey(f))) rv.cache.set(fkey(f), ev[i]); });
  const h = g.headers;
  const hasClock = g.moves.some(m => m.clk != null);
  const keyPlies = rows.map((r, i) => (KEY_CLASSES.includes(r.cls) ? i + 1 : null)).filter(v => v != null);
  // Numeração dos lances testados numa posição: segue o FEN (ex.: 23… se começa com as pretas no lance 23)
  const P0 = posMode ? ((+g.fens[0].split(' ')[5] || 1) - 1) * 2 + (g.fens[0].split(' ')[1] === 'b' ? 1 : 0) : 0;
  // Fazendo os lances: nada do motor (só o tabuleiro)
  const E = entry ? { off: false, evalbar: false, arrow: false, feedback: false, live: false } : engineView();
  // Sem o feedback, o histórico e os lances atuais não mostram as notas (nem os lances-chave)
  const rowsShown = E.feedback ? rows : [];

  app.className = 'app wide';
  app.innerHTML = `<div class="review">
    <div class="board-col">
      <div class="player-strip" id="ps-top"></div>
      <div class="board-row"${E.evalbar ? '' : ' style="grid-template-columns:minmax(0,1fr)"'}>
        <div class="evalbar" id="rv-evalbar"${E.evalbar ? '' : ' hidden'}><i></i><small></small></div>
        <div class="board-wrap"><div id="rv-board"></div></div>
      </div>
      <div class="player-strip" id="ps-bot"></div>
    </div>
    <div class="panel">
      <div class="tabs" role="tablist">
        ${entry ? `<a class="tab-back" href="#/nova" aria-label="Voltar para Nova análise" title="Voltar para Nova análise">${icon('back')}</a>`
    : `<a class="tab-back" href="#/partidas/${esc(bookById(state.ui.lastBook || ALL_BOOK) ? state.ui.lastBook || ALL_BOOK : ALL_BOOK)}" aria-label="Voltar ao livro" title="Voltar ao livro">${icon('back')}</a>`}
        ${entry ? `<a role="tab" class="tab" href="#/tabuleiro" aria-selected="true">${icon('pawn')}<span>Fazer os lances</span></a>`
    : posMode ? `<a role="tab" class="tab" href="#/posicao/${esc(id)}" aria-selected="true">${icon('pawn')}<span>Posição</span></a>`
    : `<a role="tab" class="tab" href="#/partida/${esc(id)}" aria-selected="${tab === 'revisao'}">${icon('review')}<span>Revisão</span></a>
        <a role="tab" class="tab" href="#/partida/${esc(id)}/detalhes" aria-selected="${tab === 'detalhes'}">${icon('info')}<span>Detalhes</span></a>`}
      </div>
      ${entry ? '' : engineBarHTML(E)}
      ${live ? `<p class="small muted">${job.running ? `Resultado parcial · análise em andamento (${jobPct()}%) · <a href="#/analisando">ver progresso</a>` : 'Resultado parcial da última análise.'}</p>` : ''}
      <div id="rv-content" class="panel"></div>
      <div class="playback">
        <div class="ctrls">
          <button class="ctrl" data-go="first" title="Início (Home)" aria-label="Início">${icon('first')}</button>
          ${E.feedback ? `<button class="ctrl" data-go="prevKey" title="Lance-chave anterior" aria-label="Lance-chave anterior">${icon('prevKey')}</button>` : ''}
          <button class="ctrl" data-go="prev" title="Lance anterior (←)" aria-label="Lance anterior">${icon('prev')}</button>
          <button class="ctrl" data-go="next" title="Próximo lance (→)" aria-label="Próximo lance">${icon('next')}</button>
          ${E.feedback ? `<button class="ctrl" data-go="nextKey" title="Próximo lance-chave" aria-label="Próximo lance-chave">${icon('nextKey')}</button>` : ''}
          <button class="ctrl" data-go="last" title="Fim (End)" aria-label="Fim">${icon('last')}</button>
        </div>
        <div class="tools">
          <button class="tool" data-tool="flip" title="Girar tabuleiro" aria-label="Girar tabuleiro">${icon('flip')}</button>
          <div class="tools-more">
            <button class="tool" id="tools-btn" title="Mais ações" aria-label="Mais ações" aria-haspopup="true" aria-expanded="false" aria-controls="tools-menu">${icon('more')}</button>
            <div class="tools-menu glass" id="tools-menu" role="menu" hidden>
              ${tab === 'revisao' && !entry ? `<button role="menuitem" data-tool="bot">${icon('cpu')}<span>Continuar contra o computador</span></button>` : ''}
              <button role="menuitem" data-tool="save-pos">${icon('bookmark')}<span>Salvar esta posição</span></button>
              ${live || entry ? '' : `<button role="menuitem" data-tool="books">${icon('book')}<span>Livros desta ${posMode ? 'posição' : 'partida'}</span></button>`}
              ${posMode ? `<button role="menuitem" data-tool="fen">${icon('copy')}<span>Copiar o FEN da posição</span></button>`
    : `<button role="menuitem" data-tool="pgn">${icon('download')}<span>Baixar PGN</span></button>`}
              <button role="menuitem" data-tool="theme">${icon('theme')}<span>Trocar o tema do tabuleiro</span></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>`;

  const content = $('#rv-content');
  if (tab === 'revisao') {
    content.innerHTML = `
      <div class="cur-moves" id="rv-cur"></div>
      ${posMode ? '<div class="pos-card" id="pos-card"></div>' : `<div class="opening-line">${icon('info')}<span>${esc(g.opening)}${g.bookLen ? ` · lances de teoria até o ${Math.ceil(g.bookLen / 2)}º` : ''}${rec.depth ? ` · profundidade ${esc(rec.depth)}` : ''} · ${esc(engineOf(rec))}</span></div>`}
      <div class="live" id="rv-live"${E.live ? '' : ' hidden'}>
        <div class="live-head"><span class="live-dot" id="live-dot"></span><h3 id="live-name">Stockfish ao vivo</h3><span class="small muted num" id="live-depth"></span></div>
        <div class="live-lines" id="live-lines"></div>
      </div>
      <div class="verdict" id="rv-verdict"></div>
      ${live || posMode ? '' : '<div class="note-card" id="rv-note"></div>'}
      ${posMode ? '' : `${E.feedback ? `<button class="btn btn-primary btn-block btn-key" id="rv-key" title="Vai para o próximo lance em que alguém errou (imprecisão, erro ou erro grave)"${keyPlies.length ? '' : ' disabled'}>${icon('key')} ${keyPlies.length ? 'Próximo lance-chave' : 'Nenhum erro encontrado'}</button>` : ''}
      <div class="history" id="rv-hist">${historyHTML(g, rowsShown, live ? null : rec.notes)}</div>`}`;
  } else {
    content.innerHTML = (E.off ? noEngineDetailsHTML(rec, a) : detailsHTML(rec, a)) + (live ? '' : `<div class="card stack notes-card" id="rv-notes"></div>`);
  }

  const canPlay = tab === 'revisao'; // lances testados só na aba Revisão
  const gradeDepth = rec.depth || 12; // mesma profundidade da análise, para as notas serem comparáveis
  const liveOn = () => E.live;
  const ui = {
    sel: null, targets: [], drag: null, hover: null, returning: null, dropped: false, // jogar no tabuleiro
    marks: { squares: [], arrows: [] }, rdrag: null, // marcações do botão direito
    shownFen: null, badgeKey: '', // o que está desenhado (para animar a próxima mudança)
    live: null, liveKey: null, liveDone: false, arrow: null, error: null,
    noteEdit: false, notePly: undefined, // comentário do lance
    reveal: null, // análise sem motor: lance cuja nota a pessoa pediu para ver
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
    // Contra o computador: você de um lado, o Stockfish (com o nível) do outro, sem relógio
    const gm = rv.game, bot = gm && c !== gm.color;
    const typed = entry ? (c === 'w' ? entryState().white : entryState().black).trim() : '';
    const name = gm ? (bot ? 'Stockfish' : state.settings.username || 'Você') : entry ? typed || (c === 'w' ? 'Brancas' : 'Pretas') : nameOf(h, c);
    const elo = gm ? (bot ? botLevel(gm.level).label : '') : c === 'w' ? h.WhiteElo : h.BlackElo;
    let clk = null;
    if (!gm) {
      for (let i = shownPly() - 1; i >= 0; i--) { const m = g.moves[i]; if (m.color === c && m.clk != null) { clk = m.clk; break; } }
      if (clk == null && hasClock) { const tc = (h.TimeControl || '').match(/^(\d+)/); clk = tc ? +tc[1] : null; }
    }
    const generic = !gm && (posMode && !typed || !name || name === '?');
    const initials = bot ? 'SF' : name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || (c === 'w' ? 'BR' : 'PR');
    const you = gm ? !bot : isMe(name) || rec.side === c;
    // Sem nome de verdade (posição, tabuleiro), o avatar é só a cor das peças
    return `<div class="player">${generic ? `<span class="avatar side side-${c}" aria-hidden="true"></span>` : `<span class="avatar">${esc(initials)}</span>`}<span class="pname">${esc(name)}</span>${elo && elo !== '?' ? `<span class="pelo">(${esc(elo)})</span>` : ''}${you ? '<span class="tag t-you">você</span>' : ''}</div>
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
      last = m; best = e ? e[2] : liveBest();
      badge = m && row ? { sq: m.to, cls: row.cls } : null;
    }
    ui.arrow = best;
    const fen = curFen();
    // Animação: só quando a posição mudou por um lance (à frente ou voltando)
    const anim = animFor(ui.shownFen, fen);
    if (anim && ui.dropped) anim.settle = true; // soltou arrastando: a peça já está no destino
    ui.dropped = false;
    if (ui.shownFen && fkey(ui.shownFen) !== fkey(fen)) moveSound(fen, anim);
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
    // Contra o computador (ou sem o feedback) as dicas ficam escondidas: sem seta e sem a nota no tabuleiro
    if (rv.game || !E.feedback) badge = null;
    $('#rv-board').innerHTML = boardSVG(fen, {
      flip: rv.flip, last, best: E.arrow && !rv.game ? best : null, coords: state.settings.coords, badge, popBadge,
      playable: canPlay, sel: ui.sel, targets: ui.targets, marks,
      held: ui.drag ? ui.drag.from : ui.returning, hover: dragging ? ui.hover : null,
    });
    if (anim) animateBoard($('#rv-board svg'), anim, rv.flip);
  };
  /* Som da mudança de posição: lance à frente (captura, roque, xeque, promoção, fim), lance voltando ou salto. */
  const moveSound = (fen, anim) => {
    const c = new Chess(fen);
    if (!anim) return Sfx.play(c.in_checkmate() ? 'mate' : c.game_over() ? 'end' : 'move'); // salto de vários lances
    if (anim.reverse) return Sfx.play('takeback');
    Sfx.play(c.in_checkmate() ? 'mate' : c.game_over() ? 'end' : c.in_check() ? 'check' : anim.promo ? 'promote' : anim.rook ? 'castle' : anim.captured ? 'capture' : 'move');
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
      from: m.from, to: m.to, reverse, promo: !!m.promotion,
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
    bar.classList.toggle('empty', !e); // sem avaliação ainda (motor carregando): barra apagada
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
      const ply = P0 + v.base + i + 1;
      const num = n.color === 'w' ? `${Math.ceil(ply / 2)}.` : i === 0 ? `${Math.ceil(ply / 2)}…` : '';
      const gr = E.feedback ? n.grade : null;
      moves += `${num ? `<em>${num}</em>` : ''}<button class="mv${v.idx === i + 1 ? ' on' : ''}" data-v="${i + 1}">${clsDot(gr)}${esc(n.san)}${gr && CLS_SYM[gr.cls] ? `<sup class="s-${gr.cls}">${CLS_SYM[gr.cls]}</sup>` : ''}</button>`;
    });
    if (entry) return `<div class="var-head"><span class="small muted">Lances da partida</span></div>
      <div class="var-moves">${moves || '<span class="small muted">Comece pelo primeiro lance das brancas: clique ou arraste a peça.</span>'}</div>`;
    const verb = rv.game ? 'Jogando contra o computador' : 'Testando';
    return `<div class="var-head"><span class="small muted">${posMode ? `${verb} a partir da <b>posição salva</b>` : `${verb} a partir de <b>${from}</b>`}</span><button class="btn btn-soft btn-sm" data-act="exit-var">${icon('back')} ${posMode ? 'Voltar à posição' : 'Voltar à partida'}</button></div>
      <div class="var-moves">${moves || '<span class="small muted">Mova uma peça no tabuleiro.</span>'}</div>`;
  };
  const varVerdictHTML = () => {
    const v = rv.var;
    if (!E.feedback) return noFeedbackHTML();
    if (v.idx === 0) {
      return `<div class="verdict-head"><span class="vbadge">${icon('pawn')}</span><h3>Teste seus lances</h3></div>
        <p class="desc">Clique ou arraste uma peça para jogar. Cada lance é avaliado como na análise da partida.</p>`;
    }
    const n = v.nodes[v.idx - 1], num = moveNum(P0 + v.base + v.idx, n.color), gr = gradeNode(v.idx);
    if (!gr) {
      return `<div class="verdict-head"><span class="vbadge">…</span><h3>${num} ${esc(n.san)}</h3></div>
        <p class="desc">${liveOn() ? 'Avaliando o lance…' : 'Ligue o Stockfish ao vivo para avaliar este lance.'}</p>`;
    }
    const before = rv.cache.get(fkey(varFen(v.idx - 1))), after = rv.cache.get(fkey(n.fen));
    return verdictCard({ cls: gr.cls, num, san: n.san, bs: uciToSan(varFen(v.idx - 1), gr.best), e0: before, e1: after, acc: gr.acc, wb: gr.wb, wa: gr.wa, tested: true });
  };

  /* Sem o feedback: no lugar do cartão do lance, um lembrete (e, sem motor, a opção de ver só este lance) */
  const noFeedbackHTML = () => {
    if (!E.off) return '';
    const canReveal = !rv.var && !posMode && rv.ply > 0 && rows[rv.ply - 1];
    return `<div class="verdict-head"><span class="vbadge">${icon('bulb')}</span><h3>Análise sem motor</h3></div>
      <p class="desc">Pense em cada posição por conta própria: as avaliações, a seta e as notas dos lances estão escondidas. Teste ideias no tabuleiro à vontade.</p>
      ${canReveal ? `<button type="button" class="btn btn-soft btn-sm" data-act="reveal">${icon('review')} Ver a nota deste lance</button>` : ''}`;
  };
  const verdictNow = () => {
    if (entry) return '';
    if (rv.game) return gameCardHTML();
    if (rv.var) return varVerdictHTML();
    if (posMode) return E.off ? noFeedbackHTML() : posVerdictHTML();
    if (E.feedback || (E.off && ui.reveal === rv.ply)) return verdictHTML(a, rv.ply);
    return noFeedbackHTML();
  };

  /* ---------- Fazer os lances: nomes, resultado e analisar ---------- */
  const paintEntryCard = box => {
    const e = entryState(), n = entryCount(), auto = entryAutoResult(), u = state.ui;
    if (!box.dataset.ready) {
      box.dataset.ready = '1';
      const RES = [['', 'Pelo tabuleiro'], ['1-0', 'Brancas venceram (1-0)'], ['0-1', 'Pretas venceram (0-1)'], ['1/2-1/2', 'Empate (½-½)'], ['*', 'Sem resultado (*)']];
      box.innerHTML = `<div class="pos-card-head"><div><span class="ob-kicker">Nova análise</span><h2>Faça os lances da partida</h2></div></div>
        <p class="small muted">Jogue as brancas e as pretas, um lance de cada vez. Errou? Use <b>Desfazer</b>, ou volte com ← e jogue outro lance no lugar.</p>
        <div class="entry-names">
          <div class="field"><label class="label" for="en-w">Brancas</label><input id="en-w" class="input" autocomplete="off" placeholder="Nome de quem jogou de brancas" value="${esc(e.white)}"></div>
          <div class="field"><label class="label" for="en-b">Pretas</label><input id="en-b" class="input" autocomplete="off" placeholder="Nome de quem jogou de pretas" value="${esc(e.black)}"></div>
        </div>
        <div class="entry-names">
          <div class="field"><label class="label" for="en-res">Resultado</label><select id="en-res" class="select">${RES.map(([v, l]) => `<option value="${v}"${e.result === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><span class="label">Seu lado</span><div class="seg" id="en-side"><button type="button" data-side="w">Brancas</button><button type="button" data-side="b">Pretas</button><button type="button" data-side="both">Ambos</button></div></div>
        </div>
        <div class="row entry-actions"><button type="button" class="btn btn-primary btn-display" data-entry="go"></button><button type="button" class="btn" data-entry="undo">${icon('back')} Desfazer</button><button type="button" class="btn btn-plain" data-entry="reset">Começar de novo</button></div>
        <p class="small muted" id="en-info"></p>`;
      const strips = () => { $('#ps-top').innerHTML = strip(rv.flip ? 'w' : 'b'); $('#ps-bot').innerHTML = strip(rv.flip ? 'b' : 'w'); };
      $('#en-w', box).addEventListener('input', ev => { e.white = ev.target.value; entrySave(); strips(); });
      $('#en-b', box).addEventListener('input', ev => { e.black = ev.target.value; entrySave(); strips(); });
      $('#en-res', box).addEventListener('change', ev => { e.result = ev.target.value; entrySave(); paintEntryCard(box); });
      $('#en-side', box).addEventListener('click', ev => { const b = ev.target.closest('[data-side]'); if (b) { u.side = b.dataset.side; paintEntryCard(box); } });
    }
    for (const b of $$('#en-side button', box)) b.setAttribute('aria-pressed', String(b.dataset.side === u.side));
    const go = $('[data-entry="go"]', box);
    go.disabled = !n; go.textContent = n ? `Analisar ${plural(n, 'lance', 'lances')}` : 'Analisar partida';
    $('[data-entry="undo"]', box).disabled = !n;
    $('[data-entry="reset"]', box).disabled = !n && !e.white && !e.black;
    const depthLabel = (DEPTHS.find(([v]) => v === +(u.depth ?? state.settings.depth)) || [0, ''])[1];
    const bk = u.bookTarget && u.bookTarget !== ALL_BOOK && bookById(u.bookTarget);
    $('#en-info', box).textContent = `${!e.result && auto !== '*' ? `Pelo tabuleiro: ${auto === '1/2-1/2' ? 'empate' : auto === '1-0' ? 'brancas venceram' : 'pretas venceram'}. ` : ''}Profundidade: ${depthLabel}. Salva ${bk ? `no livro ${bookTitle(bk)}` : 'na Coleção completa'} (dá para mudar em Nova análise).`;
  };
  const entryUndo = () => {
    const v = rv.var;
    if (!v || !v.nodes.length) return;
    v.nodes.pop();
    if (!v.nodes.length) rv.var = null; else v.idx = v.nodes.length;
    Sfx.play('takeback');
    refresh();
  };
  const entryReset = async () => {
    const ok = await confirmModal({ title: 'Começar de novo?', text: 'Os lances feitos e os nomes serão apagados.', confirm: 'Apagar e recomeçar' });
    if (!ok) return;
    state.ui.entry = null; rv.var = null; entrySave();
    const box = $('#pos-card'); if (box) delete box.dataset.ready;
    refresh();
  };
  const entryAnalyze = () => {
    if (!entryCount()) return;
    if (job.running) { toast('Já há uma análise em andamento. Espere terminar.'); location.hash = '#/analisando'; return; }
    const u = state.ui, pgn = entryPGN();
    try { parseGame(pgn); } catch (err) { toast('Não foi possível montar o PGN desses lances.'); return; }
    state.ui.entry = null; rv.id = null; rv.var = null; entrySave();
    startJob([pgn], +(u.depth ?? state.settings.depth), u.side, u.bookTarget || ALL_BOOK);
    location.hash = '#/analisando';
  };

  /* ---------- Posição salva ---------- */
  const posCurHTML = () => entry ? `<div class="var-head"><span class="small muted">Lances da partida</span></div>
      <div class="var-moves"><span class="small muted">Comece pelo primeiro lance das brancas: clique ou arraste a peça.</span></div>` : `<div class="mline"><em>—</em><span class="muted">Posição salva</span><span></span></div>`;
  const posVerdictHTML = () => `<div class="verdict-head"><span class="vbadge">${icon('pawn')}</span><h3>${posTurn(pos.fen)}</h3></div>
    <p class="desc">Clique ou arraste uma peça para testar lances a partir daqui. Cada lance é avaliado como na análise de uma partida, e o Stockfish ao vivo mostra as melhores continuações.</p>`;
  const paintPosCard = () => {
    const box = $('#pos-card');
    if (!box) return;
    if (entry) return paintEntryCard(box);
    const from = posFrom(pos), gid = pos.src && pos.src.gid && state.games.some(x => x.id === pos.src.gid) ? pos.src.gid : null;
    box.innerHTML = `<div class="pos-card-head"><div><span class="ob-kicker">Posição salva</span><h2 class="${pos.title ? '' : 'untitled'}">${esc(posTitle(pos))}</h2></div>
        <button type="button" class="btn btn-soft btn-sm" data-pos="edit">Editar</button></div>
      ${pos.note ? `<p class="note-text">${esc(pos.note)}</p>` : ''}
      ${from ? `<p class="small muted">${gid ? `<a href="#/partida/${esc(gid)}?lance=${+pos.src.ply || 0}">${esc(from)}</a>` : esc(from)}</p>` : ''}
      <code class="pos-fen" title="FEN da posição">${esc(pos.fen)}</code>`;
  };
  const editPos = async () => {
    const r = await positionFormModal({ title: 'Editar posição', fen: pos.fen, name: pos.title, note: pos.note, showBooks: false, confirm: 'Salvar' });
    if (!r) return;
    pos.title = r.title; pos.note = r.note;
    savePositions(); paintPosCard(); toast('Posição atualizada');
  };
  /* "Salvar posição": guarda a posição do tabuleiro (da partida ou de um lance testado) num ou mais livros. */
  const savePosFromBoard = async () => {
    const fen = curFen(), had = state.positions.find(p => fkey(p.fen) === fkey(fen));
    if (had) { toast('Essa posição já está salva'); await pickBooksFor(had.id, 'pos'); return; }
    let src = null;
    if (!posMode) {
      const base = shownPly(), bm = base > 0 ? g.moves[base - 1] : null;
      src = { game: `${nameOf(h, 'w')} × ${nameOf(h, 'b')}`, ply: base, after: bm ? `${moveNum(base, bm.color)} ${bm.san}` : '', var: !!(rv.var && rv.var.idx > 0) };
      if (!live) src.gid = rec.id;
    }
    const lb = state.ui.lastBook && state.ui.lastBook !== ALL_BOOK && state.books.some(b => b.id === state.ui.lastBook) ? state.ui.lastBook : null;
    const r = await positionFormModal({ title: 'Salvar posição', fen, books: lb ? [lb] : [], confirm: 'Salvar posição' });
    if (!r) return;
    const { p } = storePosition(r, src);
    const nb = booksOfPos(p.id).length;
    toast(nb ? `Posição salva em ${plural(nb, 'livro', 'livros')}` : 'Posição salva na Coleção completa');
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
    // Contra o computador o lance nunca "segue a partida": vira sempre um lance da partida nova
    if (!rv.game && atGame && base < nPos && g.moves[base].lan === lan) { go(base + 1); return true; }
    if (!rv.var) rv.var = { base: rv.ply, nodes: [], idx: 0 };
    else {
      const next = rv.var.nodes[rv.var.idx];
      if (next && next.lan === lan) { varGo(rv.var.idx + 1); return true; }
      rv.var.nodes.length = rv.var.idx; // novo lance substitui o resto da variante
    }
    pushNode(c, mv);
    rv.var.idx = rv.var.nodes.length;
    refresh();
    return true;
  };
  /* Acrescenta à variante o lance `mv` já jogado em `c` (fim de jogo já entra avaliado). */
  const pushNode = (c, mv) => {
    const fen = c.fen();
    if (c.in_checkmate()) rv.cache.set(fkey(fen), [c.turn() === 'w' ? -10000 : 10000, null, null]);
    else if (c.game_over()) rv.cache.set(fkey(fen), [0, null, null]);
    rv.var.nodes.push({ san: mv.san, lan: mv.from + mv.to + (mv.promotion || ''), from: mv.from, to: mv.to, color: mv.color, fen });
  };

  /* ---------- Contra o computador ----------
     rv.game = { color, level, start, thinking }: você joga `color` a partir da posição do tabuleiro, e o
     Stockfish (o mesmo motor da análise ao vivo, com força limitada) responde. Os lances ficam numa variante;
     ao encerrar, ela continua lá e volta a ser analisada e classificada como qualquer lance testado. */
  let alive = true; // vira false ao sair da página (ver cleanup): uma resposta atrasada do motor é ignorada
  const varEndFen = () => varFen(rv.var.nodes.length);
  const gameResult = c => {
    if (c.in_checkmate()) return c.turn() !== rv.game.color ? 'Xeque-mate. Você venceu!' : 'Xeque-mate. O computador venceu.';
    if (c.in_stalemate()) return 'Afogamento: empate.';
    if (c.insufficient_material()) return 'Empate: material insuficiente.';
    return 'Empate pela regra dos 50 lances.';
  };
  const canUndo = () => rv.var.nodes.slice(rv.game.start).some(n => n.color === rv.game.color);
  const gameCardHTML = () => {
    const gm = rv.game, lv = botLevel(gm.level), end = new Chess(varEndFen()), over = end.game_over();
    let status;
    if (over) status = gameResult(end);
    else if (gm.thinking) status = liveSF && liveSF.engine && liveSF.engine.kind ? 'O computador está pensando…' : engineLoadText();
    else if (rv.var.idx < rv.var.nodes.length) status = 'Você está vendo um lance anterior. Jogar daqui desfaz os lances seguintes.';
    else status = end.in_check() ? 'Sua vez. Você está em xeque.' : 'Sua vez.';
    return `<div class="verdict-head"><span class="vbadge">${icon('cpu')}</span><h3>Contra o computador</h3></div>
      <p class="desc">Você joga de ${gm.color === 'w' ? 'Brancas' : 'Pretas'} · nível ${esc(lv.label)}. A análise e as dicas voltam quando você encerrar.</p>
      <p class="game-status${over ? ' over' : ''}${gm.thinking ? ' thinking' : ''}">${esc(status)}</p>
      <div class="game-acts"><button type="button" class="btn btn-soft btn-sm" data-act="game-undo"${canUndo() ? '' : ' disabled'}>Desfazer lance</button><button type="button" class="btn btn-sm${over ? ' btn-primary' : ''}" data-act="game-end">Encerrar e analisar</button></div>`;
  };
  const paintGame = () => { if (rv.game && $('#rv-verdict')) $('#rv-verdict').innerHTML = gameCardHTML(); };
  /* Vez do computador: pede o lance ao motor e só aplica se a posição ainda for a mesma (sem desfazer no meio). */
  const engineMove = async fen => {
    const gm = rv.game, len = rv.var.nodes.length, t0 = performance.now();
    gm.thinking = true;
    paintGame();
    if (!liveSF) liveSF = new LiveAnalyzer({ lines: 3, maxDepth: 26 });
    let uci = null;
    try { uci = await liveSF.bestMove(fen, botLevel(gm.level).cfg); } catch (err) {
      gm.thinking = false;
      if (alive && rv.game === gm) { paintGame(); toast('Não foi possível carregar o Stockfish'); }
      return;
    }
    const wait = 450 - (performance.now() - t0); // um respiro mínimo, para a resposta não parecer instantânea
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    if (!alive || rv.game !== gm) return; // saiu da página, ou a partida foi encerrada ou trocada
    gm.thinking = false;
    if (!uci || rv.var.nodes.length !== len || fkey(varEndFen()) !== fkey(fen)) { paintGame(); gameTick(); return; }
    const c = new Chess(fen), mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    if (!mv) { paintGame(); return; }
    pushNode(c, mv);
    rv.var.idx = rv.var.nodes.length;
    refresh();
  };
  const gameTick = () => {
    const gm = rv.game;
    if (!alive || !gm || gm.thinking || rv.var.idx < rv.var.nodes.length) return;
    const c = new Chess(varEndFen());
    if (!c.game_over() && c.turn() !== gm.color) engineMove(c.fen());
  };
  const startGame = async () => {
    const fen = curFen(), c = new Chess(fen);
    if (c.game_over()) { toast(c.in_checkmate() ? 'Essa posição já é xeque-mate.' : 'Essa posição já é empate.'); return; }
    const r = await botModal({ turn: c.turn(), level: state.settings.botLevel });
    if (!r) return;
    state.settings.botLevel = r.level;
    store.set('xa-settings', state.settings);
    if (!rv.var) rv.var = { base: rv.ply, nodes: [], idx: 0 };
    else rv.var.nodes.length = rv.var.idx; // continua da posição exibida; o resto da variante sai
    rv.game = { color: r.color, level: r.level, start: rv.var.nodes.length, thinking: false };
    rv.flip = r.color === 'b'; // a sua cor embaixo
    if (liveSF) liveSF.stop();
    refresh();
  };
  const gameUndo = () => {
    const gm = rv.game;
    if (!gm || !canUndo()) return;
    if (gm.thinking && liveSF) liveSF.stop();
    const n = rv.var.nodes;
    // Tira o último lance; se a vez ficar com o computador, tira também o seu (volta para a sua vez)
    n.pop();
    if (n.length > gm.start && new Chess(varEndFen()).turn() !== gm.color) n.pop();
    rv.var.idx = n.length;
    refresh();
  };
  const endGame = () => {
    if (!rv.game) return;
    if (rv.game.thinking && liveSF) liveSF.stop();
    rv.game = null;
    refresh();
    toast('Partida encerrada. Os lances seguem na variante para analisar.');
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
    const ln = liveSF && liveSF.engine && liveSF.engine.kind ? liveSF.engine.label : 'Stockfish';
    if ($('#live-name').textContent !== ln + ' ao vivo') $('#live-name').textContent = ln + ' ao vivo';
    let body;
    if (!on) body = '<p class="small muted">Ligue para ver as melhores continuações enquanto testa lances.</p>';
    else if (c.game_over()) body = `<p class="small muted">${c.in_checkmate() ? 'Xeque-mate.' : 'Empate.'} Não há lances para analisar.</p>`;
    else if (ui.error) body = `<p class="small err">Não foi possível carregar o Stockfish: ${esc(ui.error)}</p>`;
    else if (!ui.live || ui.liveKey !== fkey(curFen()) || !ui.live.lines.length) {
      body = `<p class="small muted">${liveSF && liveSF.engine && liveSF.engine.kind ? 'Calculando…' : esc(engineLoadText())}</p>`;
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
      if (rv.game) return; // contra o computador: sem avaliação nem seta
      const free = rv.var || !ev[rv.ply]; // sem avaliação guardada: segue o motor ao vivo
      if (free) setEvalbar(currentEval());
      if (free && !ui.drag && liveBest() !== ui.arrow) drawBoard();
    });
  };
  /* Uma avaliação nova pode completar a nota do lance testado. */
  const afterCache = () => {
    if (!rv.var || rv.var.idx === 0 || rv.game) return;
    const had = !!rv.var.nodes[rv.var.idx - 1].grade;
    if (had || !gradeNode(rv.var.idx)) return;
    $('#rv-verdict').innerHTML = varVerdictHTML();
    $('#rv-cur').innerHTML = varLineHTML();
    if (!ui.drag) drawBoard();
  };
  const startLive = () => {
    if (!canPlay || rv.game) return; // contra o computador o motor está jogando, não analisando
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

  /* ---------- Seus comentários ---------- */
  const NOTE_MAX = 2000;
  const notePly = () => (rv.var ? null : rv.ply); // só lances da partida (não os testados)
  const noteHead = k => { const m = g.moves[k - 1]; return `${moveNum(k, m.color)} ${esc(m.san)}`; };
  const paintNote = () => {
    const box = $('#rv-note');
    if (!box) return;
    const k = notePly();
    if (k == null || k === 0) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const saved = savedNote(rec, k), text = noteOf(rec, k), editing = ui.noteEdit || rv.drafts.has(k);
    if (!editing) {
      box.innerHTML = saved
        ? `<div class="note-head"><b>Seu comentário</b><span class="small muted">${noteHead(k)}</span><button type="button" class="btn btn-soft btn-sm" data-note="edit">Editar</button></div><p class="note-text">${esc(saved)}</p>`
        : `<button type="button" class="btn btn-soft btn-sm note-add" data-note="edit">${icon('review')} Comentar ${noteHead(k)}</button>`;
      return;
    }
    const dirty = text.trim() !== saved.trim();
    box.innerHTML = `<div class="note-head"><b>Seu comentário</b><span class="small muted">${noteHead(k)}</span>${dirty ? '<span class="tag t-unsaved">não salvo</span>' : ''}</div>
      <textarea class="note-area" id="note-area" rows="3" maxlength="${NOTE_MAX}" placeholder="O que você pensou neste lance? Ex.: tive medo do xeque e não vi o cavalo…">${esc(text)}</textarea>
      <div class="note-actions">${saved ? '<button type="button" class="btn btn-sm" data-note="del">Apagar</button>' : ''}<span class="spacer"></span><button type="button" class="btn btn-sm" data-note="cancel">Cancelar</button><button type="button" class="btn btn-primary btn-sm" data-note="save"${dirty ? '' : ' disabled'}>Salvar</button></div>`;
  };
  const markHist = k => { const b = $(`#rv-hist .mv[data-i="${k}"]`); if (b) b.classList.toggle('has-note', !!savedNote(rec, k)); };
  const noteSaved = k => { saveNotes(rec, k); ui.noteEdit = false; markHist(k); paintNote(); paintNotesCard(); toast('Comentário salvo'); };
  const paintNotesCard = () => {
    const box = $('#rv-notes');
    if (!box) return;
    const gen = noteOf(rec, 'geral'), dirty = gen.trim() !== savedNote(rec, 'geral').trim();
    const list = Object.entries(rec.notes || {}).map(([k, t]) => [+k, t]).filter(([k]) => g.moves[k - 1]).sort((x, y) => x[0] - y[0]);
    box.innerHTML = `<div class="between"><h3 style="font-size:15px">Suas impressões da partida</h3>${dirty ? '<span class="tag t-unsaved">não salvo</span>' : ''}</div>
      <textarea class="note-area" id="impr-area" rows="5" maxlength="${NOTE_MAX * 2}" placeholder="Como foi a partida para você? O plano, o momento em que ela virou, o que levar para a próxima…">${esc(gen)}</textarea>
      <div class="note-actions"><span class="small muted">Fica salvo junto com a análise e vai no PGN baixado.</span><span class="spacer"></span><button type="button" class="btn btn-primary btn-sm" data-note="save-geral"${dirty ? '' : ' disabled'}>Salvar impressões</button></div>
      ${list.length ? `<div class="stack-sm"><span class="label">Comentários nos lances</span><div class="notes-list">${list.map(([k, t]) => `<button type="button" class="note-item" data-note-go="${k}"><b>${noteHead(k)}</b><span>${esc(t)}</span></button>`).join('')}</div></div>` : ''}`;
  };
  content.addEventListener('input', e => {
    if (e.target.id === 'note-area') {
      const k = notePly();
      rv.drafts.set(k, e.target.value);
      const dirty = e.target.value.trim() !== savedNote(rec, k).trim();
      $('[data-note="save"]', content).disabled = !dirty;
      const head = $('#rv-note .note-head');
      const tag = $('.t-unsaved', head);
      if (dirty && !tag) head.insertAdjacentHTML('beforeend', '<span class="tag t-unsaved">não salvo</span>');
      else if (!dirty && tag) tag.remove();
    } else if (e.target.id === 'impr-area') {
      rv.drafts.set('geral', e.target.value);
      const dirty = e.target.value.trim() !== savedNote(rec, 'geral').trim();
      $('[data-note="save-geral"]', content).disabled = !dirty;
      const head = $('#rv-notes .between'), tag = $('.t-unsaved', head);
      if (dirty && !tag) head.insertAdjacentHTML('beforeend', '<span class="tag t-unsaved">não salvo</span>');
      else if (!dirty && tag) tag.remove();
    }
  });
  content.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if (e.target.id === 'note-area') { e.preventDefault(); const b = $('[data-note="save"]', content); if (!b.disabled) b.click(); }
      if (e.target.id === 'impr-area') { e.preventDefault(); const b = $('[data-note="save-geral"]', content); if (!b.disabled) b.click(); }
    } else if (e.key === 'Escape' && e.target.id === 'note-area') { e.stopPropagation(); $('[data-note="cancel"]', content).click(); }
  });
  content.addEventListener('click', async e => {
    const go2 = e.target.closest('[data-note-go]');
    if (go2) { rv.ply = +go2.dataset.noteGo; rv.var = null; location.hash = `#/partida/${id}`; return; }
    const b = e.target.closest('[data-note]');
    if (!b) return;
    const act = b.dataset.note, k = notePly();
    if (act === 'edit') { ui.noteEdit = true; paintNote(); const t = $('#note-area'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
    else if (act === 'cancel') { rv.drafts.delete(k); ui.noteEdit = false; paintNote(); }
    else if (act === 'save') noteSaved(k);
    else if (act === 'del') {
      const ok = await confirmModal({ title: 'Apagar este comentário?', text: `O seu comentário em ${g.moves[k - 1].san} será removido.`, confirm: 'Apagar' });
      if (!ok) return;
      rv.drafts.set(k, ''); saveNotes(rec, k); ui.noteEdit = false; markHist(k); paintNote(); toast('Comentário apagado');
    } else if (act === 'save-geral') { saveNotes(rec, 'geral'); paintNotesCard(); toast('Impressões salvas'); }
  });
  if (!live && !posMode) {
    leaveGuard = {
      dirty: () => notesDirty(rec), stays: r => r.name === 'partida' && r.parts[1] === id,
      save: () => saveNotes(rec), discard: () => rv.drafts.clear(),
      title: 'Sair sem salvar os comentários?', text: 'Você escreveu comentários que ainda não foram salvos. Se sair agora, eles serão perdidos.',
    };
  }

  /* ---------- Navegação ---------- */
  const refresh = () => {
    ui.sel = null; ui.targets = [];
    if (fkey(curFen()) !== fkey(ui.shownFen || '')) ui.marks = { squares: [], arrows: [] }; // marcações valem para uma posição
    drawBoard();
    $('#ps-top').innerHTML = strip(rv.flip ? 'w' : 'b');
    $('#ps-bot').innerHTML = strip(rv.flip ? 'b' : 'w');
    setEvalbar(rv.game ? null : currentEval());
    const ply = shownPly(), v = rv.var;
    const dis = v
      ? { first: false, prev: false, next: v.idx >= v.nodes.length, last: v.idx >= v.nodes.length }
      : { first: ply === 0, prev: ply === 0, next: ply === nPos, last: ply === nPos };
    if (rv.game || (entry && v)) { dis.first = dis.prev = v.idx === 0; }
    // Posição salva ou tabuleiro sem lances: não há o que navegar
    const pb = $('.playback .ctrls'); if (pb) pb.hidden = posMode && !v; // contra o computador a navegação fica dentro da partida nova
    dis.prevKey = !!rv.game || !keyPlies.some(k => k < ply);
    dis.nextKey = !!rv.game || !keyPlies.some(k => k > ply);
    for (const [k, d] of Object.entries(dis)) { const b = $(`[data-go="${k}"]`); if (b) b.disabled = d; }
    if (entry) { entryState().var = rv.var; entrySave(); paintPosCard(); }
    if (tab === 'revisao') {
      $('#rv-cur').innerHTML = v ? varLineHTML() : posMode ? posCurHTML() : curMovesHTML(g, rowsShown, ply);
      if (ui.reveal !== rv.ply || v) ui.reveal = null; // "ver a nota" vale só para o lance em que foi pedido
      $('#rv-verdict').innerHTML = verdictNow();
      $('#rv-verdict').hidden = !$('#rv-verdict').innerHTML.trim();
      $('#rv-live').hidden = !!rv.game || !E.live;
      for (const b of $$('#rv-hist .mv.on')) b.classList.remove('on');
      const cur = $(`#rv-hist .mv[data-i="${ply}"]`);
      if (cur) {
        cur.classList.add('on');
        const box = $('#rv-hist'), top = cur.offsetTop - box.offsetTop;
        if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 2;
      }
      // Mudou de lance: o modo de edição fecha, mas o texto não salvo continua guardado como rascunho
      if (ui.notePly !== notePly()) { ui.notePly = notePly(); ui.noteEdit = false; paintNote(); }
      startLive();
      gameTick();
    } else drawDetailsChart(a, ply);
  };
  /* go: navega na partida (sai da variante); varGo: navega dentro da variante. */
  const go = p => {
    if (rv.game && rv.game.thinking && liveSF) liveSF.stop();
    rv.var = null; rv.game = null; // sair da variante encerra a partida contra o computador
    rv.ply = Math.max(0, Math.min(nPos, p));
    refresh();
  };
  const varGo = i => { rv.var.idx = Math.max(0, Math.min(rv.var.nodes.length, i)); refresh(); };
  const step = d => {
    if (!rv.var) return go(rv.ply + d);
    if (d < 0 && rv.var.idx === 0) return rv.game || entry ? undefined : go(rv.var.base);
    varGo(rv.var.idx + d);
  };

  const nextKey = () => keyPlies.find(k => k > shownPly()) ?? keyPlies[0];
  $('.review', app).addEventListener('click', e => {
    if (e.target.closest('[data-pos="edit"]')) { editPos(); return; }
    const en = e.target.closest('[data-entry]');
    if (en) { const k = en.dataset.entry; if (k === 'go') entryAnalyze(); else if (k === 'undo') entryUndo(); else if (k === 'reset') entryReset(); return; }
    if (e.target.closest('[data-act="game-undo"]')) { gameUndo(); return; }
    if (e.target.closest('[data-act="game-end"]')) { endGame(); return; }
    const mv = e.target.closest('.mv[data-i]');
    if (mv) return go(+mv.dataset.i);
    const vm = e.target.closest('.mv[data-v]');
    if (vm) return varGo(+vm.dataset.v);
    if (e.target.closest('[data-act="exit-var"]')) return go(rv.var ? rv.var.base : rv.ply);
    if (e.target.closest('[data-act="reveal"]')) { ui.reveal = rv.ply; $('#rv-verdict').innerHTML = verdictNow(); return; }
    if (e.target.closest('#eng-opts')) {
      const pop = $('#eng-pop'), open = pop.hidden;
      pop.hidden = !open; e.target.closest('#eng-opts').setAttribute('aria-expanded', String(open));
      if (open) pop.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // no celular o menu pode abrir abaixo da dobra
      return;
    }
    const pv = e.target.closest('[data-pv]');
    if (pv) { const u = pv.dataset.pv; return doMove(u.slice(0, 2), u.slice(2, 4), u[4]); }
    const c = e.target.closest('[data-go]');
    if (c) {
      const act = c.dataset.go, ply = shownPly();
      if (act === 'first') { if (rv.game || (entry && rv.var)) varGo(0); else go(0); }
      else if (act === 'prev') step(-1);
      else if (act === 'next') step(1);
      else if (act === 'last') { if (rv.var) varGo(rv.var.nodes.length); else go(nPos); }
      else if (act === 'nextKey') { const k = keyPlies.find(k2 => k2 > ply); if (k != null) go(k); }
      else if (act === 'prevKey') { const k = [...keyPlies].reverse().find(k2 => k2 < ply); if (k != null) go(k); }
      return;
    }
    if (e.target.closest('#rv-key')) { const k = nextKey(); if (k != null) go(k); return; }
    if (e.target.closest('#tools-btn')) {
      const m = $('#tools-menu'), open = m.hidden;
      m.hidden = !open; $('#tools-btn').setAttribute('aria-expanded', String(open));
      if (open) { m.scrollIntoView({ block: 'nearest' }); const f = $('[role=menuitem]', m); if (f) f.focus(); }
      return;
    }
    const t = e.target.closest('[data-tool]');
    if (t && t.closest('#tools-menu')) { $('#tools-menu').hidden = true; $('#tools-btn').setAttribute('aria-expanded', 'false'); }
    if (t) {
      const tool = t.dataset.tool;
      if (tool === 'tab') location.hash = `#/partida/${id}${tab === 'revisao' ? '/detalhes' : ''}`;
      else if (tool === 'flip') { rv.flip = !rv.flip; refresh(); }
      else if (tool === 'bot') startGame();
      else if (tool === 'books') { if (posMode) pickBooksFor(pos.id, 'pos'); else pickBooksFor(rec.id); }
      else if (tool === 'save-pos') savePosFromBoard();
      else if (tool === 'fen') {
        const f = curFen();
        navigator.clipboard.writeText(f).then(() => toast('FEN copiado'), () => toast('Não foi possível copiar: ' + f));
      }
      else if (tool === 'pgn') downloadFile(`${nameOf(h, 'w')}-vs-${nameOf(h, 'b')}.pgn`.replace(/[^\w.\-]+/g, '_'), live ? rec.pgn : pgnWithNotes(rec, g), 'application/x-chess-pgn');
      else if (tool === 'theme') {
        const order = BOARD_THEMES.map(t => t[0]);
        state.settings.theme = order[(order.indexOf(state.settings.theme) + 1) % order.length];
        saveSettings();
        toast('Tema do tabuleiro: ' + Object.fromEntries(BOARD_THEMES)[state.settings.theme]);
      }
    }
  });
  /* Análise sem motor e o que mostrar: muda a configuração e redesenha a tela (no mesmo lance) */
  $('.review', app).addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'eng-off') state.settings.noEngine = t.checked;
    else if (t.dataset.eng) state.settings[t.dataset.eng] = t.checked;
    else return;
    if (liveSF) liveSF.stop();
    const reopen = !!t.dataset.eng; // trocando uma opção, o menu continua aberto
    saveSettings();
    render();
    if (reopen && $('#eng-pop')) { $('#eng-pop').hidden = false; $('#eng-opts').setAttribute('aria-expanded', 'true'); const k = $(`[data-eng="${t.dataset.eng}"]`); if (k) k.focus(); }
    else if ($('#eng-off')) $('#eng-off').focus();
    if (t.id === 'eng-off') toast(t.checked ? 'Análise sem motor: avaliações escondidas' : 'Motor de volta');
  });
  // Fecha o menu "Exibir" ao clicar fora ou com Esc
  const onDocClick = e => {
    const pop = $('#eng-pop'); if (pop && !pop.hidden && !e.target.closest('.eng-opts-wrap')) { pop.hidden = true; $('#eng-opts').setAttribute('aria-expanded', 'false'); }
    const tm = $('#tools-menu'); if (tm && !tm.hidden && !e.target.closest('.tools-more')) { tm.hidden = true; $('#tools-btn').setAttribute('aria-expanded', 'false'); }
  };
  document.addEventListener('click', onDocClick);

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
    const gm = rv.game, blocked = gm && (p && p.color !== gm.color || gm.thinking); // contra o computador: só as suas peças, na sua vez
    if (!p || p.color !== c.turn() || blocked) { ui.sel = null; ui.targets = []; return false; }
    ui.sel = sq;
    const seen = new Set();
    ui.targets = c.moves({ square: sq, verbose: true })
      .filter(m => !seen.has(m.to) && seen.add(m.to))
      .map(m => ({ sq: m.to, capture: !!m.captured }));
    return true;
  };
  const tryMove = (from, to) => { ui.sel = null; ui.targets = []; if (!doMove(from, to)) { if (from !== to) Sfx.play('illegal'); ui.dropped = false; drawBoard(); } };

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
        if (sq && sq !== d.from) Sfx.play('illegal'); // soltou numa casa onde a peça não pode ir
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
    else if (e.key === 'Home') { e.preventDefault(); if (rv.game || (entry && rv.var)) varGo(0); else go(0); }
    else if (e.key === 'End') { e.preventDefault(); if (rv.game || (entry && rv.var)) varGo(rv.var.nodes.length); else go(nPos); }
    else if (e.key === 'Escape' && $('#tools-menu') && !$('#tools-menu').hidden) { $('#tools-menu').hidden = true; $('#tools-btn').setAttribute('aria-expanded', 'false'); $('#tools-btn').focus(); }
    else if (e.key === 'Escape' && $('#eng-pop') && !$('#eng-pop').hidden) { $('#eng-pop').hidden = true; $('#eng-opts').setAttribute('aria-expanded', 'false'); $('#eng-opts').focus(); }
    else if (e.key === 'Escape') { ui.sel = null; ui.targets = []; ui.marks = { squares: [], arrows: [] }; drawBoard(); }
  };
  document.addEventListener('keydown', onKey);
  let ro = null;
  if (tab === 'detalhes') {
    const box = $('#rv-chart'), tbox = $('#rv-time');
    // Os dois gráficos (avaliação e tempo) navegam do mesmo jeito: clique ou arraste
    for (const el of [box, tbox].filter(Boolean)) {
      const pick = ev2 => { const r = el.getBoundingClientRect(); go(Math.round(((ev2.clientX - r.left) / r.width) * nPos)); };
      el.addEventListener('pointerdown', ev2 => { pick(ev2); el.setPointerCapture(ev2.pointerId); });
      el.addEventListener('pointermove', ev2 => { if (ev2.buttons) pick(ev2); });
    }
    if (box) { ro = new ResizeObserver(() => drawDetailsChart(a, rv.ply)); ro.observe(box); } // sem motor não há gráficos
  }
  cleanup = () => {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onDocClick);
    if (ro) ro.disconnect();
    if (raf) cancelAnimationFrame(raf);
    if (ui.drag && ui.drag.ghost) { ui.drag.alive = false; ui.drag.ghost.remove(); }
    document.body.classList.remove('dragging');
    document.removeEventListener('contextmenu', onMenu, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    alive = false;
    if (liveSF) liveSF.stop();
  };
  if (tab === 'detalhes' && liveSF) liveSF.stop();
  const offLoad = onEngineLoad(() => { paintLive(); if (rv.game && rv.game.thinking) paintGame(); });
  const prevCleanup = cleanup;
  cleanup = () => { prevCleanup(); offLoad(); };
  refresh();
  paintNotesCard();
  paintPosCard();
}

/* Janela de "Continuar contra o computador": a sua cor (padrão: quem joga na posição) e o nível.
   Devolve { color, level } ou null. */
function botModal({ turn = 'w', level } = {}) {
  return new Promise(resolve => {
    let color = turn, lv = botLevel(level).id;
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal modal-form bot-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-text"><h2 id="modal-title">Continuar contra o computador</h2><p>Jogue a partir da posição do tabuleiro contra o Stockfish. A análise e as dicas ficam escondidas até você encerrar.</p></div>
      <div class="field"><span class="label">Você joga de</span>
        <div class="seg" id="bot-color" role="group" aria-label="Sua cor">${[['w', 'Brancas'], ['b', 'Pretas']].map(([v, l]) => `<button type="button" data-c="${v}" aria-pressed="${v === color}">${l}${v === turn ? ' <span class="muted">· a vez</span>' : ''}</button>`).join('')}</div></div>
      <div class="field"><span class="label">Nível</span>
        <div class="seg bot-levels" id="bot-level" role="group" aria-label="Nível">${BOT_LEVELS.map(l => `<button type="button" data-l="${l.id}" aria-pressed="${l.id === lv}">${l.label}</button>`).join('')}</div>
        <p class="small muted" id="bot-desc">${esc(botLevel(lv).desc)}</p></div>
      <div class="actions"><button class="btn btn-primary" data-r="go">Começar</button><button class="btn" data-r="no">Cancelar</button></div>
    </div></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    let downOut = false;
    const back = $('.modal-backdrop', root);
    back.addEventListener('pointerdown', e => { downOut = e.target === back; });
    back.addEventListener('click', e => {
      if (e.target === back) { if (downOut) close(null); return; }
      const cb = e.target.closest('[data-c]'), lb = e.target.closest('[data-l]'), rb = e.target.closest('[data-r]');
      if (cb) { color = cb.dataset.c; for (const b of $$('[data-c]', root)) b.setAttribute('aria-pressed', String(b === cb)); }
      else if (lb) { lv = lb.dataset.l; for (const b of $$('[data-l]', root)) b.setAttribute('aria-pressed', String(b === lb)); $('#bot-desc').textContent = botLevel(lv).desc; }
      else if (rb) close(rb.dataset.r === 'go' ? { color, level: lv } : null);
    });
    $('[data-r="go"]', root).focus();
  });
}

const moveNum = (ply, color) => `${Math.ceil(ply / 2)}${color === 'w' ? '.' : '…'}`;
function mvButton(g, rows, j, notes) {
  const m = g.moves[j];
  if (!m) return '<span></span>';
  const r = rows[j];
  return `<button class="mv${notes && notes[j + 1] ? ' has-note' : ''}" data-i="${j + 1}"${r && CLS_LABEL[r.cls] ? ` aria-label="${esc(m.san)}: ${CLS_LABEL[r.cls]}" title="${CLS_LABEL[r.cls]}"` : ''}>${clsDot(r)}${esc(m.san)}${r && CLS_SYM[r.cls] ? `<sup class="s-${r.cls}">${CLS_SYM[r.cls]}</sup>` : ''}</button>`;
}
/* Bolinha com a cor da classificação do lance. */
function clsDot(r) {
  return r ? `<i class="mk mk-${r.cls}" title="${CLS_LABEL[r.cls]}"></i>` : '';
}
function historyHTML(g, rows, notes) {
  let out = '';
  for (let i = 0; i < g.moves.length; i += 2) out += `<div class="hrow"><em>${i / 2 + 1}.</em>${mvButton(g, rows, i, notes)}${mvButton(g, rows, i + 1, notes)}</div>`;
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
    good: 'Perde pouco ou nada em relação ao melhor lance.',
    inacc: `Perde um pouco da vantagem.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
    mistake: `Deixa escapar boa parte da vantagem.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
    blunder: `Muda o rumo da partida.${bs ? ` O melhor era <b>${esc(bs)}</b>.` : ''}`,
  };
  const badge = { book: icon('pawn'), best: '!', good: '✓', inacc: '?!', mistake: '?', blunder: '??' }[cls];
  const showCmp = bs && cls !== 'best' && cls !== 'book' && bs !== san;
  return `<div class="verdict-head"><span class="vbadge t-${cls}">${badge}</span><h3>${num} ${esc(san)} ${titles[cls]}</h3><span class="eval-pill">${fmtEval(e1)}</span></div>
    ${tested ? '<span class="small muted">Lance testado por você</span>' : ''}
    <p>${texts[cls]}</p>
    <p class="desc small">Avaliação ${fmtEval(e0)} → <b>${fmtEval(e1)}</b> · <span title="Quanto do valor do melhor lance este lance manteve">precisão do lance ${fmt0(acc)}%</span>${spent != null ? ` · ${fmtClock(spent)} gastos` : ''}</p>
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
        <div class="kv"><span title="ACPL: quanto, em média, cada lance perdeu em relação ao melhor, em centésimos de peão. Quanto menor, melhor.">Perda média por lance</span><b>${fmt0(s.acpl)}</b></div>
        <div class="kv${s.book ? '' : ' zero'}"><span><i class="mk mk-book"></i>Lances teóricos</span><b>${s.book}</b></div>
        <div class="kv${s.best ? '' : ' zero'}"><span><i class="mk mk-best"></i>Melhores lances</span><b>${s.best}</b></div>
        <div class="kv${s.inacc ? '' : ' zero'}"><span><i class="mk mk-inacc"></i>Imprecisões</span><b>${s.inacc}</b></div>
        <div class="kv${s.mistake ? '' : ' zero'}"><span><i class="mk mk-mistake"></i>Erros</span><b>${s.mistake}</b></div>
        <div class="kv${s.blunder ? '' : ' zero'}"><span><i class="mk mk-blunder"></i>Erros graves</span><b>${s.blunder}</b></div>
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
    <div class="game-title"><b>${esc(nameOf(h, 'w'))} × ${esc(nameOf(h, 'b'))}</b><span>${esc(h.Result || '*')} · ${esc(g.opening)}${h.Event && h.Event !== '?' ? ' · ' + esc(h.Event) : ''}${h.Date && !/\?/.test(h.Date) ? ' · ' + esc(fmtDate(h.Date)) : ''}${rec.depth ? ' · profundidade ' + esc(rec.depth) : ''} · analisada com ${esc(engineOf(rec))}</span></div>
    <div class="sum-grid">${card('w')}${card('b')}</div>
    <div class="card stack" style="padding:16px;gap:10px">
      <div class="between"><h3 style="font-size:15px">Precisão por fase</h3><span class="legend"><span><i class="swatch w"></i>Brancas</span><span><i class="swatch b"></i>Pretas</span></span></div>
      ${phase('open')}${phase('mid')}${phase('end')}
    </div>
    ${impulseHTML(a)}`;
}
/* Aba Detalhes na análise sem motor: só o que não vem do Stockfish (o título e os comentários) */
function noEngineDetailsHTML(rec, a) {
  const h = a.g.headers;
  return `<div class="game-title"><b>${esc(nameOf(h, 'w'))} × ${esc(nameOf(h, 'b'))}</b><span>${esc(h.Result || '*')} · ${esc(a.g.opening)}${h.Event && h.Event !== '?' ? ' · ' + esc(h.Event) : ''}${h.Date && !/\?/.test(h.Date) ? ' · ' + esc(fmtDate(h.Date)) : ''}</span></div>
    <div class="card stack" style="padding:20px;gap:8px"><h3 style="font-size:15px">Análise sem motor</h3>
      <p class="small muted">A precisão, o gráfico de avaliação, os erros e os lances impulsivos ficam escondidos para não entregar onde estão os lances-chave. Desligue a análise sem motor, no alto, para vê-los.</p></div>`;
}
/* Cartão "Lances impulsivos": contagem por jogador e o tempo de cada lance (js/analysis.js: impulseOf) */
function impulseHTML(a) {
  const imp = a.imp || (a.imp = impulseOf(a));
  const head = `<div class="imp-head"><h3 style="font-size:15px">Lances impulsivos</h3><span class="small muted">Menos de ${IMPULSE_SEC} s, sem a abertura</span></div>`;
  if (!imp.ok) return `<div class="card stack imp-card" style="padding:16px;gap:8px">${head}<p class="small muted">${esc(imp.reason)}</p></div>`;
  const h = a.g.headers;
  const side = c => {
    const s = imp.S[c], pct = s.n ? Math.round((s.imp / s.n) * 100) : 0;
    return `<div class="imp-side">
      <div class="who"><span class="swatch ${c}"></span>${esc(nameOf(h, c))}</div>
      <div class="big num">${s.imp}<small>· ${pct}%</small></div>
      <span class="small muted">de ${plural(s.n, 'lance contado', 'lances contados')}</span>
      <span class="small ${s.err ? 'imp-err' : 'muted'}">${s.imp ? (s.err ? `${plural(s.err, 'virou', 'viraram')} imprecisão ou erro` : 'nenhum virou erro') : 'nenhum lance impulsivo'}</span>
    </div>`;
  };
  return `<div class="card stack imp-card" style="padding:16px;gap:12px">
      ${head}
      <div class="imp-grid">${side('w')}${side('b')}</div>
      <div id="rv-time" class="imp-chart"></div>
      <div class="legend"><span><i class="mk" style="background:var(--c-mistake)"></i>Impulsivo</span><span><i class="mk" style="background:var(--c-blunder)"></i>Impulsivo que virou erro</span><span><i class="mk" style="background:var(--fill-1)"></i>Abertura ou lance forçado (não conta)</span><span class="faint">Brancas em cima, pretas embaixo · linha tracejada: ${IMPULSE_SEC} s</span></div>
    </div>`;
}
function drawDetailsChart(a, ply) {
  const box = $('#rv-chart');
  if (!box) return;
  box.innerHTML = chartSVG(a.cps, a.g.fens.length, a.rows, ply, { w: box.clientWidth || 520, h: 140 });
  const tbox = $('#rv-time');
  if (tbox && a.imp && a.imp.ok) tbox.innerHTML = timeChartSVG(a.imp, a.g.fens.length, ply, { w: tbox.clientWidth || 520, h: 120 });
  const m = ply > 0 ? a.g.moves[ply - 1] : null;
  $('#rv-chart-cap').textContent = m ? `Lance atual: ${moveNum(ply, m.color)} ${m.san}` : 'Posição inicial';
}

/* ---------- Livros ----------
   #/partidas            estante com os livros ("Coleção completa" primeiro)
   #/partidas/<id>       livro aberto: folha de rosto à esquerda, índice de partidas e posições à direita
   #/posicao/<id>        uma posição salva, aberta no tabuleiro de análise (ver viewPartida) */
const pad2 = n => String(n); // (antes com zero à esquerda: "03")
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/* Capa: um retângulo na cor do livro (ou a foto escolhida) com a lombada sugerida à esquerda.
   tag = 'a' (estante) ou 'div' (dentro do livro). */
function bookCoverHTML(b, tag = 'a') {
  const cnt = bookCount(b);
  const attrs = tag === 'a' ? ` href="#/partidas/${esc(b.id)}" aria-label="${esc(bookTitle(b))}, ${esc(cnt)}"` : ' aria-hidden="true"';
  return `<${tag} class="bk"${attrs} style="--bk:${bookColor(b.color)}">
    <span class="bk-cover${b.cover ? ' has-photo' : ''}${b.name ? '' : ' no-title'}"${isCoverData(b.cover) ? ` style="background-image:url('${esc(b.cover)}')"` : ''}>${b.name ? `<span class="bk-title">${esc(b.name)}</span>${icon('pawn', 'bk-icon')}` : ''}</span>
    ${tag === 'a' ? `<span class="bk-name${b.name ? '' : ' untitled'}">${esc(bookTitle(b))}</span><span class="bk-sub">${esc(cnt)}</span>` : ''}
  </${tag}>`;
}
function viewPartidas(app, route) {
  const id = route.parts[1];
  if (id) return viewLivro(app, route, id);
  const all = bookById(ALL_BOOK);
  app.innerHTML = `
    <header class="page-head"><h1>Livros</h1><p class="lead">Guarde partidas analisadas e posições para estudar. Tudo o que você salva fica na Coleção completa; crie livros por tema (aberturas, finais, táticas…) para organizar.</p></header>
    <div class="shelf">
      ${[all, ...state.books].map(b => `<div class="shelf-slot">${bookCoverHTML(b)}</div>`).join('')}
      <div class="shelf-slot"><button type="button" class="bk bk-new" id="new-book"><span class="bk-cover">${icon('plus')}</span><span class="bk-name">Novo livro</span><span class="bk-sub">Nome, cor e foto da capa</span></button></div>
    </div>`;
  $('#new-book').addEventListener('click', async () => {
    const r = await bookFormModal({ title: 'Novo livro', confirm: 'Criar livro' });
    if (!r) return;
    const b = newBook(r.name, r.color, r.cover);
    toast(b.name ? `Livro "${b.name}" criado` : 'Livro criado');
    location.hash = '#/partidas/' + b.id;
  });
}
/* Texto de origem de uma posição: "Da partida A × B, depois de 23. Cf3" */
function posFrom(p) {
  const s = p.src;
  if (!s || !s.game) return '';
  return `${s.var ? 'Variante de' : 'Da partida'} ${s.game}${s.after ? `${s.var ? ', a partir de ' : ', depois de '}${s.after}` : ', posição inicial'}`;
}
/* Linha de baixo de uma posição na lista: a vez, de onde veio (quando o título não diz) */
function posSub(p) {
  const s = p.src;
  let from = '';
  if (p.title) from = posFrom(p);
  else if (s && s.game) from = s.after ? `${s.var ? 'Variante a partir de' : 'Depois de'} ${s.after}` : 'Posição inicial';
  return [posTurn(p.fen), from].filter(Boolean).join(' · ');
}
function viewLivro(app, route, id) {
  const b = bookById(id);
  if (!b) {
    app.innerHTML = `<div class="empty"><h3>Livro não encontrado</h3><p>Ele pode ter sido excluído.</p><a class="btn btn-primary" href="#/partidas">Ver livros</a></div>`;
    return;
  }
  state.ui.lastBook = id;
  if (route.params.has('q')) state.ui.q = route.params.get('q');
  const games = bookGames(b), n = games.length, positions = bookPositions(b), np = positions.length;
  const accs = games.flatMap(r => {
    const s = r.summary || {}, mine = isMe(r.headers.White) ? ['w'] : isMe(r.headers.Black) ? ['b'] : !myNames().length && (r.side === 'w' || r.side === 'b') ? [r.side] : [];
    return mine.map(c => s[c] && s[c].acc).filter(v => v != null);
  });
  const last = games[0];
  const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  app.className = 'app wide';
  app.innerHTML = `<div class="livro-page">
    <a class="back-link" href="#/partidas">${icon('back')} Livros</a>
    <div class="open-book" style="--bk:${bookColor(b.color)}">
      <section class="ob-page ob-left">
        ${bookCoverHTML(b, 'div')}
        <div class="ob-heading"><span class="ob-kicker">${b.all ? 'Tudo o que você salvou' : 'Livro'}</span><h1 class="ob-title${b.name ? '' : ' untitled'}">${esc(bookTitle(b))}</h1></div>
        <dl class="ob-facts">
          ${fact('Partidas', pad2(n))}
          ${fact('Posições', pad2(np))}
          ${accs.length ? fact('Sua precisão média', fmt1(accs.reduce((x, y) => x + y, 0) / accs.length) + '%') : ''}
          ${last ? fact('Última análise', esc(new Date(last.createdAt || Date.now()).toLocaleDateString('pt-BR'))) : ''}
          ${b.all ? fact('Livros', pad2(state.books.length)) : fact('Criado em', esc(new Date(b.createdAt || Date.now()).toLocaleDateString('pt-BR')))}
        </dl>
        <div class="ob-actions">
          <a class="btn btn-sm btn-review" href="#/revisao/${esc(encodeURIComponent(b.id))}">${icon('target')} Revisar livro</a>
          <a class="btn btn-primary btn-sm" href="#/nova${b.all ? '' : '?livro=' + encodeURIComponent(b.id)}">${icon('plus')} Analisar partida${b.all ? '' : ' para este livro'}</a>
          <button type="button" class="btn btn-sm" data-act="add-pos">${icon('plus')} Adicionar posição</button>
          ${b.all ? '<button type="button" class="btn btn-sm" data-act="copy">' + icon('copy') + ' Copiar base (JSON)</button>'
            : `<button type="button" class="btn btn-sm" data-act="add">Escolher partidas e posições</button><button type="button" class="btn btn-sm" data-act="edit">Renomear ou trocar capa</button><button type="button" class="btn btn-sm btn-ghost-danger" data-act="del-book">Excluir livro</button>`}
        </div>
      </section>
      <section class="ob-page ob-right">
        <div class="ob-head"><h2>Índice</h2>
          <div class="input-icon ob-search">${icon('search')}<input id="q" class="input" type="search" placeholder="Buscar jogador, abertura, posição ou comentário" value="${esc(state.ui.q)}"></div></div>
        <div id="toc"></div>
      </section>
    </div></div>`;

  const renderToc = () => {
    const q = state.ui.q.trim().toLowerCase();
    const list = games.filter(r => !q || [r.headers.White, r.headers.Black, r.opening, r.headers.Event, r.impressions, SEAL_NAME[r.seal], ...b.folders.filter(f => f.ids.includes(r.id)).map(f => f.name), ...Object.values(r.notes || {})].join(' ').toLowerCase().includes(q));
    const plist = positions.filter(p => !q || [posTitle(p), p.note, posFrom(p)].join(' ').toLowerCase().includes(q));
    const who = nm => (isMe(nm) ? `<b class="me">${esc(nm)}</b>` : esc(nm || '—'));
    const box = $('#toc');
    if (!n && !np) {
      box.innerHTML = `<div class="ob-empty"><p>${b.all ? 'Nada salvo ainda.' : 'Este livro ainda está em branco.'}</p>
        <p class="small muted">${b.all ? 'Analise uma partida ou adicione uma posição e ela aparece aqui.' : 'Adicione partidas que você já analisou e posições (de uma partida ou pelo FEN), ou analise uma partida nova direto para este livro.'}</p>
        <div class="row">${b.all ? '' : '<button type="button" class="btn btn-soft btn-sm" data-act="add">Escolher partidas e posições</button>'}<button type="button" class="btn btn-soft btn-sm" data-act="add-pos">Adicionar posição</button></div></div>`;
      return;
    }
    if (!list.length && !plist.length) { box.innerHTML = '<p class="ob-empty small muted">Nada encontrado para essa busca.</p>'; return; }
    const both = n && np; // com os dois tipos no livro, cada lista ganha um título
    const item = r => {
      const h = r.headers, s = r.summary || {}, others = booksOf(r.id).filter(x => x.id !== b.id);
      const noted = r.impressions || (r.notes && Object.keys(r.notes).length);
      return `<li class="toc-item" data-open="${esc(r.id)}" tabindex="0" aria-label="${esc(`${h.White || 'Brancas'} × ${h.Black || 'Pretas'}, ${h.Result || '*'}`)}"${b.all ? '' : ` draggable="true" data-drag="${esc(r.id)}"`}>
        <span class="toc-n">${games.indexOf(r) + 1}</span>
        <div class="toc-main">
          <div class="toc-line">${sealHTML(r.seal)}<span class="toc-players">${who(h.White)} × ${who(h.Black)}</span><span class="toc-res">${esc(h.Result || '*')}</span></div>
          <div class="toc-sub">${esc(r.opening)}${h.Date && !/\?/.test(h.Date) ? ' · ' + esc(fmtDate(h.Date)) : ''} · precisão ${fmt1(s.w && s.w.acc)} / ${fmt1(s.b && s.b.acc)} · ${esc(engineOf(r))}${r.depth ? ', prof. ' + esc(r.depth) : ''}${noted ? ' · <span class="toc-noted">com comentários</span>' : ''}</div>
          ${b.all && others.length ? `<div class="toc-books">${others.map(x => `<span class="chip" style="--bk:${bookColor(x.color)}">${esc(bookTitle(x))}</span>`).join('')}</div>` : ''}
        </div>
        <button type="button" class="toc-more" aria-label="Ações desta partida" aria-expanded="false">${icon('more')}</button>
        <div class="toc-acts">
          <button type="button" class="btn btn-sm ic" data-seal="${esc(r.id)}" title="${r.seal ? 'Trocar o selo' : 'Pôr um selo'}" aria-label="Selo">${r.seal ? sealSVG(r.seal, 'icon') : icon('seal')}</button>
          ${b.all ? '' : `<button type="button" class="btn btn-sm ic" data-move="${esc(r.id)}" title="Mover para uma pasta" aria-label="Mover para uma pasta">${icon('folder')}</button>`}
          <button type="button" class="btn btn-sm" data-books="${esc(r.id)}" title="Escolher os livros desta partida">${icon('book')} Livros</button>
          ${b.all ? `<button type="button" class="btn btn-sm btn-ghost-danger" data-del="${esc(r.id)}">Excluir</button>` : `<button type="button" class="btn btn-sm" data-rm="${esc(r.id)}" title="Tira só deste livro; a partida continua salva">Tirar do livro</button>`}
        </div>
      </li>`;
    };
    const ol = rs => `<ol class="toc">${rs.map(item).join('')}</ol>`;
    let gamesHTML = '';
    if (b.all) gamesHTML = list.length ? `${both ? `<h3 class="toc-sec">Partidas <span>${pad2(list.length)}</span></h3>` : ''}${ol(list)}` : '';
    else if (n) {
      // Livro temático: pastas (recolhíveis) e, embaixo, as partidas sem pasta
      const inFolder = new Set(b.folders.flatMap(f => f.ids));
      const loose = list.filter(r => !inFolder.has(r.id));
      const folds = b.folders.map(f => {
        const fl = list.filter(r => f.ids.includes(r.id));
        if (q && !fl.length) return '';
        const isOpen = q ? true : !f.closed;
        return `<section class="fold${isOpen ? ' open' : ''}" data-fold="${esc(f.id)}">
          <div class="fold-head" role="button" tabindex="0" aria-expanded="${isOpen}" data-fold-toggle="${esc(f.id)}">
            ${icon('chevron', 'icon fold-chev')}${icon('folder', 'icon fold-ic')}<span class="fold-name">${esc(f.name)}</span><span class="fold-n">${fl.length}</span>
            <span class="fold-acts"><button type="button" class="btn btn-sm" data-fold-rename="${esc(f.id)}">Renomear</button><button type="button" class="btn btn-sm btn-ghost-danger" data-fold-del="${esc(f.id)}">Excluir pasta</button></span>
          </div>
          <div class="fold-body"><div class="fold-inner">${fl.length ? ol(fl) : '<p class="fold-empty">Pasta vazia. Arraste partidas para cá ou use o botão de pasta de uma partida.</p>'}</div></div>
        </section>`;
      }).join('');
      gamesHTML = `<div class="toc-bar"><h3 class="toc-sec">Partidas <span>${pad2(list.length)}</span></h3><button type="button" class="btn btn-soft btn-sm" data-act="new-folder">${icon('plus')} Nova pasta</button></div>
        ${folds}
        ${loose.length || (b.folders.length && !q) ? `<div class="fold-loose" data-fold-loose>${b.folders.length ? '<div class="fold-loose-head">Sem pasta</div>' : ''}${loose.length ? ol(loose) : '<p class="fold-empty">Todas as partidas estão em pastas.</p>'}</div>` : ''}`;
    }
    const posHTML = plist.length ? `${both ? `<h3 class="toc-sec">Posições <span>${pad2(plist.length)}</span></h3>` : ''}<ul class="pos-grid">${plist.map(p => {
      const others = booksOfPos(p.id).filter(x => x.id !== b.id);
      return `<li class="pos-item" data-open-pos="${esc(p.id)}" tabindex="0" aria-label="${esc(posTitle(p))}">
        <div class="pos-thumb">${boardSVG(p.fen, { coords: false, flip: p.fen.split(' ')[1] === 'b' })}</div>
        <div class="pos-main">
          <b class="pos-title${p.title ? '' : ' untitled'}">${esc(posTitle(p))}</b>
          <span class="toc-sub">${esc(posSub(p))}</span>
          ${p.note ? `<span class="pos-note">${esc(p.note)}</span>` : ''}
          ${b.all && others.length ? `<div class="toc-books">${others.map(x => `<span class="chip" style="--bk:${bookColor(x.color)}">${esc(bookTitle(x))}</span>`).join('')}</div>` : ''}
        </div>
        <div class="pos-acts">
          <button type="button" class="btn btn-sm" data-pbooks="${esc(p.id)}" title="Escolher os livros desta posição">${icon('book')} Livros</button>
          ${b.all ? `<button type="button" class="btn btn-sm btn-ghost-danger" data-pdel="${esc(p.id)}">Excluir</button>` : `<button type="button" class="btn btn-sm" data-prm="${esc(p.id)}" title="Tira só deste livro; a posição continua salva">Tirar do livro</button>`}
        </div>
      </li>`;
    }).join('')}</ul>` : '';
    box.innerHTML = gamesHTML + posHTML;
  };
  $('#q').addEventListener('input', e => { state.ui.q = e.target.value; renderToc(); });
  const page = $('.livro-page', app);
  const folderById = fid => b.folders.find(f => f.id === fid);
  /* Abre ou recolhe uma pasta sem redesenhar a lista (a altura anima pelo CSS) */
  const toggleFolder = fid => {
    const f = folderById(fid), sec = $(`[data-fold="${CSS.escape(fid)}"]`, page);
    if (!f || !sec) return;
    const isOpen = !sec.classList.contains('open');
    sec.classList.toggle('open', isOpen);
    Sfx.play(isOpen ? 'open' : 'close');
    $('.fold-head', sec).setAttribute('aria-expanded', isOpen);
    if (!state.ui.q.trim()) { f.closed = !isOpen; saveBooks(); } // com busca, as pastas abrem só para mostrar o resultado
  };
  const moveToFolder = (gid, fid) => {
    for (const f of b.folders) f.ids = f.ids.filter(x => x !== gid);
    const f = fid && folderById(fid);
    if (f) { f.ids.push(gid); f.closed = false; }
    saveBooks(); renderToc();
    Sfx.play('drop');
    toast(f ? `Partida movida para "${f.name}"` : 'Partida tirada da pasta');
  };
  const askFolderName = async (title, value = '', confirm = 'Criar pasta') => {
    const nm = await promptModal({ title, label: 'Nome da pasta', value, placeholder: 'ex.: Siciliana, Finais de torre, Erros de cálculo', confirm });
    return nm ? nm.slice(0, 60) : null;
  };
  page.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open-pos]')) { e.preventDefault(); location.hash = '#/posicao/' + e.target.dataset.openPos; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open]')) { e.preventDefault(); location.hash = '#/partida/' + e.target.dataset.open; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-fold-toggle]')) { e.preventDefault(); toggleFolder(e.target.dataset.foldToggle); }
  });
  // Arrastar uma partida para uma pasta (ou para "Sem pasta")
  let dragId = null;
  page.addEventListener('dragstart', e => {
    const it = e.target.closest('[data-drag]');
    if (!it) return;
    dragId = it.dataset.drag;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    it.classList.add('dragging-row');
  });
  page.addEventListener('dragend', () => { dragId = null; for (const x of $$('.dragging-row, .drop-over', page)) x.classList.remove('dragging-row', 'drop-over'); });
  const dropZone = e => e.target.closest('[data-fold], [data-fold-loose]');
  page.addEventListener('dragover', e => {
    const z = dragId && dropZone(e);
    if (!z) return;
    e.preventDefault();
    for (const x of $$('.drop-over', page)) if (x !== z) x.classList.remove('drop-over');
    z.classList.add('drop-over');
  });
  page.addEventListener('drop', e => {
    const z = dragId && dropZone(e);
    if (!z) return;
    e.preventDefault();
    const gid = dragId, fid = z.dataset.fold || null;
    const now = b.folders.find(f => f.ids.includes(gid));
    if ((now ? now.id : null) !== fid) moveToFolder(gid, fid);
  });
  page.addEventListener('click', async e => {
    // Celular: "⋯" mostra e esconde as ações da partida
    const more = e.target.closest('.toc-more');
    if (more) {
      e.stopPropagation();
      const li = more.closest('.toc-item'), open = !li.classList.contains('acts-open');
      for (const x of $$('.toc-item.acts-open', page)) { x.classList.remove('acts-open'); $('.toc-more', x).setAttribute('aria-expanded', 'false'); }
      li.classList.toggle('acts-open', open); more.setAttribute('aria-expanded', String(open));
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'copy') {
        const json = exportBase();
        try { await navigator.clipboard.writeText(json); toast('Base copiada para a área de transferência'); }
        catch (err) { downloadFile('livros-xadrez.json', json, 'application/json'); toast('Base baixada como arquivo JSON'); }
      } else if (a === 'edit') {
        const r = await bookFormModal({ title: 'Editar livro', name: b.name, color: b.color, cover: b.cover || null, confirm: 'Salvar' });
        if (!r) return;
        b.name = r.name.trim().slice(0, 60); b.color = r.color;
        if (r.cover) b.cover = r.cover; else delete b.cover;
        saveBooks(); render(); toast('Livro atualizado');
      } else if (a === 'del-book') {
        const what = [n ? plural(n, 'partida', 'partidas') : '', np ? plural(np, 'posição', 'posições') : ''].filter(Boolean).join(' e ');
        const ok = await confirmModal({ title: b.name ? `Excluir o livro "${b.name}"?` : 'Excluir este livro?', text: `O livro some da estante.${what ? ` ${n + np === 1 ? 'A' : 'As'} ${what} ${n + np === 1 ? 'continua salva' : 'continuam salvas'} na Coleção completa.` : ''}`, confirm: 'Excluir livro' });
        if (!ok) return;
        state.books = state.books.filter(x => x.id !== b.id); saveBooks();
        toast('Livro excluído');
        location.hash = '#/partidas';
      } else if (a === 'add') {
        const all = sortedGames(), allP = sortedPositions();
        if (!all.length && !allP.length) { toast('Analise uma partida ou adicione uma posição primeiro'); return; }
        const heads = all.length && allP.length;
        const ids = await checklistModal({
          title: b.name ? `Conteúdo de "${b.name}"` : 'Conteúdo deste livro', text: 'Marque as partidas e as posições que devem estar neste livro.', confirm: 'Salvar',
          items: [
            ...(heads ? [{ head: 'Partidas' }] : []),
            ...all.map(r => ({ id: 'g:' + r.id, label: `${r.headers.White || 'Brancas'} × ${r.headers.Black || 'Pretas'}`, sub: `${r.headers.Result || '*'} · ${r.opening}${r.headers.Date && !/\?/.test(r.headers.Date) ? ' · ' + fmtDate(r.headers.Date) : ''}`, checked: b.ids.includes(r.id) })),
            ...(heads ? [{ head: 'Posições' }] : []),
            ...allP.map(p => ({ id: 'p:' + p.id, label: posTitle(p), sub: posSub(p), checked: b.pos.includes(p.id) })),
          ],
        });
        if (!ids) return;
        b.ids = ids.filter(x => x.startsWith('g:')).map(x => x.slice(2));
        b.pos = ids.filter(x => x.startsWith('p:')).map(x => x.slice(2));
        saveBooks(); render(); toast('Livro atualizado');
      } else if (a === 'new-folder') {
        const nm = await askFolderName('Nova pasta');
        if (!nm) return;
        b.folders.push({ id: newFolderId(), name: nm, ids: [] });
        saveBooks(); renderToc(); toast(`Pasta "${nm}" criada`);
      } else if (a === 'add-pos') {
        const r = await positionFormModal({ title: 'Adicionar posição', askFen: true, books: b.all ? [] : [b.id], confirm: 'Salvar posição' });
        if (!r) return;
        const { dup } = storePosition(r);
        render();
        toast(dup ? 'Essa posição já estava salva: livros atualizados' : 'Posição salva');
      }
      return;
    }
    const bk = e.target.closest('[data-books]');
    if (bk) { e.stopPropagation(); if (await pickBooksFor(bk.dataset.books)) render(); return; }
    const pbk = e.target.closest('[data-pbooks]');
    if (pbk) { e.stopPropagation(); if (await pickBooksFor(pbk.dataset.pbooks, 'pos')) render(); return; }
    const sl = e.target.closest('[data-seal]');
    if (sl) {
      e.stopPropagation();
      const r = state.games.find(g => g.id === sl.dataset.seal);
      if (!r) return;
      const s = await sealModal(r.seal || '');
      if (s == null || s === (r.seal || '')) return;
      if (s) r.seal = s; else delete r.seal;
      saveGames(); renderToc();
      if (s) Sfx.play('promote');
      toast(s ? `Selo: ${SEAL_NAME[s]}` : 'Selo tirado');
      return;
    }
    const mv = e.target.closest('[data-move]');
    if (mv) {
      e.stopPropagation();
      const gid = mv.dataset.move, now = b.folders.find(f => f.ids.includes(gid));
      const v = await choiceModal({
        title: 'Mover para a pasta', text: now ? `Agora ela está em "${now.name}".` : 'Agora ela está sem pasta.',
        actions: [
          ...b.folders.filter(f => f !== now).map(f => ({ label: f.name, value: f.id, cls: 'btn-soft' })),
          ...(now ? [{ label: 'Sem pasta', value: '-', cls: 'btn-soft' }] : []),
          { label: 'Nova pasta…', value: '+', cls: 'btn-primary' },
          { label: 'Cancelar', value: null },
        ],
      });
      if (v == null) return;
      if (v === '+') {
        const nm = await askFolderName('Nova pasta', '', 'Criar e mover');
        if (!nm) return;
        const f = { id: newFolderId(), name: nm, ids: [] };
        b.folders.push(f);
        moveToFolder(gid, f.id);
      } else moveToFolder(gid, v === '-' ? null : v);
      return;
    }
    const fr = e.target.closest('[data-fold-rename]');
    if (fr) {
      e.stopPropagation();
      const f = folderById(fr.dataset.foldRename);
      const nm = f && await askFolderName('Renomear pasta', f.name, 'Salvar');
      if (!nm) return;
      f.name = nm; saveBooks(); renderToc(); toast('Pasta renomeada');
      return;
    }
    const fd = e.target.closest('[data-fold-del]');
    if (fd) {
      e.stopPropagation();
      const f = folderById(fd.dataset.foldDel);
      if (!f) return;
      const k = f.ids.length;
      const ok = await confirmModal({ title: `Excluir a pasta "${f.name}"?`, text: k ? `${k === 1 ? 'A partida dela volta' : `As ${k} partidas dela voltam`} para "Sem pasta" e ${k === 1 ? 'continua' : 'continuam'} no livro.` : 'A pasta está vazia.', confirm: 'Excluir pasta' });
      if (!ok) return;
      b.folders = b.folders.filter(x => x !== f); saveBooks(); renderToc(); toast('Pasta excluída');
      return;
    }
    const ft = e.target.closest('[data-fold-toggle]');
    if (ft) { toggleFolder(ft.dataset.foldToggle); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { e.stopPropagation(); b.ids = b.ids.filter(x => x !== rm.dataset.rm); saveBooks(); render(); toast(b.name ? `Partida tirada de "${b.name}"` : 'Partida tirada do livro'); return; }
    const prm = e.target.closest('[data-prm]');
    if (prm) { e.stopPropagation(); b.pos = b.pos.filter(x => x !== prm.dataset.prm); saveBooks(); render(); toast(b.name ? `Posição tirada de "${b.name}"` : 'Posição tirada do livro'); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const r = state.games.find(g => g.id === del.dataset.del);
      if (!r) return;
      const inBooks = booksOf(r.id).length;
      const ok = await confirmModal({
        title: 'Excluir partida?',
        text: `${r.headers.White || 'Brancas'} × ${r.headers.Black || 'Pretas'}${r.headers.Date ? ' (' + fmtDate(r.headers.Date) + ')' : ''} será apagada, com as avaliações e os seus comentários${inBooks ? `, e sai de ${plural(inBooks, 'livro', 'livros')}` : ''}. Essa ação não pode ser desfeita.`,
        confirm: 'Excluir partida',
      });
      if (ok) { deleteGame(r.id); render(); toast('Partida excluída'); }
      return;
    }
    const pdel = e.target.closest('[data-pdel]');
    if (pdel) {
      e.stopPropagation();
      const p = state.positions.find(x => x.id === pdel.dataset.pdel);
      if (!p) return;
      const inBooks = booksOfPos(p.id).length;
      const ok = await confirmModal({
        title: 'Excluir posição?',
        text: `"${posTitle(p)}" será apagada, com o seu comentário${inBooks ? `, e sai de ${plural(inBooks, 'livro', 'livros')}` : ''}. Essa ação não pode ser desfeita.`,
        confirm: 'Excluir posição',
      });
      if (ok) { deletePosition(p.id); render(); toast('Posição excluída'); }
      return;
    }
    const row = e.target.closest('[data-open]');
    if (row) { location.hash = '#/partida/' + row.dataset.open; return; }
    const prow = e.target.closest('[data-open-pos]');
    if (prow) location.hash = '#/posicao/' + prow.dataset.openPos;
  });
  renderToc();
}

/* Janela com um campo de texto. Devolve o texto (sem espaços nas pontas) ou null. */
function promptModal({ title, label, value = '', placeholder = '', confirm = 'Salvar' }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><form class="modal modal-form" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2></div>
      <div class="field"><label class="label" for="pm-in">${esc(label)}</label><input id="pm-in" class="input" maxlength="60" required placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off"></div>
      <div class="actions"><button type="submit" class="btn btn-primary">${esc(confirm)}</button><button type="button" class="btn" data-r="0">Cancelar</button></div>
    </form></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    $('form', root).addEventListener('submit', e => { e.preventDefault(); const v = $('#pm-in').value.trim(); if (v) close(v); });
    $('.modal-backdrop', root).addEventListener('click', e => { if (e.target.classList.contains('modal-backdrop') || e.target.closest('[data-r="0"]')) close(null); });
    const inp = $('#pm-in'); inp.focus(); inp.select();
  });
}
/* Escolha do selo de uma partida. Devolve 'P'…'K', '' (sem selo) ou null (cancelou). */
function sealModal(current = '') {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal seal-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-text"><h2 id="modal-title">Selo da partida</h2><p class="small muted">Marque a partida com uma peça, do jeito que fizer sentido para você.</p></div>
      <div class="seal-grid">${SEALS.map(([s, nm]) => `<button type="button" class="seal-opt" data-s="${s}" aria-pressed="${current === s}">${sealHTML(s)}<span>${nm}</span></button>`).join('')}</div>
      <div class="actions">${current ? '<button type="button" class="btn" data-s="">Tirar o selo</button>' : ''}<button type="button" class="btn" data-r="0">Cancelar</button></div>
    </div></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    $('.modal-backdrop', root).addEventListener('click', e => {
      const o = e.target.closest('[data-s]');
      if (o) return close(o.dataset.s);
      if (e.target.classList.contains('modal-backdrop') || e.target.closest('[data-r="0"]')) close(null);
    });
    ($('.seal-opt[aria-pressed="true"]', root) || $('.seal-opt', root)).focus();
  });
}

/* Escolhe em quais livros fica uma partida (kind 'game') ou uma posição (kind 'pos'),
   com opção de criar um livro novo. Devolve true se mudou. */
async function pickBooksFor(id, kind = 'game') {
  const isPos = kind === 'pos', field = isPos ? 'pos' : 'ids';
  if (!(isPos ? state.positions : state.games).some(x => x.id === id)) return false;
  const res = await checklistModal({
    title: isPos ? 'Livros desta posição' : 'Livros desta partida', text: 'Ela sempre fica na Coleção completa. Marque os livros onde ela também deve estar.', confirm: 'Salvar', allowNew: true,
    items: state.books.map(b => ({ id: b.id, label: bookTitle(b), color: bookColor(b.color), checked: b[field].includes(id) })),
  });
  if (!res) return false;
  for (const b of state.books) {
    const has = b[field].includes(id), want = res.includes(b.id);
    if (want && !has) b[field].push(id);
    if (!want && has) b[field] = b[field].filter(x => x !== id);
  }
  if (res.newBook) newBook(res.newBook.name, res.newBook.color)[field].push(id);
  saveBooks();
  toast('Livros atualizados');
  return true;
}

/* Guarda a posição de um positionFormModal (r) nos livros marcados. Se a mesma posição já estiver salva,
   usa a que existe (completando título e comentário vazios). Devolve { p, dup }. */
function storePosition(r, src = null) {
  const k = fkey(r.fen);
  let p = state.positions.find(x => fkey(x.fen) === k);
  const dup = !!p;
  if (p) {
    if (r.title && !p.title) p.title = r.title;
    if (r.note && !p.note) p.note = r.note;
  } else p = newPosition({ fen: r.fen, title: r.title, note: r.note, src });
  for (const id of r.books || []) { const bk = state.books.find(x => x.id === id); if (bk && !bk.pos.includes(p.id)) bk.pos.push(p.id); }
  if (r.newBook) newBook(r.newBook.name, r.newBook.color).pos.push(p.id);
  savePositions(); saveBooks();
  return { p, dup };
}

/* ---------- Editor de tabuleiro ----------
   Monta uma posição peça a peça, dentro da janela "Adicionar posição":
   - arraste peças da paleta para o tabuleiro, ou de uma casa para outra (soltar fora do tabuleiro tira a peça);
   - ou escolha uma peça na paleta e clique nas casas (clicar de novo na mesma peça tira); "Apagar" tira com um clique;
   - botão direito numa casa também tira a peça.
   Só um rei de cada cor: pôr outro rei move o que já estava. Os roques só aparecem quando o rei e a torre estão
   nas casas de origem. onChange(fen) é chamado a cada mudança. Devolve { set(fen), destroy() }. */
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const CASTLE_NEEDS = { K: ['e1', 'wK', 'h1', 'wR'], Q: ['e1', 'wK', 'a1', 'wR'], k: ['e8', 'bK', 'h8', 'bR'], q: ['e8', 'bK', 'a8', 'bR'] };
const PIECE_NAME = { K: ['Rei', 0], Q: ['Dama', 1], R: ['Torre', 1], B: ['Bispo', 0], N: ['Cavalo', 0], P: ['Peão', 0] };
const pieceLabel = p => { const [n, fem] = PIECE_NAME[p[1]]; return `${n} ${p[0] === 'w' ? (fem ? 'branca' : 'branco') : (fem ? 'preta' : 'preto')}`; };
function boardEditor(box, fen, onChange) {
  const st = { sq: {}, turn: 'w', off: new Set(), flip: false, tool: 'move', hover: null };
  const canCastle = c => { const [k, kp, r, rp] = CASTLE_NEEDS[c]; return st.sq[k] === kp && st.sq[r] === rp; };
  const toFen = () => {
    const rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = '', e = 0;
      for (const f of FILES) {
        const p = st.sq[f + r];
        if (!p) { e++; continue; }
        if (e) { row += e; e = 0; }
        row += p[0] === 'w' ? p[1] : p[1].toLowerCase();
      }
      rows.push(row + (e || ''));
    }
    const cs = 'KQkq'.split('').filter(c => canCastle(c) && !st.off.has(c)).join('') || '-';
    return `${rows.join('/')} ${st.turn} ${cs} - 0 1`;
  };
  const load = f => {
    const [pl, turn = 'w', cs = '-'] = f.split(' ');
    st.sq = {};
    pl.split('/').forEach((row, i) => {
      let fi = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { fi += +ch; continue; }
        if (fi < 8) st.sq[FILES[fi] + (8 - i)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
        fi++;
      }
    });
    st.turn = turn === 'b' ? 'b' : 'w';
    st.off = new Set('KQkq'.split('').filter(c => !cs.includes(c)));
  };
  const put = (sq, p) => {
    if (p[1] === 'K') for (const [s, q] of Object.entries(st.sq)) if (q === p) delete st.sq[s]; // um rei só
    st.sq[sq] = p;
  };
  const palette = c => `<div class="ed-pal">${'KQRBNP'.split('').map(t => `<button type="button" class="ed-pc" data-pc="${c + t}" aria-pressed="${st.tool === c + t}" title="${pieceLabel(c + t)}" aria-label="${pieceLabel(c + t)}"><img src="${PIECES[c + t]}" alt="" draggable="false"></button>`).join('')}</div>`;
  const boardHTML = () => boardSVG(toFen(), { coords: true, flip: st.flip, hover: st.hover });
  const draw = () => {
    box.innerHTML = `<div class="ed-left">
        ${palette(st.flip ? 'w' : 'b')}
        <div class="ed-board">${boardHTML()}</div>
        ${palette(st.flip ? 'b' : 'w')}
      </div>
      <div class="ed-side">
        <p class="ed-hint">${st.tool.length === 2 ? `Clique nas casas para pôr: <b>${pieceLabel(st.tool).toLowerCase()}</b>. Clique de novo na peça da paleta para parar.` : st.tool === 'erase' ? 'Clique numa peça para tirá-la.' : 'Arraste as peças da paleta para o tabuleiro, ou escolha uma e clique nas casas. Solte fora do tabuleiro para tirar.'}</p>
        <div class="seg"><button type="button" data-tool="move" aria-pressed="${st.tool !== 'erase'}">Pôr e mover</button><button type="button" data-tool="erase" aria-pressed="${st.tool === 'erase'}">Apagar</button></div>
        <div class="ed-group"><span class="label">Vez de jogar</span>
          <div class="seg"><button type="button" data-turn="w" aria-pressed="${st.turn === 'w'}">Brancas</button><button type="button" data-turn="b" aria-pressed="${st.turn === 'b'}">Pretas</button></div></div>
        <div class="ed-group"><span class="label">Roques ainda possíveis</span>
          ${[['K', 'Brancas, lado do rei'], ['Q', 'Brancas, lado da dama'], ['k', 'Pretas, lado do rei'], ['q', 'Pretas, lado da dama']].map(([c, l]) => `<label class="ed-check${canCastle(c) ? '' : ' off'}"><input type="checkbox" data-castle="${c}"${canCastle(c) && !st.off.has(c) ? ' checked' : ''}${canCastle(c) ? '' : ' disabled'}><span>${l}</span></label>`).join('')}</div>
        <div class="ed-btns">
          <button type="button" class="btn btn-sm" data-ed="start">Posição inicial</button>
          <button type="button" class="btn btn-sm" data-ed="clear" title="Tira todas as peças, menos os reis">Limpar</button>
          <button type="button" class="btn btn-sm" data-ed="flip">${icon('flip')} Girar</button>
        </div>
      </div>`;
  };
  const drawBoard = () => { const b = $('.ed-board', box); if (b) b.innerHTML = boardHTML(); };
  const changed = () => { draw(); onChange(toFen()); };

  const sqAt = (x, y) => {
    const svg = $('.ed-board svg', box);
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const c = Math.floor(((x - r.left) / r.width) * 8), w = Math.floor(((y - r.top) / r.height) * 8);
    if (c < 0 || c > 7 || w < 0 || w > 7) return null;
    return FILES[st.flip ? 7 - c : c] + (8 - (st.flip ? 7 - w : w));
  };
  const ac = new AbortController(), on = { signal: ac.signal };
  let drag = null;
  const dropGhost = () => { if (drag && drag.ghost) drag.ghost.remove(); };
  box.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const pal = e.target.closest('.ed-pc'), onBoard = e.target.closest('.ed-board');
    if (!pal && !onBoard) return;
    const from = onBoard ? sqAt(e.clientX, e.clientY) : null;
    drag = { x: e.clientX, y: e.clientY, from, piece: pal ? pal.dataset.pc : from && st.sq[from], pal: !!pal, moved: false };
    e.preventDefault();
  }, on);
  window.addEventListener('pointermove', e => {
    if (!drag || !drag.piece) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true;
      const svg = $('.ed-board svg', box), size = svg ? svg.getBoundingClientRect().width / 8 : 48;
      drag.size = size;
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'ed-ghost';
      drag.ghost.style.width = drag.ghost.style.height = size + 'px';
      drag.ghost.innerHTML = `<img src="${PIECES[drag.piece]}" alt="">`;
      document.body.appendChild(drag.ghost);
      if (drag.from) { delete st.sq[drag.from]; drawBoard(); } // a peça sai da casa enquanto é arrastada
    }
    drag.ghost.style.transform = `translate(${e.clientX - drag.size / 2}px, ${e.clientY - drag.size / 2}px)`;
    const h = sqAt(e.clientX, e.clientY);
    if (h !== st.hover) { st.hover = h; drawBoard(); }
  }, on);
  const end = (e, cancel) => {
    if (!drag) return;
    const d = drag;
    dropGhost();
    drag = null; st.hover = null;
    if (d.moved) {
      const to = cancel ? null : sqAt(e.clientX, e.clientY);
      if (cancel && d.from) st.sq[d.from] = d.piece; // cancelado: volta para a casa
      else if (to) put(to, d.piece); // soltou fora do tabuleiro: a peça sai
      changed();
      return;
    }
    if (d.pal) { st.tool = st.tool === d.piece ? 'move' : d.piece; draw(); return; } // clicar de novo desmarca
    if (!d.from) return;
    if (st.tool === 'erase') { if (st.sq[d.from]) { delete st.sq[d.from]; changed(); } }
    else if (st.tool.length === 2) {
      if (st.sq[d.from] === st.tool) delete st.sq[d.from]; else put(d.from, st.tool);
      changed();
    }
  };
  window.addEventListener('pointerup', e => end(e, false), on);
  window.addEventListener('pointercancel', e => end(e, true), on);
  box.addEventListener('contextmenu', e => {
    if (!e.target.closest('.ed-board')) return;
    e.preventDefault();
    const s = sqAt(e.clientX, e.clientY);
    if (s && st.sq[s]) { delete st.sq[s]; changed(); }
  }, on);
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-tool]');
    if (t) { st.tool = t.dataset.tool; draw(); return; }
    const tn = e.target.closest('[data-turn]');
    if (tn) { if (st.turn !== tn.dataset.turn) { st.turn = tn.dataset.turn; changed(); } return; }
    const b = e.target.closest('[data-ed]');
    if (!b) return;
    const a = b.dataset.ed;
    if (a === 'start') { load(START_FEN); changed(); }
    else if (a === 'clear') {
      const k = c => Object.keys(st.sq).find(s => st.sq[s] === c + 'K') || (c === 'w' ? 'e1' : 'e8');
      const wk = k('w'), bk = k('b');
      st.sq = { [wk]: 'wK', [bk]: 'bK' }; st.off.clear();
      changed();
    } else if (a === 'flip') { st.flip = !st.flip; draw(); }
  }, on);
  box.addEventListener('change', e => {
    const c = e.target.dataset.castle;
    if (!c) return;
    if (e.target.checked) st.off.delete(c); else st.off.add(c);
    changed();
  }, on);

  load(fen);
  draw();
  return {
    set: f => { load(f); draw(); },
    destroy: () => { dropGhost(); drag = null; ac.abort(); },
  };
}

/* Salvar, adicionar ou editar uma posição.
   askFen: monta a posição no editor de tabuleiro (ou colando um FEN, que vai para o editor); fen: posição de partida.
   Sem askFen a posição já é conhecida e aparece só a prévia.
   showBooks: mostra os livros para marcar (books = os já marcados). Devolve { fen, title, note, books, newBook } ou null. */
function positionFormModal({ title, fen = '', askFen = false, name = '', note = '', books = [], showBooks = true, confirm = 'Salvar' }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    const preview = f => boardSVG(f, { coords: false, flip: f.split(' ')[1] === 'b' });
    const HINT = 'Monte a posição no tabuleiro acima ou cole aqui o FEN de outro app (Lichess, Chess.com…).';
    root.innerHTML = `<div class="modal-backdrop"><form class="modal modal-form pos-form${askFen ? ' has-editor' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title" novalidate>
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2></div>
      ${askFen ? '<div class="ed" id="pf-editor"></div>' : `<div class="pos-form-top">
        <div class="pos-preview">${preview(fen)}</div>
        <div class="pos-preview-side"><b>${esc(posTurn(fen))}</b><code class="pos-fen">${esc(fen)}</code></div>
      </div>`}
      ${askFen ? `<div class="field"><label class="label" for="pf-fen">FEN</label><textarea id="pf-fen" class="note-area mono" rows="2" spellcheck="false" autocomplete="off"></textarea><span class="help" id="pf-err">${HINT}</span></div>` : ''}
      <div class="field"><label class="label" for="pf-title">Título <span class="faint">(opcional)</span></label><input id="pf-title" class="input" maxlength="80" placeholder="ex.: Mate em 3, Final de torre, O lance que não vi" value="${esc(name)}"></div>
      <div class="field"><label class="label" for="pf-note">Comentário <span class="faint">(opcional)</span></label><textarea id="pf-note" class="note-area" rows="3" maxlength="2000" placeholder="O que estudar aqui? O plano, a ideia, o que você não viu…">${esc(note)}</textarea></div>
      ${showBooks ? `<div class="field"><span class="label">Livros</span>
        ${state.books.length ? `<div class="checklist">${state.books.map(b => `<label class="check-row"><input type="checkbox" data-b="${esc(b.id)}"${books.includes(b.id) ? ' checked' : ''}><span class="mini-book" style="--bk:${bookColor(b.color)}"></span><span><b>${esc(bookTitle(b))}</b></span></label>`).join('')}</div>` : ''}
        <input id="pf-newbook" class="input" maxlength="60" placeholder="${state.books.length ? 'Ou crie um livro novo (opcional)' : 'Nome de um livro novo (opcional)'}">
        <span class="help">A posição sempre fica na Coleção completa.</span></div>` : ''}
      <div class="actions"><button type="submit" class="btn btn-primary">${esc(confirm)}</button><button type="button" class="btn" data-r="0">Cancelar</button></div>
    </form></div>`;
    let cur = fen, ed = null;
    const close = v => { if (ed) ed.destroy(); root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    /* Confere o FEN do campo. fromEditor: o campo veio do editor (não precisa redesenhá-lo). */
    const check = (strict = false, fromEditor = false) => {
      const raw = $('#pf-fen').value, err = $('#pf-err');
      const r = raw.trim() ? fenCheck(raw) : { error: strict ? 'Monte a posição no tabuleiro ou cole um FEN.' : null };
      cur = r.fen || '';
      if (cur && !fromEditor) ed.set(cur);
      err.textContent = r.error || HINT;
      err.classList.toggle('err', !!r.error);
      return !!cur;
    };
    if (askFen) {
      const start = fen || START_FEN;
      $('#pf-fen').value = start;
      ed = boardEditor($('#pf-editor'), start, f => { $('#pf-fen').value = f; check(false, true); });
      check(false, true);
      $('#pf-fen').addEventListener('input', () => check());
    }
    $('form', root).addEventListener('submit', e => {
      e.preventDefault();
      if (askFen && !check(true, true)) { $('#pf-err').scrollIntoView({ block: 'nearest' }); return; }
      const out = { fen: cur, title: $('#pf-title').value.trim().slice(0, 80), note: $('#pf-note').value.trim().slice(0, 2000), books: $$('[data-b]', root).filter(x => x.checked).map(x => x.dataset.b) };
      const nb = showBooks ? $('#pf-newbook').value.trim() : '';
      if (nb) out.newBook = { name: nb, color: BOOK_COLORS[state.books.length % BOOK_COLORS.length][0] };
      close(out);
    });
    // Fecha ao clicar fora, mas não quando o clique começou dentro (ex.: soltar uma peça fora do tabuleiro)
    let downOut = false;
    $('.modal-backdrop', root).addEventListener('pointerdown', e => { downOut = e.target.classList.contains('modal-backdrop'); });
    $('.modal-backdrop', root).addEventListener('click', e => {
      if ((downOut && e.target.classList.contains('modal-backdrop')) || e.target.closest('[data-r="0"]')) close(null);
    });
    if (!askFen) $('#pf-title').focus();
  });
}

/* ---------- Foto da capa ----------
   A foto escolhida é recortada em 3:4 (o formato da capa), reduzida para 480×640 e guardada
   como JPEG dentro do próprio livro (book.cover, data URL de ~50 KB). Assim entra no backup
   e na base exportada sem nada a mais. Antes de salvar dá para arrastar a foto para ajustar o recorte. */
const COVER_W = 480, COVER_H = 640, COVER_MAX_FILE = 25 * 1024 * 1024;
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('tipo'));
    if (file.size > COVER_MAX_FILE) return reject(new Error('grande'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => resolve(img); // o link fica vivo enquanto a prévia usa a foto; quem chama libera
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('ilegivel')); };
    img.src = url;
  });
}
/* Recorte "cover": a foto cobre a capa inteira; px/py (0–100) dizem qual parte aparece, como background-position */
function renderCover(img, px = 50, py = 50) {
  const c = document.createElement('canvas');
  c.width = COVER_W; c.height = COVER_H;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const s = Math.max(COVER_W / iw, COVER_H / ih), w = iw * s, h = ih * s;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (COVER_W - w) * px / 100, (COVER_H - h) * py / 100, w, h);
  return c.toDataURL('image/jpeg', 0.82);
}


/* Nome, cor e foto da capa de um livro. Devolve { name, color, cover } ou null (cover: data URL ou null). */
function bookFormModal({ title, name = '', color = 'verde', cover = null, confirm = 'Salvar' }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><form class="modal modal-form" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2></div>
      <div class="field"><label class="label" for="bk-name">Nome do livro <span class="faint">(opcional)</span></label><input id="bk-name" class="input" maxlength="60" placeholder="ex.: Siciliana, Finais de torre, Torneio de março" value="${esc(name)}"></div>
      <div class="field"><span class="label">Cor da capa</span><div class="swatches" role="radiogroup">${BOOK_COLORS.map(([v, l, c]) => `<button type="button" role="radio" class="swatch-btn" data-c="${v}" aria-checked="${v === color}" title="${l}" aria-label="${l}" style="--bk:${c}"></button>`).join('')}</div></div>
      <div class="field"><span class="label">Foto da capa</span>
        <div class="cover-pick">
          <div class="cover-preview" id="cv-prev" style="--bk:${bookColor(color)}" title="Arraste a foto para ajustar o recorte"><span class="bk-title" id="cv-title"></span><span class="cover-hint" id="cv-hint">Arraste para ajustar</span></div>
          <div class="cover-side">
            <p class="small muted" id="cv-msg">Opcional. Escolha uma foto do seu computador ou arraste uma para a capa ao lado.</p>
            <div class="row">
              <label class="btn btn-sm btn-soft" for="cv-file" id="cv-pick">Escolher foto</label>
              <button type="button" class="btn btn-sm" id="cv-del">Tirar foto</button>
            </div>
            <input type="file" id="cv-file" accept="image/*" hidden>
          </div>
        </div>
      </div>
      <div class="actions"><button type="submit" class="btn btn-primary">${esc(confirm)}</button><button type="button" class="btn" data-r="0">Cancelar</button></div>
    </form></div>`;
    let col = color;
    // Foto: img = foto nova (ainda não recortada), cur = capa atual (data URL), px/py = posição do recorte
    let img = null, cur = cover, px = 50, py = 50;
    const prev = $('#cv-prev'), msg = $('#cv-msg');
    const paint = () => {
      const src = img ? img.src : cur;
      prev.classList.toggle('has-photo', !!src);
      prev.classList.toggle('pannable', !!img);
      prev.style.backgroundImage = src ? `url("${src}")` : '';
      prev.style.backgroundPosition = img ? `${px}% ${py}%` : '';
      prev.style.setProperty('--bk', bookColor(col));
      const nm = $('#bk-name').value.trim();
      $('#cv-title').textContent = nm;
      $('#cv-title').hidden = !nm;
      prev.classList.toggle('no-title', !nm);
      $('#cv-del').hidden = !src;
      $('#cv-pick').textContent = src ? 'Trocar foto' : 'Escolher foto';
    };
    const drop = () => { if (img) URL.revokeObjectURL(img.src); };
    const useFile = async file => {
      try {
        const next = await loadImageFile(file);
        drop();
        img = next;
        px = 50; py = 50;
        msg.textContent = 'Arraste a foto na capa para escolher a parte que aparece.';
        msg.classList.remove('err');
      } catch (err) {
        msg.textContent = err.message === 'grande' ? 'Essa foto é grande demais (máximo 25 MB).' : 'Não consegui abrir essa imagem. Use JPG, PNG ou WebP.';
        msg.classList.add('err');
      }
      paint();
    };
    $('#cv-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) useFile(f); });
    $('#cv-del').addEventListener('click', () => { drop(); img = null; cur = null; msg.textContent = 'Sem foto: a capa fica só com a cor.'; msg.classList.remove('err'); paint(); });
    $('#bk-name').addEventListener('input', paint);
    // Soltar uma foto em cima da capa
    prev.addEventListener('dragover', e => { e.preventDefault(); prev.classList.add('over'); });
    prev.addEventListener('dragleave', () => prev.classList.remove('over'));
    prev.addEventListener('drop', e => { e.preventDefault(); prev.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) useFile(f); });
    // Arrastar para ajustar o recorte (só a foto nova; a já salva fica como está)
    let drag = null;
    prev.addEventListener('pointerdown', e => {
      if (!img) return;
      const r = prev.getBoundingClientRect(), s = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
      drag = { x: e.clientX, y: e.clientY, px, py, sx: img.naturalWidth * s - r.width, sy: img.naturalHeight * s - r.height };
      try { prev.setPointerCapture(e.pointerId); } catch (err) { /* ponteiro já solto */ }
      e.preventDefault();
    });
    prev.addEventListener('pointermove', e => {
      if (!drag) return;
      // Arrastar para a direita mostra mais da esquerda: a posição anda ao contrário do cursor
      if (drag.sx > 0.5) px = Math.min(100, Math.max(0, drag.px - (e.clientX - drag.x) / drag.sx * 100));
      if (drag.sy > 0.5) py = Math.min(100, Math.max(0, drag.py - (e.clientY - drag.y) / drag.sy * 100));
      prev.style.backgroundPosition = `${px}% ${py}%`;
    });
    const endDrag = () => { drag = null; };
    prev.addEventListener('pointerup', endDrag);
    prev.addEventListener('pointercancel', endDrag);

    const close = v => { drop(); root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    const form = $('form', root);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const nm = $('#bk-name').value.trim(); // pode ficar vazio: capa sem título
      let out = cur;
      if (img) { try { out = renderCover(img, px, py); } catch (err) { out = cur; } }
      close({ name: nm, color: col, cover: out || null });
    });
    $('.modal-backdrop', root).addEventListener('click', e => {
      if (e.target.classList.contains('modal-backdrop') || e.target.closest('[data-r="0"]')) return close(null);
      const sw = e.target.closest('[data-c]');
      if (sw) { col = sw.dataset.c; for (const x of $$('[data-c]', root)) x.setAttribute('aria-checked', String(x === sw)); paint(); }
    });
    paint();
    $('#bk-name').focus();
  });
}

/* Lista com caixas de marcar. items: [{ id, label, sub?, color?, checked }].
   Devolve a lista de ids marcados (com .newBook = { name, color } se allowNew e preenchido) ou null. */
function checklistModal({ title, text, items, confirm = 'Salvar', allowNew = false }) {
  return new Promise(resolve => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><form class="modal modal-form" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-text"><h2 id="modal-title">${esc(title)}</h2>${text ? `<p class="small muted">${esc(text)}</p>` : ''}</div>
      ${items.length ? `<div class="checklist">${items.map((it, i) => it.head ? `<div class="check-head">${esc(it.head)}</div>` : `<label class="check-row">
        <input type="checkbox" data-i="${i}"${it.checked ? ' checked' : ''}>
        ${it.color ? `<span class="mini-book" style="--bk:${it.color}"></span>` : ''}
        <span><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></label>`).join('')}</div>` : allowNew ? '<p class="small muted">Você ainda não tem livros. Crie o primeiro abaixo.</p>' : ''}
      ${allowNew ? `<div class="field"><label class="label" for="nb-name">Novo livro (opcional)</label><input id="nb-name" class="input" maxlength="60" placeholder="Nome de um livro novo"></div>` : ''}
      <div class="actions"><button type="submit" class="btn btn-primary">${esc(confirm)}</button><button type="button" class="btn" data-r="0">Cancelar</button></div>
    </form></div>`;
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    $('form', root).addEventListener('submit', e => {
      e.preventDefault();
      const ids = $$('[data-i]', root).filter(x => x.checked).map(x => items[+x.dataset.i].id);
      const nm = allowNew ? $('#nb-name').value.trim() : '';
      if (nm) ids.newBook = { name: nm, color: BOOK_COLORS[state.books.length % BOOK_COLORS.length][0] };
      close(ids);
    });
    $('.modal-backdrop', root).addEventListener('click', e => {
      if (e.target.classList.contains('modal-backdrop') || e.target.closest('[data-r="0"]')) close(null);
    });
    const first = $('input', root);
    if (first) first.focus();
  });
}

/* ---------- Estatísticas ---------- */
function scoreFor(result, side) {
  if (result === '1-0') return side === 'w' ? 1 : 0;
  if (result === '0-1') return side === 'b' ? 1 : 0;
  if (result === '1/2-1/2') return 0.5;
  return null;
}
/* "victordante, victordante1" -> ['victordante', 'victordante1'] */
const parseNames = text => [...new Set(String(text || '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean))];
/* Só entram os lados jogados com esses nomes: partidas analisadas de outras pessoas ficam de fora. */
function collectEntries(names) {
  const out = [];
  if (!names.length) return out;
  for (const rec of state.games) {
    if (!rec.summary) continue;
    const h = rec.headers || {};
    for (const c of ['w', 'b']) {
      if (!names.includes(String((c === 'w' ? h.White : h.Black) || '').trim().toLowerCase())) continue;
      out.push({ rec, side: c, s: rec.summary[c], score: scoreFor(h.Result, c) });
    }
  }
  return out;
}
function viewEstatisticas(app) {
  if (state.ui.statsUser == null) state.ui.statsUser = myNames().join(', ');
  app.innerHTML = `
    <header class="page-head"><h1>Estatísticas</h1><p class="lead">Conheça os números das suas partidas e encontre oportunidades para evoluir.</p></header>
    <div class="filter-row">
      <label class="label" for="me">Seus usuários</label>
      <input id="me" class="input" placeholder="ex.: victordante, victordante1" value="${esc(state.ui.statsUser)}" autocomplete="off">
      <button class="btn btn-soft" id="apply">Aplicar filtro</button>
      <span class="scope" id="scope"></span>
    </div>
    <p class="help" style="margin-top:8px">Contam só as partidas jogadas com esses nomes; partidas analisadas de outras pessoas ficam de fora. Por padrão, os seus usuários das <a href="#/config">Configurações</a> (principal, Lichess e Chess.com). Separe vários nomes com vírgula.</p>
    <div id="stats"></div>
    <div class="calc-notes"><b>Como os indicadores são calculados</b>
      <span>Precisão calculada pela fórmula de chance de vitória do Lichess, em versão simplificada. Imprecisão, erro e erro grave = perda de 5, 10 e 15 pontos de chance de vitória.</span>
      <span>Motor: Stockfish.js 19 (GPLv3) · Regras: chess.js (BSD) · Peças: cburnett (CC BY-SA 3.0)</span></div>`;
  const apply = () => { state.ui.statsUser = $('#me').value.trim(); renderStats(); };
  $('#apply').addEventListener('click', apply);
  $('#me').addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
  $('#stats').addEventListener('click', e => { const r = e.target.closest('[data-q]'); if (r) location.hash = '#/partidas/todas?q=' + encodeURIComponent(r.dataset.q); });
  $('#stats').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-q]')) { e.preventDefault(); e.target.click(); } });
  renderStats();
}
function renderStats() {
  const user = state.ui.statsUser, names = parseNames(user), E = collectEntries(names);
  const games = new Set(E.map(x => x.rec.id));
  $('#scope').textContent = names.length ? `${names.length > 1 ? 'Usuários' : 'Usuário'} ${names.join(', ')}  /  ${games.size} partida${games.size === 1 ? '' : 's'}` : '';
  const box = $('#stats');
  if (!E.length) {
    box.innerHTML = !names.length
      ? `<div class="empty" style="margin-top:28px"><h3>Diga quem é você</h3><p>Coloque seus usuários acima ou nas Configurações. Assim só as suas partidas entram nas estatísticas.</p><a class="btn btn-primary btn-display" href="#/config">Abrir Configurações</a></div>`
      : `<div class="empty" style="margin-top:28px"><h3>${state.games.length ? 'Nenhuma partida sua encontrada' : 'Ainda não há partidas analisadas'}</h3><p>${state.games.length ? 'Confira se o nome está igual ao do PGN (o do Lichess ou do Chess.com).' : 'Os indicadores aparecem depois da primeira análise.'}</p><a class="btn btn-primary btn-display" href="#/nova">Nova análise</a></div>`;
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
  const bar = (label, v, w, bad) => `<div class="barrow${bad ? ' bad' : ''}"><span class="muted">${label}</span><div class="track"><i style="width:${Math.max(0, Math.min(100, w ?? v ?? 0))}%"></i></div><b>${typeof v === 'number' ? (w == null ? pct(v) : v.toFixed(1)) : '—'}</b></div>`;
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
      <div class="kpi"><label>Perda média por lance</label><span class="big">${fmt0(acpl)}</span><small>centésimos de peão perdidos por lance (ACPL) · menor é melhor</small></div>
      <div class="kpi"><label>Erros graves por partida</label><span class="big">${bl == null ? '—' : bl.toFixed(1)}</span><small>média por partida</small></div>
    </div>
    <div class="stat-cards">
      <div class="card stack"><h3>Precisão por fase da partida</h3>${bar('Abertura', ph('open'))}${bar('Meio-jogo', ph('mid'))}${bar('Final', ph('end'))}</div>
      <div class="card stack"><h3>Erros por partida</h3>${errs.map(([l, v]) => bar(l, v, v == null ? 0 : (v / maxErr) * 100, true)).join('')}<p class="help">Média por partida · menor é melhor</p></div>
      <div class="card stack"><h3>Por cor</h3>${bar('Brancas', accSide('w'))}${bar('Pretas', accSide('b'))}
        <p class="help">Aproveitamento: brancas ${scoreSide('w') == null ? '—' : Math.round(scoreSide('w')) + '%'} · pretas ${scoreSide('b') == null ? '—' : Math.round(scoreSide('b')) + '%'}</p></div>
    </div>
    <div class="tbl-card">
      <div class="tbl-head"><div><h2>Aberturas</h2><span class="small muted">Desempenho agregado por abertura · clique para ver as partidas</span></div></div>
      <div class="tbl-scroll"><table><thead><tr><th>Abertura</th><th class="n">Jogos</th><th class="n">Aproveitamento</th><th class="n">Precisão</th></tr></thead>
      <tbody>${opRows.map(([k, o]) => `<tr class="clickable" data-q="${esc(k)}" tabindex="0" aria-label="${esc(k)}: ver as partidas"><td>${esc(k)}</td><td class="n">${o.ids.size}</td><td class="n">${o.score.length ? Math.round(mean(o.score) * 100) + '%' : '—'}</td><td class="n">${o.acc.length ? mean(o.acc).toFixed(1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div>
    </div>`;
}

/* ---------- Configurações ---------- */
/* As configurações são editadas num rascunho (state.ui.cfgDraft) e só valem ao clicar em "Salvar configurações".
   Aparência e tema do tabuleiro aparecem na hora como prévia; se a pessoa sair sem salvar, voltam ao que estava. */
const CFG_TEXT = ['username', 'lichess', 'chesscom'];
const cfgClean = d => Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, CFG_TEXT.includes(k) ? String(d[k] ?? '').trim() : d[k]]));
const cfgDirty = () => {
  const d = state.ui.cfgDraft;
  if (!d) return false;
  const c = cfgClean(d);
  return Object.keys(DEFAULTS).some(k => c[k] !== state.settings[k]);
};
function saveConfigDraft() {
  const d = state.ui.cfgDraft;
  if (!d) return;
  const s = state.settings, c = cfgClean(d);
  if (c.depth !== s.depth) state.ui.depth = c.depth;
  if (c.username !== s.username || c.lichess !== s.lichess || c.chesscom !== s.chesscom) state.ui.statsUser = null;
  if (c.orientation !== s.orientation) rv.id = null;
  Object.assign(s, c);
  saveSettings();
  state.ui.cfgDraft = { ...s };
}
function discardConfigDraft() {
  state.ui.cfgDraft = null;
  applyTheme();
}
function viewConfig(app) {
  const s = state.ui.cfgDraft || (state.ui.cfgDraft = { ...state.settings });
  const last = sortedGames()[0];
  const swatch = (a, b) => Array.from({ length: 16 }, (_, i) => `<i style="background:${(Math.floor(i / 4) + (i % 4)) % 2 ? b : a}"></i>`).join('');
  app.innerHTML = `
  <header class="page-head"><h1>Configurações</h1><p class="lead">Ajuste o motor de análise, o tabuleiro, a sincronização entre aparelhos e os dados salvos.</p></header>
  <div class="cfg-grid">
    <div class="stack" style="gap:24px">
      <section class="card stack"><h2>Perfil</h2>
        <div class="field"><label class="label" for="c-user">Seu usuário</label><input id="c-user" class="input" data-k="username" value="${esc(s.username)}" placeholder="ex.: victordante" autocomplete="off"><span class="help">Usado para separar as suas partidas nas estatísticas e orientar o tabuleiro.</span></div>
        <div class="row" style="flex-wrap:nowrap;align-items:start">
          <div class="field" style="flex:1"><label class="label" for="c-li">Lichess</label><input id="c-li" class="input" data-k="lichess" value="${esc(s.lichess)}" placeholder="não conectado" autocomplete="off"></div>
          <div class="field" style="flex:1"><label class="label" for="c-cc">Chess.com</label><input id="c-cc" class="input" data-k="chesscom" value="${esc(s.chesscom)}" placeholder="não conectado" autocomplete="off"></div>
        </div>
      </section>
      <section class="card stack"><h2>Sons</h2>
        <div class="seg" id="sound" role="group" aria-label="Sons">${[['all', 'Todos'], ['pieces', 'Só peças'], ['off', 'Desligados']].map(([v, l]) => `<button type="button" data-snd="${v}" aria-pressed="${s.sound === v}">${l}</button>`).join('')}</div>
        <p class="small muted">Só cliques, sem notas: toque de madeira nos lances, com ritmo e força diferentes em captura, roque, xeque e mate. "Todos" inclui cliques suaves nos botões.</p>
        <div class="field"><label class="label" for="c-vol">Volume <span class="muted" id="c-vol-n">${+s.volume}%</span></label>
          <div class="vol-row"><input type="range" id="c-vol" class="range" style="--p:${+s.volume}%" data-k="volume" min="0" max="100" step="5" value="${+s.volume}"${s.sound === 'off' ? ' disabled' : ''}>
          <button type="button" class="btn btn-soft btn-sm" id="snd-test">Ouvir</button></div></div>
      </section>
      <section class="card stack"><h2>Motor de análise</h2>
        <div class="field"><label class="label" for="c-depth">Profundidade padrão</label><select id="c-depth" class="select" data-k="depth">${DEPTHS.map(([v, l]) => `<option value="${v}"${v === +s.depth ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <p class="small muted">A seta do melhor lance, a barra de avaliação, o feedback dos lances, o Stockfish ao vivo e a <b>análise sem motor</b> ficam na própria análise, no alto do painel da direita.</p>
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
      <section class="card stack"><h2>Sincronização</h2>
        <div id="sync-panel"></div>
      </section>
      <section class="card stack"><h2>Dados</h2>
        <p class="small muted">${plural(state.games.length, 'partida', 'partidas')}, ${plural(state.positions.length, 'posição', 'posições')} e ${plural(state.books.length, 'livro', 'livros')} salvos neste navegador${last ? ' · última análise em ' + new Date(last.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}</p>
        <div id="backup-panel"></div>
        <hr class="divider">
        <div class="row"><button class="btn" id="export">Exportar base (JSON)</button><label class="btn" for="import">Importar base</label><input type="file" id="import" accept=".json,application/json" hidden></div>
        <div><button class="btn btn-danger" id="wipe"${state.games.length ? '' : ' disabled'}>Apagar todas as partidas</button></div>
      </section>
    </div>
  </div>
  <div class="save-bar" id="save-bar"><span id="save-status"></span><button type="button" class="btn" id="cfg-discard">Descartar</button><button type="button" class="btn btn-primary" id="cfg-save">Salvar configurações</button></div>
  <p class="credits">Motor: <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener">Stockfish.js 19</a> (GPLv3) · Regras: <a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noopener">chess.js</a> (BSD) · Peças: cburnett (CC BY-SA 3.0) · Fonte: Inter · Som de página: <a href="https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg" target="_blank" rel="noopener">planish</a> (domínio público).</p>`;

  const mark = () => {
    const dirty = cfgDirty();
    $('#cfg-save').disabled = !dirty;
    $('#cfg-discard').disabled = !dirty;
    $('#save-bar').classList.toggle('dirty', dirty);
    $('#save-bar').hidden = !dirty; // sem alteração, a barra nem aparece
    $('#save-status').textContent = dirty ? 'Você tem alterações não salvas' : 'Nenhuma alteração pendente';
  };
  const changed = () => { applyTheme(s); mark(); };
  for (const el of $$('[data-k]')) {
    el.addEventListener(el.tagName === 'INPUT' && el.type !== 'checkbox' ? 'input' : 'change', () => {
      const k = el.dataset.k;
      s[k] = el.type === 'checkbox' ? el.checked : k === 'depth' || k === 'volume' ? +el.value : el.value;
      changed();
    });
  }
  const seg = (sel, attr, key) => $(sel).addEventListener('click', e => {
    const b = e.target.closest(`[${attr}]`);
    if (!b) return;
    s[key] = b.getAttribute(attr);
    for (const t of $$(`${sel} [${attr}]`)) t.setAttribute('aria-pressed', String(t === b));
    changed();
  });
  seg('#themes', 'data-theme', 'theme');
  seg('#appearance', 'data-a', 'appearance');
  seg('#orient', 'data-o', 'orientation');
  seg('#sound', 'data-snd', 'sound');
  /* Prévia dos sons: amostra de lances com o volume e o modo do rascunho */
  const demo = () => ['move', 'capture', 'castle', 'check', 'mate'].forEach((n, i) => setTimeout(() => Sfx.play(n, { prefs: { ...s, sound: s.sound === 'off' ? 'off' : 'all' } }), i * 480));
  $('#sound').addEventListener('click', () => { $('#c-vol').disabled = s.sound === 'off'; $('#snd-test').disabled = s.sound === 'off'; if (s.sound !== 'off') Sfx.play('move', { prefs: s }); });
  $('#c-vol').addEventListener('input', () => { $('#c-vol-n').textContent = s.volume + '%'; $('#c-vol').style.setProperty('--p', s.volume + '%'); });
  $('#c-vol').addEventListener('change', () => Sfx.play('move', { prefs: s }));
  $('#snd-test').addEventListener('click', demo);
  $('#snd-test').disabled = s.sound === 'off';
  const save = () => { if (!cfgDirty()) return; saveConfigDraft(); mark(); Sfx.play('success'); toast('Configurações salvas'); };
  $('#cfg-save').addEventListener('click', save);
  $('#cfg-discard').addEventListener('click', () => { discardConfigDraft(); render(); toast('Alterações descartadas'); });
  const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
  document.addEventListener('keydown', onKey);
  const unbindBackup = bindBackupPanel($('#backup-panel'));
  const unbindSync = bindSyncPanel($('#sync-panel'));
  cleanup = () => { document.removeEventListener('keydown', onKey); unbindBackup(); unbindSync(); };
  leaveGuard = {
    dirty: cfgDirty, stays: r => r.name === 'config', save: saveConfigDraft, discard: discardConfigDraft,
    title: 'Sair sem salvar as configurações?', text: 'Você mudou algumas configurações e ainda não salvou. Se sair agora, essas mudanças serão perdidas.',
  };
  applyTheme(s);
  mark();
  $('#export').addEventListener('click', () => downloadFile('livros-xadrez.json', exportBase(), 'application/json'));
  $('#import').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const games = Array.isArray(data) ? data : data && Array.isArray(data.games) ? data.games : [];
      const list = games.filter(r => isObj(r) && isObj(r.headers)).map(cleanGame).filter(Boolean);
      const plist = data && Array.isArray(data.positions) ? data.positions.map(cleanPosition).filter(Boolean) : [];
      if (!list.length && !plist.length) throw new Error('vazio');
      // Partidas: grava tudo de uma vez no fim (gravar uma a uma deixava bases grandes lentas).
      // Se a partida já existe aqui, os comentários, as impressões e o selo que só existem aqui não se perdem.
      const byId = new Map(state.games.map(g => [g.id, g]));
      let ng = 0;
      for (const r of list) {
        try { r.summary = summaryOf(analyzeRecord(r)); r.sv = SUMMARY_VERSION; } catch (err) { continue; }
        const cur = byId.get(r.id);
        if (cur) {
          const notes = { ...(cur.notes || {}), ...(r.notes || {}) };
          if (Object.keys(notes).length) r.notes = notes;
          if (!r.impressions && cur.impressions) r.impressions = cur.impressions;
          if (!r.seal && cur.seal) r.seal = cur.seal;
        }
        byId.set(r.id, r); ng++;
      }
      if (ng) { state.games = [...byId.values()]; analysisCache.clear(); saveGames(); }
      // Posições: as que já existem (mesmo id ou mesma posição) não se repetem
      let np = 0;
      const posMap = {};
      for (const p of plist) {
        const ok = fenCheck(p.fen);
        if (!ok.fen) continue;
        const same = state.positions.find(x => x.id === p.id) || state.positions.find(x => fkey(x.fen) === fkey(ok.fen));
        if (same) { posMap[p.id] = same.id; continue; }
        state.positions.push({ id: p.id, fen: ok.fen, title: p.title, note: p.note, createdAt: p.createdAt || Date.now(), ...(p.src ? { src: p.src } : {}) });
        posMap[p.id] = p.id; np++;
      }
      savePositions();
      // Livros: junta com os que já existem (mesmo id ou mesmo nome)
      let nb = 0;
      for (const b of (data && Array.isArray(data.books) ? data.books.map(cleanBook).filter(Boolean) : [])) {
        const ids = b.ids.filter(id => state.games.some(g => g.id === id));
        const pos = b.pos.map(x => posMap[x]).filter(Boolean);
        const cur = state.books.find(x => x.id === b.id) || (b.name ? state.books.find(x => x.name.toLowerCase() === b.name.toLowerCase()) : null);
        const folders = b.folders.map(f => ({ ...f, ids: f.ids.filter(id => ids.includes(id)) }));
        if (cur) {
          cur.ids = [...new Set([...cur.ids, ...ids])]; cur.pos = [...new Set([...cur.pos, ...pos])]; if (!cur.cover && isCoverData(b.cover)) cur.cover = b.cover;
          for (const f of folders) if (!cur.folders.some(x => x.id === f.id)) cur.folders.push(f);
        }
        else { state.books.push({ id: b.id, name: b.name, color: BOOK_COLORS.some(x => x[0] === b.color) ? b.color : 'verde', ids, pos, folders, createdAt: b.createdAt || Date.now(), ...(b.cover ? { cover: b.cover } : {}) }); nb++; }
      }
      saveBooks();
      let cfg = false;
      if (data && isObj(data.settings) && !myNames().length) {
        Object.assign(state.settings, cleanSettings(data.settings, state.settings));
        state.ui.cfgDraft = null; state.ui.statsUser = null;
        saveSettings(); cfg = true;
      }
      toast(`Importado: ${[ng ? plural(ng, 'partida', 'partidas') : '', np ? plural(np, 'posição', 'posições') : '', nb ? plural(nb, 'livro', 'livros') : ''].filter(Boolean).join(', ')}${cfg ? ' e as configurações' : ''}`);
      render();
    } catch (err) { toast('Arquivo inválido: use um JSON exportado por este app.'); }
  });
  $('#wipe').addEventListener('click', async () => {
    const ok = await confirmModal({ title: 'Apagar todas as partidas?', text: `As ${state.games.length} partidas salvas neste navegador serão removidas (os livros e as posições salvas ficam). Exporte a base antes se quiser guardar uma cópia. Essa ação não pode ser desfeita.`, confirm: 'Apagar tudo' });
    if (!ok) return;
    state.games = [];
    for (const b of state.books) b.ids = [];
    for (const p of state.positions) if (p.src) delete p.src.gid;
    saveGames(); saveBooks(); savePositions();
    analysisCache.clear();
    toast('Todas as partidas foram apagadas');
    render();
  });
}

/* ---------- Início do app ---------- */
applyTheme();
window.addEventListener('hashchange', onHashChange);
if (typeof Chess !== 'function') {
  $('#app').innerHTML = '<div class="empty"><h3>Não foi possível carregar as regras do xadrez</h3><p>O arquivo chess.js vem da internet (cdnjs). Confira a conexão e recarregue a página.</p></div>';
} else {
  refreshSummaries();
  render();
  // Service worker (sw.js): sempre a versão mais nova de cada arquivo, e o app abre offline
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sem service worker: funciona como antes */ });
  }
  backupInit().then(restored => {
    if (restored) {
      applyTheme();
      refreshSummaries();
      render();
      toast('Seu progresso foi restaurado do backup do navegador');
    }
    // Depois do backup local, a conta (js/sync.js): desce o que mudou em outros aparelhos e sobe o daqui
    syncInit();
  });
}
