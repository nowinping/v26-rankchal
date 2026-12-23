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

  // 글자(이름·머리글)는 Tesseract, 숫자는 게임 글꼴 전용 판독기(glyph.js)가 맡는다
  O.size = (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 4) >= 4 ? 2 : 1;
  O.init = () => {
    if (!ready) ready = (async () => {
      if (!window.Tesseract) await script(SRC);
      return Promise.all(Array.from({ length: O.size }, async () => {
        const w = await Tesseract.createWorker(['kor', 'eng'], 1);
        let mode = '';
        return async (img, psm) => {
          if (mode !== psm) { await w.setParameters({ tessedit_pageseg_mode: psm, user_defined_dpi: '300' }); mode = psm; }
          return (await w.recognize(img)).data;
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

  const wordsOf = (data, back) => (data.words || []).filter((w) => w.text.trim() && w.confidence > 5)
    .map((w) => ({ text: w.text.trim(), conf: w.confidence, ...(back ? back(w.bbox) : { x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }) }));

  /* 반환: { type:'lobby'|'table'|'unknown', ... } slot: 동시에 읽을 때 쓸 엔진 번호 */
  O.read = async (file, forcedId, slot = 0) => {
    const ocr = (await O.init())[slot % O.size];
    const img = await O.prepare(file);
    const words = wordsOf(await ocr(img, '11'));
    const table = forcedId === 'L' ? null : await O.table(img, words, forcedId ? RC.screenById(forcedId) : null, ocr);
    if (table) return { type: 'table', table };
    const lobby = forcedId && forcedId !== 'L' ? null : RC.parse.lobby(words);
    return lobby ? { type: 'lobby', lobby } : { type: 'unknown' };
  };

  const CHARS = { int: '0123456789', r3: '0123456789.', r2: '0123456789.', pct: '0123456789.%', ip: '0123456789/' };
  O.table = async (img, words, forced, ocr) => {
    const P = RC.parse, G = RC.glyph, g = P.grid(words);
    if (!g) return null;
    const p = g.pitch, spots = P.colSpots(g);
    if (spots.length < 2) return null;
    const ys = [g.team, ...g.rows], half = Math.min(0.5, (spots[1].x - spots[0].x) / p / 2);
    // 숫자를 먼저 읽는다. 소수·정수·분수 같은 생김새가 어떤 지표인지 알려 주는 단서가 된다
    const inks = ys.map((y) => spots.map((s) => G.ink(img, s.x, y, p, half)));
    const raw = inks.map((r) => r.map((k) => G.read(k, '0123456789./%')));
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

    const rowOf = (i) => Object.fromEntries(cs.cols.map(({ k, x }) => {
      const j = spots.findIndex((s) => s.x === x), type = RC.FIELDS[cs.kind][k].type;
      const r = G.read(inks[i][j], CHARS[type]);
      if (!r) return [k, type === 'pct' ? { v: null, ok: true, conf: 100, alts: [] } : { v: null, ok: false, conf: 0, alts: [] }]; // 도루 성공률은 시도가 없으면 "-"
      const c = P.cell(r.text, type, i === 0);
      if (type === 'pct' && c.v === null) return [k, { v: null, ok: true, conf: 100, alts: [] }];
      return [k, { ...c, conf: r.conf, alts: [c.v] }];
    }));
    const rows = [];
    for (let i = 0; i < g.rows.length; i++) {
      const y = g.rows[i], v = rowOf(i + 1), cells = Object.values(v);
      // 화면 아래에 걸려 잘린 줄은 버린다. 구단 합계와 차이가 나므로 더 찍으라고 안내하게 된다
      if (i === g.rows.length - 1 && (y + p * 0.2 > img.height || cells.some((c) => !c.ok || c.conf < 72))) break;
      const own = words.filter((w) => w.x0 > g.x - p * 0.12 && w.x1 < g.x + p * 1.6 && (w.y0 + w.y1) / 2 - y > -p * 0.34 && (w.y0 + w.y1) / 2 - y < -p * 0.05).sort((a, b) => a.x0 - b.x0).map((w) => w.text).join('');
      let n = P.name(own);
      if (!n || !n.year || n.name.split("'")[0].length < 3) {
        const box = crop(img, { x0: g.x - p * 0.05, x1: g.x + p * 1.45, y0: y - p * 0.31, y1: y - p * 0.01 }, 60);
        const m = box && P.name((await ocr(box.c, '7')).text);
        if (m && (!n || (m.year && !n.year) || (m.year === n.year && m.name.length > n.name.length))) n = m;
      }
      rows.push({ name: n ? n.name : '', v });
    }
    if (!rows.length) return null;
    const team = rowOf(0), good = Object.values(team).filter((c) => c.ok && c.conf >= 60).length;
    return { kind: cs.kind, fields: cs.cols.map((c) => c.k), rows, team: good >= cs.cols.length / 2 ? team : null };
  };
})();