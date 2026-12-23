/* 브라우저 안에서만 도는 OCR. 이미지는 어디로도 전송되지 않는다(인식 엔진 파일만 CDN에서 받는다). */
(function () {
  const RC = (window.RC = window.RC || {});
  const O = (RC.ocr = {});
  const SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let ready = null;

  const script = (src) => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => no(new Error('인식 엔진을 내려받지 못했어요. 인터넷 연결을 확인해 주세요.'));
    document.head.appendChild(s);
  });

  /* 캔버스를 그대로 넘기면 엔진이 PNG로 바꾸는데, 브라우저는 그 일을 한가할 때까지 미뤄서 다른 창을 보고 있으면 몇십 초씩 밀린다.
     흑백 원본(PGM)으로 바로 넘긴다 */
  const gray = (c) => {
    const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, head = new TextEncoder().encode(`P5\n${c.width} ${c.height}\n255\n`), out = new Uint8Array(head.length + c.width * c.height);
    out.set(head);
    for (let i = 0, j = head.length; i < a.length; i += 4) out[j++] = a[i];
    return new Blob([out]);
  };
  // 글자(이름·머리글)는 Tesseract, 숫자는 게임 글꼴 전용 판독기(glyph.js)가 맡는다
  const cores = navigator.hardwareConcurrency || 2, mem = navigator.deviceMemory || 4;
  O.size = cores >= 8 && mem >= 8 && !matchMedia('(pointer: coarse)').matches ? 3 : cores >= 4 && mem >= 4 ? 2 : 1; // 휴대폰은 메모리가 빠듯해 둘까지만
  O.init = () => {
    if (!ready) ready = (async () => {
      if (!window.Tesseract) await script(SRC);
      return Promise.all(Array.from({ length: O.size }, async () => {
        const w = await Tesseract.createWorker(['kor', 'eng'], 1);
        let mode = '';
        return async (img, psm) => {
          if (mode !== psm) { await w.setParameters({ tessedit_pageseg_mode: psm, user_defined_dpi: '300' }); mode = psm; }
          return (await w.recognize(gray(img))).data;
        };
      }));
    })().catch((e) => { ready = null; throw e; });
    return ready;
  };

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

  /* 확대 + 흑백 + 어두운 화면 반전 */
  O.prepare = async (file) => {
    let img;
    try { img = await createImageBitmap(file); } catch (e) { throw new Error('이미지를 열 수 없어요. PNG나 JPG로 올려 주세요.'); }
    const scale = Math.min(3, 2600 / Math.max(img.width, img.height));
    const c = canvas(img.width * scale, img.height * scale), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) { a[i] = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; sum += a[i]; }
    const inv = sum / (a.length / 4) < 128;
    for (let i = 0; i < a.length; i += 4) { const v = inv ? 255 - a[i] : a[i]; a[i] = a[i + 1] = a[i + 2] = v; }
    g.putImageData(d, 0, 0);
    return c;
  };

  /* 칸 하나를 잘라 흰 바탕 검은 글씨로 고르게 만든다. 강조 열, 구단 합계 줄처럼 배경색이 달라도 된다 */
  const crop = (src, b, targetH) => {
    const x = Math.max(0, Math.round(b.x0)), y = Math.max(0, Math.round(b.y0));
    const w = Math.round(Math.min(src.width, b.x1)) - x, h = Math.round(Math.min(src.height, b.y1)) - y;
    if (w < 4 || h < 4) return null;
    const s = targetH / h, pad = 18, c = canvas(w * s + pad * 2, targetH + pad * 2), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const t = canvas(w * s, targetH), q = t.getContext('2d', { willReadFrequently: true });
    q.imageSmoothingQuality = 'high'; q.drawImage(src, x, y, w, h, 0, 0, t.width, t.height);
    const d = q.getImageData(0, 0, t.width, t.height), a = d.data, v = [];
    for (let i = 0; i < a.length; i += 16) v.push(a[i]);
    v.sort((m, n) => m - n);
    const bg = v[v.length >> 1], lo = v[Math.floor(v.length * 0.01)], hi = v[Math.floor(v.length * 0.99)];
    const dark = bg - lo > hi - bg, span = Math.max(40, dark ? bg - lo : hi - bg);
    for (let i = 0; i < a.length; i += 4) {
      const k = Math.max(0, Math.min(1, (dark ? bg - a[i] : a[i] - bg) / span));
      a[i] = a[i + 1] = a[i + 2] = 255 * (1 - Math.max(0, (k - 0.15) / 0.85));
    }
    q.putImageData(d, 0, 0); g.drawImage(t, pad, pad);
    return { c, back: (r) => ({ x0: (r.x0 - pad) / s + x, x1: (r.x1 - pad) / s + x, y0: (r.y0 - pad) / s + y, y1: (r.y1 - pad) / s + y }) };
  };

  /* 선수 그림(흰 유니폼)에 이름 첫 글자가 붙은 경우. 글자가 가장 밝으므로 밝은 점만 남긴다 */
  const bright = (src, b, h) => {
    const s = h / (b.y1 - b.y0), w = (b.x1 - b.x0) * s, c = canvas(w + 36, h + 36), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 18, 18, w, h);
    const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = Math.max(0, Math.min(255, (a[i] - 40) * 4.25));
    g.putImageData(d, 0, 0);
    return c;
  };

  const wordsOf = (data, back) => (data.words || []).filter((w) => w.text.trim() && w.confidence > 5)
    .map((w) => ({ text: w.text.trim(), conf: w.confidence, ...(back ? back(w.bbox) : { x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }) }));

  /* 같은 기기로 찍은 사진은 표가 늘 같은 자리에 있고 옆으로만 밀린다. 한 번 찾은 자리를 기억해 두면
     화면 전체를 다시 훑지 않아도 된다. 숫자가 그 자리에서 또렷하게 읽힐 때만 쓰고, 아니면 처음부터 다시 찾는다 */
  const seen = [];
  const shift = (img, k) => {
    const { g, step } = k, p = g.pitch, W = 390, N = 36, S = (step / p) * 100, x0 = g.x + p * 2.05, sum = new Float32Array(W);
    const c = canvas(W, N), q = c.getContext('2d', { willReadFrequently: true });
    for (const y of [g.team, ...g.rows.slice(0, -1)]) {
      q.fillRect(0, 0, W, N); q.drawImage(img, x0, y - p * 0.18, p * 3.9, p * 0.36, 0, 0, W, N);
      const a = q.getImageData(0, 0, W, N).data;
      for (let x = 0; x < W; x++) { let lo = 255, hi = 0; for (let j = 0; j < N; j++) { const v = a[(j * W + x) * 4]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > 40) sum[x] += hi - lo; }
    }
    // 숫자는 열 가운데에 맞춰져 있다. 가운데에서 떨어진 정도가 가장 작은 자리가 열의 위치다
    let best = 0, low = Infinity;
    for (let f = 0; f < S; f++) { let s = 0; for (let x = 0; x < W; x++) { const d = ((((x - f + S / 2) % S) + S) % S) - S / 2; s += sum[x] * d * d; } if (s < low) { low = s; best = f; } }
    const out = [];
    for (let f = best; f <= W; f += S) { const x = x0 + (f / 100) * p; if (x >= g.x + p * 2.1 && x <= g.x + p * 5.95) out.push({ x, texts: [] }); }
    return out;
  };

  /* 이름 칸의 생김새가 앞에서 본 것과 똑같으면 그 이름을 쓴다. 크기를 바꿔 여러 번 읽고 가장 많이 나온 이름으로 정한다 */
  const faces = [];
  const face = (c) => {
    const t = canvas(96, 24), q = t.getContext('2d', { willReadFrequently: true });
    q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, 96, 24);
    const a = q.getImageData(0, 0, 96, 24).data, v = new Uint8Array(96 * 24);
    for (let i = 0; i < v.length; i++) v[i] = a[i * 4];
    // 박병호'15와 박병호'18처럼 숫자 하나만 다를 수 있어서, 글자 하나 너비마다 따로 견준다
    let f = faces.find((k) => { for (let x = 0; x < 96; x += 6) { let s = 0; for (let y = 0; y < 24; y++) for (let i = x; i < x + 6; i++) s += Math.abs(k.v[y * 96 + i] - v[y * 96 + i]); if (s > 144 * 9) return false; } return true; });
    if (!f) { f = { v, n: new Map(), t: 0 }; faces.push(f); if (faces.length > 400) faces.shift(); }
    return f;
  };
  const best = (f) => { const l = [...f.n].map(([n, c]) => ({ n, s: c + (n.includes("'") ? 1.5 : 0) })).sort((a, b) => b.s - a.s); return l[0] ? l[0].n : null; };

  /* 반환: { type:'lobby'|'table'|'unknown', ... } slot: 동시에 읽을 때 쓸 엔진 번호 */
  O.read = async (file, forcedId, slot = 0) => {
    const ocr = (await O.init())[slot % O.size];
    const img = await O.prepare(file);
    if (!forcedId) for (const k of seen.filter((q) => q.w === img.width && q.h === img.height)) {
      const table = await O.table(img, [], null, ocr, k);
      if (table) return { type: 'table', table };
    }
    const words = wordsOf(await ocr(img, '11'));
    const table = forcedId === 'L' ? null : await O.table(img, words, forcedId ? RC.screenById(forcedId) : null, ocr);
    if (table) return { type: 'table', table };
    const lobby = forcedId && forcedId !== 'L' ? null : await O.lobby(img, words, ocr);
    return lobby ? { type: 'lobby', lobby } : { type: 'unknown' };
  };

  /* 로비. 작은 휴대폰 사진에서는 "158승 1무"가 "1585"로 뭉개지므로, '시즌 전적' 글자를 기준으로 그 자리만 키워 다시 읽는다 */
  O.lobby = async (img, words, ocr) => {
    const P = RC.parse, first = P.lobby(words), mid = (w) => (w.y0 + w.y1) / 2;
    const flat = words.map((w) => w.text).join('');
    const a = words.find((w) => /^(시즌)?전적$/.test(w.text)), b = words.find((w) => /포인트$/.test(w.text));
    let u, x, y; // u: '전적' 두 글자의 너비, x: 오른쪽 끝, y: 줄 중심
    if (b) { u = ((b.x1 - b.x0) / b.text.length) * 2; x = b.x1 - u * 1.35; y = mid(b) + u * 3.2; }
    if (a) { u = u || ((a.x1 - a.x0) / a.text.length) * 2; x = a.x1; y = mid(a); }
    if (!u) return first;
    const see = async (x0, x1, y0, y1, h, psm) => {
      const c = crop(img, { x0: x + u * x0, x1: x + u * x1, y0: y + u * y0, y1: y + u * y1 }, h);
      return c ? (await ocr(c.c, psm)).text.replace(/[ \t]/g, '') : '';
    };
    const recs = first ? [first] : [], pcts = [];
    const pctOf = (t) => { const m = t.match(/(\d{1,3}\.\d)%/); if (m) pcts.push(+m[1]); };
    pctOf(flat);
    const fits = (r) => r.w + r.l > 0 && pcts.some((q) => Math.abs((r.w / (r.w + r.l)) * 100 - q) <= 0.11);
    // 승률에는 무승부가 안 들어가므로, 승률이 맞고 같은 값이 두 번 나와야 믿는다
    const twice = () => recs.find((r, i) => fits(r) && recs.some((q, j) => j > i && q.w === r.w && q.d === r.d && q.l === r.l));
    // 전적 한 줄만 읽는 것이 가장 정확하고, 두 줄을 함께 읽으면 승률까지 얻는다
    for (const [h, one] of [[70, 1], [110, 1], [150, 0], [50, 1], [210, 0], [110, 0], [280, 0]]) {
      if (twice()) break;
      const t = one ? await see(0.8, 8.2, -0.92, 0.18, h, '7') : await see(0.8, 8.2, -0.95, 0.9, h, '6');
      pctOf(t);
      const m = t.match(/(\d{1,4})[승숭슝]\D{0,2}(?:(\d{1,4})무\D{0,2})?(\d{1,4})패/);
      if (m) recs.push({ w: +m[1], d: m[2] ? +m[2] : 0, l: +m[3] });
    }
    if (!recs.length) return null;
    const good = twice(), rec = good || recs.find(fits) || recs[0];
    const vote = (list) => { const n = new Map(); list.filter((v) => v !== null).forEach((v) => n.set(v, (n.get(v) || 0) + 1)); return [...n].sort((p, q) => q[1] - p[1]).map((e) => e[0])[0]; };
    const num = (t, re) => { const m = t.match(re); return m ? +m[1].replace(/\D/g, '') : null; };
    const seen = [], pts = [];
    const near = words.filter((w) => mid(w) > y - u * 2.8 && mid(w) < y - u * 1.5 && w.x0 > x - u * 2.9 && w.x1 < x + u * 0.9).sort((p, q) => p.x0 - q.x0).map((w) => w.text).join('');
    const ranks = [num(near, /^\D{0,2}(\d[\d,.]*)/)];
    for (const h of [70, 110]) {
      const t = await see(-2.7, 0.9, -2.8, -1.5, h, '7'); seen.push(t);
      ranks.push(num(t, /^\D{0,2}(\d[\d,.]*)/));
      pts.push(num(await see(1.5, 8.2, -3.7, -1.35, h, '7'), /(\d[\d,.]*\d)/));
    }
    const all = [...ranks, first ? first.rank : null], short = all.map((r) => (r && all.includes(Math.floor(r / 10)) ? Math.floor(r / 10) : r)); // 뒤의 '위'가 9 같은 숫자로 읽힌 경우
    const out = { w: rec.w, d: rec.d, l: rec.l, pts: vote([...pts, first ? first.pts : null]) ?? null, rank: vote(short) ?? null, total: first ? first.total : P.total(words) };
    if (!good) out.warn = true;
    let week = P.period(P.lines(words).map((l) => l.words.map((w) => w.text).join('')).join('\n'));
    for (const h of [60, 90]) if (!week) week = P.period(await see(-10, 0.3, -8.1, -6.3, h, '7'));
    if (week) out.week = week;
    O.debugLobby = { near, seen, recs, pcts, ranks, pts, first };
    return out;
  };
  const CHARS = { int: '0123456789', r3: '0123456789.', r2: '0123456789.', pct: '0123456789.%', ip: '0123456789/' };
  O.table = async (img, words, forced, ocr, k) => {
    const P = RC.parse, G = RC.glyph, g = k ? { ...k.g, rows: [...k.g.rows] } : P.grid(words);
    if (!g) return null;
    const p = g.pitch;
    let spots = k ? shift(img, k) : P.colSpots(g);
    if (spots.length < 2) return null;
    const half = Math.min(0.5, (spots[1].x - spots[0].x) / p / 2), ALL = '0123456789./%';
    // 숫자를 먼저 읽는다. 소수·정수·분수 같은 생김새가 어떤 지표인지 알려 주는 단서가 된다
    const inkRow = (y) => spots.map((s) => G.ink(img, s.x, y, p, half)), readRow = (r) => r.map((c) => G.read(c, ALL));
    let inks, raw;
    if (k) {
      const clear = (r) => r.filter((q) => q && q.conf >= 72).length >= Math.max(2, spots.length - 1);
      inks = [inkRow(g.team)]; raw = [readRow(inks[0])];
      if (!clear(raw[0])) return null;
      const rows = [];
      for (let i = 0; ; i++) {
        const y = i < g.rows.length ? g.rows[i] : rows[rows.length - 1] + p; // 투수가 더 많은 날일 수도 있어 아래로 더 본다
        if (y + p * 0.2 > img.height) break;
        const ink = inkRow(y), r = readRow(ink);
        if (!clear(r)) { if (i < Math.min(8, g.rows.length - 1)) return null; break; }
        rows.push(y); inks.push(ink); raw.push(r);
      }
      g.rows = rows;
    } else { inks = [g.team, ...g.rows].map(inkRow); raw = inks.map(readRow); }
    spots.forEach((s, j) => { s.texts = raw.slice(1).map((r) => r[j]).filter((q) => q && q.conf >= 60).map((q) => q.text.replace(/ (?!\d\/)/g, '')); if (s.texts.length > 1) s.guess = false; });

    const hy = { y0: g.team - p * 1.36, y1: g.team - p * 0.6 };
    const strip = crop(img, { x0: g.x + p * 2.0, x1: g.x + p * 6.12, ...hy }, 170);
    const head = strip ? wordsOf(await ocr(strip.c, '11'), strip.back) : [];
    const heads = [];
    for (const s of spots) {
      const inCol = (list) => P.lines(list.filter((w) => Math.abs((w.x0 + w.x1) / 2 - s.x) < p * 0.5)).map((l) => l.words.map((w) => w.text).join('')).join('');
      const texts = [inCol(head), inCol(words.filter((w) => w.y0 > hy.y0 && w.y1 < hy.y1 + p * 0.1))];
      const one = crop(img, { x0: s.x - p * 0.5, x1: s.x + p * 0.5, ...hy }, 150);
      if (one) texts.push((await ocr(one.c, '11')).text.replace(/\s/g, ''));
      heads.push(texts);
    }
    const cs = P.assign(spots, heads, forced);
    O.debug = { grid: g, spots, heads, cs };
    if (!cs || !cs.cols.length) return null;

    const ys = [g.team, ...g.rows];
    const rowOf = (i) => Object.fromEntries(cs.cols.map(({ k, x }) => {
      const j = spots.findIndex((s) => s.x === x), type = RC.FIELDS[cs.kind][k].type;
      const w = raw[i][j], r = w && [...w.text].every((c) => c === ' ' || CHARS[type].includes(c)) ? w : G.read(inks[i][j], CHARS[type]); // 이미 그 지표에 쓰는 글자로만 읽혔으면 다시 읽어도 같다
      if (!r) return [k, type === 'pct' || k === 'kbb' || k === 'bbk' ? { v: null, ok: true, conf: 100, alts: [] } : { v: null, ok: false, conf: 0, alts: [], at: [x, ys[i], p, img.width] }]; // 도루 시도, 볼넷, 삼진이 없으면 "-"로 나온다
      const c = P.cell(r.text, type, i === 0);
      if (type === 'pct' && (c.v === null || !/\./.test(r.text) && r.text.length < 3)) return [k, { v: null, ok: true, conf: 100, alts: [] }];
      return [k, { ...c, conf: r.conf, alts: [c.v], at: [x, ys[i], p, img.width] }];
    }));
    const rows = [];
    for (let i = 0; i < g.rows.length; i++) {
      const y = g.rows[i], v = rowOf(i + 1), cells = Object.values(v);
      // 화면 아래에 걸려 잘린 줄은 버린다. 구단 합계와 차이가 나므로 더 찍으라고 안내하게 된다
      if (i === g.rows.length - 1 && (y + p * 0.2 > img.height || cells.some((c) => !c.ok || c.conf < 72))) break;
      const own = words.filter((w) => w.x0 > g.x - p * 0.12 && w.x1 < g.x + p * 1.6 && (w.y0 + w.y1) / 2 - y > -p * 0.34 && (w.y0 + w.y1) / 2 - y < -p * 0.05).sort((a, b) => a.x0 - b.x0).map((w) => w.text).join('');
      const box = crop(img, { x0: g.x - p * 0.05, x1: g.x + p * 1.45, y0: y - p * 0.31, y1: y - p * 0.01 }, 60);
      if (!box) { const n = P.name(own); rows.push({ name: n ? n.name : '', v, at: [g.x, y, p, img.width] }); continue; }
      const f = face(box.c), full = (q) => q && (q.year || q.name.length >= 3);
      if (f.busy) await f.busy; // 다른 사진에서 같은 이름을 읽는 중이면 그 결과를 기다린다
      if (!f.t || (f.t < 2 && [...f.n.values()].reduce((a, c) => a + c, 0) < 4)) {
        f.t++;
        let done; f.busy = new Promise((r) => { done = r; });
        try {
        const list = [P.name(own)], low = { x0: g.x - p * 0.05, x1: g.x + p * 1.45, y0: y - p * 0.27, y1: y - p * 0.01 }, tight = { x0: g.x, x1: g.x + p * 1.45, y0: y - p * 0.31, y1: y - p * 0.01 };
        for (const c of [box.c, () => crop(img, low, 60).c, () => bright(img, tight, 60), () => crop(img, tight, 45).c, () => bright(img, tight, 45)]) {
          // 세 번 모두 같으면 더 읽지 않는다
          const ok = list.filter(full); if (ok.length >= 3 && ok.every((q) => q.name === ok[0].name)) break;
          list.push(P.name((await ocr(typeof c === 'function' ? c() : c, '7')).text));
        }
        const ok = list.filter(full);
        if (ok[0] && ok[0] === list[0] && ok.some((q) => q !== ok[0] && q.name === ok[0].name)) ok.push(ok[0]); // 화면 전체에서 읽은 이름이 조금 더 정확하다
        for (const q of ok.length ? ok : list.filter(Boolean).slice(0, 1)) f.n.set(q.name, (f.n.get(q.name) || 0) + (ok.length >= 3 && ok.every((r) => r.name === q.name) ? 2 : 1));
        } finally { f.busy = null; done(); }
      }
      rows.push({ name: best(f) || '', v, at: [g.x, y, p, img.width] });
    }
    if (!rows.length) return null;
    if (!k && !g.guess && g.rows.length >= 6 && !seen.some((q) => q.w === img.width && q.h === img.height && Math.abs(q.g.team - g.team) < p * 0.03 && Math.abs(q.g.rows[0] - g.rows[0]) < p * 0.03)) {
      seen.unshift({ w: img.width, h: img.height, g, step: (spots[spots.length - 1].x - spots[0].x) / (spots.length - 1) });
      if (seen.length > 8) seen.pop();
    }
    const team = rowOf(0), good = Object.values(team).filter((c) => c.ok && c.conf >= 60).length;
    return { kind: cs.kind, quick: !!k, fields: cs.cols.map((c) => c.k), rows, team: good >= cs.cols.length / 2 ? team : null };
  };
})();