/* 둘러보기용 가상 데이터. 실제 선수·유저 기록이 아니다. */
(function () {
  const RC = (window.RC = window.RC || {});
  RC.sample = () => {
    let seed = 20261;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bin = (n, p) => { let c = 0; for (let i = 0; i < n; i++) if (rnd() < p) c++; return c; };
    const today = RC.stats.toIso(new Date());
    const id = RC.stats.seasonOf(today);
    const day = (n) => { const [y, m, d] = id.split('-').map(Number); return RC.stats.toIso(new Date(y, m - 1, d + n)); };
    // [이름, 기량, 상위권에서의 유지 정도]
    const B = [['강한결', 0.4, 0.93], ['윤도담', 0.36, 0.78], ['서이룸', 0.45, 0.72], ['백건우', 0.42, 0.9], ['차은혁', 0.38, 0.7], ['노해찬', 0.35, 0.82], ['문시훈', 0.31, 0.66], ['임다온', 0.33, 0.86], ['구본재', 0.29, 0.75]];
    const PT = [['정하람', '선발 1', 0.17], ['오승빈', '선발 2', 0.19], ['허태웅', '선발 3', 0.2], ['유건호', '선발 4', 0.21], ['남기문', '선발 5', 0.24], ['배준서', '승리조 1', 0.18], ['송라온', '승리조 2', 0.22], ['탁현민', '추격조 1', 0.24], ['길태산', '추격조 2', 0.27], ['피승주', '마무리', 0.17]];
    const bat = B.map(([name]) => ({ name, g: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0, sb: 0, cs: 0, hbp: 0, sf: 0, gidp: 0, rispab: 0, risph: 0 }));
    const pit = PT.map(([name]) => ({ name, g: 0, w: 0, l: 0, sv: 0, hld: 0, ip: 0, sho: 0, cg: 0, so: 0, bb: 0, ha: 0, hra: 0, er: 0, ra: 0, hbp: 0 }));
    const lobby = { w: 0, d: 0, l: 0, pts: 0, rank: 0 };
    const snaps = [];
    for (const [d, games, hard, rank] of [[1, 60, 0, 412], [4, 75, 0.55, 236], [6, 70, 1, 158]]) {
      const loss = Math.round(games * (0.02 + 0.09 * hard)), draw = hard ? 1 : 0;
      lobby.w += games - loss - draw; lobby.l += loss; lobby.d += draw; lobby.pts += (games - loss) * 31; lobby.rank = rank;
      bat.forEach((p, i) => {
        const [, tal, keep] = B[i], q = tal * (1 - (1 - keep) * hard);
        const ab = Math.round(games * (4.6 - i * 0.12)), h = bin(ab, q), hr = bin(h, 0.33 * (1 - 0.25 * hard)), d2 = bin(h - hr, 0.3), d3 = bin(h - hr - d2, 0.03);
        const rab = bin(ab, 0.27);
        p.g += games; p.ab += ab; p.h += h; p.hr += hr; p.d2 += d2; p.d3 += d3;
        p.bb += bin(ab, 0.1); p.so += bin(ab - h, 0.2 + 0.1 * hard); p.hbp += bin(ab, 0.01); p.sf += bin(ab, 0.008);
        p.rbi += hr + bin(h, 0.55); p.r += hr + bin(h, 0.4); p.sb += bin(games, 0.08); p.cs += bin(games, 0.02);
        p.gidp += bin(ab - h, 0.05); p.rispab += rab; p.risph += Math.min(h, bin(rab, q));
      });
      let win = games - loss - draw, lose = loss, save = bin(win, 0.3);
      pit.forEach((p, i) => {
        const [, role, oba] = PT[i], sp = i < 5, q = oba * (1 + 0.3 * hard);
        const g = sp ? games / 5 : Math.round(games * [0.45, 0.24, 0.12, 0.08, 0.3][i - 5]);
        const outs = sp ? Math.round(g * (21.6 - 1.8 * hard)) : Math.round(g * 3.2);
        const bf = Math.round(outs / (1 - q)), ha = bin(bf, q * 0.85), hra = bin(ha, 0.16), cg = sp ? bin(Math.round(g), 0.25) : 0;
        const er = hra + bin(ha, 0.12), w = sp ? Math.min(win, Math.round((games - loss) * 0.18)) : 0;
        p.g += Math.round(g); p.ip += outs; p.ha += ha; p.hra += hra; p.cg += cg; p.sho += bin(cg, 0.5); p.er += er; p.ra += er + bin(er, 0.05);
        p.so += bin(outs, 0.4); p.bb += bin(bf, 0.04); p.hbp += bin(bf, 0.006); p.w += w; win -= w;
        const lo = sp ? Math.min(lose, Math.round(g) - w, bin(Math.round(g), 0.5)) : 0; p.l += lo; lose -= lo;
        if (role === '마무리') p.sv += save;
        if (role.startsWith('승리조')) p.hld += Math.round(g * 0.4);
      });
      pit[5].w += win; pit[7].l += lose;
      const r3 = (v) => Math.round(v * 1000) / 1000, r2 = (v) => Math.round(v * 100) / 100;
      snaps.push({
        id: `sample-${d}`, date: day(d), lobby: { ...lobby },
        bat: bat.map((p) => { const x = RC.stats.batRates(p); return { ...p, avg: r3(x.avg), obp: r3(x.obp), slg: r3(x.slg), ops: r3(x.ops), bbk: r3(x.bbk), sbp: p.sb + p.cs ? Math.round((p.sb / (p.sb + p.cs)) * 1000) / 10 : 0, rispavg: r3(x.rispavg), iso: r3(x.iso), babip: r3(x.babip) }; }),
        pit: pit.map((p) => ({ ...p, era: r2((p.er * 27) / p.ip) })),
      });
    }
    const roles = {};
    B.forEach(([n], i) => (roles[n] = { order: i + 1 }));
    PT.forEach(([n, role]) => (roles[n] = { role }));
    return { team: '샘플 구단', season: { id, snaps }, roles };
  };
})();
