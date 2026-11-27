/* =========================================================
   Busca de partidas no Lichess e no Chess.com (APIs públicas, sem login).
   Cada site vira uma "fonte" com o mesmo formato:
     createSource(site, user, speed) -> { next(): Promise<game[]>, done }
   e cada partida volta normalizada:
     { url, pgn, me:'w'|'b', result:'win'|'loss'|'draw', opp:{name, rating},
       mine:{name, rating}, speed, clock, date (ms), opening, moves }
   ========================================================= */

const ONLINE_PAGE = 20; // partidas por página

/* Ritmos do filtro. lichess = perfType da API; chesscom = time_class. */
const SPEEDS = [
  ['all', 'Todas'],
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rápida'],
  ['classical', 'Clássica'],
];
const LICHESS_PERF = {
  all: 'ultraBullet,bullet,blitz,rapid,classical,correspondence', // sem variantes (960, etc.)
  bullet: 'ultraBullet,bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical,correspondence',
};
const CHESSCOM_CLASS = { bullet: ['bullet'], blitz: ['blitz'], rapid: ['rapid'], classical: ['daily'] };
const SPEED_LABEL = {
  ultraBullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rápida',
  classical: 'Clássica', correspondence: 'Por correspondência', daily: 'Diária',
};

/* Erro com mensagem pronta para mostrar */
class OnlineError extends Error {}

const fmtTimeControl = (base, inc) => {
  const b = base < 60 ? `${base}s` : String(Math.round((base / 60) * 10) / 10).replace('.', ',');
  return `${b}+${inc}`;
};
/* Chave de uma partida a partir do link, para comparar o mesmo jogo escrito de jeitos diferentes
   (lichess.org/abcd1234, lichess.org/game/abcd1234, chess.com/game/live/123…) */
const normUrl = u => {
  const s = String(u || '').trim();
  const li = s.match(/lichess\.org\/(?:embed\/)?(?:game\/)?(?:export\/)?([a-zA-Z0-9]{8})/);
  if (li) return 'lichess:' + li[1].toLowerCase();
  const cc = s.match(/chess\.com\/(?:game\/)?(live|daily)\/(?:game\/)?(\d+)/i);
  if (cc) return 'chesscom:' + cc[2];
  return s.replace(/\/+$/, '').toLowerCase();
};

/* Links de partidas já salvas (ou já coladas), para marcar "Já analisada" / "Na lista" */
function pgnLinks(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/\[(?:Site|Link) "([^"]+)"\]/g)) out.add(normUrl(m[1]));
  return out;
}

async function getJSON(url, notFound, headers) {
  let res;
  try { res = await fetch(url, headers ? { headers } : undefined); } catch (e) { throw new OnlineError('Sem conexão com o site. Confira a internet e tente de novo.'); }
  if (res.status === 404) throw new OnlineError(notFound);
  if (res.status === 429) throw new OnlineError('O site pediu uma pausa (muitas buscas seguidas). Espere um minuto e tente de novo.');
  if (!res.ok) throw new OnlineError(`O site respondeu com erro (${res.status}). Tente de novo daqui a pouco.`);
  return res;
}

/* ---------- Lichess ----------
   /api/games/user em NDJSON (uma partida por linha), do mais novo para o mais velho.
   A próxima página usa until = data da última partida - 1. */
function lichessSource(user, speed) {
  const src = { done: false, until: null };
  const lower = user.toLowerCase();
  const name = p => (p.user ? p.user.name : p.aiLevel ? `Stockfish nível ${p.aiLevel}` : 'Anônimo');
  src.next = async () => {
    const q = new URLSearchParams({
      max: ONLINE_PAGE, pgnInJson: 'true', opening: 'true', clocks: 'true', evals: 'false', perfType: LICHESS_PERF[speed] || LICHESS_PERF.all,
    });
    if (src.until) q.set('until', src.until);
    const res = await getJSON(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, `Não existe usuário “${user}” no Lichess.`, { Accept: 'application/x-ndjson' });
    const lines = (await res.text()).split('\n').filter(l => l.trim());
    const raw = lines.map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
    if (raw.length < ONLINE_PAGE) src.done = true;
    if (raw.length) src.until = raw[raw.length - 1].createdAt - 1;
    return raw
      .filter(g => g.pgn && g.variant === 'standard' && !['aborted', 'noStart', 'created', 'started'].includes(g.status))
      .map(g => {
        const W = g.players.white, B = g.players.black;
        const me = W.user && W.user.name.toLowerCase() === lower ? 'w' : 'b';
        const mine = me === 'w' ? W : B, opp = me === 'w' ? B : W;
        const plies = g.moves ? g.moves.split(' ').length : 0;
        return {
          url: `https://lichess.org/${g.id}`, pgn: g.pgn.trim(), me,
          result: !g.winner ? 'draw' : (g.winner === 'white') === (me === 'w') ? 'win' : 'loss',
          mine: { name: name(mine), rating: mine.rating }, opp: { name: name(opp), rating: opp.rating },
          speed: SPEED_LABEL[g.speed] || g.speed,
          clock: g.clock ? fmtTimeControl(g.clock.initial, g.clock.increment) : g.daysPerTurn ? `${g.daysPerTurn} dia${g.daysPerTurn > 1 ? 's' : ''}/lance` : '',
          date: g.lastMoveAt || g.createdAt, opening: g.opening ? g.opening.name : '', moves: Math.ceil(plies / 2),
        };
      });
  };
  return src;
}

/* ---------- Chess.com ----------
   A API pública é organizada por mês: /games/archives lista os meses e cada mês traz as partidas.
   Lemos do mês mais novo para o mais velho, guardando onde parou (mês + posição). */
const CHESSCOM_DRAW = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
function chesscomSource(user, speed) {
  const lower = user.toLowerCase();
  const src = { done: false, months: null, mi: 0, buf: [] };
  const classes = CHESSCOM_CLASS[speed];
  const opening = pgn => {
    const m = pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/);
    if (!m) return '';
    // "Italian-Game-Giuoco-Pianissimo-4.d3" / "...-with-7-f3...b5" -> só o nome, sem os lances
    return decodeURIComponent(m[1]).replace(/(?:\.\.\.|-(?:with-)?\d).*$/, '').replace(/-/g, ' ');
  };
  // número do último lance, lendo só o texto dos lances (os cabeçalhos têm datas como 2026.11.25)
  const moves = pgn => { let n = 0; for (const m of pgn.replace(/^\[.*$/gm, '').matchAll(/(\d+)\.(?!\.)/g)) n = Math.max(n, +m[1]); return n; };
  const norm = g => {
    const me = g.white.username.toLowerCase() === lower ? 'w' : 'b';
    const mine = me === 'w' ? g.white : g.black, opp = me === 'w' ? g.black : g.white;
    const tc = String(g.time_control || '');
    const clock = tc.includes('/') ? `${Math.round(+tc.split('/')[1] / 86400)} dia(s)/lance` : tc ? fmtTimeControl(+tc.split('+')[0], +(tc.split('+')[1] || 0)) : '';
    return {
      url: g.url, pgn: g.pgn.trim(), me,
      result: mine.result === 'win' ? 'win' : CHESSCOM_DRAW.has(mine.result) ? 'draw' : 'loss',
      mine: { name: mine.username, rating: mine.rating }, opp: { name: opp.username, rating: opp.rating },
      speed: SPEED_LABEL[g.time_class] || g.time_class, clock, date: (g.end_time || 0) * 1000,
      opening: opening(g.pgn), moves: moves(g.pgn),
    };
  };
  src.next = async () => {
    if (!src.months) {
      const res = await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/games/archives`, `Não existe usuário “${user}” no Chess.com.`);
      src.months = ((await res.json()).archives || []).slice().reverse();
    }
    // Junta meses até completar uma página (no máximo 6 meses por vez, para não demorar)
    let read = 0;
    while (src.buf.length < ONLINE_PAGE && src.mi < src.months.length && read < 6) {
      const res = await getJSON(src.months[src.mi++], 'Mês de partidas não encontrado no Chess.com.');
      read++;
      const games = ((await res.json()).games || [])
        .filter(g => g.pgn && g.rules === 'chess' && (!classes || classes.includes(g.time_class)))
        .sort((a, b) => b.end_time - a.end_time);
      src.buf.push(...games.map(norm));
    }
    const page = src.buf.splice(0, ONLINE_PAGE);
    src.done = !src.buf.length && src.mi >= src.months.length;
    return page;
  };
  return src;
}

function createSource(site, user, speed) {
  return site === 'chesscom' ? chesscomSource(user, speed) : lichessSource(user, speed);
}

/* Link de uma partida do Lichess -> id (8 caracteres) */
const lichessGameId = text => {
  const m = String(text || '').match(/lichess\.org\/(?:embed\/)?(?:game\/)?(?:export\/)?([a-zA-Z0-9]{8})/);
  return m ? m[1] : null;
};
