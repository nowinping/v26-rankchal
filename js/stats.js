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
  S.normalize = (p, kind) => {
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
    seg.ptsGain = prev && num(L.pts) && num(P.pts) ? L.pts - P.pts : null;
    for (const kind of ['bat', 'pit']) {
      const old = new Map(((prev && prev[kind]) || []).map((p) => [p.name, p]));
      seg[kind] = (cur[kind] || []).map((p) => {
        const d = S.diffPlayer(p, old.get(p.name), kind);
        d.isNew = !!prev && !old.has(p.name);
        if (d.bad.length) seg.warn.push(`${p.name}: ${d.bad.map((k) => RC.FIELDS[kind][k].name).join('·')} 누적값이 이전보다 작아요. 잘못 읽혔거나 카드가 바뀐 경우입니다.`);
        return d;
      });
      const now = new Set(seg[kind].map((p) => p.name)), gone = [...old.keys()].filter((n) => !now.has(n));
      if (gone.length) seg.warn.push(`${gone.join(', ')} 선수가 기록실에서 사라졌어요. ${RC.DAYS[S.dayIndex(prev.date)]}요일 기록 이후의 성적은 알 수 없어 빠집니다.`);
    }
    return finish(seg, roles);
  };

  /* 구간을 이어 붙인다. 카드를 교체하면 게임 누적 기록에서 이전 카드가 사라지므로
     시즌 전체도 마지막 누적값이 아니라 구간의 합으로 낸다 */
  S.combine = (segs, label, roles) => {
    if (segs.length === 1) return { ...segs[0], label };
    const last = segs[segs.length - 1];
    const out = { label, pts: last.pts, rank: last.rank, total: last.total, warn: segs.flatMap((s) => s.warn) };
    for (const k of ['w', 'd', 'l']) out[k] = segs.every((s) => num(s[k])) ? segs.reduce((a, s) => a + s[k], 0) : null;
    out.games = [out.w, out.d, out.l].every(num) ? out.w + out.d + out.l : null;
    out.winp = div(out.w, z(out.w) + z(out.l));
    for (const kind of ['bat', 'pit']) {
      const m = new Map();
      for (const s of segs) for (const p of s[kind]) {
        if (!m.has(p.name)) { m.set(p.name, { name: p.name, est: p.est, ...Object.fromEntries(RC.RAW[kind].map((k) => [k, p[k]])) }); continue; }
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
    if (segs.length > 1) options.push(total);
    return { snaps, segs, total, weekday, weekend, options };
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
        if (!near(p.slg, s, 0.0011)) flag(['slg', 'd2', 'd3', 'hr'], `안타 종류로 계산한 장타율(${s.toFixed(3)})과 달라요`);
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
      out.push({ k: '유지력 1위', name: ok[0].name, v: `유지율 ${(ok[0].keep * 100).toFixed(1)}%` });
      out.push({ k: '하락폭 1위', name: ok[ok.length - 1].name, v: `유지율 ${(ok[ok.length - 1].keep * 100).toFixed(1)}%` });
    }
    const hr = best(seg.pit, 'hr9', -1);
    if (hr && hr.hr9 > 0) out.push({ k: '피홈런 주의', name: hr.name, v: `HR/9 ${S.r2(hr.hr9)}` });
    return out;
  };

  S.r3 = (v) => (num(v) ? v.toFixed(3).replace(/^0(?=\.)/, '') : '–');
  S.r2 = (v) => (num(v) ? v.toFixed(2) : '–');
  S.r1 = (v) => (num(v) ? v.toFixed(1) : '–');
  S.pc = (v) => (num(v) ? `${(v * 100).toFixed(1)}%` : '–');
  S.int = (v) => (num(v) ? v.toLocaleString('ko-KR') : '–');
  S.num = num;
})();
