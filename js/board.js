/* =========================================================
   Desenho do tabuleiro (SVG) e do gráfico de avaliação.
   Depende de data.js (PIECES) e analysis.js (winPct, cpOf).
   ========================================================= */
'use strict';

const FILES = 'abcdefgh';
const sqXY = s => ({ f: s.charCodeAt(0) - 97, r: 8 - +s[1] });

/* opts: { flip, last:{from,to}, best:'e2e4', coords:true, badge:{sq:'e4', cls:'best'},
           playable, sel:'e2', targets:[{sq:'e4', capture:false}], held:'e2', hover:'e4',
           marks:{ squares:[{sq, color}], arrows:[{from, to, color}] } }
   playable/sel/targets/held/hover servem para jogar lances no tabuleiro da revisão;
   marks são as casas e setas desenhadas com o botão direito (cores: o, g, r, b). */
function boardSVG(fen, opts = {}) {
  const flip = !!opts.flip;
  const X = f => (flip ? 7 - f : f), Y = r => (flip ? 7 - r : r);
  const marks = opts.marks || {};
  let h = `<svg class="board${opts.playable ? ' playable' : ''}" viewBox="0 0 8 8" role="img" aria-label="Tabuleiro">`;
  h += '<defs><marker id="arrowhead" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="2.4" markerHeight="2.4" orient="auto"><path d="M0 0L4 2L0 4z" fill="var(--board-arrow)"/></marker></defs>';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    h += `<rect x="${X(f)}" y="${Y(r)}" width="1" height="1" fill="${(r + f) % 2 ? 'var(--sq-dark)' : 'var(--sq-light)'}"/>`;
  }
  if (opts.last) for (const s of [opts.last.from, opts.last.to]) {
    const p = sqXY(s);
    h += `<rect x="${X(p.f)}" y="${Y(p.r)}" width="1" height="1" fill="var(--board-last)"/>`;
  }
  if (opts.sel) {
    const p = sqXY(opts.sel);
    h += `<rect class="sel-rect" x="${X(p.f)}" y="${Y(p.r)}" width="1" height="1" fill="var(--board-sel)"/>`;
  }
  // Casas marcadas com o botão direito
  for (const m of marks.squares || []) {
    const p = sqXY(m.sq);
    h += `<rect class="am-sq am-${m.color}" x="${X(p.f)}" y="${Y(p.r)}" width="1" height="1"/>`;
  }
  if (opts.coords !== false) {
    for (let v = 0; v < 8; v++) {
      const f = flip ? 7 - v : v, rr = flip ? 0 : 7;
      const r2 = flip ? 7 - v : v, f2 = flip ? 7 : 0;
      h += `<text x="${v + 0.95}" y="7.95" font-size=".24" text-anchor="end" font-family="Inter, sans-serif" font-weight="700" letter-spacing="0" fill="${(rr + f) % 2 ? 'var(--coord-on-dark)' : 'var(--coord-on-light)'}">${FILES[f]}</text>`;
      h += `<text x=".05" y="${v + 0.22}" font-size=".24" font-family="Inter, sans-serif" font-weight="700" letter-spacing="0" fill="${(r2 + f2) % 2 ? 'var(--coord-on-dark)' : 'var(--coord-on-light)'}">${8 - r2}</text>`;
    }
  }
  // Casa embaixo da peça arrastada
  if (opts.hover) {
    const p = sqXY(opts.hover);
    h += `<rect class="drag-hover" x="${X(p.f) + 0.04}" y="${Y(p.r) + 0.04}" width=".92" height=".92"/>`;
  }
  // Peças num grupo próprio; cada uma sabe a sua casa (data-sq) para ser animada
  h += '<g class="pcs">';
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const k = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase(), sq = FILES[f] + (8 - r);
      h += `<image class="pc${opts.held === sq ? ' held' : ''}" data-sq="${sq}" href="${PIECES[k]}" x="${X(f)}" y="${Y(r)}" width="1" height="1"/>`;
      f++;
    }
  });
  h += '</g>';
  // Lances possíveis da peça selecionada: ponto nas casas vazias, anel nas capturas
  for (const t of opts.targets || []) h += targetSVG(t, X, Y);
  if (opts.best && opts.best.length >= 4) {
    const a = sqXY(opts.best.slice(0, 2)), b = sqXY(opts.best.slice(2, 4));
    const x1 = X(a.f) + 0.5, y1 = Y(a.r) + 0.5, x2 = X(b.f) + 0.5, y2 = Y(b.r) + 0.5;
    const d = Math.hypot(x2 - x1, y2 - y1), k = (d - 0.35) / d;
    h += `<line class="best-arrow" x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * k}" y2="${y1 + (y2 - y1) * k}" stroke="var(--board-arrow)" stroke-opacity=".8" stroke-width=".16" stroke-linecap="round" marker-end="url(#arrowhead)"/>`;
  }
  // Setas desenhadas com o botão direito
  for (const m of marks.arrows || []) h += markArrow(m, X, Y);
  // Selo com a cor da classificação, no canto da casa de destino (cores em css: .bd-*)
  if (opts.badge) {
    const p = sqXY(opts.badge.sq), cls = opts.badge.cls;
    const sym = { book: 'T', best: '★', good: '✓', inacc: '?!', mistake: '?', blunder: '??' }[cls] || '';
    const cx = X(p.f) + 0.78, cy = Y(p.r) + 0.22;
    h += `<g class="bd bd-${cls}${opts.popBadge === false ? '' : ' pop'}"><title>${CLS_LABEL[cls] || ''}</title>` +
      `<circle class="bd-shadow" cx="${cx}" cy="${cy + 0.015}" r=".215"/><circle class="bd-dot" cx="${cx}" cy="${cy}" r=".19"/>` +
      `<text x="${cx}" y="${cy}" font-size="${sym.length > 1 ? 0.17 : 0.22}" text-anchor="middle" dominant-baseline="central">${sym}</text></g>`;
  }
  return h + '</svg>';
}

/* Destino possível da peça selecionada: ponto na casa vazia, anel na captura. */
function targetSVG(t, X, Y) {
  const p = sqXY(t.sq), cx = X(p.f) + 0.5, cy = Y(p.r) + 0.5;
  return t.capture
    ? `<circle class="tgt" cx="${cx}" cy="${cy}" r=".44" fill="none" stroke="var(--board-target)" stroke-width=".09"/>`
    : `<circle class="tgt" cx="${cx}" cy="${cy}" r=".16" fill="var(--board-target)"/>`;
}

/* Atualiza só a seleção (casa, destinos e peça segurada) no tabuleiro já desenhado.
   Usado durante o arraste para não redesenhar as peças, o que causava engasgos. */
function paintSelection(svg, { flip, sel, targets = [], held }) {
  if (!svg) return;
  const X = f => (flip ? 7 - f : f), Y = r => (flip ? 7 - r : r);
  for (const n of svg.querySelectorAll(".sel-rect, .tgt")) n.remove();
  const pcs = svg.querySelector(".pcs");
  if (sel) { const p = sqXY(sel); pcs.insertAdjacentHTML("beforebegin", `<rect class="sel-rect" x="${X(p.f)}" y="${Y(p.r)}" width="1" height="1" fill="var(--board-sel)"/>`); }
  pcs.insertAdjacentHTML("afterend", targets.map(t => targetSVG(t, X, Y)).join(""));
  for (const i of svg.querySelectorAll("image.pc.held")) i.classList.remove("held");
  if (held) { const i = svg.querySelector(`image.pc[data-sq="${held}"]`); if (i) i.classList.add("held"); }
}
/* Contorno da casa embaixo da peça arrastada (null tira). */
function setHoverSquare(svg, sq, flip) {
  if (!svg) return;
  let r = svg.querySelector(".drag-hover");
  if (!sq) { if (r) r.remove(); return; }
  if (!r) {
    svg.querySelector(".pcs").insertAdjacentHTML("beforebegin", `<rect class="drag-hover" width=".92" height=".92"/>`);
    r = svg.querySelector(".drag-hover");
  }
  const p = sqXY(sq);
  r.setAttribute("x", (flip ? 7 - p.f : p.f) + 0.04);
  r.setAttribute("y", (flip ? 7 - p.r : p.r) + 0.04);
}

/* Seta do botão direito, como no chess.com: reta, ou em "L" no salto do cavalo.
   Haste e ponta ficam num grupo com opacidade única, então a sobreposição não escurece. */
function markArrow({ from, to, color, preview }, X, Y) {
  const a = sqXY(from), b = sqXY(to);
  const x1 = X(a.f) + 0.5, y1 = Y(a.r) + 0.5, x2 = X(b.f) + 0.5, y2 = Y(b.r) + 0.5;
  const dx = x2 - x1, dy = y2 - y1;
  const knight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
  const HEAD = 0.42, HALF = 0.26, W = 0.2, START = 0.2;
  // Último trecho (onde fica a ponta): do canto do "L" ou do início até o alvo
  const pts = [[x1, y1]];
  if (knight) pts.push(Math.abs(dx) === 2 ? [x2, y1] : [x1, y2]);
  pts.push([x2, y2]);
  const [px, py] = pts[pts.length - 2];
  const len = Math.hypot(x2 - px, y2 - py), ux = (x2 - px) / len, uy = (y2 - py) / len;
  // A haste começa um pouco fora do centro da casa de origem e termina na base da ponta
  const [sx, sy] = pts[1];
  const l0 = Math.hypot(sx - x1, sy - y1);
  pts[0] = [x1 + ((sx - x1) / l0) * START, y1 + ((sy - y1) / l0) * START];
  const tipX = x2 + ux * 0.05, tipY = y2 + uy * 0.05;
  const baseX = tipX - ux * HEAD, baseY = tipY - uy * HEAD;
  pts[pts.length - 1] = [baseX, baseY];
  const d = 'M' + pts.map(p => p.map(v => +v.toFixed(3)).join(' ')).join(' L');
  const head = [[tipX, tipY], [baseX - uy * HALF, baseY + ux * HALF], [baseX + uy * HALF, baseY - ux * HALF]].map(p => p.map(v => +v.toFixed(3)).join(',')).join(' ');
  return `<g class="am-arrow am-${color}${preview ? ' preview' : ''}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="${W}" stroke-linejoin="miter"/><polygon points="${head}" fill="currentColor"/></g>`;
}

/* Anima a troca de posição no tabuleiro já desenhado (svg).
   anim: { from, to, reverse, captured:{ sq, piece }, rook:{ from, to }, settle }
   - à frente: a peça desliza de `from` para `to`; a capturada encolhe e some por baixo.
   - reverse (voltando um lance): a peça volta de `to` para `from`; a capturada reaparece.
   - settle (soltou a peça arrastando): só um leve "assentar" no destino. */
function animateBoard(svg, anim, flip) {
  if (!svg || !anim || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pos = sq => { const p = sqXY(sq); return { x: flip ? 7 - p.f : p.f, y: flip ? 7 - p.r : p.r }; };
  const piece = sq => svg.querySelector(`image.pc[data-sq="${sq}"]`);
  const group = svg.querySelector('.pcs');
  const DUR = 200, EASE = 'cubic-bezier(.2, .8, .25, 1)';
  const slide = (el, fromSq, toSq) => {
    if (!el) return;
    const a = pos(fromSq), b = pos(toSq);
    group.appendChild(el); // por cima das outras peças enquanto se move
    el.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'translate(0, 0)' }], { duration: DUR, easing: EASE });
  };
  const ghostPiece = (sq, code) => {
    const p = pos(sq), el = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    el.setAttribute('href', PIECES[code]);
    el.setAttribute('class', 'pc');
    for (const [k, v] of Object.entries({ x: p.x, y: p.y, width: 1, height: 1 })) el.setAttribute(k, v);
    return el;
  };
  if (!anim.reverse) {
    const mover = piece(anim.to);
    if (anim.captured) {
      const cap = ghostPiece(anim.captured.sq, anim.captured.piece);
      group.insertBefore(cap, group.firstChild);
      const out = cap.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6)' }],
        { duration: DUR + 60, delay: anim.settle ? 0 : DUR * 0.45, easing: 'ease-in', fill: 'forwards' });
      out.onfinish = () => cap.remove();
    }
    if (anim.settle) {
      if (mover) mover.animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 160, easing: EASE });
    } else slide(mover, anim.from, anim.to);
    if (anim.rook) slide(piece(anim.rook.to), anim.rook.from, anim.rook.to);
  } else {
    slide(piece(anim.from), anim.to, anim.from);
    if (anim.rook) slide(piece(anim.rook.from), anim.rook.to, anim.rook.from);
    const back = anim.captured && piece(anim.captured.sq);
    if (back) {
      group.insertBefore(back, group.firstChild);
      back.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: DUR, delay: DUR * 0.35, easing: EASE, fill: 'backwards' });
    }
  }
}

/* Gráfico de avaliação: área branca = vantagem das brancas.
   cps: avaliações em cp (uma por posição); total: nº de posições da partida;
   rows: classificações por lance; ply: posição atual (linha vertical). */
function chartSVG(cps, total, rows, ply, opts = {}) {
  const W = opts.w || 560, H = opts.h || 140;
  const n = Math.max(1, total - 1);
  const x = i => (i * W) / n, y = v => H - (v / 100) * H;
  const pts = cps.map(winPct);
  let h = `<svg class="chart${opts.short ? ' short' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Gráfico de avaliação">`;
  h += `<rect width="${W}" height="${H}" fill="var(--green-100)"/>`;
  if (pts.length) {
    const done = x(pts.length - 1);
    h += `<rect width="${done}" height="${H}" fill="var(--eval-black)"/>`;
    const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' L');
    h += `<path d="M0,${H} L${line} L${done},${H}Z" fill="var(--eval-white)"/>`;
  }
  h += `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="var(--green-400)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`;
  const fill = { inacc: 'var(--c-inacc)', mistake: 'var(--c-mistake)', blunder: 'var(--c-blunder)' };
  rows.forEach((r, i) => {
    if (!KEY_CLASSES.includes(r.cls) || pts[i + 1] == null) return;
    const cy = Math.min(H - 5, Math.max(5, y(pts[i + 1])));
    h += `<ellipse cx="${x(i + 1)}" cy="${cy}" rx="4.5" ry="4.5" fill="${fill[r.cls]}" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
  });
  if (ply != null) h += `<line x1="${x(ply)}" x2="${x(ply)}" y1="0" y2="${H}" stroke="var(--primary)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  return h + '</svg>';
}

/* Tempo de cada lance: brancas para cima, pretas para baixo, em escala de raiz (lances longos não
   achatam os curtos). Laranja = impulsivo (menos de IMPULSE_SEC s); vermelho = impulsivo que virou
   imprecisão ou erro; apagado = abertura ou lance forçado (não contam). Mesmo eixo x do gráfico de
   avaliação, para dar para clicar e navegar. */
function timeChartSVG(imp, total, ply, opts = {}) {
  const W = opts.w || 560, H = opts.h || 120, mid = H / 2, room = mid - 3;
  const n = Math.max(1, total - 1);
  const x = i => (i * W) / n;
  const spents = imp.moves.map(m => m.spent).filter(v => v != null);
  const cap = Math.max(30, ...spents);
  const len = s => Math.max(1.5, Math.sqrt(Math.min(s, cap) / cap) * room);
  const bw = Math.max(1.5, Math.min(10, (W / n) * 0.62));
  let h = `<svg class="chart time-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Tempo gasto em cada lance">`;
  h += `<rect width="${W}" height="${H}" fill="var(--fill-4)"/>`;
  const t = len(IMPULSE_SEC);
  h += `<rect x="0" y="${mid - t}" width="${W}" height="${2 * t}" fill="var(--c-mistake)" opacity=".08"/>`;
  for (const y of [mid - t, mid + t]) h += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--c-mistake)" stroke-dasharray="4 4" opacity=".7" vector-effect="non-scaling-stroke"/>`;
  h += `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--separator)" vector-effect="non-scaling-stroke"/>`;
  for (const m of imp.moves) {
    if (m.spent == null) continue;
    const l = len(m.spent), cx = x(m.ply);
    const fill = !m.counted ? 'var(--fill-1)' : m.err ? 'var(--c-blunder)' : m.impulsive ? 'var(--c-mistake)' : m.color === 'w' ? 'var(--side-w)' : 'var(--side-b)';
    const y = m.color === 'w' ? mid - l : mid;
    h += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${l.toFixed(1)}" rx="${Math.min(2, bw / 2)}" fill="${fill}"><title>${m.ply}. ${fmtClock(m.spent)}</title></rect>`;
  }
  if (ply != null) h += `<line x1="${x(ply)}" x2="${x(ply)}" y1="0" y2="${H}" stroke="var(--primary)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  return h + '</svg>';
}

/* Escolha da peça na promoção: uma barra horizontal na fileira da promoção, em cima da casa onde
   o peão chega. A dama fica na própria casa e as outras peças (cavalo, torre, bispo) seguem para o
   centro do tabuleiro, então a barra nunca sai pela borda. Clique fora ou Esc cancela;
   ← → trocam a peça. Devolve 'q' | 'n' | 'r' | 'b' | null. */
const PROMO_ORDER = ['q', 'n', 'r', 'b'];
const PROMO_NAME = { q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' };
function promotionPicker(wrap, color, to, flip) {
  return new Promise(res => {
    const svg = wrap.querySelector('svg');
    const wr = wrap.getBoundingClientRect(), br = (svg || wrap).getBoundingClientRect();
    const sq = br.width / 8;
    const f = 'abcdefgh'.indexOf(to[0]), r = +to[1];
    const col = flip ? 7 - f : f, row = flip ? r - 1 : 8 - r; // linha 0 = a de cima, na tela
    const right = col < 4; // casa na metade esquerda: a barra vai para a direita; na direita, para a esquerda
    const items = right ? PROMO_ORDER : [...PROMO_ORDER].reverse();
    const el = document.createElement('div');
    el.className = 'promo';
    el.innerHTML = `<div class="promo-row${right ? '' : ' left'}" role="dialog" aria-label="Promover o peão para"
      style="left:${(br.left - wr.left + (right ? col : col - 3) * sq).toFixed(1)}px;top:${(br.top - wr.top + row * sq).toFixed(1)}px;width:${(sq * 4).toFixed(1)}px;height:${sq.toFixed(1)}px">
      ${items.map(p => `<button type="button" data-p="${p}" aria-label="${PROMO_NAME[p]}" title="${PROMO_NAME[p]}"><img src="${PIECES[color + p.toUpperCase()]}" alt=""></button>`).join('')}</div>`;
    const done = p => { el.remove(); res(p); };
    el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); done(b ? b.dataset.p : null); });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); done(null); return; }
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      const bs = [...el.querySelectorAll('[data-p]')], i = bs.indexOf(document.activeElement);
      bs[Math.min(bs.length - 1, Math.max(0, i + step))].focus(); // para na ponta da barra
    });
    wrap.appendChild(el);
    // Depois do clique ou do arraste que abriu a coluna (senão ele tira o foco da dama)
    setTimeout(() => { if (el.isConnected) el.querySelector('[data-p="q"]').focus({ preventScroll: true }); }, 0);
  });
}
