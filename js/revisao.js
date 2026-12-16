/* =========================================================
   Revisão do livro: um jogo de perguntas com os momentos-chave das partidas e as posições de um livro.
   Rota: #/revisao/<id do livro>   (o botão "Revisar livro" fica na folha de rosto do livro)

   De onde saem as perguntas:
   - "Ache o melhor lance": a posição antes de um erro ou erro grave na partida (o lado que errou joga).
   - "Como punir?": a posição logo depois desse erro (o outro lado joga e pode tirar proveito).
   - "Posição": cada posição salva no livro.
   Até RQ_MAX_PER_GAME perguntas por partida, as dos erros que mais custaram.
   A resposta é o lance do Stockfish. Outro lance também vale se, conferido pelo motor, perder menos de
   RQ_ALT_LOSS pontos de chance de vitória. As posições são calculadas na hora (profundidade RQ_POS_DEPTH).

   Pontos: 100 por acerto, 50 com dica, +10 por acerto seguido (até +50). Guardado em 'xa-revisao':
   { [id do livro]: { best, plays, last: { score, right, total, at }, miss: [ids das perguntas erradas] } }.
   As perguntas erradas voltam primeiro na rodada seguinte.
   Usa funções e estado do js/app.js (carregado depois; tudo aqui só roda quando a tela abre).
   ========================================================= */
'use strict';

const RQ_STORE = 'xa-revisao';
const RQ_SIZES = [[5, '5'], [10, '10'], [20, '20'], [0, 'Todas']];
const RQ_POINTS = 100, RQ_HINT_POINTS = 50, RQ_STREAK_BONUS = 10, RQ_STREAK_MAX = 50;
const RQ_MAX_PER_GAME = 4, RQ_POS_DEPTH = 16, RQ_CHECK_DEPTH = 14, RQ_ALT_LOSS = 3;
const RQ_PIECE = { p: 'o peão', n: 'o cavalo', b: 'o bispo', r: 'a torre', q: 'a dama', k: 'o rei' };

/* Estado da rodada (sobrevive a um redesenho da tela, some ao sair dela) */
const rq = { bookId: null, phase: 'intro', all: [], list: [], idx: 0, score: 0, streak: 0, bestStreak: 0, results: [], size: 10, engine: null, engQ: Promise.resolve(), token: 0 };

const rqData = () => { try { return JSON.parse(localStorage.getItem(RQ_STORE)) || {}; } catch (e) { return {}; } };
const rqFenKey = fen => fen.split(' ').slice(0, 4).join(' ');
const rqSide = c => (c === 'w' ? 'Brancas' : 'Pretas');
/* "lance 9 das pretas" */
const rqMoveLabel = (ply, color) => `lance ${Math.ceil(ply / 2)} das ${color === 'w' ? 'brancas' : 'pretas'}`;
/* Lance em UCI → lance do chess.js (ou null se não for legal) */
function rqMove(fen, uci) {
  if (!uci || uci.length < 4) return null;
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch (e) { return null; }
}
const rqSan = (fen, uci) => { const m = rqMove(fen, uci); return m ? m.san : uci; };
const rqSame = (a, b) => !!a && !!b && a.slice(0, 4) === b.slice(0, 4) && (a[4] || 'q') === (b[4] || 'q');

/* ---------- Perguntas ---------- */
function rqBuild(b) {
  const out = [], seen = new Set();
  for (const rec of bookGames(b)) {
    let a;
    try { a = getAnalysis(rec); } catch (e) { continue; }
    const { g, rows } = a, ev = rec.evals || [], h = g.headers;
    const mine = isMe(h.White) ? 'w' : isMe(h.Black) ? 'b' : !myNames().length && (rec.side === 'w' || rec.side === 'b') ? rec.side : null;
    const game = `${h.White || 'Brancas'} × ${h.Black || 'Pretas'}`;
    const cand = [];
    rows.forEach((r, i) => {
      if (!r || (r.cls !== 'mistake' && r.cls !== 'blunder')) return;
      const m = g.moves[i], best = ev[i] && ev[i][2];
      if (best && !rqSame(best, m.lan) && rqMove(g.fens[i], best)) {
        cand.push({ kind: 'erro', ply: i, w: r.loss, fen: g.fens[i], best, ev: ev[i], color: m.color, played: m.san, cls: r.cls, num: moveNum(i + 1, m.color), label: rqMoveLabel(i + 1, m.color) });
      }
      const j = i + 1, nb = ev[j] && ev[j][2];
      if (nb && j < g.fens.length && rqMove(g.fens[j], nb)) {
        const nm = g.moves[j], took = nm && rqSame(nb, nm.lan);
        cand.push({ kind: 'punir', ply: j, w: r.loss * (took ? 0.6 : 1), fen: g.fens[j], best: nb, ev: ev[j], color: m.color === 'w' ? 'b' : 'w',
          after: `${moveNum(i + 1, m.color)} ${m.san}${CLS_SYM[r.cls] || ''}`, played: nm ? nm.san : null, took, num: nm ? moveNum(j + 1, nm.color) : '', label: rqMoveLabel(j + 1, m.color === 'w' ? 'b' : 'w') });
      }
    });
    cand.sort((x, y) => y.w - x.w);
    let k = 0;
    for (const c of cand) {
      if (k >= RQ_MAX_PER_GAME) break;
      const key = rqFenKey(c.fen);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...c, id: `g:${rec.id}:${c.ply}`, gid: rec.id, game, mine, link: `#/partida/${encodeURIComponent(rec.id)}?lance=${c.ply}` });
      k++;
    }
  }
  for (const p of bookPositions(b)) {
    const key = rqFenKey(p.fen);
    if (seen.has(key) || !new Chess(p.fen).moves().length) continue;
    seen.add(key);
    out.push({ id: 'p:' + p.id, kind: 'posicao', fen: p.fen, best: null, ev: null, color: p.fen.split(' ')[1], title: posTitle(p), note: p.note, w: 8, link: `#/posicao/${encodeURIComponent(p.id)}` });
  }
  return out;
}
/* Escolhe a rodada: primeiro as que a pessoa errou da última vez, depois as mais importantes (com um pouco de sorte) */
function rqPick(all, size, miss) {
  const m = new Set(miss || []);
  const ranked = all.map(q => ({ q, s: (m.has(q.id) ? 1000 : 0) + q.w * (0.5 + Math.random()) })).sort((a, b) => b.s - a.s).map(x => x.q);
  const take = size ? ranked.slice(0, size) : ranked;
  for (let i = take.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [take[i], take[j]] = [take[j], take[i]]; }
  return take;
}

/* ---------- Motor ---------- */
/* Um Stockfish só para a revisão; as buscas entram numa fila (o motor faz uma de cada vez). */
function rqEval(fen, depth) {
  const run = async () => {
    if (!rq.engine) { const e = new Engine(); await e.init(); rq.engine = e; }
    const r = await rq.engine.evaluate(fen, depth);
    const sg = fen.split(' ')[1] === 'w' ? 1 : -1, l = r.last || ['cp', 0];
    return l[0] === 'cp' ? [l[1] * sg, null, r.best] : [null, l[1] * sg, r.best];
  };
  const p = rq.engQ.then(run, run);
  rq.engQ = p.catch(() => {});
  return p;
}
/* Posições salvas: a resposta é calculada uma vez por rodada */
function rqPrep(q) {
  if (q.best) return Promise.resolve(q);
  if (!q.prep) q.prep = rqEval(q.fen, RQ_POS_DEPTH).then(ev => { q.ev = ev; q.best = ev[2]; return q; });
  return q.prep;
}
function rqStopEngine() {
  if (rq.engine) rq.engine.terminate();
  rq.engine = null;
  rq.engQ = Promise.resolve();
}

/* ---------- Tela ---------- */
function viewRevisao(app, route) {
  const id = route.parts[1], b = bookById(id);
  if (!b) {
    app.innerHTML = `<div class="empty"><h3>Livro não encontrado</h3><p>Ele pode ter sido excluído.</p><a class="btn btn-primary" href="#/partidas">Ver livros</a></div>`;
    return;
  }
  // Vindo de outra tela, a revisão começa pela apresentação
  if (rq.bookId !== id || lastRoute !== 'revisao') {
    rqStopEngine();
    Object.assign(rq, { bookId: id, phase: 'intro', list: [], idx: 0, results: [] });
  }
  rq.all = rqBuild(b);
  cleanup = () => { rq.token++; rqStopEngine(); document.removeEventListener('keydown', rqKeys); document.body.classList.remove('dragging'); };
  document.addEventListener('keydown', rqKeys);
  if (rq.phase === 'intro') rqIntro(app, b);
  else if (rq.phase === 'done') rqDone(app, b);
  else rqPlay(app, b);
}
function rqKeys(e) {
  if (e.target.closest && e.target.closest('input, textarea, select, button, a')) return; // botão focado já responde ao Enter
  if (e.key === 'Enter') {
    const nx = $('[data-rq="next"]') || $('[data-rq="start"]');
    if (nx) { e.preventDefault(); nx.click(); }
  }
}
const rqBack = b => `<a class="back-link" href="#/partidas/${esc(b.id)}">${icon('back')} ${esc(bookTitle(b))}</a>`;

function rqIntro(app, b) {
  const all = rq.all, d = rqData()[b.id] || {};
  const nG = all.filter(q => q.kind !== 'posicao').length, nP = all.length - nG;
  const miss = (d.miss || []).filter(x => all.some(q => q.id === x)).length;
  // Só os tamanhos menores que o total (com poucas perguntas, só "Todas")
  const avail = RQ_SIZES.filter(([n]) => n === 0 || n < all.length);
  if (!avail.some(([n]) => n === rq.size)) rq.size = avail[0][0];
  app.className = 'app';
  app.innerHTML = `${rqBack(b)}
    <section class="rq-intro card">
      ${bookCoverHTML(b, 'div')}
      <div class="rq-intro-main">
        <span class="rq-kicker">${icon('target')} Revisão do livro</span>
        <h1>${esc(bookTitle(b))}</h1>
        ${all.length ? `<p class="lead">Qual é o melhor lance? Responda nos momentos-chave das partidas e nas posições deste livro, no tabuleiro. Acerto seguido vale bônus.</p>
          <div class="rq-facts">
            <div><b>${nG}</b><span>${nG === 1 ? 'momento-chave' : 'momentos-chave'}</span></div>
            <div><b>${nP}</b><span>${nP === 1 ? 'posição' : 'posições'}</span></div>
            <div><b>${d.best || 0}</b><span>recorde (pts)</span></div>
          </div>
          ${d.last ? `<p class="small muted">Última rodada: ${d.last.right} de ${d.last.total} certas, ${d.last.score} pts${miss ? ` · <b class="rq-miss">${miss} para revisar de novo</b> (vêm primeiro)` : ''}</p>` : ''}
          <div class="field"><span class="label">Perguntas nesta rodada</span>
            <div class="seg inline" id="rq-size">${avail.map(([n, l]) => `<button type="button" data-n="${n}" aria-pressed="${n === rq.size}">${n ? l : `${l} (${all.length})`}</button>`).join('')}</div></div>
          <div class="row"><button type="button" class="btn btn-primary btn-lg" data-rq="start">Começar</button></div>`
        : `<p class="lead">Ainda não há o que revisar aqui.</p>
          <p class="small muted">As perguntas saem dos erros das partidas analisadas (o que o Stockfish marcou como erro ou erro grave) e das posições salvas no livro. Analise partidas para este livro ou adicione posições.</p>
          <div class="row"><a class="btn btn-primary" href="#/nova${b.all ? '' : '?livro=' + encodeURIComponent(b.id)}">Analisar partida</a><a class="btn" href="#/partidas/${esc(b.id)}">Voltar ao livro</a></div>`}
      </div>
    </section>`;
  if (!all.length) return;
  $('#rq-size').addEventListener('click', e => {
    const x = e.target.closest('[data-n]');
    if (!x) return;
    rq.size = +x.dataset.n;
    for (const y of $$('#rq-size [data-n]')) y.setAttribute('aria-pressed', String(y === x));
  });
  $('[data-rq="start"]').addEventListener('click', () => rqStart(b, (rqData()[b.id] || {}).miss));
}
function rqStart(b, miss, only) {
  rq.list = only || rqPick(rq.all, rq.size, miss);
  Object.assign(rq, { phase: 'ask', idx: 0, score: 0, streak: 0, bestStreak: 0, results: [] });
  Sfx.play('open');
  rqPlay($('#app'), b);
}

/* ---------- Pergunta ---------- */
function rqPlay(app, b) {
  const q = rq.list[rq.idx];
  if (!q) { rq.phase = 'done'; return rqDone(app, b); }
  const flip = q.color === 'b';
  const token = ++rq.token;
  const st = { fen: q.fen, sel: null, targets: [], last: null, marks: { squares: [], arrows: [] }, badge: null, hint: false, drag: null };
  rq.phase = 'ask';
  app.className = 'app';
  const sub = q.kind === 'erro'
    ? (q.mine === q.color ? 'Na partida, você errou neste momento.' : `Na partida, as ${rqSide(q.color).toLowerCase()} erraram neste momento.`)
    : q.kind === 'punir' ? `O adversário acabou de jogar <b>${esc(q.after)}</b>.` : (q.note ? esc(q.note) : 'Posição salva no livro.');
  const title = q.kind === 'punir' ? 'Como punir o erro?' : q.kind === 'erro' ? 'Qual era o melhor lance?' : 'Ache o melhor lance.';
  const kicker = q.kind === 'posicao' ? `Posição · ${esc(q.title)}` : `${esc(q.game)} · ${esc(q.label)}`;
  app.innerHTML = `<div class="review rq-play">
    <div class="board-col">
      <div class="rq-turn ${q.color}"><i></i>${rqSide(q.color)} jogam</div>
      <div class="board-wrap"><div id="rq-board"></div></div>
    </div>
    <div class="panel">
      <div class="rq-head">
        <a class="tab-back" href="#/partidas/${esc(b.id)}" aria-label="Sair da revisão" title="Sair da revisão">${icon('back')}</a>
        <div class="rq-progress"><span>Pergunta ${rq.idx + 1} de ${rq.list.length}</span><div class="rq-dots">${rq.list.map((x, i) => `<i class="${rq.results[i] ? 'r-' + rq.results[i].res : i === rq.idx ? 'cur' : ''}"></i>`).join('')}</div></div>
        <div class="rq-score"><b id="rq-pts">${rq.score}</b><span>pts</span></div>
      </div>
      <div class="rq-streak${rq.streak >= 2 ? ' on' : ''}" id="rq-streak">${icon('bolt')} <span>${rq.streak} acertos seguidos</span></div>
      <section class="rq-q">
        <span class="rq-kicker">${kicker}</span>
        <h2>${title}</h2>
        <p>${sub}</p>
      </section>
      <div id="rq-answer"></div>
      <div class="rq-actions" id="rq-actions">
        <button type="button" class="btn btn-soft" data-rq="hint">${icon('bulb')} Dica</button>
        <button type="button" class="btn" data-rq="skip">Não sei, mostrar</button>
      </div>
    </div>
  </div>`;
  document.body.classList.add('game-page');
  const box = $('#rq-board');
  const draw = () => {
    box.innerHTML = boardSVG(st.fen, { flip, coords: state.settings.coords, sel: st.sel, targets: st.targets, last: st.last, marks: st.marks, badge: st.badge, playable: rq.phase === 'ask' });
  };
  draw();
  const svg = () => $('svg', box);
  const sqAt = (x, y) => {
    const r = svg().getBoundingClientRect(), s = r.width / 8;
    let f = Math.floor((x - r.left) / s), rr = Math.floor((y - r.top) / s);
    if (f < 0 || f > 7 || rr < 0 || rr > 7) return null;
    if (flip) { f = 7 - f; rr = 7 - rr; }
    return 'abcdefgh'[f] + (8 - rr);
  };
  const repaint = () => paintSelection(svg(), { flip, sel: st.sel, targets: st.targets, held: st.drag && st.drag.ghost ? st.drag.from : null });

  // Resposta pendente de uma posição salva: calcula enquanto a pessoa pensa
  if (!q.best) {
    const calcText = () => (rq.engine || !engineLoad.kind ? 'Calculando a melhor resposta…' : engineLoadText());
    $('#rq-answer').innerHTML = `<p class="small muted rq-calc" id="rq-calc">${esc(calcText())}</p>`;
    const off = onEngineLoad(() => { const c = $('#rq-calc'); if (c) c.textContent = calcText(); });
    rqPrep(q).then(() => { off(); if (token === rq.token && rq.phase === 'ask') $('#rq-answer').innerHTML = ''; })
      .catch(() => { off(); if (token === rq.token) $('#rq-answer').innerHTML = '<p class="small muted">Não foi possível carregar o Stockfish para esta posição. Confira a internet e tente de novo.</p>'; });
  }
  // Já adianta a próxima posição salva, se houver
  const nx = rq.list[rq.idx + 1];
  if (nx && !nx.best) rqPrep(nx).catch(() => {});

  /* ---- Jogar no tabuleiro: clicar na peça e na casa, ou arrastar ---- */
  const chess = new Chess(q.fen);
  const pick = sq => {
    const p = chess.get(sq);
    if (p && p.color === chess.turn()) {
      st.sel = sq;
      st.targets = chess.moves({ square: sq, verbose: true }).map(m => ({ sq: m.to, capture: !!m.captured }));
      return true;
    }
    st.sel = null; st.targets = [];
    return false;
  };
  const askPromotion = color => new Promise(res => {
    const el = document.createElement('div');
    el.className = 'promo';
    el.innerHTML = `<div class="promo-box glass" role="dialog" aria-label="Promover o peão para">${['q', 'r', 'b', 'n'].map(p =>
      `<button type="button" data-p="${p}" aria-label="${{ q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }[p]}"><img src="${PIECES[color + p.toUpperCase()]}" alt=""></button>`).join('')}</div>`;
    const done = p => { el.remove(); res(p); };
    el.addEventListener('click', e => { const x = e.target.closest('[data-p]'); done(x ? x.dataset.p : null); });
    $('.board-wrap', app).appendChild(el);
    $('button', el).focus();
  });
  const tryMove = async (from, to) => {
    const legal = chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    st.sel = null; st.targets = [];
    if (!legal.length) { if (from !== to) Sfx.play('illegal'); draw(); return; }
    let promo = '';
    if (legal[0].promotion) {
      promo = await askPromotion(legal[0].color);
      if (!promo) { draw(); return; }
    }
    answer(from + to + promo);
  };
  box.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('pointerdown', e => {
    if (rq.phase !== 'ask' || e.button !== 0 || $('.promo', app)) return;
    const sq = sqAt(e.clientX, e.clientY);
    if (!sq) return;
    if (st.sel && st.targets.some(t => t.sq === sq)) { tryMove(st.sel, sq); return; }
    if (pick(sq)) {
      st.drag = { from: sq, x: e.clientX, y: e.clientY, ghost: null };
      box.setPointerCapture(e.pointerId);
      Sfx.play('tap');
    }
    repaint();
  });
  box.addEventListener('pointermove', e => {
    const d = st.drag;
    if (!d) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      const size = svg().getBoundingClientRect().width / 8, p = chess.get(d.from);
      d.size = size;
      d.ghost = document.createElement('div');
      d.ghost.className = 'drag-ghost';
      d.ghost.style.width = d.ghost.style.height = size + 'px';
      d.ghost.innerHTML = `<img src="${PIECES[p.color + p.type.toUpperCase()]}" alt="" style="transform:scale(1.12)">`;
      document.body.appendChild(d.ghost);
      document.body.classList.add('dragging');
      repaint();
    }
    d.ghost.style.transform = `translate3d(${e.clientX - d.size / 2}px, ${e.clientY - d.size / 2}px, 0)`;
    setHoverSquare(svg(), sqAt(e.clientX, e.clientY), flip);
  });
  const endDrag = e => {
    const d = st.drag;
    if (!d) return;
    st.drag = null;
    if (!d.ghost) return; // foi só um clique: a peça fica selecionada
    d.ghost.remove();
    document.body.classList.remove('dragging');
    setHoverSquare(svg(), null, flip);
    const sq = e && e.type === 'pointerup' ? sqAt(e.clientX, e.clientY) : null;
    if (sq && sq !== d.from) tryMove(d.from, sq);
    else repaint();
  };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  /* ---- Corrigir ---- */
  const finish = (res, info) => {
    rq.phase = 'answered';
    const right = res === 'right' || res === 'alt' || res === 'hint';
    let pts = 0;
    if (right) {
      rq.streak++;
      rq.bestStreak = Math.max(rq.bestStreak, rq.streak);
      pts = (st.hint ? RQ_HINT_POINTS : RQ_POINTS) + Math.min(RQ_STREAK_MAX, (rq.streak - 1) * RQ_STREAK_BONUS);
      rq.score += pts;
    } else rq.streak = 0;
    rq.results[rq.idx] = { res: right && st.hint ? 'hint' : res, pts, user: info.user || null };
    Sfx.play(right ? 'success' : 'error');
    // placar
    const pe = $('#rq-pts');
    pe.textContent = rq.score;
    if (pts) playOnce(pe, 'rq-bump');
    const sk = $('#rq-streak');
    sk.classList.toggle('on', rq.streak >= 2);
    $('span', sk).textContent = `${rq.streak} acertos seguidos`;
    const dots = $$('.rq-dots i');
    if (dots[rq.idx]) dots[rq.idx].className = 'r-' + rq.results[rq.idx].res;
    // explicação
    const bestSan = rqSan(q.fen, q.best), evs = fmtEval(q.ev);
    const head = res === 'right' ? `Certo! ${bestSan} é o melhor lance.`
      : res === 'alt' ? `Também vale! ${esc(info.userSan)} é tão bom quanto.`
      : res === 'skip' ? `O melhor lance era ${bestSan}.` : `Não foi esse. O melhor era ${bestSan}.`;
    const lines = [];
    if (res === 'alt') lines.push(`O Stockfish preferia <b>${esc(bestSan)}</b>${evs ? ` (${esc(evs)})` : ''}.`);
    else if (res === 'wrong') lines.push(`${esc(info.userSan)} ${info.loss != null ? `perderia cerca de ${Math.round(info.loss)} pontos de chance de vitória` : 'não era o lance certo'}; <b>${esc(bestSan)}</b>${evs ? ` mantinha a avaliação em ${esc(evs)}` : ''}.`);
    else if (evs) lines.push(`Avaliação depois do melhor lance: <b>${esc(evs)}</b>.`);
    if (q.kind === 'erro') lines.push(`Na partida foi jogado <b>${esc(q.num)} ${esc(q.played)}${CLS_SYM[q.cls] || ''}</b> (${CLS_LABEL[q.cls].toLowerCase()}).`);
    if (q.kind === 'punir' && q.played) lines.push(q.took ? `Na partida, ${esc(q.num)} ${esc(q.played)} aproveitou o erro.` : `Na partida foi jogado ${esc(q.num)} ${esc(q.played)}, e o erro passou sem castigo.`);
    $('#rq-answer').innerHTML = `<div class="rq-result ${right ? 'ok' : 'no'}">
      <div class="rq-result-head">${icon(right ? 'check' : 'close')}<b>${head}</b>${pts ? `<span class="rq-pts-add">+${pts}</span>` : ''}</div>
      ${lines.map(l => `<p>${l}</p>`).join('')}
    </div>`;
    $('#rq-actions').innerHTML = `<a class="btn" href="${esc(q.link)}">${q.kind === 'posicao' ? 'Abrir a posição' : 'Ver na partida'}</a>
      <button type="button" class="btn btn-primary" data-rq="next">${rq.idx + 1 < rq.list.length ? 'Próxima' : 'Ver resultado'}</button>`;
    $('[data-rq="next"]').focus();
    // Tabuleiro: o melhor lance em verde (e o seu em vermelho, se errou)
    const bestArrow = { from: q.best.slice(0, 2), to: q.best.slice(2, 4), color: 'g' };
    if (right) { st.badge = { sq: (info.user || q.best).slice(2, 4), cls: res === 'alt' ? 'good' : 'best' }; draw(); }
    else {
      setTimeout(() => {
        if (token !== rq.token) return;
        st.fen = q.fen; st.last = null; st.badge = null;
        st.marks = { squares: [], arrows: info.user ? [{ from: info.user.slice(0, 2), to: info.user.slice(2, 4), color: 'r' }, bestArrow] : [bestArrow] };
        draw();
      }, info.user ? 650 : 0);
    }
  };
  const answer = async uci => {
    if (rq.phase !== 'ask') return;
    rq.phase = 'checking';
    const mv = new Chess(q.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    const after = new Chess(q.fen);
    after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    st.fen = after.fen(); st.last = { from: mv.from, to: mv.to }; st.marks = { squares: [], arrows: [] };
    draw();
    Sfx.play(after.in_checkmate() ? 'mate' : after.in_check() ? 'check' : mv.flags.includes('k') || mv.flags.includes('q') ? 'castle' : mv.captured ? 'capture' : 'move');
    $('#rq-actions').innerHTML = '<p class="small muted">Conferindo…</p>';
    try {
      await rqPrep(q);
      if (token !== rq.token) return;
      if (rqSame(uci, q.best)) return finish('right', { user: uci });
      if (after.in_checkmate()) return finish('alt', { user: uci, userSan: mv.san }); // mate também é resposta certa
      const evA = await rqEval(st.fen, RQ_CHECK_DEPTH);
      if (token !== rq.token) return;
      const c = classifyMove(q.ev, evA, q.color, uci);
      finish(c.loss < RQ_ALT_LOSS ? 'alt' : 'wrong', { user: uci, userSan: mv.san, loss: c.loss });
    } catch (err) {
      if (token !== rq.token) return;
      // Sem motor: só o lance do Stockfish vale
      if (q.best) finish(rqSame(uci, q.best) ? 'right' : 'wrong', { user: uci, userSan: mv.san });
      else { rq.phase = 'ask'; st.fen = q.fen; st.last = null; draw(); toast('Não foi possível conferir o lance agora'); }
    }
  };

  /* ---- Botões ---- */
  $('.rq-play .panel').addEventListener('click', async e => {
    const x = e.target.closest('[data-rq]');
    if (!x) return;
    const act = x.dataset.rq;
    if (act === 'hint' && rq.phase === 'ask' && !st.hint) {
      await rqPrep(q).catch(() => null);
      if (!q.best || token !== rq.token) return;
      st.hint = true;
      const from = q.best.slice(0, 2), p = chess.get(from);
      st.marks = { squares: [{ sq: from, color: 'g' }], arrows: [] };
      draw();
      x.disabled = true;
      x.innerHTML = `${icon('bulb')} Mexa ${RQ_PIECE[p.type]} (vale ${RQ_HINT_POINTS})`;
      Sfx.play('tap');
    } else if (act === 'skip' && rq.phase === 'ask') {
      rq.phase = 'checking';
      try { await rqPrep(q); } catch (err) { rq.phase = 'ask'; return; }
      if (token === rq.token) finish('skip', {});
    } else if (act === 'next' && rq.phase === 'answered') {
      rq.idx++;
      if (rq.idx >= rq.list.length) { rq.phase = 'done'; rqSaveRound(b); rqDone($('#app'), b); Sfx.play('end'); }
      else rqPlay($('#app'), b);
    }
  });
}

/* ---------- Resultado ---------- */
function rqSaveRound(b) {
  const all = rqData(), d = all[b.id] || {};
  const right = rq.results.filter(r => r && r.res !== 'wrong' && r.res !== 'skip').length;
  const miss = new Set(d.miss || []);
  rq.list.forEach((q, i) => { const r = rq.results[i]; if (!r) return; if (r.res === 'wrong' || r.res === 'skip') miss.add(q.id); else miss.delete(q.id); });
  rq.record = rq.score > (d.best || 0);
  all[b.id] = { best: Math.max(d.best || 0, rq.score), plays: (d.plays || 0) + 1, last: { score: rq.score, right, total: rq.list.length, at: Date.now() }, miss: [...miss].slice(-200) };
  store.set(RQ_STORE, all);
}
function rqDone(app, b) {
  document.body.classList.remove('game-page');
  const total = rq.list.length, right = rq.results.filter(r => r && r.res !== 'wrong' && r.res !== 'skip').length;
  const wrongs = rq.list.filter((q, i) => rq.results[i] && (rq.results[i].res === 'wrong' || rq.results[i].res === 'skip'));
  const pct = total ? Math.round(right / total * 100) : 0;
  const msg = pct === 100 ? 'Rodada perfeita!' : pct >= 70 ? 'Muito bem!' : pct >= 40 ? 'Bom treino.' : 'Esses lances merecem uma segunda olhada.';
  app.className = 'app';
  app.innerHTML = `${rqBack(b)}
    <section class="rq-done card">
      <span class="rq-kicker">${icon('target')} Revisão do livro · ${esc(bookTitle(b))}</span>
      <h1>${msg}</h1>
      <div class="rq-ring" style="--p:${pct}"><b>${right}<small>/${total}</small></b><span>certas</span></div>
      <div class="rq-facts">
        <div><b>${rq.score}</b><span>pontos${rq.record ? ' · <em class="rq-rec">novo recorde</em>' : ''}</span></div>
        <div><b>${rq.bestStreak}</b><span>maior sequência</span></div>
        <div><b>${(rqData()[b.id] || {}).best || rq.score}</b><span>recorde (pts)</span></div>
      </div>
      <ol class="rq-list">${rq.list.map((q, i) => {
        const r = rq.results[i] || { res: 'skip' }, ok = r.res !== 'wrong' && r.res !== 'skip';
        const what = q.kind === 'posicao' ? `Posição · ${esc(q.title)}` : `${q.kind === 'punir' ? 'Punir o erro' : 'Melhor lance'} · ${esc(q.label)} · ${esc(q.game)}`;
        return `<li class="${ok ? 'ok' : 'no'}">
          <span class="rq-li-ic">${icon(ok ? 'check' : 'close')}</span>
          <div class="rq-li-main"><b>${what}</b><span>Melhor lance: ${esc(q.best ? rqSan(q.fen, q.best) : '—')}${r.res === 'alt' ? ' · você achou outro tão bom' : r.res === 'hint' ? ' · com dica' : ''}</span></div>
          <a class="btn btn-sm" href="${esc(q.link)}">${q.kind === 'posicao' ? 'Abrir' : 'Ver na partida'}</a>
        </li>`;
      }).join('')}</ol>
      <div class="row">
        ${wrongs.length ? `<button type="button" class="btn btn-primary" data-rq="again-miss">Refazer as ${wrongs.length} que errei</button>` : ''}
        <button type="button" class="btn${wrongs.length ? '' : ' btn-primary'}" data-rq="again">Nova rodada</button>
        <a class="btn" href="#/partidas/${esc(b.id)}">Voltar ao livro</a>
      </div>
    </section>`;
  $('.rq-done').addEventListener('click', e => {
    const x = e.target.closest('[data-rq]');
    if (!x) return;
    if (x.dataset.rq === 'again-miss') rqStart(b, null, wrongs);
    else { rq.phase = 'intro'; rqIntro($('#app'), b); }
  });
}
