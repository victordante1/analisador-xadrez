/* ---------- Sons ----------
   Biblioteca sonora sintetizada na hora com a Web Audio API: nenhum arquivo de áudio.
   Sons curtos e secos, no espírito dos sons de sistema da Apple: um "toc" de madeira para as peças
   e cliques secos para a interface. Nenhum som tem nota musical.

   Uso: Sfx.play('move'). Nomes em Sfx.NAMES. As preferências vêm de Sfx.setPrefs(() => ({ sound, volume })),
   com sound = 'all' (peças e interface), 'pieces' (só peças) ou 'off', e volume de 0 a 100. */
const Sfx = (() => {
  const PIECE = new Set(['move', 'capture', 'castle', 'check', 'promote', 'mate', 'end', 'takeback', 'illegal']);
  let ctx = null, out = null, noiseBuf = null;
  let prefs = () => ({ sound: 'all', volume: 70 });
  const last = {};

  const init = () => {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // Compressor leve no fim: sons sobrepostos (lance + xeque) não estouram
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.08;
    out = ctx.createGain();
    out.connect(comp).connect(ctx.destination);
    // Ruído branco reaproveitado por todos os sons (o "ataque" do toque)
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };
  /* Os navegadores só liberam o áudio depois de um gesto: prepara o contexto no primeiro toque ou tecla. */
  const unlock = () => {
    if (prefs().sound === 'off') return;
    if (init() && ctx.state === 'suspended') ctx.resume();
    loadRecordings();
  };
  /* Gravações reais (poucas; o resto é sintetizado). Carregam no primeiro gesto. Se não carregarem
     (sem internet não é o caso, mas abrindo o index.html direto do disco o fetch falha), fica o som sintetizado. */
  const REC = {
    // "Turning a page" (planish, pdsounds.org, via Wikimedia Commons): domínio público.
    // A gravação tem 3,4 s; a página vira entre 1,40 s e 2,40 s. Usa só o fim do giro e a folha deitando
    // (1,88 s → 2,28 s), um pouco acelerado (rate 1.2, que também devolve parte do tom original, que o autor
    // tinha baixado dois semitons): ~0,33 s, na duração dos outros sons da interface.
    page: { url: 'sounds/page-turn.mp3', from: 1.88, to: 2.28, rate: 1.2, gain: 3.5 },
  };
  /* Os arquivos já são baixados ao abrir o site (são pequenos); a decodificação precisa do contexto de áudio,
     então acontece no primeiro gesto, a tempo do clique que vem logo depois. */
  const recBufs = {}, recPending = {};
  const recData = Object.fromEntries(Object.entries(REC).map(([name, r]) => [name,
    fetch(r.url).then(res => (res.ok ? res.arrayBuffer() : Promise.reject())).catch(() => null)]));
  let recLoading = false;
  const loadRecordings = () => {
    if (recLoading || !ctx) return;
    recLoading = true;
    for (const [name, p] of Object.entries(recData)) {
      recPending[name] = p.then(ab => ab && new Promise((ok, fail) => ctx.decodeAudioData(ab, ok, fail)))
        .then(buf => { if (buf) recBufs[name] = buf; return !!buf; })
        .catch(() => false);
    }
  };
  /* Toca o trecho [from, to] de uma gravação, com entrada e saída suaves para não estalar. */
  const playRec = (t, name) => {
    const r = REC[name], buf = recBufs[name];
    if (!buf) return false;
    const len = (r.to - r.from) / r.rate;
    const s = ctx.createBufferSource();
    s.buffer = buf; s.playbackRate.value = r.rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(r.gain, t + 0.03);
    g.gain.setValueAtTime(r.gain, t + len - 0.08);
    g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(g).connect(out);
    s.start(t, r.from, r.to - r.from);
    return true;
  };
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);

  /* ---------- Primitivas ---------- */
  const env = (t, peak, dur, attack = 0.002) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    return g;
  };
  /* Oscilador com queda de altura opcional (freq → to) */
  const tone = (t, { freq, to, type = 'sine', dur = 0.1, gain = 0.2, attack }) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
    o.connect(env(t, gain, dur, attack));
    o.start(t); o.stop(t + dur + 0.02);
  };
  /* Ruído filtrado: o clique, o atrito. Com "to", o filtro varre (um deslizar). */
  const noise = (t, { freq = 2000, to, q = 1, type = 'bandpass', dur = 0.03, gain = 0.3, attack = 0.001 }) => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    s.connect(f).connect(env(t, gain, dur, attack));
    s.start(t, Math.random() * 0.15); s.stop(t + dur + 0.02);
  };
  /* Toque de madeira: a peça pousando na casa. g = força, p = altura (1 = normal). */
  const wood = (t, g = 1, p = 1) => {
    noise(t, { freq: 1900 * p, q: 1.4, dur: 0.03, gain: 0.55 * g });
    tone(t, { freq: 520 * p, to: 300 * p, type: 'triangle', dur: 0.06, gain: 0.38 * g });
    tone(t, { freq: 170 * p, to: 95 * p, dur: 0.09, gain: 0.32 * g });
  };
  /* Clique seco: só ruído filtrado, sem altura definida. freq muda o "brilho" (grave = abafado, agudo = estalo). */
  const click = (t, freq = 4000, gain = 0.16, dur = 0.012, q = 0.9) => noise(t, { freq, q, dur, gain });
  /* Arrasto: a base da peça raspando na madeira. Um chiado grave e sustentado (o atrito),
     com micro-estalos irregulares por cima (as fibras da madeira). Entra e sai suave. */
  const drag = (t, dur = 0.22, gain = 0.16) => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(650, t);
    bp.frequency.linearRampToValueAtTime(1100, t + dur * 0.6);
    bp.frequency.linearRampToValueAtTime(800, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.3);
    g.gain.setValueAtTime(gain, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(bp).connect(g).connect(out);
    s.start(t, Math.random() * 0.02); s.stop(t + dur + 0.02);
    for (let x = t + 0.02; x < t + dur * 0.9; x += 0.012 + Math.random() * 0.018) click(x, 1800 + Math.random() * 1400, gain * (0.25 + Math.random() * 0.3), 0.006, 1.5);
  };
  /* Página virando, gerada amostra a amostra (mais natural que somar ruídos prontos):
     - o "fsss" do papel cortando o ar, que cresce até o meio do giro e cai mais rápido do que subiu;
     - uma oscilação irregular de intensidade (a folha ondulando);
     - estalinhos de papel, concentrados quando a folha descola (início) e quando deita (fim);
     - um baque grave e curto da folha tocando as outras.
     Guarda algumas variações para não gerar de novo a cada clique. */
  const pageBufs = [];
  const makePage = () => {
    const sr = ctx.sampleRate, dur = 0.36, n = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let m = 0.7, mt = 0.7, crack = 0, low = 0, peak = 0;
    const hold = Math.floor(sr / 45);
    for (let i = 0; i < n; i++) {
      const x = i / n, y = x / 0.9;
      const sw = y >= 1 ? 0 : Math.pow(y < 0.42 ? Math.sin(Math.PI / 2 * y / 0.42) : Math.cos(Math.PI / 2 * (y - 0.42) / 0.58), 1.5);
      if (i % hold === 0) mt = 0.35 + Math.random() * 0.65;
      m += (mt - m) * 0.003;
      const p = x < 0.12 ? 0.006 : x > 0.78 && x < 0.93 ? 0.004 : 0.0008;
      if (Math.random() < p) crack = (0.25 + Math.random() * 0.75) * (Math.random() < 0.5 ? -1 : 1);
      crack *= 0.9;
      const w = Math.random() * 2 - 1;
      low += (w - low) * 0.025;
      const th = x > 0.86 ? Math.exp(-(x - 0.86) * dur * 70) : 0;
      const v = w * sw * m * 0.55 + crack * 0.5 * (0.3 + sw) + low * th * 3;
      d[i] = v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
    return buf;
  };
  /* Batida abafada: clique grave, como um dedo no tampo da mesa */
  const thud = (t, gain = 0.3) => noise(t, { freq: 700, q: 0.7, type: 'lowpass', dur: 0.045, gain });

  /* ---------- Sons ----------
     Tudo é clique: toques de madeira para as peças e estalos curtos para a interface.
     Nenhum som tem nota musical; o que muda a intenção é a força, o brilho e o ritmo dos toques. */
  const SOUNDS = {
    // Peças
    move: t => wood(t),
    // Captura: toque mais firme com um estalo por cima e um rebote curto
    capture: t => { wood(t, 1.1, 1.12); click(t, 5200, 0.22, 0.02); wood(t + 0.016, 0.45, 0.88); },
    // Roque: o rei desliza pelo feltro e pousa, a torre pousa logo depois, mais grave
    castle: t => { drag(t, 0.13); wood(t + 0.12, 0.9, 1.08); wood(t + 0.2, 0.95, 0.78); },
    // Xeque: o toque e um estalo agudo e seco logo em seguida
    check: t => { wood(t); click(t + 0.05, 6500, 0.2, 0.014, 1.2); },
    // Promoção: o toque e um segundo toque mais leve e mais alto (a peça nova)
    promote: t => { wood(t); wood(t + 0.07, 0.6, 1.45); },
    // Xeque-mate: dois toques firmes e rápidos
    mate: t => { wood(t, 1.2, 0.95); wood(t + 0.1, 1.2, 0.95); },
    // Empate (afogamento, repetição, material): os mesmos dois toques, mais leves e graves
    end: t => { wood(t, 0.8, 0.85); wood(t + 0.1, 0.8, 0.85); },
    takeback: t => wood(t, 0.6, 0.86),
    // Lance ilegal: duas batidas abafadas
    illegal: t => { thud(t, 0.32); thud(t + 0.09, 0.26); },
    // Interface
    tap: t => click(t, 4300, 0.16, 0.011),
    on: t => click(t, 5600, 0.17, 0.01),
    off: t => click(t, 3000, 0.17, 0.01),
    // Pasta: o filtro do clique sobe ao abrir e desce ao fechar
    open: t => noise(t, { freq: 1800, to: 5200, q: 1, dur: 0.035, gain: 0.12, attack: 0.004 }),
    close: t => noise(t, { freq: 5200, to: 1800, q: 1, dur: 0.035, gain: 0.12, attack: 0.004 }),
    drop: t => wood(t, 0.5, 1.35),
    // Concluído: dois estalos leves, o segundo mais brilhante
    success: t => { click(t, 3800, 0.14); click(t + 0.07, 5600, 0.16); },
    // Falha: duas batidas abafadas, mais espaçadas que o lance ilegal
    error: t => { thud(t, 0.26); thud(t + 0.14, 0.22); },
    // Abrir um livro: uma página virando. Gravação real (REC.page, ~0,33 s); reserva sintetizada em makePage().
    page: t => {
      if (playRec(t, 'page')) return; // gravação real
      // Primeiro gesto da sessão: a gravação ainda está decodificando. Espera até 0,3 s por ela;
      // passou disso (ou falhou), toca a versão sintetizada.
      const p = recPending.page, asked = performance.now();
      if (p) { p.then(ok => { const now = ctx.currentTime + 0.005; if (!(ok && performance.now() - asked < 300 && playRec(now, 'page'))) synthPage(now); }); return; }
      synthPage(t);
    },
  };
  /* Página sintetizada: reserva para quando a gravação não carrega (ex.: index.html aberto direto do disco). */
  function synthPage(t) {
      if (pageBufs.length < 4) pageBufs.push(makePage());
      const s = ctx.createBufferSource();
      s.buffer = pageBufs[Math.floor(Math.random() * pageBufs.length)];
      s.playbackRate.value = 0.94 + Math.random() * 0.12; // cada página um pouco diferente
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2800; pk.Q.value = 0.9; pk.gain.value = 4;
      // O ar que a folha empurra: o som abre (fica mais claro) no meio do giro e fecha quando ela deita
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.linearRampToValueAtTime(8000, t + 0.15);
      lp.frequency.linearRampToValueAtTime(3600, t + 0.34);
      const g = ctx.createGain(); g.gain.value = 0.34;
      s.connect(hp).connect(pk).connect(lp).connect(g).connect(out);
      s.start(t);
  }

  /* Toca um som. opts.prefs força preferências (prévia nas configurações). */
  const play = (name, opts = {}) => {
    const p = opts.prefs || prefs(), fn = SOUNDS[name];
    if (!fn || p.sound === 'off' || (p.sound === 'pieces' && !PIECE.has(name))) return;
    const vol = Math.max(0, Math.min(100, +p.volume)) / 100;
    if (!vol || !init()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < 0.03) return; // o mesmo som duas vezes no mesmo instante
    last[name] = now;
    out.gain.setValueAtTime(vol * vol * 1.4, now); // curva quadrática: o volume baixo fica baixo de verdade
    fn(now + 0.005);
  };

  return { play, setPrefs: f => { prefs = f; }, NAMES: Object.keys(SOUNDS), PIECE };
})();
