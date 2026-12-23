/* 공유용 리포트 이미지 (가로 1080px PNG) */
(function () {
  const RC = (window.RC = window.RC || {});
  const S = RC.stats;
  const FONT = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const C = { bg: '#0f2a20', cell: '#17382b', line: '#2f5544', ink: '#f4f7f1', sub: '#a9c0b2', a: '#338ced', b: '#e76624', good: '#6fd39a', bad: '#ff9d8a' };

  RC.shareImage = async ({ team, season, an, a, b, sample }) => {
    if (document.fonts) await Promise.all([500, 700, 800].map((w) => document.fonts.load(`${w} 30px "Pretendard Variable"`, '가A1'))).catch(() => {});
    const cmp = b ? S.compare(a, b) : [], tough = b ? S.tough(a, b).bat : [];
    const list = b ? tough : [...a.bat].filter((p) => S.num(p.ops)).sort((x, y) => y.ops - x.ops).map((p) => ({ name: p.name, a: p.ops, level: p.level }));
    const rows = list.slice(0, 12);
    const hi = S.highlights(an.total, cmp);
    const W = 1080, M = 56, rowH = 58;
    const H = 330 + 96 + 5 * 60 + 110 + rows.length * rowH + 70 + Math.ceil(hi.length / 2) * 104 + 120;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const T = (s, x, y, size, o = {}) => {
      g.font = `${o.w || 500} ${size}px ${FONT}`; g.fillStyle = o.c || C.ink; g.textAlign = o.al || 'left'; g.textBaseline = 'middle';
      let t = String(s);
      if (o.max) while (g.measureText(t).width > o.max && t.length > 1) t = t.slice(0, -2) + '…';
      g.fillText(t, x, y);
    };
    const box = (x, y, w, h, c, r = 8) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    const rule = (y) => { g.fillStyle = C.line; g.fillRect(M, y, W - M * 2, 2); };

    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    T(team || '우리 구단', M, 92, 60, { w: 800, max: W - M * 2 });
    T(`랭킹 챌린지 ${season.id.replace(/-/g, '.')} ~ ${S.seasonEnd(season.id).slice(5).replace('-', '.')}${sample ? ' · 가상 샘플 데이터' : ''}`, M, 150, 28, { c: C.sub });
    const t = an.total;
    T(S.num(t.games) ? `${t.games}경기 ${t.w}승 ${t.d}무 ${t.l}패` : '승무패 미입력', M, 228, 46, { w: 700 });
    T([S.num(t.winp) ? `승률 ${S.pc(t.winp)}` : '', S.num(t.rank) ? `포인트 순위 ${S.int(t.rank)}위` : '', S.num(t.pts) ? `${S.int(t.pts)}점` : ''].filter(Boolean).join(' · '), M, 282, 30, { c: C.sub });

    let y = 330;
    rule(y); y += 48;
    const cA = 590, cB = 790, cD = W - M;
    T('팀 성적', M, y, 28, { w: 700, c: C.sub });
    T(a.label, cA, y, 28, { w: 700, al: 'right' });
    if (b) { T(b.label, cB, y, 28, { w: 700, al: 'right' }); T('변화', cD, y, 28, { w: 700, al: 'right', c: C.sub }); }
    y += 48;
    const delta = (p, q) => (S.num(p) && S.num(q) && p > 0 ? (q / p - 1) * 100 : null);
    for (const [name, get, fmt, up] of [
      ['OPS', (s) => s.batTeam.ops, S.r3, 1], ['경기당 득점', (s) => s.rg, S.r2, 1], ['경기당 홈런', (s) => s.hrg, S.r2, 1],
      ['ERA', (s) => s.pitTeam.era, S.r2, -1], ['WHIP', (s) => s.pitTeam.whip, S.r2, -1]]) {
      T(name, M, y + 30, 30);
      T(fmt(get(a)), cA, y + 30, 34, { w: 700, al: 'right' });
      if (b) {
        T(fmt(get(b)), cB, y + 30, 34, { w: 700, al: 'right' });
        const d = delta(get(a), get(b));
        T(d === null ? '–' : `${d >= 0 ? '▲' : '▼'}${Math.abs(d).toFixed(1)}%`, cD, y + 30, 30, { w: 700, al: 'right', c: d === null ? C.sub : d * up >= 0 ? C.good : C.bad });
      }
      y += 60;
    }
    y += 24; rule(y); y += 46;
    T(b ? '강한 상대에게 버틴 타자' : '선수별 OPS', M, y, 30, { w: 700 });
    if (b) {
      box(560, y - 9, 18, 18, C.a, 9); T(a.label, 588, y, 26, { c: C.sub });
      box(740, y - 9, 18, 18, C.b, 9); T(b.label, 768, y, 26, { c: C.sub });
    }
    y += 40;
    const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b || 0])) * 1.04;
    const x0 = 270, x1 = b ? 690 : 850, X = (v) => x0 + (v / max) * (x1 - x0);
    for (const r of rows) {
      const m = y + rowH / 2;
      T(r.name, M, m, 30, { w: 700, max: 200 });
      box(x0, m - 2, x1 - x0, 4, C.cell, 2);
      if (b) {
        box(Math.min(X(r.a), X(r.b)), m - 3, Math.abs(X(r.a) - X(r.b)), 6, C.line, 3);
        for (const [v, c] of [[r.a, C.a], [r.b, C.b]]) { g.fillStyle = C.bg; g.beginPath(); g.arc(X(v), m, 13, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(X(v), m, 10, 0, 7); g.fill(); }
        T(`${S.r3(r.a)} → ${S.r3(r.b)}`, 885, m, 26, { al: 'right', c: C.sub });
        T(S.pc(r.keep), W - M, m, 32, { w: 800, al: 'right' });
      } else { box(x0, m - 8, X(r.a) - x0, 16, C.a, 4); T(S.r3(r.a), W - M, m, 32, { w: 800, al: 'right' }); }
      y += rowH;
    }
    y += 30; rule(y); y += 30;
    hi.forEach((h, i) => {
      const w = (W - M * 2 - 16) / 2, x = M + (i % 2) * (w + 16), yy = y + (i >> 1) * 104;
      box(x, yy, w, 88, C.cell);
      T(h.k, x + 22, yy + 28, 24, { c: C.sub });
      T(h.name, x + 22, yy + 60, 32, { w: 700, max: 230 });
      T(h.v, x + w - 22, yy + 58, 28, { w: 700, al: 'right' });
    });
    T('컴프야V26 랭챌 분석기 (비공식) · 전날 점수로 매칭되어 뒤 구간일수록 강한 상대', M, H - 46, 22, { c: C.sub });
    return new Promise((ok) => cv.toBlob(ok, 'image/png'));
  };
})();
