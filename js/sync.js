/* =========================================================
   Sincronização entre aparelhos (Supabase)
   Com SUPABASE_URL e SUPABASE_ANON_KEY preenchidos em js/config.js e a
   pessoa conectada (e-mail e senha, nas Configurações), tudo o que o app
   salva também vai para o banco, e o que mudou em outro aparelho volta.

   O que sobe (tabela xa_items, ver supabase/schema.sql):
     - cada partida  → kind 'game',     id da partida
     - cada posição  → kind 'position', id da posição
     - livros        → kind 'doc', id 'books'     (a lista inteira, com a ordem)
     - configurações → kind 'doc', id 'settings'
     - revisão       → kind 'doc', id 'revisao'   (pontos e recordes)

   Como sabe o que mudou: para cada item guarda a "impressão digital" (hash)
   da última versão que subiu ou desceu (xa-sync-meta). Item com hash
   diferente mudou aqui e sobe; item que sumiu daqui sobe como apagado.
   Ciclo: primeiro desce o que mudou no banco desde a última vez, depois sobe.
   Conflito (o item mudou aqui e lá): partidas, posições e configurações
   ficam com a versão deste aparelho (na primeira sincronização de um
   aparelho, as configurações da conta); livros e revisão juntam as duas.
   Sem internet, as alterações esperam e sobem quando a conexão volta.
   O localStorage, o IndexedDB e o backup em arquivo continuam como antes.
   ========================================================= */

const SYNC_META = 'xa-sync-meta';
const SYNC_DELAY = 2500;            // espera as gravações em sequência antes de sincronizar
const SYNC_EVERY = 60000;           // com a aba aberta, confere o banco a cada minuto
const SYNC_CHUNK_BYTES = 900000;    // cada envio leva no máximo ~0,9 MB
const SYNC_PAGE = 500;              // linhas por página ao descer
const SYNC_KEYS = ['xa-games', 'xa-positions', 'xa-books', 'xa-settings', 'xa-revisao'];
const SYNC_SAFE_VIEWS = ['home', 'partidas', 'estatisticas', 'config']; // telas que podem ser redesenhadas no meio do uso

const sync = {
  client: null,
  user: null,
  status: 'off',     // 'off' (não configurado) | 'out' (desconectado) | 'idle' | 'busy' | 'offline' | 'error'
  error: '',
  lastAt: 0,         // última sincronização completa (hora deste aparelho)
  timer: 0,
  running: null,     // Promise do ciclo em andamento
  again: false,      // pediram outro ciclo enquanto um rodava
  listeners: new Set(),
};
const syncConfigured = () => typeof SUPABASE_URL === 'string' && /^https:\/\/\S+$/.test(SUPABASE_URL) && typeof SUPABASE_ANON_KEY === 'string' && SUPABASE_ANON_KEY.length > 20;
const syncNotify = () => { for (const f of sync.listeners) { try { f(); } catch (e) { /* tela já saiu */ } } };
function syncSetStatus(st, error = '') { sync.status = st; sync.error = error; syncNotify(); }

/* ---------- Registro local do que já foi sincronizado ---------- */
function syncMeta() {
  try { const m = JSON.parse(localStorage.getItem(SYNC_META)); if (isObj(m) && isObj(m.sent)) return m; } catch (e) { /* vazio */ }
  return { uid: null, lastPull: null, sent: {} };
}
function syncSaveMeta(m) { try { localStorage.setItem(SYNC_META, JSON.stringify(m)); } catch (e) { /* cheio: a próxima vez compara tudo de novo */ } }

/* JSON com as chaves em ordem: o banco (jsonb) devolve as chaves noutra ordem,
   e a mesma partida precisa dar o mesmo hash aqui e depois de voltar de lá. */
function stableJSON(v) {
  if (Array.isArray(v)) return '[' + v.map(x => (x === undefined ? 'null' : stableJSON(x))).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableJSON(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
/* FNV-1a de 32 bits + tamanho: basta para saber se mudou */
function syncHash(v) {
  const s = stableJSON(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + '.' + s.length.toString(36);
}
const revisaoData = () => { try { return JSON.parse(localStorage.getItem('xa-revisao')) || {}; } catch (e) { return {}; } };

/* Tudo o que existe aqui, como itens do banco: chave 'kind:id' → { kind, id, data } */
function syncLocalItems() {
  const items = new Map();
  for (const g of state.games) items.set('game:' + g.id, { kind: 'game', id: g.id, data: g });
  for (const p of state.positions) items.set('position:' + p.id, { kind: 'position', id: p.id, data: p });
  items.set('doc:books', { kind: 'doc', id: 'books', data: state.books });
  items.set('doc:settings', { kind: 'doc', id: 'settings', data: state.settings });
  items.set('doc:revisao', { kind: 'doc', id: 'revisao', data: revisaoData() });
  return items;
}

/* ---------- Junção quando o item mudou aqui e lá ---------- */
function mergeBooks(local, remote) {
  const out = local.map(b => b), ids = new Set(local.map(b => b.id));
  for (const b of arr(remote).map(cleanBook).filter(Boolean)) if (!ids.has(b.id)) out.push(b);
  return out;
}
function mergeRevisao(local, remote) {
  const out = { ...local };
  if (!isObj(remote)) return out;
  for (const [k, r] of Object.entries(remote)) {
    const l = out[k];
    if (!isObj(r)) continue;
    if (!isObj(l)) { out[k] = r; continue; }
    const newer = (r.last && r.last.at || 0) > (l.last && l.last.at || 0) ? r : l;
    out[k] = {
      ...newer,
      best: Math.max(+l.best || 0, +r.best || 0),
      plays: Math.max(+l.plays || 0, +r.plays || 0),
      miss: [...new Set([...arr(l.miss), ...arr(r.miss)])].slice(-200),
    };
  }
  return out;
}

/* ---------- Descer: aplica o que mudou no banco ---------- */
async function syncPull(meta) {
  const since = meta.lastPull ? new Date(new Date(meta.lastPull).getTime() - 5000).toISOString() : null; // 5 s de folga
  let rows = [], from = 0;
  for (;;) {
    let q = sync.client.from('xa_items').select('kind,id,data,deleted,updated_at').order('updated_at', { ascending: true }).range(from, from + SYNC_PAGE - 1);
    if (since) q = q.gte('updated_at', since);
    const { data, error } = await q;
    if (error) throw error;
    rows = rows.concat(data || []);
    if (!data || data.length < SYNC_PAGE) break;
    from += SYNC_PAGE;
  }
  if (!rows.length) return 0;

  const local = syncLocalItems();
  const games = new Map(state.games.map(g => [g.id, g]));
  const positions = new Map(state.positions.map(p => [p.id, p]));
  const touched = { games: false, positions: false, books: false, settings: false, revisao: false };
  let changes = 0, maxAt = meta.lastPull;

  for (const row of rows) {
    if (!maxAt || row.updated_at > maxAt) maxAt = row.updated_at;
    const key = row.kind + ':' + row.id;
    const mine = local.get(key);
    const mineHash = mine ? syncHash(mine.data) : null;
    const theirHash = row.deleted ? null : syncHash(row.data);
    if (mineHash === theirHash) { if (theirHash) meta.sent[key] = theirHash; else delete meta.sent[key]; continue; } // já igual
    const pendingHere = mineHash !== (meta.sent[key] || null); // mudou aqui desde a última sincronização

    if (row.kind === 'doc') {
      if (row.deleted) continue;
      if (row.id === 'books') {
        state.books = pendingHere ? mergeBooks(state.books, row.data) : arr(row.data).map(cleanBook).filter(Boolean);
        touched.books = true; changes++;
      } else if (row.id === 'revisao') {
        const next = pendingHere ? mergeRevisao(revisaoData(), row.data) : (isObj(row.data) ? row.data : {});
        store.set('xa-revisao', next);
        touched.revisao = true; changes++;
      } else if (row.id === 'settings') {
        // Na primeira sincronização deste aparelho valem as da conta (um celular novo não
        // cobre as configurações com as padrão); depois, as deste aparelho ganham e sobem.
        if (pendingHere && meta.lastPull) continue;
        state.settings = cleanSettings(row.data, state.settings);
        touched.settings = true; changes++;
      }
      // Juntado: fica marcado como pendente para subir a junção. Senão, igual ao banco.
      if (!pendingHere || row.id === 'settings') meta.sent[key] = '*'; // recalculado abaixo, depois de limpar e gravar
      continue;
    }

    if (pendingHere) continue; // a versão deste aparelho ganha e sobe no envio
    const map = row.kind === 'game' ? games : positions;
    if (row.deleted) {
      if (!map.has(row.id)) { delete meta.sent[key]; continue; }
      map.delete(row.id);
      if (row.kind === 'game' && typeof analysisCache !== 'undefined') analysisCache.delete(row.id);
      delete meta.sent[key];
    } else {
      const rec = row.kind === 'game' ? cleanGame(row.data) : cleanPosition(row.data);
      if (!rec || rec.id !== row.id) continue;
      map.set(rec.id, rec);
      if (row.kind === 'game' && typeof analysisCache !== 'undefined') analysisCache.delete(rec.id);
      meta.sent[key] = syncHash(rec);
    }
    touched[row.kind === 'game' ? 'games' : 'positions'] = true;
    changes++;
  }

  if (touched.games) { state.games = [...games.values()]; saveGames(); }
  if (touched.positions) { state.positions = [...positions.values()]; savePositions(); }
  if (touched.books) saveBooks();
  if (touched.settings) { state.ui.cfgDraft = null; state.ui.statsUser = null; saveSettings(); }
  // Docs aplicados sem conflito: o hash é o da versão já limpa e gravada
  const now = syncLocalItems();
  for (const [key, v] of Object.entries(meta.sent)) if (v === '*') meta.sent[key] = syncHash(now.get(key).data);
  meta.lastPull = maxAt;
  return changes;
}

/* ---------- Subir: envia o que mudou aqui ---------- */
async function syncPush(meta) {
  const local = syncLocalItems(), uid = sync.user.id;
  const rows = [];
  for (const [key, it] of local) {
    const h = syncHash(it.data);
    if (meta.sent[key] !== h) rows.push({ key, hash: h, row: { user_id: uid, kind: it.kind, id: it.id, data: it.data, deleted: false } });
  }
  for (const key of Object.keys(meta.sent)) {
    if (local.has(key)) continue;
    const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
    if (kind === 'doc') { delete meta.sent[key]; continue; }
    rows.push({ key, hash: null, row: { user_id: uid, kind, id, data: null, deleted: true } });
  }
  if (!rows.length) return 0;

  // Em lotes de até ~0,9 MB; cada lote confirmado já fica registrado
  let batch = [], size = 0;
  const send = async () => {
    if (!batch.length) return;
    const { error } = await sync.client.from('xa_items').upsert(batch.map(b => b.row), { onConflict: 'user_id,kind,id' });
    if (error) throw error;
    for (const b of batch) { if (b.hash) meta.sent[b.key] = b.hash; else delete meta.sent[b.key]; }
    syncSaveMeta(meta);
    batch = []; size = 0;
  };
  for (const r of rows) {
    const n = r.row.data ? JSON.stringify(r.row.data).length : 50;
    if (batch.length && size + n > SYNC_CHUNK_BYTES) await send();
    batch.push(r); size += n;
  }
  await send();
  return rows.length;
}

/* ---------- Ciclo ---------- */
function syncSoon(delay = SYNC_DELAY) {
  if (!sync.user) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => syncNow(), delay);
}
async function syncNow({ quiet = false } = {}) {
  if (!sync.client || !sync.user) return false;
  clearTimeout(sync.timer); sync.timer = 0;
  if (sync.running) { sync.again = true; return sync.running; }
  if (!navigator.onLine) { syncSetStatus('offline'); return false; }
  sync.running = (async () => {
    syncSetStatus('busy');
    const meta = syncMeta();
    if (meta.uid !== sync.user.id) { meta.uid = sync.user.id; meta.lastPull = null; meta.sent = {}; } // outra conta: junta tudo de novo
    try {
      const got = await syncPull(meta);
      syncSaveMeta(meta);
      await syncPush(meta);
      syncSaveMeta(meta);
      sync.lastAt = Date.now();
      syncSetStatus('idle');
      if (got) syncShowRemote(got, quiet);
      return true;
    } catch (e) {
      syncSaveMeta(meta);
      const offline = !navigator.onLine || /fetch|network/i.test(String(e && e.message));
      syncSetStatus(offline ? 'offline' : 'error', offline ? '' : syncErrorText(e));
      return false;
    }
  })();
  const ok = await sync.running;
  sync.running = null;
  if (sync.again) { sync.again = false; syncSoon(300); }
  return ok;
}
/* Mostra o que chegou de outro aparelho sem atrapalhar o que a pessoa está fazendo */
function syncShowRemote(n, quiet) {
  refreshSummaries();
  applyTheme();
  const name = parseRoute().name;
  const busy = (leaveGuard && leaveGuard.dirty()) || !SYNC_SAFE_VIEWS.includes(name);
  if (!busy) render(); // nas outras telas, os dados novos aparecem na próxima navegação
  if (!quiet) toast(n === 1 ? 'Chegou 1 alteração de outro aparelho' : `Chegaram ${n} alterações de outro aparelho`);
}

/* Chamada pelo store.set (js/app.js) a cada gravação */
function syncNoteWrite(key) { if (SYNC_KEYS.includes(key)) syncSoon(); }

function syncErrorText(e) {
  const m = String((e && (e.message || e.error_description)) || e || '');
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m)) return 'Confirme o seu e-mail (veja a caixa de entrada) e entre de novo.';
  if (/already registered|already been registered/i.test(m)) return 'Esse e-mail já tem conta. Use “Entrar”.';
  if (/password.*(at least|characters)/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  if (/relation .*xa_items.* does not exist|could not find the table/i.test(m)) return 'O banco ainda não tem a tabela. Rode o supabase/schema.sql no SQL Editor do Supabase.';
  if (/jwt|token/i.test(m)) return 'A sessão expirou. Saia e entre de novo.';
  if (/failed to fetch|network/i.test(m)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  return m ? 'Erro na sincronização: ' + m : 'Erro na sincronização.';
}

/* ---------- Conta ---------- */
async function syncSignIn(email, password) {
  const { error } = await sync.client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(syncErrorText(error));
}
async function syncSignUp(email, password) {
  const { data, error } = await sync.client.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(syncErrorText(error));
  return !!data.session; // false: o Supabase pediu para confirmar o e-mail antes
}
async function syncResetPassword(email) {
  const { error } = await sync.client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(syncErrorText(error));
}
/* Volta do link "redefinir senha" do e-mail: pede a senha nova */
function syncNewPasswordModal() {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop"><form class="modal modal-form" role="dialog" aria-modal="true" aria-labelledby="modal-title" novalidate>
    <div class="modal-text"><h2 id="modal-title">Crie uma senha nova</h2><p class="muted">Você entrou pelo link do e-mail. Escolha a senha que vai usar daqui para a frente.</p>
      <div class="field"><label class="label" for="np-pass">Senha nova</label><input id="np-pass" class="input" type="password" autocomplete="new-password" minlength="6" placeholder="pelo menos 6 caracteres"></div>
      <p class="small sync-err" id="np-msg" role="alert"></p></div>
    <div class="actions"><button type="submit" class="btn btn-primary">Salvar senha</button><button type="button" class="btn" data-r="0">Agora não</button></div>
  </form></div>`;
  const close = () => { root.innerHTML = ''; };
  $('[data-r="0"]', root).addEventListener('click', close);
  $('form', root).addEventListener('submit', async e => {
    e.preventDefault();
    const pass = $('#np-pass', root).value;
    if (pass.length < 6) { $('#np-msg', root).textContent = 'A senha precisa ter pelo menos 6 caracteres.'; return; }
    const { error } = await sync.client.auth.updateUser({ password: pass });
    if (error) { $('#np-msg', root).textContent = syncErrorText(error); return; }
    close(); toast('Senha alterada');
  });
  $('#np-pass', root).focus();
}
async function syncSignOut() {
  clearTimeout(sync.timer);
  if (sync.user) await syncNow({ quiet: true }); // sobe o que faltava antes de sair
  await sync.client.auth.signOut();
  localStorage.removeItem(SYNC_META);
}

/* ---------- Tela de entrada ----------
   Com a sincronização configurada, quem não entrou na conta vê a tela de entrada antes do app.
   "Usar sem conta" (SYNC_SKIP) deixa usar só neste aparelho; dá para entrar depois nas Configurações. */
const SYNC_SKIP = 'xa-sem-conta';
const SYNC_AUTH_KEY = 'analisador-xadrez-auth'; // onde o Supabase guarda a sessão
function syncNeedsLogin() {
  if (!syncConfigured() || !window.supabase || sync.user) return false;
  try {
    if (localStorage.getItem(SYNC_SKIP)) return false;
    // Antes de o Supabase confirmar a sessão: se há uma guardada, não pisca a tela de entrada
    if (!sync.client && localStorage.getItem(SYNC_AUTH_KEY)) return false;
  } catch (e) { return false; }
  return true;
}
/* Entrou ou saiu: a tela de entrada aparece ou some */
function syncAuthChanged() {
  const onLogin = document.body.classList.contains('auth-page');
  if (onLogin !== syncNeedsLogin()) render();
}

/* ---------- Abertura ----------
   Chamada depois do backupInit (o estado local já está no lugar). */
async function syncInit() {
  if (!syncConfigured()) { syncSetStatus('off'); return; }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') { syncSetStatus('error', 'Não consegui carregar o Supabase (sem internet?). Recarregue a página para sincronizar.'); return; }
  sync.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: SYNC_AUTH_KEY },
  });
  sync.client.auth.onAuthStateChange((event, session) => {
    const before = sync.user && sync.user.id;
    sync.user = session ? session.user : null;
    // Fora do callback, como o Supabase recomenda
    if (event === 'PASSWORD_RECOVERY') setTimeout(syncNewPasswordModal, 0);
    if (!sync.user) { syncSetStatus('out'); if (before) setTimeout(syncAuthChanged, 0); return; }
    if (before !== sync.user.id) {
      try { localStorage.removeItem(SYNC_SKIP); } catch (e) { /* sem acesso */ }
      setTimeout(() => { syncAuthChanged(); syncNow(); }, 0);
    } else syncNotify();
  });
  const { data } = await sync.client.auth.getSession();
  sync.user = data.session ? data.session.user : null;
  if (!sync.user) { syncSetStatus('out'); syncAuthChanged(); return; }
  await syncNow({ quiet: false });
}

/* Volta ao aparelho, conexão volta, a aba vai para o fundo: sincroniza */
document.addEventListener('visibilitychange', () => {
  if (!sync.user) return;
  if (document.visibilityState === 'visible') syncNow();
  else if (sync.timer) syncNow({ quiet: true });
});
window.addEventListener('online', () => { if (sync.user) syncNow(); });
window.addEventListener('offline', () => { if (sync.user && sync.status !== 'busy') syncSetStatus('offline'); });
setInterval(() => { if (sync.user && document.visibilityState === 'visible') syncNow(); }, SYNC_EVERY);

/* ---------- Painel nas Configurações ---------- */
function syncPanelHTML() {
  if (sync.status === 'off') {
    return `<p class="small muted">Para usar as mesmas partidas no computador e no celular, crie um projeto grátis no Supabase, rode o <code>supabase/schema.sql</code> e preencha o <code>js/config.js</code> com o endereço e a chave pública do projeto. O passo a passo está no <code>SINCRONIZACAO.md</code>.</p>`;
  }
  if (!sync.client) return `<p class="small sync-err">${esc(sync.error)}</p>`;
  if (!sync.user) {
    return `<p class="small muted">Entre com a mesma conta em todos os aparelhos. O que já está salvo aqui é juntado com o que está na conta.</p>
      <form class="stack-sm" id="sync-form" novalidate>
        <div class="field"><label class="label" for="sync-email">E-mail</label><input id="sync-email" class="input" type="email" autocomplete="email" required placeholder="voce@exemplo.com"></div>
        <div class="field"><label class="label" for="sync-pass">Senha</label><input id="sync-pass" class="input" type="password" autocomplete="current-password" required minlength="6" placeholder="pelo menos 6 caracteres"></div>
        <p class="small sync-err" id="sync-msg" role="alert">${sync.error ? esc(sync.error) : ''}</p>
        <div class="row"><button type="submit" class="btn btn-primary" data-sync-act="in">Entrar</button><button type="button" class="btn" data-sync-act="up">Criar conta</button></div>
      </form>`;
  }
  const st = sync.status === 'busy' ? 'Sincronizando…'
    : sync.status === 'offline' ? 'Sem internet: as alterações ficam guardadas aqui e sobem quando a conexão voltar.'
    : sync.status === 'error' ? `<span class="sync-err">${esc(sync.error)}</span>`
    : `Tudo sincronizado · ${backupTime(sync.lastAt)}.`;
  return `<p class="small">Conectado como <b>${esc(sync.user.email || '')}</b></p>
    <p class="small muted" aria-live="polite">${st}</p>
    <div class="row"><button type="button" class="btn btn-soft" data-sync-act="now"${sync.status === 'busy' ? ' disabled' : ''}>Sincronizar agora</button><button type="button" class="btn" data-sync-act="out">Sair da conta</button></div>`;
}
function bindSyncPanel(box) {
  const paint = () => {
    if (!box.isConnected) return;
    // Não apaga o que a pessoa está digitando
    const email = $('#sync-email', box), pass = $('#sync-pass', box);
    const keep = email ? { email: email.value, pass: pass.value, focus: document.activeElement && document.activeElement.id } : null;
    box.innerHTML = syncPanelHTML();
    if (keep && $('#sync-email', box)) {
      $('#sync-email', box).value = keep.email; $('#sync-pass', box).value = keep.pass;
      if (keep.focus && $('#' + keep.focus, box)) $('#' + keep.focus, box).focus();
    }
  };
  paint();
  const msg = t => { const m = $('#sync-msg', box); if (m) m.textContent = t; };
  const account = async act => {
    const email = $('#sync-email', box).value.trim(), pass = $('#sync-pass', box).value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return msg('Digite um e-mail válido.');
    if (pass.length < 6) return msg('A senha precisa ter pelo menos 6 caracteres.');
    for (const b of $$('button', box)) b.disabled = true;
    msg(act === 'in' ? 'Entrando…' : 'Criando a conta…');
    try {
      if (act === 'in') { await syncSignIn(email, pass); toast('Conectado. Sincronizando…'); }
      else if (await syncSignUp(email, pass)) toast('Conta criada. Sincronizando…');
      else { for (const b of $$('button', box)) b.disabled = false; return msg('Conta criada. Abra o link que chegou no seu e-mail para confirmar e depois toque em “Entrar”.'); }
    } catch (e) { for (const b of $$('button', box)) b.disabled = false; return msg(e.message); }
  };
  box.addEventListener('submit', e => { e.preventDefault(); account('in'); });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-sync-act]');
    if (!b || b.type === 'submit') return;
    const act = b.dataset.syncAct;
    if (act === 'up') account('up');
    else if (act === 'now') { if (await syncNow({ quiet: true })) toast('Sincronizado'); }
    else if (act === 'out') {
      const ok = await confirmModal({ title: 'Sair da conta?', text: 'As partidas continuam salvas neste aparelho, mas deixam de sincronizar até você entrar de novo.', confirm: 'Sair' });
      if (!ok) return;
      await syncSignOut();
      toast('Você saiu da conta');
    }
  });
  sync.listeners.add(paint);
  return () => sync.listeners.delete(paint);
}

/* ---------- Tela de entrada (foto à esquerda, conta à direita) ----------
   Foto: Edwin Splisser (Unsplash, licença Unsplash), carregada direto do Unsplash. */
const LOGIN_PHOTO = 'https://images.unsplash.com/photo-1678115995736-699ac9dc6b3f?auto=format&fit=crop&q=80';
const LOGIN_PHOTO_PAGE = 'https://unsplash.com/photos/B3p3JYewIC8';
const loginUi = { mode: 'in', email: '' }; // 'in' (entrar) | 'up' (criar conta)
function viewEntrar(app) {
  app.className = 'app auth';
  const up = loginUi.mode === 'up';
  app.innerHTML = `
  <div class="auth-grid">
    <aside class="auth-photo" aria-label="Analisador de Partidas">
      <img src="${LOGIN_PHOTO}&w=1200" srcset="${LOGIN_PHOTO}&w=800 800w, ${LOGIN_PHOTO}&w=1200 1200w, ${LOGIN_PHOTO}&w=1800 1800w"
        sizes="(max-width: 860px) 100vw, 50vw" alt="Rei branco iluminado sobre um tabuleiro de xadrez, com fundo escuro">
      <div class="auth-brand"><img src="favicon.svg" alt="" width="36" height="36"><span>Analisador de Partidas</span></div>
      <div class="auth-pitch">
        <h1>Suas partidas, em qualquer tabuleiro.</h1>
        <p>Analise com o Stockfish no computador e continue de onde parou no celular.</p>
      </div>
      <a class="auth-credit" href="${LOGIN_PHOTO_PAGE}" target="_blank" rel="noopener">Foto: Edwin Splisser · Unsplash</a>
    </aside>
    <main class="auth-side">
      <form class="auth-box" id="auth-form" novalidate>
        <header class="stack-sm">
          <h2>${up ? 'Criar conta' : 'Entrar'}</h2>
          <p class="muted">${up ? 'Crie uma conta para guardar suas partidas e usar as mesmas em todos os aparelhos.' : 'Entre para ver as suas partidas, livros e posições neste aparelho.'}</p>
        </header>
        <div class="seg" role="group" aria-label="Entrar ou criar conta">
          <button type="button" data-mode="in" aria-pressed="${!up}">Entrar</button>
          <button type="button" data-mode="up" aria-pressed="${up}">Criar conta</button>
        </div>
        <div class="field"><label class="label" for="auth-email">E-mail</label>
          <input id="auth-email" class="input" type="email" autocomplete="email" inputmode="email" required placeholder="voce@exemplo.com" value="${esc(loginUi.email)}"></div>
        <div class="field"><label class="label" for="auth-pass">Senha</label>
          <div class="auth-pass"><input id="auth-pass" class="input" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" required minlength="6" placeholder="${up ? 'pelo menos 6 caracteres' : 'sua senha'}">
          <button type="button" class="btn btn-plain btn-sm" id="auth-show" aria-pressed="false" aria-controls="auth-pass">Mostrar</button></div></div>
        <p class="small auth-msg" id="auth-msg" role="alert"></p>
        <button type="submit" class="btn btn-primary btn-display" id="auth-go">${up ? 'Criar conta' : 'Entrar'}</button>
        ${up ? '' : '<button type="button" class="btn btn-plain auth-forgot" id="auth-forgot">Esqueci minha senha</button>'}
        <hr class="divider">
        <div class="auth-skip"><button type="button" class="btn btn-plain" id="auth-skip">Usar sem conta neste aparelho</button>
          <span class="small muted">As partidas ficam só aqui. Dá para entrar depois, nas Configurações.</span></div>
      </form>
    </main>
  </div>`;

  const msg = (t, ok) => { const m = $('#auth-msg'); m.textContent = t; m.classList.toggle('ok', !!ok); };
  const busy = on => { for (const b of $$('button', app)) b.disabled = on; };
  $('#auth-email').addEventListener('input', e => { loginUi.email = e.target.value; });
  for (const b of $$('[data-mode]', app)) b.addEventListener('click', () => {
    if (loginUi.mode === b.dataset.mode) return;
    loginUi.mode = b.dataset.mode; viewEntrar(app); $('#auth-email').focus();
  });
  $('#auth-show').addEventListener('click', e => {
    const inp = $('#auth-pass'), show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Ocultar' : 'Mostrar';
    e.currentTarget.setAttribute('aria-pressed', String(show));
  });
  $('#auth-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#auth-email').value.trim(), pass = $('#auth-pass').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { msg('Digite um e-mail válido.'); $('#auth-email').focus(); return; }
    if (pass.length < 6) { msg(up ? 'A senha precisa ter pelo menos 6 caracteres.' : 'Digite a sua senha.'); $('#auth-pass').focus(); return; }
    if (!sync.client) { msg('Ainda conectando ao servidor. Tente de novo em um instante.'); return; }
    busy(true); msg(up ? 'Criando a conta…' : 'Entrando…', true);
    try {
      if (!up) { await syncSignIn(email, pass); toast('Bem-vindo de volta'); }
      else if (await syncSignUp(email, pass)) toast('Conta criada');
      else { busy(false); loginUi.mode = 'in'; viewEntrar(app); msg('Conta criada. Abra o link que chegou no seu e-mail para confirmar e depois entre aqui.', true); }
      // Depois de entrar, o onAuthStateChange tira esta tela e sincroniza
    } catch (err) { busy(false); msg(err.message); }
  });
  const forgot = $('#auth-forgot');
  if (forgot) forgot.addEventListener('click', async () => {
    const email = $('#auth-email').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { msg('Digite o seu e-mail acima e toque de novo em “Esqueci minha senha”.'); $('#auth-email').focus(); return; }
    if (!sync.client) { msg('Ainda conectando ao servidor. Tente de novo em um instante.'); return; }
    busy(true);
    try { await syncResetPassword(email); msg('Enviamos um link para o seu e-mail. Abra-o neste aparelho para criar uma senha nova.', true); }
    catch (err) { msg(err.message); }
    busy(false);
  });
  $('#auth-skip').addEventListener('click', () => {
    try { localStorage.setItem(SYNC_SKIP, '1'); } catch (e) { /* sem acesso */ }
    render();
  });
  setTimeout(() => { const f = loginUi.email ? $('#auth-pass') : $('#auth-email'); if (f && matchMedia('(min-width: 861px)').matches) f.focus(); }, 50);
}
