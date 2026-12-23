/* OCR 단어 목록 -> 기록표. 이미지에는 손대지 않는 순수 함수만 둔다.
   word: { text, x0, y0, x1, y1, conf }
   기록실 표는 기기와 무관하게 비율이 같다. 줄 간격(pitch)을 1로 보면
   이름은 줄 중심보다 0.16 위, 구단명은 0.18 아래, 머리글은 구단 합계 줄보다 1 위에 있다. */
(function () {
  const RC = (window.RC = window.RC || {});
  const P = (RC.parse = {});
  const cx = (w) => (w.x0 + w.x1) / 2, cy = (w) => (w.y0 + w.y1) / 2, ht = (w) => w.y1 - w.y0;
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const HANGUL = /[가-힣]/, NUMERIC = /^[\d.,%/]+$/;

  P.lines = (words) => {
    const out = [];
    for (const w of [...words].sort((a, b) => cy(a) - cy(b))) {
      const l = out.find((o) => Math.abs(o.cy - cy(w)) < 0.5 * Math.min(o.h, Math.max(ht(w), o.h * 0.5)));
      if (l) { l.words.push(w); l.cy = l.words.reduce((s, q) => s + cy(q), 0) / l.words.length; l.h = Math.max(l.h, ht(w)); }
      else out.push({ words: [w], cy: cy(w), h: ht(w) });
    }
    out.forEach((l) => l.words.sort((a, b) => a.x0 - b.x0));
    return out;
  };

  /* ---------- 선수 이름: 이정후'22, 김민수S'22, 최창호 ---------- */
  const NAME = /([가-힣]{2,5})([A-Z])?(?:['’‘`´"”“*]{0,2}(\d{2})(?!\d))?/;
  P.name = (text) => {
    const m = String(text).replace(/\s/g, '').replace(/([가-힣])5(?=['’‘`´"”“*]\d{2}(?!\d))/, '$1S').match(NAME); // 김민수S'22의 S는 5로 읽히곤 한다
    return m ? { name: m[1] + (m[2] || '') + (m[3] ? `'${m[3]}` : ''), year: !!m[3] } : null;
  };

  /* 구단명은 선수 줄마다 같은 자리에 같은 글자로 되풀이된다. 어느 구단이든 되풀이되는 한글로 줄 간격을 잡는다 */
  P.club = (words) => {
    const groups = [];
    for (const w of words) {
      if (!/^[가-힣]{2,}$/.test(w.text) || ht(w) < 8) continue;
      const q = groups.find((o) => o[0].text === w.text && Math.abs(o[0].x0 - w.x0) < ht(w) * 0.8);
      if (q) q.push(w); else groups.push([w]);
    }
    const q = groups.sort((a, b) => b.length - a.length || b[0].x0 - a[0].x0)[0];
    if (!q || q.length < 4) return null;
    const ys = q.map(cy).sort((a, b) => a - b), d = ys.slice(1).map((y, i) => y - ys[i]).filter((v) => v > 12);
    if (d.length < 3) return null;
    const unit = Math.min(...d), pitch = median(d.map((v) => v / Math.round(v / unit)));
    if (d.some((v) => Math.abs(v / pitch - Math.round(v / pitch)) > 0.12)) return null; // 간격이 들쭉날쭉하면 표가 아니다
    // 이름은 구단명보다 0.34 위에 있다. 줄마다 가장 왼쪽 글자를 모아 이름이 시작하는 자리를 구한다
    const lefts = q.map((c) => words.filter((w) => HANGUL.test(w.text) && cx(w) > c.x0 - pitch * 1.6 && cx(w) < c.x0 + pitch && Math.abs(cy(w) - cy(c) + pitch * 0.35) < pitch * 0.13).map((w) => w.x0)).filter((l) => l.length).map((l) => Math.min(...l));
    if (lefts.length < 2) return null;
    const rows = [];
    for (let i = 0, n = Math.round((ys[ys.length - 1] - ys[0]) / pitch); i <= n; i++) {
      const y = ys[0] + ((ys[ys.length - 1] - ys[0]) * i) / n, hit = ys.find((v) => Math.abs(v - y) < pitch * 0.12);
      rows.push((hit ?? y) - pitch * 0.185);
    }
    return { x: median(lefts), pitch, rows };
  };

  /* 표의 뼈대: 이름 위치, 줄 간격, 줄 중심 */
  P.grid = (words) => {
    const found = [];
    // 한글 이름은 "이 정 후 '22"처럼 쪼개져 읽힌다. 따옴표+연도로 끝나는 짧은 묶음을 찾는다
    const yearEnd = /^['’‘`´"”“]\s?\d{2}$/;
    for (const loose of [false, true]) for (const w of loose && found.length >= 3 ? [] : words) {
      const t = w.text.replace(/\s/g, '');
      if (loose ? !/^\d{2}$/.test(t) : false) continue;
      if (/[가-힣]{2,5}[A-Z]?['’‘`´"”“]\d{2}$/.test(t)) { found.push({ x: w.x0, y: cy(w) }); continue; }
      if (!loose && !yearEnd.test(t)) continue;
      const h = Math.max(ht(w), 14);
      const run = words.filter((q) => q !== w && /^[가-힣]{1,5}[A-Z]?$/.test(q.text) && Math.abs(cy(q) - cy(w)) < h * 1.1 && q.x0 < w.x0 && w.x0 - q.x0 < h * 9).sort((a, b) => b.x0 - a.x0);
      let edge = w.x0, x = null, n = 0;
      for (const q of run) { if (edge - q.x1 > h * 0.9 || n >= 5) break; x = q.x0; edge = q.x0; n += q.text.length; }
      if (n >= 2) found.push({ x, y: cy(w) });
    }
    const club = P.club(words);
    const x = club ? club.x : median(found.map((f) => f.x));
    const names = found.sort((a, b) => a.y - b.y);
    let pitch = club ? club.pitch : 0;
    if (!club) {
      if (names.length < 2) return null;
      const diffs = names.slice(1).map((f, i) => f.y - names[i].y).filter((d) => d > 12).sort((a, b) => a - b);
      if (!diffs.length) return null;
      const unit = diffs[Math.floor(diffs.length / 4)];
      pitch = median(diffs.map((d) => d / Math.max(1, Math.round(d / unit))));
      // 연도가 없는 이름이 섞이면 간격이 두 배로 잡힐 수 있어 숫자 줄 간격으로 바로잡는다
      const nl = P.lines(words.filter((w) => NUMERIC.test(w.text) && /\d/.test(w.text) && w.x0 > x + 60)).filter((l) => l.words.length >= 2 && l.cy > names[0].y - 10).map((l) => l.cy);
      const nd = median(nl.slice(1).map((y, i) => y - nl[i]).filter((d) => d > 20));
      if (nd && Math.round(pitch / nd) >= 2) pitch /= Math.round(pitch / nd);
    }
    const on = names.filter((f) => Math.abs(f.x - x) < pitch * 0.35);
    if (!club && on.length < 2) return null;

    const nums = words.filter((w) => NUMERIC.test(w.text) && /\d/.test(w.text) && w.x0 > x + pitch * 1.6 && w.x1 < x + pitch * 6.6);
    const lines = P.lines(nums).map((l) => ({ y: median(l.words.map(cy)), n: l.words.length, len: l.words.reduce((s, w) => s + w.text.length, 0) }));
    const near = (y, tol) => lines.filter((l) => Math.abs(l.y - y) < pitch * tol).sort((a, b) => b.n - a.n)[0];
    let ys;
    if (club) ys = club.rows.map((y) => { const l = near(y, 0.12); return l && l.n >= 2 ? l.y : y; });
    else {
      const off = median(on.map((f) => near(f.y + pitch * 0.16, 0.25)).map((l, i) => (l ? l.y - on[i].y : pitch * 0.16)));
      ys = [on[0].y + off];
      for (const f of on.slice(1)) {
        const steps = Math.round((f.y + off - ys[ys.length - 1]) / pitch), from = ys[ys.length - 1];
        for (let i = 1; i <= steps; i++) ys.push(from + ((f.y + off - from) * i) / steps);
      }
    }
    const named = (y) => words.filter((w) => HANGUL.test(w.text) && w.x0 > x - pitch * 0.2 && w.x1 < x + pitch * 1.6 && Math.abs(cy(w) - y) < pitch * 0.3).map((w) => w.text).join('').length >= 3;
    for (;;) {
      const y = ys[ys.length - 1] + pitch, l = near(y, 0.3);
      if (l) ys.push(l.y); else if (named(y)) ys.push(y); else break;
    }
    // 위로 올라가며 남은 선수 줄과 구단 합계 줄을 찾는다. 선수 줄은 이름(위)과 구단명(아래) 두 줄이고, 합계 줄은 구단명이 가운데 한 줄이다
    const up = [];
    let team = null;
    const has = (y, lo, hi) => words.some((w) => HANGUL.test(w.text) && cx(w) > x - pitch * 0.4 && cx(w) < x + pitch * 1.6 && cy(w) - y > pitch * lo && cy(w) - y < pitch * hi);
    const center = (y) => has(y, -0.07, 0.07), player = (y) => has(y, 0.1, 0.32) && !center(y);
    const head = (y) => words.some((w) => /^[선션서]?수$|^[선션]$|순위/.test(w.text) && Math.abs(cy(w) - y) < pitch * 0.2);
    const line = (y) => { const l = near(y, 0.3); return l && l.n >= 2 && l.len >= 4 ? l.y : null; }; // 머리글 글자가 숫자 하나로 잘못 읽힌 줄은 제외
    // 합계 줄은 머리글 바로 아래에 고정돼 있고 선수 줄만 스크롤된다. 머리글이 한 칸 위에 있는 숫자 줄이 합계 줄이다
    const titled = (y) => { // 이름 칸의 "수"는 선수 이름(김민수)일 수도 있어, 숫자 열 위의 지표 이름을 꼭 본다
      const n = words.filter((w) => /[가-힣A-Z]/.test(w.text) && w.text.length > 1 && cx(w) > x + pitch * 1.8 && cx(w) < x + pitch * 6.2 && Math.abs(cy(w) - y) < pitch * 0.2).length;
      return n >= 2 || (n === 1 && head(y));
    };
    // 구단명이 가운데 있는 줄이 먼저다. 못 읽었으면, 위쪽 탭 글자에 걸린 줄이 있을 수 있어 가장 아래 줄을 고른다
    const under = lines.filter((l) => l.n >= 2 && l.len >= 4 && titled(l.y - pitch)).sort((a, b) => b.y - a.y);
    const fixed = under.find((l) => center(l.y) && !head(l.y)) || under[0];
    if (fixed) {
      const open = fixed.y + pitch * 0.62; // 이보다 위에 있는 선수 줄은 숫자가 합계 줄 밑에 가려진다
      ys = ys.filter((y) => y > open);
      while (ys.length) {
        const y = (near(ys[0] - pitch, 0.2) || { y: ys[0] - pitch }).y;
        if (y <= open) break;
        ys.unshift(y);
      }
      if (ys.length) return { x, pitch, team: fixed.y, guess: false, rows: ys, top: fixed.y, nums };
      return null;
    }
    for (;;) {
      const y0 = up[0] ?? ys[0], hit = line(y0 - pitch * 1.03), y = hit ?? y0 - pitch;
      if (center(y)) { team = head(y) && up.length ? up.shift() : head(y) ? null : y; break; } // 머리글까지 올라왔으면 그 바로 아래가 합계 줄이다
      // 0만 있는 줄은 숫자를 통째로 놓치기도 한다. 구단명이 있거나 한 칸 더 위가 표의 줄이면 이 줄도 있는 것으로 본다
      if (hit === null && !player(y) && !(line(y - pitch) !== null && (center(y - pitch) || player(y - pitch)))) break;
      up.unshift(y);
    }
    // 구단명을 못 읽었으면, 그 위로 선수 줄이 하나도 없는 첫 줄을 합계로 본다
    if (team === null) for (let i = up.length - 1; i >= 0; i--) if (!up.slice(0, i + 1).some(player)) { team = up[i]; up.splice(0, i + 1); break; }
    let guess = false;
    if (team === null) { team = (up[0] ?? ys[0]) - pitch * 0.975; guess = true; } // 못 읽었으면 있어야 할 자리를 넘겨 준다
    return { x, pitch, team, guess, rows: [...up, ...ys], top: team ?? up[0] ?? ys[0], nums };
  };

  /* ---------- 머리글 ---------- */
  const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9가-힣/|\\%]/g, '').replace(/8/g, 'B').replace(/0/g, 'O').replace(/[|1]/g, 'I').replace(/\\/g, '/').replace(/^특|특(?=점)/g, '득');
  const labels = {};
  for (const kind of ['bat', 'pit']) labels[kind] = Object.entries(RC.FIELDS[kind]).flatMap(([k, f]) => f.labels.map((l) => ({ k, l: norm(l) }))).sort((a, b) => b.l.length - a.l.length);
  const oneOff = (a, b) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length <= 1;
  // 자모 단위로 견준다. "타을"과 "타율"은 거의 같은 글자다
  const jamo = (s) => s.normalize('NFD');
  const lev = (a, b) => {
    let r = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); r = n; }
    return r[b.length];
  };
  /* 지난 기록에 있던 선수와 이어 준다. gone: 이번에 안 보이는 선수들. 연도가 다르면 다른 카드이므로 잇지 않는다 */
  P.relink = (rows, prev) => {
    const names = new Set(rows.map((r) => r.name)), gone = prev.filter((p) => !names.has(p.name));
    const fresh = rows.filter((r) => !prev.some((p) => p.name === r.name));
    const yr = (n) => n.split("'")[1] || '', root = (n) => n.split("'")[0];
    const grew = (r, p) => !['g', 'ab', 'h', 'ip', 'so'].some((k) => typeof r[k] === 'number' && typeof p[k] === 'number' && r[k] < p[k]);
    const take = (r, p) => { r.name = p.name; gone.splice(gone.indexOf(p), 1); fresh.splice(fresh.indexOf(r), 1); };
    for (const r of [...fresh]) {
      if (r.name.startsWith('이름 확인')) continue;
      const c = gone.filter((p) => (!yr(r.name) || !yr(p.name) || yr(r.name) === yr(p.name)) && grew(r, p)).map((p) => { const a = jamo(root(r.name)), b = jamo(root(p.name)); return { p, s: 1 - lev(a, b) / Math.max(a.length, b.length) }; }).sort((a, b) => b.s - a.s);
      if (c[0] && c[0].s >= 0.5 && (!c[1] || c[0].s - c[1].s > 0.15)) take(r, c[0].p);
    }
    const anon = fresh.filter((r) => r.name.startsWith('이름 확인'));
    if (anon.length === 1 && gone.length === 1 && grew(anon[0], gone[0])) take(anon[0], gone[0]);
    // 거꾸로 지난 기록에서 이름을 못 읽었던 선수. 맞는 사람이 한 명뿐이면 저장할 때 지난 기록의 이름을 채운다
    const lost = gone.filter((q) => q.name.startsWith('이름 확인'));
    const fit = lost.length === 1 ? fresh.filter((r) => !r.name.startsWith('이름 확인') && grew(r, lost[0])) : [];
    if (fit.length === 1) fit[0]._was = lost[0].name;
  };
  const labelSim = (text, kind, k) => {
    const t = norm(text); if (!t) return 0;
    return Math.max(...labels[kind].filter((q) => q.k === k).map((q) => {
      if (q.l === t) return 1.2;
      const a = jamo(t), b = jamo(q.l), s = 1 - lev(a, b) / Math.max(a.length, b.length);
      return q.l.length >= 2 && t.includes(q.l) ? Math.max(s, 0.85) : s;
    }));
  };
  const shape = (texts, type) => {
    // 그 열에서 읽힌 숫자의 생김새가 지표 형식과 맞는가 (-1 ~ 1)
    if (!texts.length) return 0;
    const ok = (t) => type === 'int' ? /^\d{1,5}$/.test(t) : type === 'r3' ? /^\d{1,2}[.,]\d{3}$/.test(t) : type === 'r2' ? /^\d{1,2}[.,]\d{2}$/.test(t) : type === 'pct' ? /^\d{1,3}[.,]\d{1,2}%?$/.test(t) : /\/|^\d{1,5}$/.test(t);
    return (texts.filter(ok).length / texts.length) * 2 - 1;
  };

  /* 표에 보이는 열의 위치. 열 간격은 줄 간격의 약 1.04배로 일정하다 */
  P.colSpots = (g) => {
    const groups = [];
    for (const w of [...g.nums].sort((a, b) => cx(a) - cx(b))) {
      if (w.y0 < g.top - g.pitch * 0.4) continue;
      const q = groups[groups.length - 1];
      if (q && cx(w) - median(q.map(cx)) < g.pitch * 0.42) q.push(w); else groups.push([w]);
    }
    const good = groups.filter((q) => q.length >= Math.max(2, g.rows.length * 0.3));
    if (!good.length) return [];
    const spots = good.map((q) => ({ x: median(q.map(cx)), texts: q.map((w) => w.text) }));
    const gaps = spots.slice(1).map((s, i) => s.x - spots[i].x);
    const unit = g.pitch * 1.04, step = gaps.length ? median(gaps.map((d) => d / Math.max(1, Math.round(d / unit)))) : unit;
    const base = [...spots].sort((a, b) => b.texts.length - a.texts.length)[0], out = [];
    for (let i = -6; i <= 6; i++) {
      const x = base.x + i * step;
      if (x < g.x + g.pitch * 2.1 || x > g.x + g.pitch * 5.95) continue;
      const s = spots.find((q) => Math.abs(q.x - x) < step * 0.35);
      out.push(s || { x, texts: [], guess: true });
    }
    return out;
  };

  /* heads: 열마다 읽은 머리글 후보 글자들. 열은 항상 정해진 순서로 이어지므로 통째로 맞춰 본다 */
  P.assign = (spots, heads, forced) => {
    const all = [];
    for (const kind of ['bat', 'pit']) {
      const order = RC.ORDER[kind];
      for (let s = -1; s < order.length; s++) {
        let score = 0, sim = 0;
        spots.forEach((sp, i) => {
          const k = order[s + i];
          if (!k) { score -= sp.guess ? 0.2 : 2; return; }
          const m = Math.max(0, ...heads[i].map((t) => labelSim(t, kind, k)));
          sim += m; score += m * 2 + shape(sp.texts, RC.FIELDS[kind][k].type);
        });
        if (forced && (forced.kind !== kind || order[s + spots.findIndex((q) => !q.guess)] !== forced.fields[0])) continue;
        all.push({ kind, s, score, sim });
      }
    }
    all.sort((a, b) => b.score - a.score);
    const [a, b] = all;
    if (!a || (!forced && (a.sim < 0.9 || (b && a.score - b.score < (a.sim < 1.5 ? 0.8 : 0.35))))) return null;
    return { kind: a.kind, cols: spots.map((sp, i) => ({ k: RC.ORDER[a.kind][a.s + i], x: sp.x, guess: sp.guess })).filter((c) => c.k) };
  };
  /* ---------- 숫자 칸. 소수점은 자주 사라지므로 지표 형태로 되살린다 ---------- */
  P.cell = (text, type, isTeam) => {
    const raw = String(text || '').trim();
    if (type === 'ip') {
      // 분수는 1/3과 2/3뿐이라 "5671/3"처럼 붙어 읽혀도 567⅓로 되돌릴 수 있다
      const m = raw.match(/^(\d*?)\s*([12])\s*\/\s*3$/);
      if (m) return { v: +(m[1] || 0) * 3 + +m[2], ok: true };
      const v = RC.stats.parseIp(raw);
      if (v !== null && v > 3000) { // 1000이닝을 넘으면 빗금을 놓친 분수("81 1/3" → 8113)인지 본다
        const q = raw.match(/^(\d+)([12])3$/);
        if (q && !isTeam) return { v: +q[1] * 3 + +q[2], ok: true };
        return { v, ok: !!isTeam && !q };
      }
      if (v !== null) return { v, ok: true };
      return { v: null, ok: false };
    }
    let t = raw.replace(/\s/g, '').replace(/[OoQD]/g, '0').replace(/[lI|]/g, '1').replace(/%/g, '');
    if (type === 'int') { t = t.replace(/[.,]/g, ''); return /^\d+$/.test(t) ? { v: +t, ok: true } : { v: null, ok: false }; }
    t = t.replace(/,/g, '.');
    if (!/^\d*\.?\d+$/.test(t)) return { v: null, ok: false };
    if (type === 'pct') {
      if (!t.includes('.') && +t > 100) t = `${t.slice(0, -1)}.${t.slice(-1)}`;
      t = t.replace(/(\.\d)\d$/, '$1'); // % 기호가 숫자로 붙은 경우
      return { v: +t, ok: +t <= 100 && t.includes('.') };
    }
    const dp = type === 'r3' ? 3 : 2;
    if (t.includes('.')) return { v: +t, ok: t.split('.')[1].length === dp };
    if (t.length < dp) return { v: +t, ok: false };
    return { v: +t / 10 ** dp, ok: t.length === dp + 1 };
  };

  /* 압축파일이나 폴더 이름의 날짜. "12월 14-20일"은 20일까지로 본다. 반환: { date } 또는 { day: 0~6 } */
  P.dateHint = (name, now = new Date()) => {
    const t = String(name), make = (y, m, d) => { const q = new Date(y, m - 1, d); return q.getMonth() === m - 1 && q <= now ? RC.stats.toIso(q) : null; };
    const near = (m, d) => make(now.getFullYear(), m, d) || make(now.getFullYear() - 1, m, d);
    let m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일?(?:\s*[-~]\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2}))?/);
    if (m) { const date = near(+(m[3] || m[1]), +(m[4] || m[2])); if (date) return { date }; }
    if (!/kakaotalk/i.test(t)) { // 카카오톡 파일 이름의 날짜는 받은 날이다
      const all = [...t.matchAll(/(20\d\d)[-._]?(\d\d)[-._]?(\d\d)(?!\d)/g)].pop(), date = all && make(+all[1], +all[2], +all[3]);
      if (date) return { date };
      m = t.match(/(?:^|[^\d.])(\d{1,2})[-._](\d{1,2})(?![\d])/);
      if (m) { const q = near(+m[1], +m[2]); if (q) return { date: q }; }
    }
    m = t.match(/([월화수목금토일])요일/);
    return m ? { day: RC.DAYS.indexOf(m[1]) } : null;
  };

  /* ---------- 로비 ---------- */
  P.total = (words) => {
    const m = P.lines(words).map((l) => l.words.map((w) => w.text).join('')).join('\n').match(/통합랭킹[^\d\n]{0,6}(\d[\d,.]*)위/);
    return m ? +m[1].replace(/\D/g, '') : null;
  };
  /* "시즌 기간 12.14 08:00 ~ 12.21 00:00"에서 시즌이 시작한 월요일을 찾는다. 연도는 안 나오므로, 그날이 월요일인 가장 가까운 지난해까지만 본다 */
  P.period = (text, now = new Date()) => {
    const flat = String(text).replace(/\s/g, '').replace(/[Oo]/g, '0');
    for (const [re, back] of [[/(\d{1,2})[.,](\d{2})0?8:?00/g, 0], [/~(\d{1,2})[.,](\d{2})00:?00/g, 7]]) for (const m of flat.matchAll(re)) for (const y of [now.getFullYear(), now.getFullYear() - 1]) {
      const d = new Date(y, +m[1] - 1, +m[2] - back);
      if (+m[1] >= 1 && +m[1] <= 12 && d.getDay() === 1 && d <= now && now - d < 340 * 864e5) return RC.stats.toIso(d);
    }
    return null;
  };
  P.lobby = (words) => {
    const flat = P.lines(words).map((l) => l.words.map((w) => w.text).join('')).join('\n');
    const n = (m) => (m ? +m[1].replace(/\D/g, '') : null);
    const rec = flat.match(/(\d{1,4})승\D{0,2}(?:(\d{1,4})무\D{0,2})?(\d{1,4})패/);
    if (!rec) return null;
    const out = {
      w: +rec[1], d: rec[2] ? +rec[2] : 0, l: +rec[3],
      pts: n(flat.match(/포인트[^\d\n]{0,4}(\d[\d,.]*)/)),
      rank: n(flat.match(/(\d[\d,.]*)위[^\d\n]*포인트/) || flat.match(/포인트[^\n]*\n\D{0,4}(\d[\d,.]*)위/)),
      total: P.total(words),
    };
    const pct = flat.match(/\((\d{1,3}\.\d)%\)/); // 게임이 보여 주는 승률로 승패를 검산한다
    if (pct && out.w + out.l > 0 && Math.abs((out.w / (out.w + out.l)) * 100 - +pct[1]) > 0.11) out.warn = true;
    return out;
  };

  /* ---------- 여러 장 합치기 ---------- */
  const base = (n) => n.split("'")[0];
  P.merge = (tables, known) => {
    const out = { bat: [], pit: [], team: { bat: {}, pit: {} } };
    for (const kind of ['bat', 'pit']) {
      const ts = tables.filter((t) => t && t.kind === kind).map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r })) }));
      P.vote(ts, known[kind] || []);
      const count = new Map((known[kind] || []).map((n) => [n, 3]));
      ts.forEach((t) => t.rows.forEach((r) => r.name && count.set(r.name, (count.get(r.name) || 0) + 1)));
      const together = (a, b) => ts.some((t) => t.rows.some((r) => r.name === a) && t.rows.some((r) => r.name === b));
      const yr = (n) => n.split("'")[1] || '';
      const alias = new Map(), canon = [];
      for (const [n] of [...count].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)) {
        const hit = canon.find((c) => {
          if (together(c, n)) return false;
          if (base(c) === base(n)) return !yr(c) || !yr(n); // 연도를 못 읽은 같은 이름. 연도가 다르면 다른 카드
          if (yr(c) && yr(c) === yr(n) && base(n).length >= 2 && base(c).endsWith(base(n))) return true; // 선수 그림에 첫 글자가 가린 경우
          return base(n).length >= 3 && oneOff(base(c), base(n)) && (yr(c) === yr(n) || !yr(n)) && count.get(c) > count.get(n);
        });
        if (hit) alias.set(n, hit); else canon.push(n);
      }
      const put = (p, k, c) => {
        const rank = (q) => (q.v === null ? -1 : (q.ok ? 1000 : 0) + q.conf);
        const old = p._c[k];
        if (!old) { p._c[k] = { ...c }; return; }
        const alts = [...new Set([...(old.alts || []), ...(c.alts || [])])];
        const clash = old.v !== null && c.v !== null && old.v !== c.v && old.ok && c.ok;
        if (rank(c) > rank(old)) p._c[k] = { ...c };
        if (clash) p._c[k].clash = true;
        p._c[k].alts = alts;
      };
      const players = new Map(), team = { _c: {} };
      let anon = 20;
      ts.forEach((t) => {
        t.rows.forEach((r) => {
          const name = r.name ? alias.get(r.name) || r.name : `이름 확인 ${++anon}`;
          if (!players.has(name)) players.set(name, { name, _c: {}, _face: { at: r.at, s: t.src } });
          t.fields.forEach((k) => put(players.get(name), k, { ...r.v[k], s: t.src }));
        });
        if (t.team) t.fields.forEach((k) => put(team, k, t.team[k]));
      });
      // 이름을 못 읽은 줄: 그 화면의 지표만 비어 있는 선수가 한 명뿐이면 그 선수의 기록이다
      for (const [n, a] of [...players]) {
        if (!n.startsWith('이름 확인')) continue;
        const ks = Object.keys(a._c), fit = [...players.values()].filter((q) => q !== a && !q.name.startsWith('이름 확인') && !ks.some((k) => k in q._c));
        if (fit.length === 1) { Object.assign(fit[0]._c, a._c); players.delete(n); }
      }
      out[kind] = [...players.values()].map((p) => {
        const q = { name: p.name, _low: {}, _alts: {}, _at: {}, _face: p._face };
        for (const [k, c] of Object.entries(p._c)) { q[k] = c.v; q._alts[k] = c.alts || []; if (c.at) q._at[k] = { at: c.at, s: c.s }; if (c.clash || !c.ok || c.conf < 70) q._low[k] = true; }
        return q;
      });
      for (const [k, c] of Object.entries(team._c)) if (c.v !== null && c.ok && c.conf >= 60) out.team[kind][k] = c.v;
      P.settle(out[kind], out.team[kind], kind);
      out[kind].forEach((p) => delete p._alts);
    }
    return out;
  };

  /* 줄 순서가 같은 화면끼리는 같은 줄 = 같은 선수. 이름 판독이 엇갈리면 다수결로 정한다 */
  P.vote = (ts, known) => {
    const same = (a, b) => a.name && a.name === b.name;
    const match = (a, b) => { const n = Math.min(a.rows.length, b.rows.length); return a.rows.slice(0, n).filter((r, i) => same(r, b.rows[i])).length >= Math.max(2, n * 0.4); };
    const plan = ts.map((t) => {
      const peers = ts.filter((q) => q === t || match(t, q));
      return t.rows.map((r, i) => {
        const c = new Map();
        for (const q of peers) if (q.rows[i] && q.rows[i].name) { const n = q.rows[i].name; c.set(n, (c.get(n) || 0) + 1); }
        const top = [...c].map(([n, k]) => ({ n, s: k + (known.includes(n) ? 5 : 0) + (n.includes("'") ? 0.6 : 0) + n.length * 0.05 })).sort((a, b) => b.s - a.s)[0];
        return top ? top.n : peers.length > 1 ? `이름 확인 ${i + 1}` : '';
      });
    });
    ts.forEach((t, ti) => t.rows.forEach((r, i) => {
      const n = plan[ti][i];
      if (n && n !== r.name && !t.rows.some((q) => q !== r && q.name === n)) r.name = n;
    }));
  };

  /* 구단 합계로 검산. 합이 맞으면 흐린 칸도 확정하고, 안 맞으면 칸마다 읽힌 후보를 바꿔 가며
     합계가 정확히 맞는 조합을 찾는다. 답이 하나뿐일 때만 고친다 */
  P.settle = (rows, team, kind) => {
    for (const k of RC.SUMS[kind]) {
      if (typeof team[k] !== 'number' || !rows.length) continue;
      const clear = () => rows.forEach((r) => delete r._low[k]);
      const empty = rows.filter((r) => typeof r[k] !== 'number');
      const need = team[k] - rows.reduce((a, r) => a + (r[k] || 0), 0);
      if (!empty.length && need === 0) { clear(); continue; }
      const moves = rows.flatMap((r) => (r._alts[k] || []).filter((v) => v !== r[k]).map((v) => ({ r, v, d: v - (r[k] || 0) })));
      const fits = (set) => set.reduce((a, m) => a + m.d, 0) === need && empty.every((e) => set.some((m) => m.r === e));
      let sols = moves.filter((m) => fits([m])).map((m) => [m]);
      if (!sols.length) for (let i = 0; i < moves.length; i++) for (let j = i + 1; j < moves.length; j++) if (moves[i].r !== moves[j].r && fits([moves[i], moves[j]])) sols.push([moves[i], moves[j]]);
      if (sols.length === 1) { sols[0].forEach((m) => (m.r[k] = m.v)); clear(); continue; }
      // 타자 한 칸만 비었으면 합계로 채우되, 다른 칸의 오독이 떠넘겨졌을 수 있어 확인 표시는 남긴다
      if (kind === 'bat' && rows.length >= 9 && empty.length === 1 && need >= 0 && !empty[0].name.startsWith('이름 확인')) { empty[0][k] = need; empty[0]._low[k] = true; }
    }
  };
})();