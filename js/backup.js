/* =========================================================
   Backup: para o progresso não se perder.
   Três camadas, todas automáticas depois de cada alteração salva:
   1. localStorage (rápido, o app lê dele ao abrir) — já existia.
   2. IndexedDB: uma cópia completa (partidas, livros e configurações) num banco
      do navegador, com armazenamento persistente pedido ao navegador
      (navigator.storage.persist) para ele não apagar sozinho.
   3. Arquivo .json numa pasta do computador escolhida pelo usuário
      (File System Access, Chrome/Edge), mais uma cópia datada por dia.
   Ao abrir, se o banco tiver uma versão mais nova que a do localStorage
   (dados limpos, armazenamento cheio, aba fechada no meio), ela é restaurada.
   ========================================================= */

const BACKUP_FILE = 'analisador-xadrez-backup.json';
const BACKUP_DELAY = 1500; // espera as alterações em sequência terminarem antes de copiar
const backup = {
  db: null,          // IDBDatabase (null se o navegador não tiver IndexedDB)
  dir: null,         // FileSystemDirectoryHandle da pasta escolhida
  dirState: 'off',   // 'off' | 'on' | 'paused' (precisa de um clique para liberar de novo) | 'error'
  persisted: null,   // true se o navegador prometeu não apagar os dados sozinho
  savedAt: 0,        // última cópia no banco
  fileAt: 0,         // última cópia no arquivo
  timer: 0,
  inited: false,     // true depois de conferir o banco ao abrir
  bad: {},           // chaves do localStorage cuja última gravação falhou (cheio)
  listeners: new Set(),
};
const backupSupportsFolder = () => typeof window.showDirectoryPicker === 'function';

/* ---------- IndexedDB (chave-valor simples) ---------- */
function idbOpen() {
  return new Promise(resolve => {
    if (!window.indexedDB) return resolve(null);
    let req;
    try { req = indexedDB.open('analisador-xadrez', 1); } catch (e) { return resolve(null); }
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}
function idbGet(key) {
  return new Promise(resolve => {
    if (!backup.db) return resolve(undefined);
    try {
      const r = backup.db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch (e) { resolve(undefined); }
  });
}
function idbSet(key, value) {
  return new Promise(resolve => {
    if (!backup.db) return resolve(false);
    try {
      const tx = backup.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}
function idbDel(key) {
  return new Promise(resolve => {
    if (!backup.db) return resolve(false);
    try {
      const tx = backup.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

/* ---------- Cópia ---------- */
const backupSnapshot = savedAt => ({
  app: 'analisador-xadrez', version: 3, savedAt,
  games: state.games, books: state.books, positions: state.positions, settings: state.settings,
});
const backupNotify = () => { for (const f of backup.listeners) { try { f(); } catch (e) { /* tela já saiu */ } } };

/* Chamada pelo store.set (js/app.js) a cada gravação de 'xa-*' */
function backupNoteWrite(key, ok) {
  backup.bad[key] = !ok;
  clearTimeout(backup.timer);
  backup.timer = setTimeout(backupFlush, BACKUP_DELAY);
}

async function backupFlush() {
  clearTimeout(backup.timer);
  // Antes de conferir o banco ao abrir, não copia nada: poderia cobrir uma versão mais nova com dados velhos
  if (!backup.inited) { backup.timer = setTimeout(backupFlush, BACKUP_DELAY); return; }
  backup.timer = 0;
  const savedAt = Date.now();
  const snap = backupSnapshot(savedAt);
  if (backup.db && await idbSet('base', snap)) {
    backup.savedAt = savedAt;
    // O localStorage só fica marcado como "em dia" se tudo coube nele; senão o banco vale mais ao abrir.
    if (!Object.values(backup.bad).some(Boolean)) { try { localStorage.setItem('xa-saved-at', String(savedAt)); } catch (e) { /* cheio */ } }
  }
  if (backup.dir && backup.dirState === 'on') await backupWriteFile(snap);
  backupNotify();
}

async function backupWriteFile(snap) {
  const text = JSON.stringify(snap);
  const write = async name => {
    const fh = await backup.dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  };
  try {
    await write(BACKUP_FILE);
    // Uma cópia por dia, para dar para voltar atrás se algo for apagado sem querer
    const d = new Date(snap.savedAt), p2 = n => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; // data local, não UTC
    const meta = (await idbGet('meta')) || {};
    if (meta.daily !== day) { await write(`analisador-xadrez-backup-${day}.json`); await idbSet('meta', { ...meta, daily: day }); }
    backup.fileAt = snap.savedAt;
    await idbSet('fileAt', backup.fileAt);
  } catch (e) {
    // Sem permissão (ou a pasta sumiu): pausa e pede um clique para reativar
    backup.dirState = e && e.name === 'NotAllowedError' ? 'paused' : 'error';
    backupBanner();
  }
}

/* ---------- Pasta do backup ---------- */
async function backupChooseFolder() {
  if (!backupSupportsFolder()) return false;
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'analisador-backup', mode: 'readwrite', startIn: 'documents' }); } catch (e) { return false; } // cancelou
  backup.dir = dir;
  backup.dirState = 'on';
  await idbSet('dir', dir);
  backupBanner();
  await backupFlush();
  return true;
}
async function backupResume() {
  if (!backup.dir) return false;
  try {
    const p = await backup.dir.requestPermission({ mode: 'readwrite' });
    backup.dirState = p === 'granted' ? 'on' : 'paused';
  } catch (e) { backup.dirState = 'error'; }
  backupBanner();
  if (backup.dirState === 'on') await backupFlush();
  else backupNotify();
  return backup.dirState === 'on';
}
async function backupForgetFolder() {
  backup.dir = null;
  backup.dirState = 'off';
  backup.fileAt = 0;
  await idbDel('dir');
  await idbDel('fileAt');
  backupBanner();
  backupNotify();
}

/* Aviso fixo quando o backup em arquivo está pausado (o navegador pede um clique a cada visita,
   a menos que o usuário escolha "Permitir em todas as visitas"). */
function backupBanner() {
  let el = document.getElementById('backup-banner');
  const show = backup.dir && (backup.dirState === 'paused' || backup.dirState === 'error');
  if (!show) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'backup-banner';
    el.className = 'backup-banner glass';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-bk]');
      if (!b) return;
      if (b.dataset.bk === 'resume') backupResume();
      else if (b.dataset.bk === 'pick') backupChooseFolder();
      else el.remove();
    });
  }
  el.innerHTML = backup.dirState === 'paused'
    ? '<span>O backup em arquivo está pausado.</span><button type="button" class="btn btn-sm btn-primary" data-bk="resume">Reativar</button><button type="button" class="btn btn-sm" data-bk="close" aria-label="Fechar aviso">Agora não</button>'
    : '<span>Não consegui gravar o backup na pasta escolhida.</span><button type="button" class="btn btn-sm btn-primary" data-bk="pick">Escolher pasta</button><button type="button" class="btn btn-sm" data-bk="close" aria-label="Fechar aviso">Agora não</button>';
}

/* ---------- Abertura ----------
   Restaura do banco quando ele é mais novo que o localStorage. Devolve true se restaurou. */
async function backupInit() {
  backup.db = await idbOpen();
  if (!backup.db) { backup.inited = true; return false; }
  const snap = await idbGet('base');
  const dir = await idbGet('dir');
  backup.fileAt = (await idbGet('fileAt')) || 0;
  if (dir) {
    backup.dir = dir;
    try { backup.dirState = (await dir.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'on' : 'paused'; } catch (e) { backup.dirState = 'error'; }
  }
  if (navigator.storage && navigator.storage.persisted) {
    try { backup.persisted = await navigator.storage.persisted(); } catch (e) { /* sem suporte */ }
  }

  let restored = false;
  const lsAt = +(localStorage.getItem('xa-saved-at') || 0);
  if (snap && Array.isArray(snap.games) && snap.savedAt > lsAt) {
    // Partidas que só existem no localStorage (gravadas por uma aba antiga, sem backup) também ficam
    const fromSnap = snap.games.filter(r => r && r.id && r.pgn && Array.isArray(r.evals));
    const ids = new Set(fromSnap.map(r => r.id));
    state.games = fromSnap.concat(state.games.filter(r => !ids.has(r.id)));
    state.books = (snap.books || []).filter(b => b && b.id && typeof b.name === 'string' && Array.isArray(b.ids));
    for (const b of state.books) { if (!Array.isArray(b.pos)) b.pos = []; if (!Array.isArray(b.folders)) b.folders = []; }
    if (Array.isArray(snap.positions)) {
      const fromSnapP = snap.positions.filter(p => p && p.id && typeof p.fen === 'string');
      const pids = new Set(fromSnapP.map(p => p.id));
      state.positions = fromSnapP.concat(state.positions.filter(p => !pids.has(p.id)));
    }
    if (snap.settings) state.settings = { ...state.settings, ...snap.settings };
    backup.savedAt = snap.savedAt;
    restored = true;
    // devolve ao localStorage o que couber
    store.set('xa-games', state.games); store.set('xa-books', state.books); store.set('xa-positions', state.positions); store.set('xa-settings', state.settings);
  } else if (snap) backup.savedAt = snap.savedAt;
  backup.inited = true;

  // Primeira vez: já faz a cópia. Nas outras, sincroniza logo depois de abrir
  // (o localStorage pode ter mudado por uma aba antiga, sem backup).
  if (!snap) { if (state.games.length || state.books.length || state.positions.length) await backupFlush(); }
  else if (!restored) backup.timer = setTimeout(backupFlush, BACKUP_DELAY);
  backupBanner();
  if (state.games.length) backupPersist();
  return restored;
}
async function backupPersist() {
  if (backup.persisted || !navigator.storage || !navigator.storage.persist) return;
  try { backup.persisted = await navigator.storage.persist(); } catch (e) { /* sem suporte */ }
  backupNotify();
}

/* Grava o que falta antes de a aba fechar ou ir para o fundo */
const backupFlushNow = () => { if (backup.timer) backupFlush(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') backupFlushNow(); });
window.addEventListener('pagehide', backupFlushNow);

/* ---------- Painel nas Configurações ---------- */
function backupTime(ms) {
  if (!ms) return 'ainda não';
  const d = new Date(ms), today = new Date().toDateString() === d.toDateString();
  return today ? 'hoje às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function backupPanelHTML() {
  const db = backup.db
    ? `Cópia no banco do navegador: ${backupTime(backup.savedAt)}${backup.persisted ? ' · protegida (o navegador não apaga sozinho)' : backup.persisted === false ? ' · o navegador pode apagar se faltar espaço' : ''}.`
    : 'Este navegador não tem banco local (IndexedDB); use o backup em arquivo.';
  let folder;
  if (!backupSupportsFolder()) {
    folder = `<p class="small muted">Este navegador não deixa o site gravar sozinho numa pasta (funciona no Chrome e no Edge). Use “Exportar base” de vez em quando para guardar uma cópia.</p>`;
  } else if (!backup.dir) {
    folder = `<p class="small muted">Escolha uma pasta (por exemplo, uma pasta sincronizada com o Google Drive ou o OneDrive) e o site grava lá o arquivo <code>${BACKUP_FILE}</code> a cada alteração, mais uma cópia por dia. Se o navegador perder os dados, é só usar “Importar base” com esse arquivo.</p>
      <div class="row"><button type="button" class="btn btn-soft" data-bk-act="pick">Escolher pasta do backup</button></div>`;
  } else {
    const st = backup.dirState === 'on' ? `Gravando em <b>${esc(backup.dir.name)}</b> · última cópia ${backupTime(backup.fileAt)}.`
      : backup.dirState === 'paused' ? `Pausado: o navegador pede sua permissão para voltar a gravar em <b>${esc(backup.dir.name)}</b>.`
      : `Não consegui gravar em <b>${esc(backup.dir.name)}</b>. Escolha a pasta de novo.`;
    folder = `<p class="small muted">${st}</p>
      <div class="row">${backup.dirState === 'on' ? '<button type="button" class="btn" data-bk-act="now">Salvar cópia agora</button>'
        : backup.dirState === 'paused' ? '<button type="button" class="btn btn-soft" data-bk-act="resume">Reativar</button>' : ''}
        <button type="button" class="btn" data-bk-act="pick">Trocar pasta</button><button type="button" class="btn" data-bk-act="forget">Parar backup em arquivo</button></div>`;
  }
  return `<div class="stack-sm"><span class="label">Backup automático</span><p class="small muted">${db}</p>${folder}</div>`;
}
/* Liga os botões do painel e redesenha quando o estado muda; devolve a função de limpeza */
function bindBackupPanel(box) {
  const paint = () => { if (box.isConnected) box.innerHTML = backupPanelHTML(); };
  paint();
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-bk-act]');
    if (!b) return;
    const act = b.dataset.bkAct;
    if (act === 'pick') { if (await backupChooseFolder()) toast('Backup em arquivo ligado'); }
    else if (act === 'resume') { if (await backupResume()) toast('Backup em arquivo reativado'); }
    else if (act === 'now') { await backupFlush(); toast(backup.dirState === 'on' ? 'Cópia salva na pasta' : 'Não consegui gravar na pasta'); }
    else if (act === 'forget') { await backupForgetFolder(); toast('Backup em arquivo desligado'); }
    paint();
  });
  backup.listeners.add(paint);
  return () => backup.listeners.delete(paint);
}
