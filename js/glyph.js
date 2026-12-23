/* 게임 숫자 글꼴 전용 판독기.
   기록실 숫자는 어느 기기에서나 같은 글꼴이고 크기도 줄 간격에 비례한다.
   줄 간격을 100px로 맞춘 뒤, 숫자 견본(digits.js)을 이어 붙여 칸을 가장 잘 재현하는 문자열을 찾는다. */
(function () {
  const RC = (window.RC = window.RC || {});
  const G = (RC.glyph = {});
  const H = (G.H = 44); // 칸 높이 = 줄 간격의 0.44

  /* 칸을 잘라 잉크 농도(0~1) 배열로. 배경이 밝든 어둡든 글자가 1이 된다 */
  G.ink = (src, x, y, p, half = 0.5) => {
    const W = Math.round(half * 200), c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    const sx = x - p * half, sy = y - p * 0.22;
    g.fillStyle = '#808080';
    g.drawImage(src, sx, sy, p * half * 2, p * 0.44, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, v = new Float32Array(W * H), s = [];
    for (let i = 0; i < v.length; i++) { v[i] = d[i * 4 + 3] ? d[i * 4] : NaN; if (!isNaN(v[i])) s.push(v[i]); }
    if (s.length < v.length * 0.5) return null;
    s.sort((a, b) => a - b);
    const bg = s[s.length >> 1], lo = s[Math.floor(s.length * 0.005)], hi = s[Math.floor(s.length * 0.995)];
    const dark = bg - lo > hi - bg, span = dark ? bg - lo : hi - bg;
    if (span < 24) return null; // 빈 칸
    for (let i = 0; i < v.length; i++) { const k = isNaN(v[i]) ? 0 : (dark ? bg - v[i] : v[i] - bg) / span; v[i] = Math.max(0, Math.min(1, (k - 0.12) / 0.83)); }
    // 표 테두리처럼 위아래로 꽉 찬 띠가 칸 끝에 걸리면 지운다
    const full = (i) => { let m = 0; for (let j = 0; j < H; j++) m += v[j * W + i]; return m > H * 0.7; };
    for (const [from, dir] of [[W - 1, -1], [0, 1]]) {
      let edge = -1;
      for (let i = from, n = 0; n < W * 0.4; i += dir, n++) if (full(i)) edge = i;
      if (edge >= 0) for (let i = from; i !== edge + dir * 2; i += dir) for (let j = 0; j < H; j++) v[j * W + i] = 0;
    }
    return { v, W };
  };

  let T = null;
  G.load = (packed) => {
    T = Object.entries(packed).flatMap(([ch, { w, d }]) => [].concat(d).map((s) => {
      const v = Float32Array.from(s, (c) => parseInt(c, 36) / 35);
      return { ch, w, h: v.length / w, v };
    }));
  };

  /* 반환: { text, conf } conf는 재현 오차가 작을수록 100에 가깝다 */
  G.read = (cell, allow) => {
    if (!cell) return null;
    if (!T) G.load(RC.DIGITS);
    const { v, W } = cell, set = T.filter((t) => allow.includes(t.ch));
    let best = null;
    const h = set[0].h, mid = Math.round((H - h) / 2);
    for (let dy = -5; dy <= 5; dy++) {
      const top = mid + dy;
      if (top < 0 || top + h > H) continue;
      const blank = new Float32Array(W);
      let outside = 0, total = 0;
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const q = v[y * W + x] ** 2; total += q; if (y >= top && y < top + h) blank[x] += q; else outside += q; }
      const cost = new Float32Array(W + 1).fill(Infinity), from = new Array(W + 1);
      cost[0] = 0;
      for (let x = 0; x < W; x++) {
        if (cost[x] + blank[x] < cost[x + 1]) { cost[x + 1] = cost[x] + blank[x]; from[x + 1] = { x, ch: '' }; }
        if (blank[x] < 0.15 && (blank[x + 1] || 0) < 0.15) continue; // 빈 곳에서는 글자를 시작하지 않는다
        for (const t of set) {
          if (x + t.w > W) continue;
          let e = 1.2;
          for (let j = 0; j < h; j++) for (let i = 0; i < t.w; i++) { const q = v[(top + j) * W + x + i] - t.v[j * t.w + i]; e += q * q; }
          const n = x + t.w;
          if (cost[x] + e < cost[n]) { cost[n] = cost[x] + e; from[n] = { x, ch: t.ch }; }
        }
      }
      const c = cost[W] + outside;
      if (!best || c < best.c) {
        const out = []; let x = W, gap = 0;
        while (x > 0) { const f = from[x]; if (f.ch) { if (gap > 9 && out.length) out.unshift(' '); out.unshift(f.ch); gap = 0; } else gap++; x = f.x; }
        best = { c, total, text: out.join('') };
      }
    }
    return best && best.text ? { text: best.text, conf: Math.max(0, Math.round(100 * (1 - best.c / best.total))) } : null;
  };

})();
