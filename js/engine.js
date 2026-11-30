/* =========================================================
   Motor Stockfish (stockfish.js, GPLv3) rodando num Web Worker.
   O worker é criado a partir de um Blob que importa o script do CDN,
   assim funciona tanto num servidor local quanto abrindo o index.html direto.
   Tenta o Stockfish 19 (WebAssembly, rede neural "lite", uma thread — não precisa
   de cabeçalhos especiais no servidor). Se falhar, cai para o Stockfish 10
   em WebAssembly e, por último, em asm.js.
   ========================================================= */
'use strict';

const SF19_BASE = 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/';
const SF_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/';
const ENGINE_LABEL = { sf19: 'Stockfish 19', wasm: 'Stockfish 10 (WebAssembly)', asm: 'Stockfish 10 (asm.js)' };

class Engine {
  constructor() {
    this.worker = null;
    this.listener = null; // recebe cada linha UCI
    this.onFail = null;
    this.kind = null; // 'sf19' | 'wasm' | 'asm'
  }

  static makeWorker(kind) {
    if (kind === 'sf19') {
      // O Stockfish 19 lê o endereço do .wasm do "#" da URL do worker.
      const src = `importScripts('${SF19_BASE}stockfish-19-lite-single.js');`;
      const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
      return new Worker(url + '#' + encodeURIComponent(SF19_BASE + 'stockfish-19-lite-single.wasm'));
    }
    // A versão WebAssembly procura "stockfish.wasm" relativo ao worker (que é um Blob),
    // então redirecionamos esse fetch para o arquivo no CDN.
    const src = kind === 'wasm'
      ? `var _f=self.fetch.bind(self);self.fetch=function(u,o){if(typeof u==='string'&&/(^|\\/)stockfish\\.wasm$/.test(u))u='${SF_BASE}stockfish.wasm';return _f(u,o)};importScripts('${SF_BASE}stockfish.wasm.js');`
      : `importScripts('${SF_BASE}stockfish.js');`;
    const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    return new Worker(url);
  }

  async boot(kind) {
    this.worker = Engine.makeWorker(kind);
    this.worker.onmessage = e => {
      for (const line of String(e.data).split('\n')) if (this.listener) this.listener(line.trim());
    };
    this.worker.onerror = ev => {
      ev.preventDefault();
      if (this.onFail) this.onFail(new Error(ev.message || 'Falha no motor'));
    };
    const uciok = this.waitFor(l => l === 'uciok', 25000);
    this.worker.postMessage('uci');
    await uciok;
    const ready = this.waitFor(l => l === 'readyok', 25000);
    this.worker.postMessage('isready');
    await ready;
    this.kind = kind;
  }

  async init() {
    if (typeof WebAssembly === 'object') {
      try { await this.boot('sf19'); return; } catch (e) { this.terminate(); }
      try { await this.boot('wasm'); return; } catch (e) { this.terminate(); }
    }
    await this.boot('asm');
  }

  waitFor(pred, ms) {
    return new Promise((resolve, reject) => {
      const timer = ms ? setTimeout(() => { this.listener = null; reject(new Error('Tempo esgotado ao carregar o motor')); }, ms) : null;
      this.onFail = err => { clearTimeout(timer); this.listener = null; reject(err); };
      this.listener = l => { if (pred(l)) { clearTimeout(timer); this.listener = null; resolve(l); } };
    });
  }

  /* Avalia uma posição. Devolve { last: ['cp'|'mate', valor do ponto de vista de quem joga], best: 'e2e4' } */
  evaluate(fen, depth) {
    let last = null, pv = null;
    const p = new Promise((resolve, reject) => {
      this.onFail = err => { this.listener = null; reject(err); };
      this.listener = l => {
        if (l.startsWith('info') && / score (cp|mate) /.test(l) && !/(lower|upper)bound/.test(l)) {
          const m = l.match(/ score (cp|mate) (-?\d+)/);
          last = [m[1], +m[2]];
          const q = l.match(/ pv (\S+)/);
          if (q) pv = q[1];
        } else if (l.startsWith('bestmove')) {
          this.listener = null;
          const bm = l.split(' ')[1];
          resolve({ last, best: bm && bm !== '(none)' ? bm : pv });
        }
      };
    });
    this.worker.postMessage('position fen ' + fen);
    this.worker.postMessage('go depth ' + depth);
    return p;
  }

  stop() { if (this.worker) this.worker.postMessage('stop'); }
  terminate() { if (this.worker) { this.worker.terminate(); this.worker = null; } this.listener = null; }
}

/* =========================================================
   Análise ao vivo: um segundo Stockfish, separado do que analisa as partidas.
   Mostra as melhores linhas (MultiPV) enquanto aprofunda e é cancelada a cada
   mudança de posição. Cada chamada de analyze() ganha um "token"; respostas de
   buscas antigas são ignoradas.
   Avaliações saem no formato da partida: [cp|null, mate|null, melhorUci], do ponto de vista das brancas.
   ========================================================= */
class LiveAnalyzer {
  constructor({ lines = 3, maxDepth = 26 } = {}) {
    this.lines = lines;
    this.maxDepth = maxDepth;
    this.engine = null;
    this.ready = null;
    this.token = 0;
    this.searching = false;
    this.multipv = 1;
    this.onIdle = null;
  }

  start() {
    if (!this.ready) {
      this.engine = new Engine();
      this.ready = this.engine.init().catch(err => { this.ready = null; this.engine = null; throw err; });
    }
    return this.ready;
  }

  /* Analisa `fen` ao vivo. Antes, avalia cada posição de `pre` até `preDepth` (para classificar lances).
     onPre(fen, ev) recebe essas avaliações; onInfo({ depth, lines:[{ ev, pv, depth }] }) recebe cada atualização. */
  async analyze(fen, { onInfo, pre = [], preDepth = 12, onPre } = {}) {
    const tok = ++this.token;
    await this.start();
    await this.halt();
    if (tok !== this.token) return;
    for (const p of pre) {
      const r = await this.search(p, preDepth, 1, null, tok);
      if (tok !== this.token) return;
      if (r.lines[0] && onPre) onPre(p, r.lines[0].ev, r.depth);
    }
    await this.search(fen, this.maxDepth, this.lines, onInfo, tok);
  }

  search(fen, depth, multipv, onInfo, tok) {
    return new Promise(resolve => {
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
      const lines = [];
      let depthNow = 0;
      this.searching = true;
      this.engine.listener = l => {
        if (l.startsWith('info') && l.includes(' pv ') && / score (cp|mate) /.test(l) && !/(lower|upper)bound/.test(l)) {
          const d = +(l.match(/ depth (\d+)/) || [0, 0])[1];
          const k = +(l.match(/ multipv (\d+)/) || [0, 1])[1];
          const sc = l.match(/ score (cp|mate) (-?\d+)/);
          const pv = l.split(' pv ')[1].trim().split(/\s+/);
          const ev = sc[1] === 'cp' ? [sign * +sc[2], null, pv[0]] : [null, sign * +sc[2], pv[0]];
          lines[k - 1] = { ev, pv, depth: d };
          if (k === 1) depthNow = d;
          if (onInfo && tok === this.token) onInfo({ depth: depthNow, lines: lines.filter(Boolean) });
        } else if (l.startsWith('bestmove')) {
          this.searching = false;
          this.engine.listener = null;
          const idle = this.onIdle; this.onIdle = null;
          if (idle) idle();
          resolve({ depth: depthNow, lines: lines.filter(Boolean) });
        }
      };
      const w = this.engine.worker;
      if (multipv !== this.multipv) { w.postMessage('setoption name MultiPV value ' + multipv); this.multipv = multipv; }
      w.postMessage('position fen ' + fen);
      w.postMessage('go depth ' + depth);
    });
  }

  /* Para a busca atual e espera o motor ficar livre. */
  halt() {
    if (!this.searching) return Promise.resolve();
    return new Promise(res => {
      const prev = this.onIdle;
      this.onIdle = () => { if (prev) prev(); res(); };
      this.engine.worker.postMessage('stop');
    });
  }

  /* Cancela a análise (o motor continua carregado para a próxima). */
  stop() {
    this.token++;
    if (this.searching && this.engine) this.engine.worker.postMessage('stop');
  }

  terminate() {
    this.token++;
    if (this.engine) this.engine.terminate();
    this.engine = null; this.ready = null; this.searching = false; this.onIdle = null; this.multipv = 1;
  }
}
