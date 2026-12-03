/* =========================================================
   Motor Stockfish (stockfish.js, GPLv3) rodando num Web Worker.
   O worker é criado a partir de um Blob que importa o script do CDN,
   assim funciona tanto num servidor local quanto abrindo o index.html direto.

   Ordem de tentativa (o primeiro que carregar fica):
   1. Stockfish 19 completo (rede neural grande, o mais forte; ~95 MB na primeira vez)
   2. Stockfish 19 Lite (rede neural pequena, ~2 MB)
   3. Stockfish 10 em WebAssembly e, por último, em asm.js
   O Stockfish 19 vem do unpkg (o jsDelivr recusa o pacote por ser grande demais).
   O .wasm é baixado uma vez aqui na página, guardado no Cache Storage quando o
   navegador permite (servidor local), e entregue a cada worker por mensagem: assim
   funciona também abrindo o index.html direto (file://), onde o worker não consegue
   ler um blob: URL criado pela página.
   ========================================================= */
'use strict';

const SF19_BASE = 'https://unpkg.com/stockfish@19.0.1/bin/';
const SF_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/';
const SF19_FILES = {
  full: { js: 'stockfish-19-single.js', wasm: 'stockfish-19-single.wasm', mb: 95 },
  lite: { js: 'stockfish-19-lite-single.js', wasm: 'stockfish-19-lite-single.wasm', mb: 2 },
};
const ENGINE_LABEL = { full: 'Stockfish 19', lite: 'Stockfish 19 Lite', wasm: 'Stockfish 10', asm: 'Stockfish 10 (asm.js)' };
const ENGINE_ORDER = ['full', 'lite', 'wasm', 'asm'];

/* Progresso do download do motor, para a interface mostrar enquanto carrega. */
const engineLoad = { kind: null, loaded: 0, total: 0, fns: new Set() };
const onEngineLoad = fn => { engineLoad.fns.add(fn); return () => engineLoad.fns.delete(fn); };
function setEngineLoad(kind, loaded, total) {
  Object.assign(engineLoad, { kind, loaded, total });
  for (const fn of engineLoad.fns) { try { fn(engineLoad); } catch (e) { /* ignora */ } }
}
/* Texto curto do carregamento: "Baixando o Stockfish 19 (40 de 95 MB)…" */
function engineLoadText() {
  const k = engineLoad.kind;
  if (!k) return 'Carregando o Stockfish…';
  const mb = v => Math.round(v / 1048576);
  const name = ENGINE_LABEL[k];
  if (!engineLoad.loaded) return `Carregando o ${name}…`;
  if (engineLoad.loaded >= engineLoad.total && engineLoad.total) return `Iniciando o ${name}…`;
  const tot = engineLoad.total || (SF19_FILES[k] ? SF19_FILES[k].mb * 1048576 : 0);
  return `Baixando o ${name} (${mb(engineLoad.loaded)} de ${mb(Math.max(tot, engineLoad.loaded))} MB, só na primeira vez)…`;
}

const wasmBlobs = {}; // kind -> Promise<Blob>, compartilhada entre os workers
const SF19_FAKE_URL = 'https://stockfish-wasm.invalid/engine.wasm'; // endereço que o worker intercepta
function sf19Wasm(kind) {
  if (!wasmBlobs[kind]) {
    wasmBlobs[kind] = (async () => {
      const url = SF19_BASE + SF19_FILES[kind].wasm;
      let cache = null, res = null;
      try { if (self.caches && self.isSecureContext) { cache = await caches.open('stockfish-19.0.1'); res = await cache.match(url); } } catch (e) { cache = null; }
      if (res) { setEngineLoad(kind, 1, 1); return await res.blob(); }
      setEngineLoad(kind, 0, 0);
      const net = await fetch(url);
      if (!net.ok) throw new Error('HTTP ' + net.status);
      const total = +net.headers.get('content-length') || 0;
      let blob;
      if (net.body && net.body.getReader) {
        const reader = net.body.getReader(), chunks = [];
        let loaded = 0, last = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); loaded += value.length;
          if (loaded - last > 1048576) { last = loaded; setEngineLoad(kind, loaded, Math.max(total, loaded + 1)); }
        }
        blob = new Blob(chunks, { type: 'application/wasm' });
      } else blob = await net.blob();
      setEngineLoad(kind, blob.size, blob.size);
      if (cache) { try { await cache.put(url, new Response(blob, { headers: { 'Content-Type': 'application/wasm' } })); } catch (e) { /* sem espaço: segue sem guardar */ } }
      return blob;
    })().catch(err => { delete wasmBlobs[kind]; throw err; });
  }
  return wasmBlobs[kind];
}

class Engine {
  constructor() {
    this.worker = null;
    this.listener = null; // recebe cada linha UCI
    this.onFail = null;
    this.kind = null; // 'full' | 'lite' | 'wasm' | 'asm'
  }

  get label() { return this.kind ? ENGINE_LABEL[this.kind] : ''; }

  static async makeWorker(kind) {
    if (SF19_FILES[kind]) {
      // O Stockfish 19 lê o endereço do .wasm do "#" da URL do worker e o busca com fetch.
      // Esse fetch é interceptado e respondido com o arquivo que a página manda logo em seguida.
      const wasm = await sf19Wasm(kind);
      const src = `var _f=self.fetch.bind(self),_w=null,_q=[];
self.addEventListener('message',function(e){if(e.data&&e.data.sfWasm){_w=e.data.sfWasm;_q.splice(0).forEach(function(f){f()});e.stopImmediatePropagation()}});
self.fetch=function(u,o){if(String(u)==='${SF19_FAKE_URL}'){return new Promise(function(r){_w?r():_q.push(r)}).then(function(){return new Response(_w,{headers:{'Content-Type':'application/wasm'}})})}return _f(u,o)};
importScripts('${SF19_BASE}${SF19_FILES[kind].js}');`;
      const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
      const w = new Worker(url + '#' + encodeURIComponent(SF19_FAKE_URL));
      w.postMessage({ sfWasm: wasm });
      return w;
    }
    // A versão WebAssembly do Stockfish 10 procura "stockfish.wasm" relativo ao worker (que é um Blob),
    // então redirecionamos esse fetch para o arquivo no CDN.
    const src = kind === 'wasm'
      ? `var _f=self.fetch.bind(self);self.fetch=function(u,o){if(typeof u==='string'&&/(^|\\/)stockfish\\.wasm$/.test(u))u='${SF_BASE}stockfish.wasm';return _f(u,o)};importScripts('${SF_BASE}stockfish.wasm.js');`
      : `importScripts('${SF_BASE}stockfish.js');`;
    const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    return new Worker(url);
  }

  async boot(kind) {
    this.worker = await Engine.makeWorker(kind);
    this.worker.onmessage = e => {
      if (typeof e.data !== 'string') return; // avisos internos do motor (ex.: progresso)
      for (const line of e.data.split('\n')) if (this.listener) this.listener(line.trim());
    };
    this.worker.onerror = ev => {
      ev.preventDefault();
      if (this.onFail) this.onFail(new Error(ev.message || 'Falha no motor'));
    };
    const uciok = this.waitFor(l => l === 'uciok', 60000);
    this.worker.postMessage('uci');
    await uciok;
    const ready = this.waitFor(l => l === 'readyok', 60000);
    this.worker.postMessage('isready');
    await ready;
    this.kind = kind;
  }

  async init() {
    let err = null;
    for (const kind of ENGINE_ORDER) {
      if (kind !== 'asm' && typeof WebAssembly !== 'object') continue;
      try { await this.boot(kind); setEngineLoad(null, 0, 0); return; } catch (e) { err = e; this.terminate(); }
    }
    setEngineLoad(null, 0, 0);
    throw err || new Error('Falha no motor');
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
    this.skill = 20; // Skill Level atual do motor (20 = força total; menos só ao jogar contra o computador)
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
      if (this.skill !== 20) { w.postMessage('setoption name Skill Level value 20'); this.skill = 20; } // análise sempre com força total
      w.postMessage('position fen ' + fen);
      w.postMessage('go depth ' + depth);
    });
  }

  /* Jogar contra o computador: escolhe um lance para `fen` com força limitada.
     skill = Skill Level do Stockfish (0–20); a busca para no que vier primeiro, depth ou movetime (ms).
     Devolve o lance em UCI ('e2e4', 'e7e8q') ou null se foi cancelado (stop/terminate) ou não há lance. */
  async bestMove(fen, { skill = 20, depth = 12, movetime = 1000 } = {}) {
    const tok = ++this.token;
    await this.start();
    await this.halt();
    if (tok !== this.token) return null;
    return new Promise(resolve => {
      this.searching = true;
      this.engine.listener = l => {
        if (!l.startsWith('bestmove')) return;
        this.searching = false;
        this.engine.listener = null;
        const idle = this.onIdle; this.onIdle = null;
        if (idle) idle();
        const bm = l.split(' ')[1];
        resolve(tok === this.token && bm && bm !== '(none)' ? bm : null);
      };
      const w = this.engine.worker;
      if (this.multipv !== 1) { w.postMessage('setoption name MultiPV value 1'); this.multipv = 1; }
      if (this.skill !== skill) { w.postMessage('setoption name Skill Level value ' + skill); this.skill = skill; }
      w.postMessage('position fen ' + fen);
      w.postMessage(`go depth ${depth} movetime ${movetime}`);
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
    this.engine = null; this.ready = null; this.searching = false; this.onIdle = null; this.multipv = 1; this.skill = 20;
  }
}
