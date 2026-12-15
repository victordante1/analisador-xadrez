/* =========================================================
   Leitura de PGN e cálculo dos indicadores de cada partida.
   Depende de chess.js (global Chess) e de data.js (BOOK).
   ========================================================= */
'use strict';

const CLS_LABEL = {
  book: 'Lance teórico',
  best: 'Melhor lance',
  good: 'Bom lance',
  inacc: 'Imprecisão',
  mistake: 'Erro',
  blunder: 'Erro grave',
};
const CLS_SYM = { inacc: '?!', mistake: '?', blunder: '??' };
const KEY_CLASSES = ['inacc', 'mistake', 'blunder'];
const PHASE_LABEL = { open: 'Abertura', mid: 'Meio-jogo', end: 'Final' };

/* Chance de vitória (0–100) a partir da avaliação em centipeões, fórmula do Lichess. */
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
/* Avaliação [cp, mate, melhorLance] → centipeões limitados. */
const cpOf = e => (e[1] != null ? (e[1] > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, e[0])));
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const fmt1 = v => (v == null ? '—' : v.toFixed(1));
const fmt0 = v => (v == null ? '—' : String(Math.round(v)));

function fmtEval(e) {
  if (!e) return '';
  if (e[1] != null) return (e[1] > 0 ? 'M' : '-M') + Math.abs(e[1]);
  if (Math.abs(e[0]) >= 10000) return '#';
  const v = e[0] / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
function fmtClock(s) {
  if (s == null) return '';
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function fmtDate(d) {
  if (!d || /\?/.test(d)) return '—';
  return d.replace(/\./g, '/');
}
function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/* ---------- PGN ---------- */
function splitPgns(text) {
  text = String(text || '').replace(/\r/g, '').trim();
  if (!text) return [];
  const parts = text.split(/\n\s*(?=\[Event\s)/).map(s => s.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}

/* Relógios no formato [%clk 0:02:49] dentro dos comentários, na ordem dos lances. */
function parseClocks(pgn) {
  const body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, '');
  const out = [];
  for (const m of body.matchAll(/\{([^}]*)\}/g)) {
    const k = m[1].match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
    if (k) out.push(+k[1] * 3600 + +k[2] * 60 + +k[3]);
  }
  return out;
}

function parseGame(pgn) {
  const c = new Chess();
  if (!c.load_pgn(pgn.trim(), { sloppy: true })) throw new Error('PGN inválido');
  const headers = c.header();
  const hist = c.history({ verbose: true });
  const board = headers.FEN ? new Chess(headers.FEN) : new Chess();
  const fens = [board.fen()];
  const clocks = parseClocks(pgn);
  const useClk = hist.length > 0 && clocks.length >= hist.length;
  const tc = (headers.TimeControl || '').match(/^(\d+)(?:\+(\d+))?/);
  const base = tc ? +tc[1] : null, inc = tc && tc[2] ? +tc[2] : 0;
  const last = { w: base, b: base };
  const moves = hist.map((m, i) => {
    const before = board.fen();
    board.move({ from: m.from, to: m.to, promotion: m.promotion });
    const after = board.fen();
    fens.push(after);
    let clk = null, spent = null;
    if (useClk) {
      clk = clocks[i];
      if (last[m.color] != null) spent = Math.max(0, last[m.color] - clk + inc);
      last[m.color] = clk;
    }
    return { san: m.san, lan: m.from + m.to + (m.promotion || ''), color: m.color, from: m.from, to: m.to, before, after, clk, spent };
  });
  const sans = moves.map(m => m.san);
  return { headers, moves, fens, opening: openingOf(headers, sans), bookLen: bookLength(sans) };
}

/* Nome da abertura: cabeçalho do PGN, link do Chess.com ou a tabela BOOK. */
function openingOf(h, sans) {
  if (h.Opening && h.Opening !== '?') return h.Opening;
  if (h.ECOUrl) {
    const seg = decodeURIComponent(h.ECOUrl.split('/').pop() || '').split('-');
    const words = [];
    for (const s of seg) { if (/^\d/.test(s)) break; words.push(s); }
    if (words.length) return words.join(' ');
  }
  const best = longestBook(sans);
  return best ? best[1] : h.ECO || 'Outra abertura';
}
function longestBook(sans) {
  const line = sans.join(' ');
  let best = null;
  for (const [k, v] of BOOK) {
    if ((line === k || line.startsWith(k + ' ')) && (!best || k.length > best[0].length)) best = [k, v];
  }
  return best;
}
function bookLength(sans) {
  const b = longestBook(sans);
  return b ? b[0].split(' ').length : 0;
}

/* ---------- Indicadores ---------- */
function pieceCount(fen) {
  let n = 0;
  for (const ch of fen.split(' ')[0]) if ('qrbnQRBN'.includes(ch)) n++;
  return n;
}

/* Classifica um lance a partir das avaliações antes e depois (formato [cp|null, mate|null, melhorUci],
   do ponto de vista das brancas). Usado na análise da partida e nos lances testados na revisão. */
function classifyMove(evBefore, evAfter, color, lan) {
  const before = cpOf(evBefore), after = cpOf(evAfter);
  const wb = color === 'w' ? winPct(before) : 100 - winPct(before);
  const wa = color === 'w' ? winPct(after) : 100 - winPct(after);
  const loss = Math.max(0, wb - wa);
  const cpl = Math.max(0, color === 'w' ? before - after : after - before);
  const best = evBefore[2];
  // O lance indicado pelo motor nunca é marcado como erro (diferenças são ruído de profundidade).
  const cls = best && best === lan ? 'best' : loss >= 15 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inacc' : 'good';
  const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  return { cls, acc, loss, cpl, best, wb, wa };
}

/* rec = { pgn, evals:[[cp|null, mate|null, bestUci], ...], depth } */
function analyzeRecord(rec) {
  const g = parseGame(rec.pgn);
  const ev = rec.evals || [];
  const cps = ev.map(cpOf);
  const side = () => ({ acc: [], cpl: [], cnt: { book: 0, best: 0, good: 0, inacc: 0, mistake: 0, blunder: 0 }, ph: { open: [], mid: [], end: [] }, spent: [] });
  const S = { w: side(), b: side() };
  const rows = [];
  g.moves.forEach((m, i) => {
    if (i + 1 >= ev.length) return;
    const s = m.color;
    const c = classifyMove(ev[i], ev[i + 1], s, m.lan);
    const { acc, loss, cpl, best } = c;
    // Lances da teoria de aberturas contam como "teóricos".
    const cls = i < g.bookLen ? 'book' : c.cls;
    const pc = pieceCount(m.before);
    const ph = pc <= 6 ? 'end' : i < 20 && pc > 10 ? 'open' : 'mid';
    const T = S[s];
    T.acc.push(acc); T.cpl.push(cpl); T.cnt[cls]++; T.ph[ph].push(acc);
    if (m.spent != null) T.spent.push(m.spent);
    rows.push({ cls, acc, loss, cpl, ph, best });
  });
  const sum = k => ({
    acc: mean(S[k].acc), acpl: mean(S[k].cpl), moves: S[k].acc.length,
    ...S[k].cnt,
    ph: { open: mean(S[k].ph.open), mid: mean(S[k].ph.mid), end: mean(S[k].ph.end) },
    time: mean(S[k].spent),
  });
  return { g, ev, cps, rows, S: { w: sum('w'), b: sum('b') }, complete: ev.length === g.fens.length };
}

/* Resumo leve guardado junto da partida (usado no livro e nas estatísticas). */
function summaryOf(a) {
  const s = a.S;
  return {
    moves: a.g.moves.length,
    w: { acc: s.w.acc, acpl: s.w.acpl, inacc: s.w.inacc, mistake: s.w.mistake, blunder: s.w.blunder, ph: s.w.ph, n: s.w.moves },
    b: { acc: s.b.acc, acpl: s.b.acpl, inacc: s.b.inacc, mistake: s.b.mistake, blunder: s.b.blunder, ph: s.b.ph, n: s.b.moves },
  };
}

function uciToSan(fen, uci) {
  if (!uci) return null;
  try {
    const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    return m ? m.san : null;
  } catch (e) {
    return null;
  }
}

/* ---------- Lances impulsivos ----------
   Nas partidas rápidas com relógio, um lance jogado em menos de IMPULSE_SEC segundos é "impulsivo".
   Ficam de fora os lances da abertura (a mesma fase "Abertura" da precisão por fase, em que jogar
   rápido é normal) e os lances forçados (só havia um lance legal). */
const IMPULSE_SEC = 10;
/* Ritmo pela cadência (TimeControl "600+5"): tempo estimado = base + 40 × incremento.
   Chess.com: rápida a partir de 10 min; Lichess e o resto: de 8 a 25 min (mesma regra do Lichess). */
function gameSpeed(headers) {
  const tc = String(headers.TimeControl || '').match(/^(\d+)(?:\+(\d+))?$/);
  if (!tc) return null;
  const est = +tc[1] + 40 * (+tc[2] || 0);
  if (/chess\.com/i.test(headers.Site || '') || /chess\.com/i.test(headers.Link || '')) {
    return est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid';
  }
  return est < 180 ? 'bullet' : est < 480 ? 'blitz' : est < 1500 ? 'rapid' : 'classical';
}
const SPEED_NAME = { bullet: 'bullet', blitz: 'blitz', rapid: 'rápida', classical: 'clássica' };
/* Devolve { ok, reason, moves: [{ ply, color, spent, opening, forced, impulsive, err, cls }], S: { w, b } } */
function impulseOf(a) {
  const { g, rows } = a;
  const speed = gameSpeed(g.headers);
  const hasClock = g.moves.some(m => m.spent != null);
  if (!hasClock) return { ok: false, reason: 'Esta partida não tem o tempo de cada lance (o PGN veio sem os relógios).' };
  if (speed !== 'rapid') return { ok: false, reason: speed ? `Só conta em partidas rápidas; esta é ${SPEED_NAME[speed]}.` : 'Só conta em partidas rápidas; esta partida não informa a cadência.' };
  const side = () => ({ n: 0, imp: 0, err: 0 });
  const S = { w: side(), b: side() };
  const moves = g.moves.map((m, i) => {
    const r = rows[i];
    const opening = r ? r.ph === 'open' : i < 20;
    let forced = false;
    try { forced = new Chess(m.before).moves().length === 1; } catch (e) { /* posição inválida: conta normal */ }
    const counted = m.spent != null && !opening && !forced;
    const impulsive = counted && m.spent < IMPULSE_SEC;
    const err = impulsive && !!r && KEY_CLASSES.includes(r.cls);
    if (counted) { S[m.color].n++; if (impulsive) S[m.color].imp++; if (err) S[m.color].err++; }
    return { ply: i + 1, color: m.color, spent: m.spent, opening, forced, counted, impulsive, err, cls: r ? r.cls : null };
  });
  return { ok: true, moves, S };
}
