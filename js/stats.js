/* 누적 기록 차감과 지표 계산. 화면과 무관한 순수 함수만 둔다. */
(function () {
  const RC = (window.RC = window.RC || {});
  const S = (RC.stats = {});
  const num = (v) => typeof v === 'number' && isFinite(v);
  const div = (a, b) => (num(a) && num(b) && b > 0 ? a / b : null);
  const z = (v) => (num(v) ? v : 0);

  /* ---------- 날짜 ---------- */
  const toDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  S.toIso = toIso;
  S.dayIndex = (iso) => (toDate(iso).getDay() + 6) % 7; // 월=0
  S.seasonOf = (iso) => { const d = toDate(iso); d.setDate(d.getDate() - S.dayIndex(iso)); return toIso(d); };
  S.seasonEnd = (id) => { const d = toDate(id); d.setDate(d.getDate() + 6); return toIso(d); };

  /* ---------- 이닝 (아웃 수) ---------- */
  S.parseIp = (text) => {
    let t = String(text).trim().replace(/,/g, '');
    if (!t) return null;
    t = t.replace(/⅓/, ' 1/3').replace(/⅔/, ' 2/3').trim();
    let m = t.match(/^(\d+)\s+([12])\s*\/\s*3$/);
    if (m) return +m[1] * 3 + +m[2];
    m = t.match(/^([12])\s*\/\s*3$/);
    if (m) return +m[1];
    m = t.match(/^(\d+)(?:\.(\d+))?$/);
    if (!m) return null;
    const frac = m[2] || '0';
    const outs = /^0+$/.test(frac) ? 0 : /^(1|3\d*)$/.test(frac) ? 1 : /^(2|6\d*|7)$/.test(frac) ? 2 : null;
    return outs === null ? null : +m[1] * 3 + outs;
  };
  S.fmtIp = (outs) => (num(outs) ? `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}` : '–');
  S.editIp = (outs) => (num(outs) ? (outs % 3 ? `${Math.floor(outs / 3)}.${outs % 3}` : String(outs / 3)) : '');

  /* ---------- 간편 모드 보정 ----------
     볼넷 화면이 없어도 누적 출루율·타수·안타가 있으면 사사구 수를 역산할 수 있다. */
  /* 투수는 자책점·탈삼진 화면이 빠져도 ERA·K/9·BB/9·HR/9·WHIP과 이닝으로 개수를 되돌린다 */
  const restore = (p) => {
    if (!num(p.ip) || p.ip <= 0) return p;
    const q = { ...p, _r: [] }, set = (k, v) => { if (!num(q[k]) && num(v)) { q[k] = Math.max(0, Math.round(v)); q._r.push(k); } };
    const per9 = (v) => (num(v) ? (v * p.ip) / 27 : null);
    set('er', per9(p.era)); set('so', per9(p.k9)); set('bb', per9(p.bb9)); set('hra', per9(p.hr9));
    if (num(p.whip) && num(q.bb)) set('ha', (p.whip * p.ip) / 3 - q.bb);
    return q._r.length ? q : p;
  };
  S.normalize = (p, kind) => {
    if (kind === 'pit') return restore(p);
    if (kind !== 'bat' || num(p.bb) || !num(p.obp) || !num(p.ab) || !num(p.h) || p.obp >= 1) return p;
    const walks = Math.max(0, Math.round((p.obp * p.ab - p.h) / (1 - p.obp)));
    return { ...p, bb: walks, hbp: 0, sf: 0, est: true };
  };

  /* ---------- 차감 ---------- */
  S.diffPlayer = (cur, prev, kind) => {
    const c = S.normalize(cur, kind);
    const p = prev ? S.normalize(prev, kind) : null;
    const out = { name: cur.name, est: !!(c.est || (p && p.est)), bad: [] };
    for (const k of RC.RAW[kind]) {
      if (!num(c[k])) { out[k] = null; continue; }
      if (!p) { out[k] = c[k]; continue; }
      if (!num(p[k])) { out[k] = null; continue; }
      const d = c[k] - p[k];
      if (d < 0) {
        // 비율에서 되돌린 개수는 반올림 때문에 조금 어긋날 수 있다
        if ([c, p].some((q) => q._r && q._r.includes(k)) && d >= -2) { out[k] = 0; continue; }
        // 역산한 사사구는 반올림 때문에 1~2 정도 음수가 나올 수 있다
        out[k] = out.est && (k === 'bb' || k === 'hbp') ? 0 : null;
        if (out[k] === null) out.bad.push(k);
      } else out[k] = d;
    }
    return out;
  };

  /* ---------- 지표 ---------- */
  S.batRates = (x) => {
    const pa = num(x.ab) && num(x.bb) ? x.ab + x.bb + z(x.hbp) + z(x.sf) : null;
    const tb = [x.h, x.d2, x.d3, x.hr].every(num) ? x.h + x.d2 + 2 * x.d3 + 3 * x.hr : null;
    const avg = div(x.h, x.ab);
    const slg = div(tb, x.ab);
    const obp = pa === null || !num(x.h) ? null : div(x.h + x.bb + z(x.hbp), pa);
    const xbh = [x.d2, x.d3, x.hr].every(num) ? x.d2 + x.d3 + x.hr : null;
    const per100 = (v) => { const r = div(v, pa); return r === null ? null : r * 100; };
    return {
      pa, tb, avg, obp, slg,
      ops: obp === null || slg === null ? null : obp + slg,
      iso: slg === null || avg === null ? null : slg - avg,
      babip: [x.h, x.hr, x.ab, x.so].every(num) ? div(x.h - x.hr, x.ab - x.so - x.hr + z(x.sf)) : null,
      bbp: x.est ? null : per100(x.bb), kp: per100(x.so), bbk: x.est ? null : div(x.bb, x.so),
      hrp: per100(x.hr), xbhp: per100(xbh), rbi100: per100(x.rbi), r100: per100(x.r),
      rispavg: div(x.risph, x.rispab), gidp100: per100(x.gidp),
    };
  };
  S.pitRates = (x, team) => {
    const per9 = (v) => (num(v) && num(x.ip) && x.ip > 0 ? (v * 27) / x.ip : null);
    return {
      era: per9(x.er),
      whip: num(x.bb) && num(x.ha) ? div((x.bb + x.ha) * 3, x.ip) : null,
      k9: per9(x.so), bb9: per9(x.bb), hr9: per9(x.hra), h9: per9(x.ha),
      kbb: div(x.so, x.bb),
      ipg: num(x.ip) ? div(x.ip / 3, x.g) : null,
      rpg: div(x.ra, x.g),
      app: team ? div(x.g, team.games) : null,
      share: team ? div(x.ip, team.outs) : null,
      cgp: div(x.cg, x.g), shop: div(x.sho, x.g),
    };
  };

  const sum = (all, kind) => {
    const t = {}, rows = all.filter((r) => RC.RAW[kind].some((k) => num(r[k]))); // 비율 화면에만 걸린 선수는 합계에서 제외
    for (const k of RC.RAW[kind]) {
      const v = rows.map((r) => r[k]).filter(num);
      t[k] = v.length && v.length === rows.length ? v.reduce((a, b) => a + b, 0) : null;
    }
    t.est = rows.some((r) => r.est);
    return t;
  };

  S.level = (kind, x) => {
    const [v, lo, hi] =
      kind === 'team' ? [x.games, 20, 50] :
      kind === 'bat' ? [x.pa, 50, 200] :
      kind === 'sp' ? [x.g, 3, 10] :
      kind === 'rp' ? [num(x.ip) ? x.ip / 3 : null, 10, 30] : [x.rispab, 20, 50];
    return !num(v) || v < lo ? 'low' : v < hi ? 'mid' : 'high';
  };
  S.LEVEL = { low: '표본 부족', mid: '참고', high: '충분' };

  S.isStarter = (p, roles) => {
    const r = roles && roles[p.name] && roles[p.name].role;
    if (r) return r.startsWith('선발');
    return num(p.ip) && num(p.g) && p.g > 0 && p.ip / 3 / p.g >= 3;
  };

  /* prev/cur: 스냅샷. prev가 없으면 시즌 시작부터 */
  S.segment = (prev, cur, roles) => {
    const seg = { label: S.rangeLabel(prev, cur), from: prev ? prev.id : null, to: cur.id, warn: [] };
    const L = cur.lobby || {}, P = prev ? prev.lobby || {} : { w: 0, d: 0, l: 0, pts: null };
    for (const k of ['w', 'd', 'l']) seg[k] = num(L[k]) && num(P[k]) && L[k] >= P[k] ? L[k] - P[k] : null;
    seg.games = [seg.w, seg.d, seg.l].every(num) ? seg.w + seg.d + seg.l : null;
    seg.winp = num(seg.games) ? div(seg.w, seg.w + seg.l) : null; // 무승부 제외 승률
    seg.pts = L.pts; seg.rank = L.rank; seg.total = L.total;
    seg.start = prev && num(P.pts) ? P.pts : null; // 매칭은 전날 얻은 점수로 잡힌다. 구간을 시작할 때의 점수가 곧 상대의 수준이다
    seg.ptsGain = prev && num(L.pts) && num(P.pts) ? L.pts - P.pts : null;
    // 지난 기록의 구단 합계가 선수 합보다 크면 화면 아래에 잘린 투수가 있었다는 뜻이다
    const hid = (kind) => { const T = prev && prev.team && prev.team[kind], l = (prev && prev[kind]) || []; return kind === 'pit' && !!T && num(T.ip) && l.every((q) => num(q.ip)) && T.ip > l.reduce((a, q) => a + q.ip, 0); };
    for (const kind of ['bat', 'pit']) {
      const old = new Map(((prev && prev[kind]) || []).map((p) => [p.name, p]));
      seg[kind] = (cur[kind] || []).map((p) => {
        const d = S.diffPlayer(p, old.get(p.name), kind);
        d.isNew = !!prev && !old.has(p.name);
        // 지난 사진에서 잘렸던 투수는 누적 전체를 이 구간 성적으로 볼 수 없다. 한 주 합계에만 넣는다
        if (d.isNew && (hid(kind) || (num(seg.games) && num(p.g) && p.g > seg.games))) {
          d.whole = Object.fromEntries(RC.RAW[kind].map((k) => [k, d[k]]));
          for (const k of RC.RAW[kind]) d[k] = null;
          d.isNew = false;
          seg.warn.push(`${p.name}: ${RC.DAYS[S.dayIndex(prev.date)]}요일 기록에 없어서 ${seg.label} 성적을 따로 나눌 수 없어요. 주 전체 성적에만 넣었어요.`);
        }
        if (d.bad.length) seg.warn.push(`${p.name}: ${d.bad.map((k) => RC.FIELDS[kind][k].name).join('·')} 누적값이 이전보다 작아요. 잘못 읽혔거나 카드가 바뀐 경우입니다.`);
        return d;
      });
      const now = new Set(seg[kind].map((p) => p.name)), gone = [...old.keys()].filter((n) => !now.has(n));
      const T = cur.team && cur.team[kind];
      const cut = kind === 'pit' && T && num(T.ip) && cur.pit.every((q) => num(q.ip)) && T.ip > cur.pit.reduce((a, q) => a + q.ip, 0);
      if (gone.length && cut) seg.warn.push(`${gone.join(', ')} 선수가 ${RC.DAYS[S.dayIndex(cur.date)]}요일 사진에 없어요. 투수 표 아래쪽이 잘린 것 같아요. 표를 내려서 찍은 사진이 있으면 추가해 주세요.`);
      else if (gone.length) seg.warn.push(`${gone.join(', ')} 선수가 기록실에서 사라졌어요. ${RC.DAYS[S.dayIndex(prev.date)]}요일 기록 이후의 성적은 알 수 없어 빠집니다.`);
    }
    return finish(seg, roles);
  };

  /* 구간을 이어 붙인다. 카드를 교체하면 게임 누적 기록에서 이전 카드가 사라지므로
     시즌 전체도 마지막 누적값이 아니라 구간의 합으로 낸다 */
  S.combine = (segs, label, roles) => {
    if (segs.length === 1) return { ...segs[0], label };
    const last = segs[segs.length - 1];
    const out = { label, start: segs[0].start, pts: last.pts, rank: last.rank, total: last.total, warn: segs.flatMap((s) => s.warn) };
    for (const k of ['w', 'd', 'l']) out[k] = segs.every((s) => num(s[k])) ? segs.reduce((a, s) => a + s[k], 0) : null;
    out.games = [out.w, out.d, out.l].every(num) ? out.w + out.d + out.l : null;
    out.winp = div(out.w, z(out.w) + z(out.l));
    for (const kind of ['bat', 'pit']) {
      const m = new Map();
      for (const s of segs) for (const r of s[kind]) {
        const p = r.whole && !segs[0].from ? { ...r, ...r.whole } : r; // whole은 월요일부터의 누적이라 앞 구간 값에 더하지 않고 바꿔 넣는다
        if (!m.has(p.name) || p !== r) { m.set(p.name, { name: p.name, est: p.est, ...Object.fromEntries(RC.RAW[kind].map((k) => [k, p[k]])) }); continue; }
        const q = m.get(p.name); q.est = q.est || p.est;
        for (const k of RC.RAW[kind]) q[k] = num(q[k]) && num(p[k]) ? q[k] + p[k] : null;
      }
      out[kind] = [...m.values()];
    }
    return finish(out, roles);
  };

  const finish = (seg, roles) => {
    const played = seg.bat.map((p) => p.g);
    if (num(seg.games) && played.length && played.every(num)) {
      const miss = seg.games * 9 - played.reduce((a, b) => a + b, 0);
      if (miss > 0) seg.warn = [...seg.warn, `${seg.label}: 타자 출전 기록이 ${miss}경기 모자라요. 도중에 교체한 카드의 기록은 기록실에 남지 않아 팀 득점·홈런이 실제보다 적게 나와요.`];
    }
    seg.batTeam = sum(seg.bat, 'bat');
    Object.assign(seg.batTeam, S.batRates(seg.batTeam));
    seg.pitTeam = sum(seg.pit, 'pit');
    const team = { games: seg.games, outs: seg.pitTeam.ip };
    Object.assign(seg.pitTeam, S.pitRates(seg.pitTeam, null));
    seg.rg = div(seg.batTeam.r, seg.games);
    seg.hrg = div(seg.batTeam.hr, seg.games);
    seg.rag = div(seg.pitTeam.ra, seg.games);
    seg.bat.forEach((p) => { Object.assign(p, S.batRates(p)); p.level = S.level('bat', p); });
    seg.pit.forEach((p) => {
      Object.assign(p, S.pitRates(p, team));
      p.sp = S.isStarter(p, roles);
      p.level = S.level(p.sp ? 'sp' : 'rp', p);
    });
    seg.level = S.level('team', seg);
    return seg;
  };

  S.rangeLabel = (prev, cur) => {
    const a = prev ? S.dayIndex(prev.date) + 1 : 0, b = S.dayIndex(cur.date);
    return a >= b ? RC.DAYS[b] : `${RC.DAYS[a]}~${RC.DAYS[b]}`;
  };

  S.analyze = (season, roles) => {
    const snaps = [...season.snaps].sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!snaps.length) return null;
    const segs = snaps.map((s, i) => S.segment(i ? snaps[i - 1] : null, s, roles));
    const total = S.combine(segs, '시즌 전체', roles);
    // 평일/주말은 금요일 기록이 있어야만 정확히 나뉜다
    const f = snaps.findIndex((s) => S.dayIndex(s.date) === 4);
    const weekday = f >= 0 ? S.combine(segs.slice(0, f + 1), '평일', roles) : null;
    const weekend = f >= 0 && f < snaps.length - 1 ? S.combine(segs.slice(f + 1), '주말', roles) : null;
    const options = [...segs];
    if (weekday && weekend) options.push(weekday, weekend);
    // 처음 보여 줄 비교: 경기 수로 앞 절반(약한 상대)과 뒤 절반(강한 상대)을 나눈다
    let early = null, late = null;
    if (segs.length > 1) {
      let i = 0, n = 0;
      const all = segs.reduce((a, q) => a + z(q.games), 0);
      if (segs.every((q) => num(q.games))) for (i = 0; i < segs.length - 2; i++) { n += segs[i].games; if (n >= all / 2) break; }
      else i = Math.ceil(segs.length / 2) - 1;
      const part = (from, to) => {
        if (to - from === 1) return segs[from];
        if (weekday && weekend && i === f) return from ? weekend : weekday;
        const q = S.combine(segs.slice(from, to), S.rangeLabel(from ? snaps[from - 1] : null, snaps[to - 1]), roles);
        options.push(q); return q;
      };
      early = part(0, i + 1); late = part(i + 1, segs.length);
      options.push(total);
    }
    return { snaps, segs, total, weekday, weekend, early, late, options };
  };

  /* ---------- 상호 검산: 서로 다른 화면의 숫자끼리 맞춰 본다 ---------- */
  S.check = (p, kind, prev, lobby) => {
    const out = [];
    const flag = (fields, msg) => out.push({ fields, msg });
    const near = (a, b, tol) => Math.abs(a - b) <= tol + 1e-9;
    const has = (...k) => k.every((x) => num(p[x]));
    const F = RC.FIELDS[kind];
    if (kind === 'bat') {
      if (has('avg', 'h', 'ab') && p.ab > 0 && !near(p.avg, p.h / p.ab, 0.0011)) flag(['avg', 'h', 'ab'], `안타÷타수(${(p.h / p.ab).toFixed(3)})가 타율과 달라요`);
      if (has('slg', 'h', 'ab', 'd2', 'd3', 'hr') && p.ab > 0) {
        const s = (p.h + p.d2 + 2 * p.d3 + 3 * p.hr) / p.ab;
        if (!near(p.slg, s, 0.0011)) flag(['slg', 'h', 'd2', 'd3', 'hr'], `안타 종류로 계산한 장타율(${s.toFixed(3)})과 달라요`);
      }
      if (has('ops', 'obp', 'slg') && !near(p.ops, p.obp + p.slg, 0.0021)) flag(['ops', 'obp', 'slg'], '출루율+장타율이 OPS와 달라요');
      if (has('obp', 'h', 'ab', 'bb', 'hbp', 'sf')) {
        const o = div(p.h + p.bb + p.hbp, p.ab + p.bb + p.hbp + p.sf);
        if (o !== null && !near(p.obp, o, 0.0011)) flag(['obp', 'bb', 'hbp', 'sf'], `계산한 출루율(${o.toFixed(3)})과 달라요`);
      }
      if (has('bbk', 'bb', 'so') && p.so > 0 && !near(p.bbk, p.bb / p.so, 0.0011)) flag(['bbk', 'bb', 'so'], '볼넷÷삼진이 BB/K와 달라요');
      if (has('rispavg', 'risph', 'rispab') && p.rispab > 0 && !near(p.rispavg, p.risph / p.rispab, 0.0011)) flag(['rispavg', 'risph', 'rispab'], '득점권 안타÷타수가 득점권 타율과 달라요');
      if (has('h', 'd2', 'd3', 'hr') && p.d2 + p.d3 + p.hr > p.h) flag(['h', 'd2', 'd3', 'hr'], '장타 합이 안타보다 많아요');
      if (has('r', 'hr') && p.r < p.hr) flag(['r', 'hr'], '득점이 홈런보다 적어요');
      if (has('rbi', 'hr') && p.rbi < p.hr) flag(['rbi', 'hr'], '타점이 홈런보다 적어요');
    } else {
      if (has('era', 'er', 'ip') && p.ip > 0 && !near(p.era, (p.er * 27) / p.ip, 0.011)) flag(['era', 'er', 'ip'], `자책점·이닝으로 계산한 ERA(${((p.er * 27) / p.ip).toFixed(2)})와 달라요`);
      if (has('whip', 'bb', 'ha', 'ip') && p.ip > 0 && !near(p.whip, ((p.bb + p.ha) * 3) / p.ip, 0.011)) flag(['whip', 'bb', 'ha'], '계산한 WHIP과 달라요');
      if (has('er', 'ra') && p.er > p.ra) flag(['er', 'ra'], '자책점이 실점보다 많아요');
      if (has('hra', 'ha') && p.hra > p.ha) flag(['hra', 'ha'], '피홈런이 피안타보다 많아요');
      if (has('w', 'l', 'g') && p.w + p.l > p.g) flag(['w', 'l', 'g'], '승+패가 경기 수보다 많아요');
      if (has('sho', 'cg') && p.sho > p.cg) flag(['sho', 'cg'], '완봉이 완투보다 많아요');
    }
    if (lobby && [lobby.w, lobby.d, lobby.l].every(num) && has('g') && p.g > lobby.w + lobby.d + lobby.l) flag(['g'], '경기 수가 로비의 승무패 합보다 많아요');
    if (prev) for (const k of RC.RAW[kind]) if (num(p[k]) && num(prev[k]) && p[k] < prev[k]) flag([k], `지난 기록의 ${F[k].name}(${k === 'ip' ? S.fmtIp(prev[k]) : prev[k]})보다 작아요`);
    return out;
  };

  /* ---------- 비교 ---------- */
  S.compare = (a, b) => {
    const mb = new Map(b.bat.map((p) => [p.name, p]));
    const rows = a.bat.filter((p) => mb.has(p.name)).map((p) => {
      const q = mb.get(p.name);
      return { name: p.name, a: p.ops, b: q.ops, keep: div(q.ops, p.ops), est: p.est || q.est, level: [p.level, q.level].includes('low') ? 'low' : [p.level, q.level].includes('mid') ? 'mid' : 'high' };
    }).filter((r) => num(r.a) && num(r.b));
    rows.sort((x, y) => (y.keep ?? -1) - (x.keep ?? -1));
    return rows;
  };

  /* a: 앞 구간(약한 상대), b: 뒤 구간(강한 상대). 상대가 강해지면 누구나 떨어지므로 팀이 떨어진 정도와 견준다.
     tag: 'up' 강한 상대에게도 팀 평균보다 잘하고 덜 떨어졌다, 'down' 팀보다 크게 무너졌다 */
  S.tough = (a, b) => {
    const A = a.batTeam.ops, B = b.batTeam.ops, tk = div(B, A);
    const bat = S.compare(a, b).map((r) => ({ ...r, tag: r.level === 'low' || !num(tk) || !num(r.keep) ? '' : r.b >= B && r.keep >= tk ? 'up' : (r.a >= A && r.b < B) || r.keep < tk - 0.1 ? 'down' : '' })).sort((x, y) => (x.level === 'low') - (y.level === 'low') || y.b - x.b);
    const ea = a.pitTeam.era, eb = b.pitTeam.era, tr = num(ea) && num(eb) ? eb - ea : null, old = new Map(a.pit.map((p) => [p.name, p]));
    const pit = b.pit.filter((p) => num(p.era) && old.has(p.name) && num(old.get(p.name).era)).map((p) => {
      const q = old.get(p.name), rise = p.era - q.era, level = [p.level, q.level].includes('low') ? 'low' : [p.level, q.level].includes('mid') ? 'mid' : 'high';
      return { name: p.name, sp: p.sp, a: q.era, b: p.era, rise, level, tag: level === 'low' || tr === null ? '' : p.era <= eb && rise <= tr ? 'up' : (q.era <= ea && p.era > eb) || rise > tr + 1 ? 'down' : '' };
    }).sort((x, y) => (x.level === 'low') - (y.level === 'low') || x.b - y.b);
    return { bat, pit, keep: tk, easier: num(a.start) && num(b.start) && b.start < a.start };
  };

  S.highlights = (seg, cmp) => {
    const out = [];
    const best = (rows, key, dir) => rows.filter((p) => num(p[key]) && p.level !== 'low').sort((x, y) => dir * (x[key] - y[key]))[0];
    const hit = best(seg.bat, 'ops', -1);
    if (hit) out.push({ k: '타격 MVP', name: hit.name, v: `OPS ${S.r3(hit.ops)}` });
    const sp = best(seg.pit.filter((p) => p.sp), 'era', 1);
    if (sp) out.push({ k: '선발 MVP', name: sp.name, v: `ERA ${S.r2(sp.era)}` });
    const rp = best(seg.pit.filter((p) => !p.sp), 'era', 1);
    if (rp) out.push({ k: '불펜 MVP', name: rp.name, v: `ERA ${S.r2(rp.era)}` });
    const ok = (cmp || []).filter((r) => r.level !== 'low' && num(r.keep));
    if (ok.length > 1) {
      out.push({ k: '가장 덜 떨어진 타자', name: ok[0].name, v: `앞 성적의 ${(ok[0].keep * 100).toFixed(1)}%` });
      out.push({ k: '가장 많이 떨어진 타자', name: ok[ok.length - 1].name, v: `앞 성적의 ${(ok[ok.length - 1].keep * 100).toFixed(1)}%` });
    }
    const hr = best(seg.pit, 'hr9', -1);
    if (hr && hr.hr9 > 0) out.push({ k: '피홈런 주의', name: hr.name, v: `HR/9 ${S.r2(hr.hr9)}` });
    return out;
  };

  /* ---------- 한 구간만으로 보는 팀 분석. 다른 유저와의 비교가 아니라 우리 팀 안에서의 비교다 ---------- */
  S.insight = (seg) => {
    const T = seg.batTeam, P = seg.pitTeam, good = [], weak = [], lead = [], watch = [];
    const pct = (v) => `${Math.round(v * 100)}%`;
    const bats = seg.bat.filter((p) => num(p.ops) && p.level !== 'low').sort((x, y) => y.ops - x.ops);
    const pits = seg.pit.filter((p) => num(p.era) && p.level !== 'low').sort((x, y) => x.era - y.era);

    if (num(T.rispavg) && num(T.avg) && T.rispab >= 50) {
      const d = T.rispavg - T.avg, t = `득점권 타율 ${S.r3(T.rispavg)}, 전체 타율 ${S.r3(T.avg)}`;
      if (d >= 0.015) good.push(['찬스에 강해요', t]); else if (d <= -0.015) weak.push(['찬스에서 식어요', t]);
    }
    if (bats.length >= 7) {
      const avg = (l) => l.reduce((a, p) => a + p.ops, 0) / l.length, hi = avg(bats.slice(0, 3)), lo = avg(bats.slice(-3));
      const t = `OPS 상위 3명 평균 ${S.r3(hi)}, 하위 3명 평균 ${S.r3(lo)}`;
      if (lo / hi >= 0.8) good.push(['타선이 고르게 쳐요', t]); else if (lo / hi < 0.7) weak.push(['상·하위 타자 차이가 커요', t]);
    }
    if (!T.est && num(T.bbk) && T.so >= 30) {
      const t = `볼넷 ${S.int(T.bb)}개, 삼진 ${S.int(T.so)}개`;
      if (T.bbk >= 1) good.push(['삼진보다 볼넷이 많아요', t]); else if (T.bbk < 0.5) weak.push(['볼넷에 비해 삼진이 많아요', t]);
    }
    const era = (l) => { const o = l.reduce((a, p) => a + z(p.ip), 0); return l.length && l.every((p) => num(p.er) && num(p.ip)) && o >= 90 ? (l.reduce((a, p) => a + p.er, 0) * 27) / o : null; };
    const sp = era(seg.pit.filter((p) => p.sp)), rp = era(seg.pit.filter((p) => !p.sp));
    if (num(sp) && num(rp)) {
      const t = `선발 ERA ${S.r2(sp)}, 불펜 ERA ${S.r2(rp)}`, d = Math.max(sp, rp) - Math.min(sp, rp);
      if (d >= 0.3 && Math.max(sp, rp) >= Math.min(sp, rp) * 1.25) weak.push([sp > rp ? '선발이 불펜보다 많이 맞아요' : '불펜이 선발보다 많이 맞아요', t]);
      else good.push(['선발과 불펜이 고르게 막아요', t]);
    }
    if (num(P.kbb) && P.bb >= 10) {
      const t = `탈삼진 ${S.int(P.so)}개, 볼넷 ${S.int(P.bb)}개`;
      if (P.kbb >= 4) good.push(['투수진 제구가 좋아요', t]); else if (P.kbb < 2) weak.push(['투수진 볼넷이 많아요', t]);
    }
    if (num(T.sb) && num(T.cs) && T.sb + T.cs >= 10) {
      const r = T.sb / (T.sb + T.cs), t = `도루 ${T.sb}번 성공, ${T.cs}번 실패(성공률 ${pct(r)})`;
      if (r >= 0.8) good.push(['도루가 잘 통해요', t]); else if (r < 0.7) weak.push(['도루 실패가 잦아요', t]);
    }

    const facts = [];
    if (num(seg.rg) && num(seg.rag)) facts.push(['경기당 득점 : 실점', `${S.r2(seg.rg)} : ${S.r2(seg.rag)}`]);
    if (num(T.hr) && T.h > 0) facts.push(['안타 중 홈런', pct(T.hr / T.h)]);
    if (num(T.babip)) facts.push(['팀 BABIP', S.r3(T.babip)]);
    if (num(P.k9)) facts.push(['투수진 K/9', S.r2(P.k9)]);

    const top = (k, rows, key, fmt, dir = -1) => {
      const l = rows.filter((p) => num(p[key])).sort((x, y) => dir * (x[key] - y[key]));
      if (!l.length || (dir < 0 && l[0][key] <= 0)) return;
      const same = l.filter((p) => p[key] === l[0][key]);
      if (same.length > 3) return; // 여럿이 같으면 1위라고 할 만한 게 없다
      lead.push({ k, name: same.map((p) => p.name).join(', '), v: fmt(l[0][key]) });
    };
    const n = (u) => (v) => `${S.int(v)}${u}`;
    top('홈런', seg.bat, 'hr', n('개')); top('타점', seg.bat, 'rbi', n('점')); top('득점', seg.bat, 'r', n('점'));
    top('안타', seg.bat, 'h', n('개')); top('타율', bats, 'avg', S.r3); top('출루율', bats, 'obp', S.r3); top('장타율', bats, 'slg', S.r3);
    top('득점권 타율', seg.bat.filter((p) => p.rispab >= 20), 'rispavg', S.r3); top('도루', seg.bat, 'sb', n('개'));
    top('다승', seg.pit, 'w', n('승')); top('탈삼진', seg.pit, 'so', n('개')); top('K/9', pits, 'k9', S.r2); top('WHIP', pits, 'whip', S.r2, 1);
    top('이닝', seg.pit, 'ip', S.fmtIp); top('세이브', seg.pit, 'sv', n('개')); top('홀드', seg.pit, 'hld', n('개'));

    for (const p of bats) {
      const why = [];
      if (num(T.ops) && p.ops < T.ops * 0.85) why.push(`OPS ${S.r3(p.ops)}, 팀보다 ${S.r3(T.ops - p.ops)} 낮아요`);
      if (num(p.kp) && num(T.kp) && p.kp >= T.kp + 6) why.push(`100타석에 삼진 ${S.r1(p.kp)}개, 팀은 ${S.r1(T.kp)}개`);
      if (p.rispab >= 30 && num(p.rispavg) && num(p.avg) && p.rispavg <= p.avg - 0.08) why.push(`득점권 타율 ${S.r3(p.rispavg)}, 평소 ${S.r3(p.avg)}`);
      if (why.length) watch.push({ name: p.name, why, bad: T.ops ? 1 - p.ops / T.ops : 0 });
    }
    for (const p of pits) {
      const why = [];
      if (num(P.era) && p.era >= P.era * 1.5 && p.era - P.era >= 0.5) why.push(`ERA ${S.r2(p.era)}, 팀은 ${S.r2(P.era)}`);
      if (num(p.hr9) && num(P.hr9) && p.hra >= 3 && p.hr9 >= P.hr9 * 1.6) why.push(`9이닝당 피홈런 ${S.r2(p.hr9)}개, 팀은 ${S.r2(P.hr9)}개`);
      if (why.length) watch.push({ name: p.name, why, bad: P.era ? (p.era / P.era - 1) / 3 : 0 });
    }
    watch.sort((x, y) => y.why.length - x.why.length || y.bad - x.bad);
    return { good, weak, facts, lead, watch: watch.slice(0, 6) };
  };

  S.r3 = (v) => (num(v) ? v.toFixed(3).replace(/^0(?=\.)/, '') : '–');
  S.r2 = (v) => (num(v) ? v.toFixed(2) : '–');
  S.r1 = (v) => (num(v) ? v.toFixed(1) : '–');
  S.pc = (v) => (num(v) ? `${(v * 100).toFixed(1)}%` : '–');
  S.int = (v) => (num(v) ? v.toLocaleString('ko-KR') : '–');
  S.num = num;
})();
