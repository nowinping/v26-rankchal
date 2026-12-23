(function () {
  const RC = window.RC, S = RC.stats, num = S.num;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'rc.v1';

  /* ---------- 저장 ---------- */
  const blank = () => ({ team: '', mode: 2, seasons: {}, roles: {} });
  let db = blank();
  try { db = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* 손상된 저장값은 새로 시작 */ }
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { toast('저장 공간이 부족하거나 막혀 있어요. 보관함에서 백업 파일을 받아 두세요.'); return false; }
  };

  const ui = { tab: 'add', season: null, sample: null, a: null, b: null, seg: null, draft: null, date: null, shots: [], busy: false };
  const src = () => ui.sample || { team: db.team, season: db.seasons[ui.season], roles: db.roles };
  const latest = () => Object.keys(db.seasons).sort().pop() || null;
  ui.season = latest();
  if (ui.season) ui.tab = 'report';

  let toastT;
  const toast = (m) => { $('#toast').textContent = m; clearTimeout(toastT); toastT = setTimeout(() => ($('#toast').textContent = ''), 4000); };

  /* ---------- 틀 ---------- */
  const TABS = [['add', '기록 넣기'], ['report', '리포트'], ['roles', '타순·보직'], ['box', '보관함']];
  const render = () => {
    $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join('');
    $('#tip').hidden = true;
    const bar = ui.sample ? `<div class="sampleBar"><span>지금 보는 건 가상의 샘플 데이터예요.</span><button class="link" data-act="endSample">샘플 닫기</button></div>` : '';
    $('#view').innerHTML = bar + { add: viewAdd, report: viewReport, roles: viewRoles, box: viewBox }[ui.tab]();
  };
  const go = (tab) => { ui.tab = tab; render(); scrollTo(0, 0); };

  /* ---------- 요일 고르기 ---------- */
  // 사진이 찍힌 시각으로 짐작한다. 새벽 5시 전이면 전날, 월요일은 시즌이 열리는 8시 전이면 일요일로 본다
  const guessDate = (useShots) => {
    const d = new Date(useShots && ui.shots.length ? Math.max(...ui.shots.map((s) => s.file.lastModified)) : Date.now());
    if (d.getHours() < (d.getDay() === 1 ? 8 : 5)) d.setDate(d.getDate() - 1);
    return S.toIso(d);
  };
  const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return S.toIso(new Date(y, m - 1, d + n)); };
  const md = (iso) => iso.slice(5).split('-').map(Number).join('/');
  const dayPick = (date, id) => {
    const today = S.toIso(new Date()), mon = S.seasonOf(date), prev = prevSnap(date, id);
    const saved = new Set(((db.seasons[mon] || {}).snaps || []).filter((x) => x.id !== id).map((x) => x.date));
    const range = S.rangeLabel(prev, { date }), from = prev ? S.dayIndex(prev.date) + 1 : 0, many = S.dayIndex(date) > from;
    return `<div class="dayBox" role="group" aria-label="며칠 경기까지 들어 있는 기록인지">
      <div class="row end"><h3>어느 요일 경기까지 들어 있나요?</h3><div class="row"><button class="link" data-week="-7">지난주</button>${addDays(mon, 7) <= today ? '<button class="link" data-week="7">다음 주</button>' : ''}</div></div>
      <div class="days">${RC.DAYS.map((n, i) => { const iso = addDays(mon, i); return `<button data-day="${iso}" aria-pressed="${iso === date}" ${iso > today ? 'disabled' : ''}><b>${n}</b><span>${iso === today ? '오늘' : md(iso)}</span>${saved.has(iso) ? '<em>저장됨</em>' : ''}</button>`; }).join('')}</div>
      <p class="sub"><b>${range}요일 성적</b>으로 계산해요. ${prev ? `${RC.DAYS[S.dayIndex(prev.date)]}요일까지의 지난 기록을 뺍니다.` : '이번 시즌에 이보다 앞선 기록이 없어서 월요일부터 전부 들어가요.'}${many ? ' 이 안에서 하루씩 나눌 수는 없어요.' : ''} 그날 경기를 하기 전에 찍었다면 전날을 골라 주세요.</p></div>`;
  };

  /* ---------- 기록 넣기 ---------- */
  const viewAdd = () => {
    if (ui.draft) return viewDraft();
    const got = new Set(ui.shots.flatMap((s) => (!s.res ? [] : s.res.type === 'lobby' ? ['lobby'] : s.res.table.fields.map((k) => s.res.table.kind + k))));
    const has = (s) => (s.kind === 'lobby' ? got.has('lobby') : s.fields.every((k) => got.has(s.kind + k)));
    const need = RC.SCREENS.filter((s) => s.need <= db.mode);
    const read = ui.shots.filter((s) => s.state !== 'wait').length;
    return `<section>
      <h2>기록실 스크린샷을 한꺼번에 올려 주세요</h2>
      <p class="sub">랭킹 챌린지는 전날 점수로 상대가 잡혀서 뒤로 갈수록 강한 팀을 만나요. 기록을 나눠 넣으면 <b>상대가 강해졌을 때 누가 버티는지</b> 알려 드려요. 매일 한 번이면 가장 정확하고, 화·금·일 세 번도 좋아요.</p>
      ${dayPick(ui.date || guessDate(true))}
      <label class="drop" id="drop"><input type="file" id="files" accept="image/*,.zip,application/zip" multiple ${ui.busy ? 'disabled' : ''}>
        <b>${ui.busy ? `읽는 중… ${read}/${ui.shots.length}장` : ui.shots.length ? '사진 더 추가하기' : '사진이나 압축파일(zip) 고르기'}</b>
        <span class="sub">${ui.busy ? '처음 한 번은 인식 엔진을 내려받느라 조금 더 걸려요' : '압축파일은 하루치씩 올려 주세요. 사진은 이 기기 안에서만 읽고, 저장하거나 전송하지 않아요'}</span></label>
      ${ui.busy ? `<progress max="${ui.shots.length}" value="${read}"></progress>` : ''}
      ${ui.shots.length ? `<div class="shots">${ui.shots.map(shotRow).join('')}</div>` : ''}
      ${ui.shots.length && !ui.busy ? `<div class="row"><button class="btn pri" data-act="review" ${ui.shots.some((s) => s.res) ? '' : 'disabled'}>읽은 숫자 확인하기</button><button class="link" data-act="clearShots">사진 모두 지우기</button></div>` : ''}
    </section>
    <section>
      <div class="row end"><h3>필요한 지표</h3>
        <div class="modes" role="group" aria-label="분석 단계">${[[1, '간편'], [2, '기본'], [3, '정밀']].map(([v, n]) => `<button data-mode="${v}" aria-pressed="${db.mode === v}">${n}</button>`).join('')}</div></div>
      <p class="sub">기록실 표를 옆으로 밀면서 찍으면 돼요. 한 화면에 어떤 열이 걸려도 괜찮고, 겹쳐 찍어도 알아서 합칩니다. <b>투수가 11명 넘으면 표를 아래로 내려서 한 번 더</b> 찍어 주세요.</p>
      <ul class="need">${need.map((s) => `<li class="${has(s) ? 'done' : ''}"><b>${s.kind === 'lobby' ? '로비' : s.kind === 'bat' ? '타격' : '투구'}</b><span>${s.fields.length ? s.fields.map((k) => (got.has(s.kind + k) ? `<s>${RC.FIELDS[s.kind][k].name}</s>` : RC.FIELDS[s.kind][k].name)).join(' · ') : '승무패 · 포인트 · 순위'}</span></li>`).join('')}</ul>
      ${db.mode === 1 ? '<p class="sub">간편 단계는 볼넷 화면이 없어서, 누적 출루율로 사사구 수를 역산해요. 출루율과 OPS 앞에 ≈ 표시가 붙습니다.</p>' : ''}
      <div class="row"><button class="link" data-act="manual">사진 없이 직접 입력</button>${ui.sample ? '' : '<button class="link" data-act="sample">샘플 리포트 먼저 보기</button>'}</div>
    </section>`;
  };
  const shotRow = (s, i) => {
    const opts = `<option value="">자동 인식</option>` + RC.SCREENS.map((x) => `<option value="${x.id}" ${s.forced === x.id ? 'selected' : ''}>${x.kind === 'lobby' ? '로비' : (x.kind === 'bat' ? '타격 ' : '투구 ') + RC.FIELDS[x.kind][x.fields[0]].name + '~'}</option>`).join('');
    const msg = s.state === 'wait' ? '기다리는 중' : s.state === 'err' ? `<span class="bad">${esc(s.err)}</span>` : !s.res ? '읽지 않고 건너뛰었어요. 로비나 기록실 화면이 맞다면 오른쪽에서 골라 주세요.' : s.res.type === 'lobby' ? `로비: ${s.res.lobby.w}승 ${s.res.lobby.d}무 ${s.res.lobby.l}패` : `${s.res.table.kind === 'bat' ? '타자' : '투수'} ${s.res.table.rows.length}명: ${s.res.table.fields.map((k) => RC.FIELDS[s.res.table.kind][k].name).join('·')}`;
    return `<div class="shot"><img src="${s.url}" alt=""><div>${msg}<div class="nm">${esc(s.file.name)}</div></div>${s.state === 'done' && !s.res ? `<select data-shot="${i}" aria-label="${esc(s.file.name)} 화면 종류" ${ui.busy ? 'disabled' : ''}>${opts}</select>` : ''}</div>`;
  };

  const readShot = async (s, forced, slot) => {
    try {
      const r = await RC.ocr.read(s.file, forced, slot);
      s.res = r.type === 'unknown' ? null : r;
      s.forced = forced || '';
      s.state = 'done';
    } catch (e) { s.state = 'err'; s.err = e.message || '읽지 못했어요.'; s.res = null; }
  };
  /* 압축파일(zip)에서 사진만 꺼낸다. 브라우저에 들어 있는 압축 풀기 기능을 써서 파일이 밖으로 나가지 않는다 */
  const isZip = (f) => /\.zip$/i.test(f.name) || /zip/.test(f.type);
  const unzip = async (file) => {
    if (file.size > 300e6) throw new Error('압축파일이 너무 커요. 하루치 사진만 묶어 주세요.');
    const buf = await file.arrayBuffer(), v = new DataView(buf), u8 = new Uint8Array(buf);
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('압축파일을 열 수 없어요. zip 파일인지 확인해 주세요.');
    const out = [], TYPE = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp' };
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
      const flag = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), t = v.getUint16(p + 12, true), d = v.getUint16(p + 14, true);
      const size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const raw = u8.subarray(p + 46, p + 46 + n), path = new TextDecoder(flag & 0x800 ? 'utf-8' : 'euc-kr').decode(raw);
      p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      const name = path.split(/[\\/]/).pop(), type = TYPE[(name.match(/\.(\w+)$/) || [])[1]?.toLowerCase()];
      if (!type || name.startsWith('.') || path.startsWith('__MACOSX')) continue;
      if (flag & 1) throw new Error('비밀번호가 걸린 압축파일은 열 수 없어요.');
      if (full > 40e6 || (how !== 0 && how !== 8)) throw new Error('이 압축파일은 풀 수 없어요. 보통 zip으로 다시 묶거나 사진을 직접 올려 주세요.');
      if (out.length >= 60) throw new Error('사진이 60장을 넘어요. 하루치 사진만 묶어 주세요.');
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = new Blob([u8.subarray(from, from + size)]);
      const blob = how ? await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : part;
      out.push(new File([blob], name, { type: `image/${type}`, lastModified: +new Date((d >> 9) + 1980, ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63) }));
    }
    if (!out.length) throw new Error('압축파일 안에 사진이 없어요.');
    return out;
  };
  const addFiles = async (files) => {
    if (ui.busy) return;
    const list = [...files], zips = list.filter(isZip), imgs = list.filter((f) => f.type.startsWith('image/'));
    if (zips.length > 1) return toast('압축파일은 하루치씩 하나만 올려 주세요. 여러 날이 섞이면 요일별로 나눌 수 없어요.');
    if (zips.length) try { imgs.push(...await unzip(zips[0])); } catch (e) { return toast(/[가-힣]/.test(e.message) ? e.message : '압축파일을 풀지 못했어요. 사진을 직접 올려 주세요.'); }
    if (!imgs.length || ui.busy) return;
    if (ui.sample) ui.sample = null;
    ui.shots.push(...imgs.map((file) => ({ file, url: URL.createObjectURL(file), state: 'wait' })));
    ui.busy = true; render();
    const queue = ui.shots.filter((s) => s.state === 'wait');
    await Promise.all(Array.from({ length: RC.ocr.size }, async (_, slot) => { for (let s; (s = queue.shift()); ) { await readShot(s, '', slot); if (ui.tab === 'add') render(); } }));
    ui.busy = false;
    if (ui.tab === 'add') render(); else toast('사진을 다 읽었어요. 기록 넣기에서 확인해 주세요.');
  };
  const clearShots = () => { ui.shots.forEach((s) => URL.revokeObjectURL(s.url)); ui.shots = []; };

  const prevSnap = (date, id) => {
    const s = db.seasons[S.seasonOf(date)];
    return s ? s.snaps.filter((x) => x.date < date && x.id !== id).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null : null;
  };
  const allNames = (kind) => [...new Set(Object.values(db.seasons).flatMap((s) => s.snaps.flatMap((n) => (n[kind] || []).map((p) => p.name))))];

  const makeDraft = (empty) => {
    const date = ui.date || guessDate(!empty);
    const tables = ui.shots.filter((s) => s.res && s.res.type === 'table').map((s) => s.res.table);
    const m = RC.parse.merge(tables, { bat: allNames('bat'), pit: allNames('pit') });
    const lob = ui.shots.find((s) => s.res && s.res.type === 'lobby');
    const d = { id: `s${Date.now()}`, date, lobby: lob ? { ...lob.res.lobby } : { w: null, d: null, l: null, pts: null, rank: null, total: null }, bat: m.bat, pit: m.pit, team: m.team };
    const before = prevSnap(date);
    for (const k of ['bat', 'pit']) { if (before && !empty) RC.parse.relink(d[k], before[k] || []); d[k].forEach((p) => (p._was = p._was || p.name)); }
    if (empty) {
      const p = prevSnap(date);
      d.bat = p ? p.bat.map((x) => ({ name: x.name })) : Array.from({ length: 9 }, () => ({ name: '' }));
      d.pit = p ? p.pit.map((x) => ({ name: x.name })) : Array.from({ length: 10 }, () => ({ name: '' }));
    }
    ui.draft = d;
  };

  const draftFields = (kind) => {
    const used = new Set(ui.draft[kind].flatMap((p) => Object.keys(p).filter((k) => RC.FIELDS[kind][k] && num(p[k]))));
    const order = RC.SCREENS.filter((s) => s.kind === kind).flatMap((s) => s.fields.map((k) => [k, s.need]));
    const seen = new Set();
    return order.filter(([k, n]) => !seen.has(k) && seen.add(k) && (used.has(k) || (n <= db.mode && RC.RAW[kind].includes(k)))).map(([k]) => k);
  };
  const show = (kind, k, v) => {
    if (!num(v)) return '';
    const t = RC.FIELDS[kind][k].type;
    return t === 'ip' ? S.editIp(v) : t === 'r3' ? S.r3(v) : t === 'r2' ? S.r2(v) : String(v);
  };
  const issues = (kind) => {
    const d = ui.draft, prev = prevSnap(d.date, d.id);
    return d[kind].map((p) => {
      const old = prev && (prev[kind] || []).find((x) => x.name === p.name);
      return S.check(p, kind, old, d.lobby);
    });
  };
  const editTable = (kind) => {
    const fs = draftFields(kind), iss = issues(kind);
    const head = `<tr><th>선수</th>${fs.map((k) => `<th>${RC.FIELDS[kind][k].name}</th>`).join('')}<th></th></tr>`;
    const rows = ui.draft[kind].map((p, i) => {
      const bad = new Set(iss[i].flatMap((x) => x.fields));
      const nameBad = !p.name || p.name.startsWith('이름 확인');
      return `<tr><td><input data-k="${kind}" data-i="${i}" data-f="name" class="${nameBad ? 'chk' : ''}" value="${esc(p.name)}" aria-label="선수 이름" placeholder="이름"></td>` +
        fs.map((k) => `<td><input data-k="${kind}" data-i="${i}" data-f="${k}" inputmode="decimal" class="${bad.has(k) || (p._low && p._low[k]) ? 'chk' : ''}" value="${show(kind, k, p[k])}" aria-label="${esc(p.name)} ${RC.FIELDS[kind][k].name}"></td>`).join('') +
        `<td><button class="x" data-del="${kind}:${i}" aria-label="${esc(p.name)} 줄 삭제">✕</button></td></tr>`;
    }).join('');
    return `<div class="scroll"><table class="edit"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  };
  /* 구단 합계 줄과 선수 합을 맞춰 본다. 맞은 열의 흐린 칸은 확정한다 */
  const sumIssues = () => {
    const d = ui.draft, li = [];
    for (const kind of ['bat', 'pit']) {
      const T = (d.team && d.team[kind]) || {}, gap = [];
      if (!d[kind].length) continue;
      for (const k of RC.SUMS[kind]) {
        if (!num(T[k]) || !d[kind].some((p) => num(p[k])) || (kind === 'bat' && !d[kind].every((p) => num(p[k])))) continue;
        const diff = T[k] - d[kind].reduce((a, p) => a + (p[k] || 0), 0);
        if (diff) gap.push([k, diff]); else d[kind].forEach((p) => p._low && delete p._low[k]);
      }
      const txt = (q) => q.map(([k, v]) => `${RC.FIELDS[kind][k].name} ${k === 'ip' ? S.fmtIp(Math.abs(v)) : Math.abs(v)}`).join(', ');
      if (kind === 'pit' && (gap.length > 1 || d.pit.length >= 10) && gap.length && gap.every((q) => q[1] > 0)) li.push(`투수 기록이 구단 합계보다 적어요(${txt(gap)}). <b>표 아래에 잘리거나 가려진 투수가 있어요.</b> 아래로 내려서 찍은 사진을 추가하면 자동으로 합쳐집니다.`);
      else if (gap.length) li.push(`${kind === 'bat' ? '타자' : '투수'} 합이 구단 합계와 달라요: ${txt(gap)} 차이. 이 열에 잘못 읽힌 숫자가 있어요.`);
      const L = d.lobby;
      if (num(T.g) && [L.w, L.d, L.l].every(num) && T.g !== L.w + L.d + L.l) li.push(`기록실 경기 수(${T.g})와 로비 승무패 합(${L.w + L.d + L.l})이 달라요. 같은 시점에 찍은 사진인지 봐 주세요.`);
    }
    const anon = [...d.bat, ...d.pit].filter((p) => p.name.startsWith('이름 확인')).length;
    if (anon) li.push(`이름을 못 읽은 선수가 ${anon}명 있어요. 이름 칸에 한 번만 적어 두면 다음부터는 알아서 찾습니다.`);
    if (d.lobby.warn) li.push('로비의 승무패를 승률로 확인하지 못했어요. 승·무·패 숫자를 봐 주세요.');
    return [...new Set(li)];
  };
  const issueList = () => {
    const d = ui.draft, li = sumIssues();
    for (const kind of ['bat', 'pit']) issues(kind).forEach((x, i) => x.forEach((q) => li.push(`<b>${esc(d[kind][i].name || '이름 없음')}</b> ${esc(q.msg)}`)));
    const prev = prevSnap(d.date, d.id);
    if (prev) for (const kind of ['bat', 'pit']) {
      const names = new Set(d[kind].flatMap((p) => [p.name, p._was]));
      const gone = (prev[kind] || []).filter((p) => !names.has(p.name)).map((p) => esc(p.name));
      if (gone.length) li.push(`지난 기록에 있던 <b>${gone.join(', ')}</b> 선수가 없어요. 이름이 잘못 읽혔는지 확인해 주세요.`);
    }
    const low = ['bat', 'pit'].reduce((s, k) => s + d[k].reduce((t, p) => t + Object.values(p._low || {}).filter(Boolean).length, 0), 0);
    if (low) li.push(`흐리게 읽힌 숫자가 ${low}칸 있어요. 노란 칸을 봐 주세요.`);
    return li.length ? `<div class="note"><b>확인할 곳 ${li.length}건</b><ul>${li.slice(0, 12).map((x) => `<li>${x}</li>`).join('')}${li.length > 12 ? `<li>외 ${li.length - 12}건</li>` : ''}</ul></div>` : `<p class="sub">구단 합계와 화면끼리의 숫자를 맞춰 봤고 어긋난 곳이 없어요.</p>`;
  };
  const viewDraft = () => {
    const d = ui.draft;
    const lf = (k, n) => `<label class="f">${n}<input type="number" min="0" inputmode="numeric" data-lobby="${k}" value="${num(d.lobby[k]) ? d.lobby[k] : ''}" style="width:96px"></label>`;
    return `<section>
      <h2>읽은 숫자를 확인해 주세요</h2>
      ${dayPick(d.date, d.id)}
      <div class="row">
        <label class="f">구단명<input type="text" id="dTeam" value="${esc(db.team)}" maxlength="24" style="width:170px"></label>
        ${lf('w', '승')}${lf('d', '무')}${lf('l', '패')}${lf('pts', '챌린지 포인트')}${lf('rank', '포인트 순위')}${lf('total', '통합 랭킹')}
      </div>
      <div id="iss">${issueList()}</div>
    </section>
    ${['bat', 'pit'].map((k) => `<section><div class="row end"><h3>${k === 'bat' ? '타자' : '투수'} ${d[k].length}명</h3><button class="link" data-addrow="${k}">선수 추가</button></div>${d[k].length ? editTable(k) : '<p class="sub">읽은 기록이 없어요.</p>'}</section>`).join('')}
    <p class="sub">같은 이름의 다른 카드는 박병호'18처럼 연도를 붙이면 따로 계산돼요. 이닝은 12⅔을 12.2로 적으면 됩니다.</p>
    <div class="row"><button class="btn pri" data-act="saveDraft">저장하고 리포트 보기</button><button class="btn" data-act="backDraft">${ui.shots.length ? '사진으로 돌아가기' : '취소'}</button></div>`;
  };
  const saveDraft = () => {
    const d = ui.draft;
    for (const k of ['bat', 'pit']) {
      d[k] = d[k].filter((p) => p.name.trim() && Object.keys(p).some((f) => RC.FIELDS[k][f] && num(p[f])));
      const n = d[k].map((p) => p.name), dup = n.find((x, i) => n.indexOf(x) !== i);
      if (dup) return toast(`${dup} 선수가 두 줄이에요. 연도를 붙이거나 한 줄을 지워 주세요.`);
    }
    if (!d.bat.length && !d.pit.length) return toast('저장할 선수 기록이 없어요.');
    const sid = S.seasonOf(d.date);
    const s = (db.seasons[sid] = db.seasons[sid] || { id: sid, snaps: [] });
    const same = s.snaps.find((x) => x.date === d.date && x.id !== d.id);
    if (same && !confirm(`${d.date} 기록이 이미 있어요. 새 기록으로 바꿀까요?`)) return;
    // 이름을 고치면 같은 이름으로 저장한 다른 날 기록과 보직도 함께 바꾼다. 그래야 날짜끼리 이어진다
    for (const k of ['bat', 'pit']) for (const p of d[k]) {
      const was = p._was, now = p.name.trim();
      if (!was || was === now) continue;
      for (const q of Object.values(db.seasons)) if (q.id === sid || !was.startsWith('이름 확인')) for (const n of q.snaps) {
        const hit = n.id !== d.id && (n[k] || []).find((x) => x.name === was);
        if (hit && !n[k].some((x) => x.name === now)) hit.name = now;
      }
      if (db.roles[was] && !db.roles[now]) { db.roles[now] = db.roles[was]; delete db.roles[was]; }
    }
    const clean = (p) => { const { _low, _was, ...r } = p; return { ...r, name: p.name.trim() }; };
    // 날짜를 바꿔 다른 시즌으로 옮긴 경우까지 고려해 같은 기록은 모두 걷어 낸다
    for (const q of Object.values(db.seasons)) q.snaps = q.snaps.filter((x) => x.id !== d.id && !(q.id === sid && x.date === d.date));
    s.snaps.push({ ...d, bat: d.bat.map(clean), pit: d.pit.map(clean) });
    for (const q of Object.values(db.seasons)) if (!q.snaps.length) delete db.seasons[q.id];
    if (save()) toast('저장했어요.');
    ui.draft = null; ui.date = null; clearShots(); ui.season = sid; ui.a = ui.b = ui.seg = null; go('report');
  };

  /* ---------- 리포트 ---------- */
  const est = (p, s) => (p.est && s !== '–' ? `≈${s}` : s);
  const lv = (l) => `<span class="lv ${l}">${S.LEVEL[l]}</span>`;
  const deltaTxt = (a, b, up) => {
    if (!num(a) || !num(b) || a <= 0) return '–';
    const d = (b / a - 1) * 100;
    return `<span class="${d * up >= 0 ? 'good' : 'bad'}">${d >= 0 ? '▲' : '▼'}${Math.abs(d).toFixed(1)}%</span>`;
  };
  let cur = null;
  const viewReport = () => {
    const { team, season, roles } = src();
    if (!season) return `<section><h2>아직 저장한 기록이 없어요</h2><p class="sub">기록실 스크린샷을 올리면 여기에 요일별 성적이 나옵니다.</p><div class="row"><button class="btn pri" data-tab="add">기록 넣기</button><button class="btn" data-act="sample">샘플 리포트 보기</button></div></section>`;
    const an = S.analyze(season, roles), o = an.options;
    const pick = (label) => o.find((x) => x.label === label);
    const a = pick(ui.a) || an.early || an.segs[0];
    let b = ui.b === '-' ? null : pick(ui.b) || an.late;
    if (b === a) b = null;
    const seg = pick(ui.seg) || (an.segs.length > 1 ? an.total : an.segs[0]);
    cur = { team, season, an, a, b, sample: !!ui.sample };
    const cmp = b ? S.compare(a, b) : [], hi = S.highlights(an.total, cmp), t = an.total;
    const cols = an.segs.length > 1 ? [...an.segs, t] : an.segs;
    const line = (n, get) => `<tr><td>${n}</td>${cols.map((c) => `<td class="${c === t ? 'sum' : ''}">${get(c)}</td>`).join('')}</tr>`;
    const sel = (id, val, none) => `<select id="${id}" aria-label="비교 구간">${none ? '<option value="-">비교 안 함</option>' : ''}${o.map((x) => `<option ${x.label === val ? 'selected' : ''}>${x.label}</option>`).join('')}</select>`;
    const warns = [...new Set(an.segs.flatMap((s) => s.warn))];
    const seasons = Object.keys(db.seasons).sort().reverse();
    return `<div class="board">
        <div class="row end"><div><h2>${esc(team || '우리 구단')}</h2>
          ${ui.sample || seasons.length < 2 ? `<p class="sub">${season.id} ~ ${S.seasonEnd(season.id)}</p>` : `<select id="seasonSel" aria-label="시즌" style="color:var(--ink)">${seasons.map((id) => `<option value="${id}" ${id === season.id ? 'selected' : ''}>${id} 시즌</option>`).join('')}</select>`}</div>
          <button class="btn" data-act="share">공유 이미지 만들기</button></div>
        <p class="rec">${num(t.games) ? `${t.games}경기 ${t.w}승 ${t.d}무 ${t.l}패, 승률 ${S.pc(t.winp)}` : '승무패를 넣으면 경기당 기록까지 나와요'}</p>
        <div class="scroll"><table><thead><tr><th>팀 성적</th>${cols.map((c) => `<th>${c.label}</th>`).join('')}</tr></thead><tbody>
          ${cols.some((s) => num(s.start)) ? line('시작 점수', (s) => (s === t && cols.length > 1 ? '' : num(s.start) ? S.int(s.start) : '시즌 초반')) : ''}
          ${line('승-무-패', (s) => (num(s.games) ? `${s.w}-${s.d}-${s.l}` : '–'))}
          ${line('OPS', (s) => est(s.batTeam, S.r3(s.batTeam.ops)))}
          ${line('경기당 득점', (s) => S.r2(s.rg))}
          ${line('경기당 홈런', (s) => S.r2(s.hrg))}
          ${line('ERA', (s) => S.r2(s.pitTeam.era))}
          ${line('WHIP', (s) => S.r2(s.pitTeam.whip))}
          ${line('포인트 순위', (s) => (num(s.rank) ? `${S.int(s.rank)}위` : '–'))}
          ${cols.every((s) => !num(s.total)) ? '' : line('통합 랭킹', (s) => (num(s.total) ? `${S.int(s.total)}위` : '–'))}
          ${line('끝난 점수', (s) => S.int(s.pts))}
        </tbody></table></div></div>
      <div id="shareOut" hidden></div>
      ${warns.length ? `<div class="note"><b>숫자를 볼 때 알아 둘 점</b><ul>${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
      ${an.segs.length > 1 ? `<section><div class="row end"><h2>강한 상대에게 누가 버텼나</h2><div class="row">${sel('selA', a.label)}<span>→</span>${sel('selB', b ? b.label : '-', true)}</div></div>
        ${b ? toughView(a, b) : '<p class="sub">비교할 뒤 구간을 골라 주세요.</p>'}</section>` : `<div class="next"><b>아직은 약한 상대와 강한 상대의 성적이 섞여 있어요</b><p>${nextTip(an.snaps[0])}</p></div>`}
      <section id="cards"><h2>${o.length > 1 ? '주 전체와 요일별 성적표' : `${seg.label}요일 성적표`}</h2>
        ${o.length > 1 ? `<div class="segs" role="group" aria-label="성적표 구간">${[an.total, ...o.filter((x) => x !== an.total)].map((x) => `<button data-seg="${x.label}" aria-pressed="${x === seg}">${x === an.total ? '주 전체' : x.label}</button>`).join('')}</div>` : ''}
        <p class="sub">${segLine(seg)}</p>
        <h3>타자</h3>${batTable(seg, roles)}<h3>선발</h3>${pitTable(seg, roles, true)}<h3>불펜</h3>${pitTable(seg, roles, false)}
        <p class="sub">등판은 팀 경기 대비 등판 비율, 이닝 비중은 팀 전체 이닝에서 차지하는 비율이에요.${seg.bat.some((p) => p.est) ? ' ≈는 누적 출루율로 역산한 추정치입니다.' : ''}</p></section>
      ${an.segs.length > 2 ? `<section><h2>선수별 요일 흐름</h2><p class="sub">흐린 숫자는 그 구간의 타석이나 이닝이 적은 기록이에요.</p>${flow('타자 OPS', an, 'bat', 'ops', S.r3, -1)}${flow('투수 ERA', an, 'pit', 'era', S.r2, 1)}</section>` : ''}
      ${an.segs.length > 1 ? `<section><h2>상대가 강해질수록 팀 성적은</h2><p class="sub">오른쪽으로 갈수록 높은 점수에서 만난 상대예요.</p><div class="lcs">${lineChart('팀 OPS', an.segs, (s) => s.batTeam.ops, S.r3)}${lineChart('팀 ERA (낮을수록 좋음)', an.segs, (s) => s.pitTeam.era, S.r2)}</div></section>` : ''}
      ${an.segs.length > 1 && hi.length ? `<section><h2>눈에 띄는 선수</h2><dl class="hi">${hi.map((h) => `<div><dt>${h.k}</dt><dd>${esc(h.name)}</dd><dd>${h.v}</dd></div>`).join('')}</dl><p class="sub">MVP와 피홈런 주의는 시즌 전체, 유지력과 하락폭은 위에서 고른 비교 구간 기준이에요. 표본이 부족한 선수는 뺐습니다.</p></section>` : ''}
      ${teamView(t)}`;
  };

  /* ---------- 팀 분석: 기록을 한 번만 넣어도 나온다 ---------- */
  const rankBars = (title, rows, key, fmt, team, note) => {
    const l = rows.filter((p) => num(p[key]));
    if (!l.length) return '';
    const max = Math.max(...l.map((p) => p[key]), num(team) ? team : 0) * 1.04 || 1, X = (v) => (v / max) * 100;
    return `<div class="rk"><h3>${title}</h3><p class="sub">${num(team) ? `세로선은 팀 ${fmt(team)}. ` : ''}${note}</p><ol class="rank">${l.map((p) => `<li class="${p.level === 'low' ? 'low' : ''}" tabindex="0" data-tip="${esc(p.name)} ${fmt(p[key])}, ${num(p.pa) ? `${S.int(p.pa)}타석` : `${S.fmtIp(p.ip)}이닝`}, 표본 ${S.LEVEL[p.level]}"><b>${esc(p.name)}</b><span class="t"><i style="width:${X(p[key])}%"></i>${num(team) ? `<u style="left:${X(team)}%"></u>` : ''}</span><span class="v">${p.est ? '≈' : ''}${fmt(p[key])}</span></li>`).join('')}</ol></div>`;
  };
  const teamView = (t) => {
    const q = S.insight(t), li = (l, none) => (l.length ? `<ul>${l.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('')}</ul>` : `<p class="sub">${none}</p>`);
    const by = (l, key, dir) => [...l].sort((x, y) => (x.level === 'low') - (y.level === 'low') || dir * ((x[key] ?? 0) - (y[key] ?? 0)));
    const low = t.bat.some((p) => p.level === 'low') || t.pit.some((p) => p.level === 'low');
    return `<section><h2>우리 팀 강점과 약점</h2>
        <div class="gw"><div><h3 class="good">강점</h3>${li(q.good, '아직 뚜렷한 강점이 없어요.')}</div><div><h3 class="bad">약점</h3>${li(q.weak, '눈에 띄는 약점이 없어요.')}</div></div>
        ${q.facts.length ? `<dl class="hi two">${q.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
        <p class="sub">${t.label} 성적이고, 다른 유저와 비교한 게 아니라 우리 팀 기록만 보고 고른 거예요.</p></section>
      <section><h2>우리 팀 선수 순위</h2><div class="lcs">
        ${rankBars('타자 OPS', by(t.bat, 'ops', -1), 'ops', S.r3, t.batTeam.ops, '길수록 잘 친 선수예요.')}
        ${rankBars('선발 ERA', by(t.pit.filter((p) => p.sp), 'era', 1), 'era', S.r2, t.pitTeam.era, '짧을수록 잘 막은 투수예요.')}
        ${rankBars('불펜 ERA', by(t.pit.filter((p) => !p.sp), 'era', 1), 'era', S.r2, t.pitTeam.era, '짧을수록 잘 막은 투수예요.')}</div>
        ${low ? '<p class="sub">흐린 줄은 타석이나 이닝이 적어서 아래로 내렸어요.</p>' : ''}</section>
      ${q.watch.length ? `<section><h2>점검해 볼 선수</h2><ul class="watch">${q.watch.map((w) => `<li><b>${esc(w.name)}</b><span>${w.why.join('<br>')}</span></li>`).join('')}</ul></section>` : ''}
      ${q.lead.length ? `<section><h2>부문별 1위</h2><dl class="hi two">${q.lead.map((h) => `<div><dt>${h.k}</dt><dd>${esc(h.name)}</dd><dd>${h.v}</dd></div>`).join('')}</dl></section>` : ''}`;
  };
  const nextTip = (snap) => {
    if (S.dayIndex(snap.date) === 6) return '지금은 주 전체 성적만 있어요. 이번 주 앞 요일에 찍어 둔 사진이 있으면 지금 넣어도 돼요. 그 요일을 고르고 올리면 요일별 성적으로 나눠 드려요.';
    return '점수가 더 오른 뒤에 한 번 더 넣으면, 그 뒤 경기만 떼어 강한 상대에게 누가 버티고 누가 떨어지는지 보여 드려요. 매일 한 번씩 넣으면 가장 정확해요.';
  };

  const segLine = (s) => [num(s.games) ? `${s.games}경기 ${s.w}승 ${s.d}무 ${s.l}패` : '', num(s.batTeam.ops) ? `팀 OPS ${S.r3(s.batTeam.ops)}` : '', num(s.pitTeam.era) ? `팀 ERA ${S.r2(s.pitTeam.era)}` : '', num(s.start) ? `${S.int(s.start)}점에서 시작` : ''].filter(Boolean).join(' · ');
  const flow = (title, an, kind, key, fmt, dir) => {
    const cols = [...an.segs, an.total], at = cols.map((s) => new Map(s[kind].map((p) => [p.name, p])));
    const rows = an.total[kind].filter((p) => num(p[key])).sort((x, y) => (x.level === 'low') - (y.level === 'low') || dir * (x[key] - y[key]));
    const T = kind === 'bat' ? 'batTeam' : 'pitTeam';
    return rows.length ? `<h3>${title}</h3><div class="scroll"><table><thead><tr><th>선수</th>${cols.map((s) => `<th>${s === an.total ? '주 전체' : s.label}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td>${at.map((m) => { const p = m.get(r.name); return `<td class="${p && p.level === 'low' ? 'dim' : ''}">${p ? fmt(p[key]) : '–'}</td>`; }).join('')}</tr>`).join('')}<tr class="tot"><td>팀</td>${cols.map((s) => `<td>${fmt(s[T][key])}</td>`).join('')}</tr></tbody></table></div>` : '';
  };
  const lineChart = (title, segs, get, fmt) => {
    const v = segs.map(get), ok = v.filter(num);
    if (ok.length < 2) return '';
    const lo = Math.min(...ok), hi = Math.max(...ok), pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
    const X = (i) => (i / (segs.length - 1)) * 100, Y = (q) => 100 - ((q - lo + pad) / (hi - lo + pad * 2)) * 100;
    const pts = v.map((q, i) => (num(q) ? `${X(i)},${Y(q)}` : null)).filter(Boolean).join(' ');
    return `<div class="lc"><h3>${title}</h3><div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--a)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      ${v.map((q, i) => (num(q) ? `<span class="dot" tabindex="0" style="left:${X(i)}%;top:${Y(q)}%" data-tip="${segs[i].label} ${fmt(q)}, ${segs[i].games ?? '?'}경기"></span><span class="val" style="left:${X(i)}%;top:${Y(q)}%">${fmt(q)}</span>` : '')).join('')}</div>
      <div class="xs">${segs.map((s, i) => `<span style="left:${X(i)}%">${s.label}</span>`).join('')}</div></div>`;
  };
  const dumbbell = (rows, a, b) => {
    if (!rows.length) return '<p class="sub">두 구간에 모두 나온 타자가 없어요.</p>';
    const vals = rows.flatMap((r) => [r.a, r.b]), lo = Math.max(0, Math.min(...vals) - 0.08), hi = Math.max(...vals) + 0.05;
    const X = (v) => ((v - lo) / (hi - lo)) * 100;
    return `<div class="row end"><h3>타자 OPS (${b.label}에 잘 친 순)</h3><div class="legend"><span><i style="background:var(--a)"></i>${a.label}</span><span><i style="background:var(--b)"></i>${b.label}</span></div></div>
      <div class="dumb">${rows.map((r) => `<div class="r ${r.level === 'low' ? 'low' : ''}"><b>${esc(r.name)}</b><div class="t" tabindex="0" data-tip="${esc(r.name)}: ${a.label} ${S.r3(r.a)}, ${b.label} ${S.r3(r.b)}, 표본 ${S.LEVEL[r.level]}"><span class="bar" style="left:${Math.min(X(r.a), X(r.b))}%;width:${Math.abs(X(r.a) - X(r.b))}%"></span><span class="dot" style="left:${X(r.a)}%;background:var(--a)"></span><span class="dot" style="left:${X(r.b)}%;background:var(--b)"></span></div><span class="v">${r.est ? '≈' : ''}${S.r3(r.a)} → ${S.r3(r.b)}</span><span class="k">${num(r.keep) ? (r.keep * 100).toFixed(1) + '%' : '–'}</span></div>`).join('')}</div>`;
  };
  const toughView = (a, b) => {
    const q = S.tough(a, b), at = (s) => (num(s.start) ? `${s.label}(${S.int(s.start)}점에서 시작)` : s.label);
    const best = (l, tag) => { const m = l.filter((r) => r.tag === tag); return tag === 'up' ? m.slice(0, 3) : m.slice(-3).reverse(); }; // 앞에서부터 잘한 순
    const pick = (tag) => [...best(q.bat, tag).map((r) => [r.name, `OPS ${S.r3(r.a)} → ${S.r3(r.b)}`]), ...best(q.pit, tag).map((r) => [r.name, `ERA ${S.r2(r.a)} → ${S.r2(r.b)}`])];
    const li = (l, none) => (l.length ? `<ul>${l.map(([n, v]) => `<li><b>${esc(n)}</b><span>${v}</span></li>`).join('')}</ul>` : `<p class="sub">${none}</p>`);
    const early = [a, b].some((s) => s.level === 'low');
    return `<p class="sub">${at(a)} → ${at(b)} 비교예요. ${num(q.keep) ? `팀 OPS는 앞 구간의 <b>${(q.keep * 100).toFixed(1)}%</b>였고, 선수마다 이보다 잘 버텼는지를 봤어요.` : ''}${q.easier ? ' <b>뒤 구간의 시작 점수가 더 낮아서, 이번에는 상대가 더 강했다고 보기 어려워요.</b>' : ''}</p>
      ${early ? '<div class="note">경기 수가 적은 구간이 있어요. 결과가 우연히 튈 수 있으니 참고만 해 주세요.</div>' : ''}
      <div class="gw duo"><div><h3 class="good">강팀에도 강한 선수</h3>${li(pick('up'), '아직 뚜렷한 선수가 없어요.')}</div><div><h3 class="bad">상대가 강해지면 떨어지는 선수</h3>${li(pick('down'), '팀보다 크게 떨어진 선수가 없어요.')}</div></div>
      ${dumbbell(q.bat, a, b)}
      ${q.pit.length ? `<h3>투수 ERA (${b.label}에 잘 막은 순)</h3><div class="scroll"><table><thead><tr><th>투수</th><th>${a.label}</th><th>${b.label}</th><th>변화</th><th>표본</th></tr></thead><tbody>${q.pit.map((r) => `<tr><td>${esc(r.name)}</td><td>${S.r2(r.a)}</td><td>${S.r2(r.b)}</td><td class="${r.rise <= 0 ? 'good' : 'bad'}">${r.rise > 0 ? '+' : ''}${r.rise.toFixed(2)}</td><td>${lv(r.level)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <h3>팀 전체</h3>${compareTeam(a, b)}${!cur.an.weekend ? '<p class="sub">금요일과 토·일요일 기록이 모두 있으면 평일과 주말로도 나눠 볼 수 있어요.</p>' : ''}`;
  };
  const compareTeam = (a, b) => `<div class="scroll"><table><thead><tr><th>팀</th><th>${a.label}</th><th>${b.label}</th><th>변화</th></tr></thead><tbody>${[
    ['OPS', (s) => s.batTeam.ops, S.r3, 1], ['경기당 득점', (s) => s.rg, S.r2, 1], ['경기당 홈런', (s) => s.hrg, S.r2, 1], ['경기당 실점', (s) => s.rag, S.r2, -1], ['ERA', (s) => s.pitTeam.era, S.r2, -1], ['WHIP', (s) => s.pitTeam.whip, S.r2, -1],
  ].map(([n, g, f, u]) => `<tr><td>${n}</td><td>${f(g(a))}</td><td>${f(g(b))}</td><td>${deltaTxt(g(a), g(b), u)}</td></tr>`).join('')}
    <tr><td>표본</td><td>${lv(a.level)}</td><td>${lv(b.level)}</td><td></td></tr></tbody></table></div>`;

  const BATC = [['타석', (p) => S.int(p.pa)], ['OPS', (p) => est(p, S.r3(p.ops))], ['타율', (p) => S.r3(p.avg)], ['출루율', (p) => est(p, S.r3(p.obp))], ['장타율', (p) => S.r3(p.slg)], ['안타', (p) => S.int(p.h)], ['홈런', (p) => S.int(p.hr)], ['타점', (p) => S.int(p.rbi)], ['득점', (p) => S.int(p.r)], ['ISO', (p) => S.r3(p.iso)], ['BABIP', (p) => S.r3(p.babip)], ['볼넷%', (p) => S.r1(p.bbp)], ['삼진%', (p) => S.r1(p.kp)], ['BB/K', (p) => S.r2(p.bbk)], ['홈런%', (p) => S.r1(p.hrp)], ['장타%', (p) => S.r1(p.xbhp)], ['100타석 타점', (p) => S.r1(p.rbi100)], ['100타석 득점', (p) => S.r1(p.r100)], ['득점권', (p) => S.r3(p.rispavg) + (num(p.rispab) && S.level('risp', p) === 'low' ? ' <small>표본 부족</small>' : '')], ['100타석 병살', (p) => S.r1(p.gidp100)]];
  const PITC = [['경기', (p) => S.int(p.g)], ['이닝', (p) => S.fmtIp(p.ip)], ['ERA', (p) => S.r2(p.era)], ['WHIP', (p) => S.r2(p.whip)], ['승-패', (p) => `${S.int(p.w)}-${S.int(p.l)}`], ['세이브', (p) => S.int(p.sv)], ['홀드', (p) => S.int(p.hld)], ['K/9', (p) => S.r2(p.k9)], ['BB/9', (p) => S.r2(p.bb9)], ['HR/9', (p) => S.r2(p.hr9)], ['H/9', (p) => S.r2(p.h9)], ['K/BB', (p) => S.r2(p.kbb)], ['경기당 이닝', (p) => S.r1(p.ipg)], ['경기당 실점', (p) => S.r2(p.rpg)], ['등판', (p) => S.pc(p.app)], ['이닝 비중', (p) => S.pc(p.share)]];
  const SPC = [['완투율', (p) => S.pc(p.cgp)], ['완봉율', (p) => S.pc(p.shop)]];
  const tbl = (cols, rows, tag, tot) => rows.length ? `<div class="scroll"><table><thead><tr><th>선수</th><th>표본</th>${cols.map((c) => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map((p) => `<tr><td>${tag(p)}${esc(p.name)}${p.isNew ? ' <small>새로 등장</small>' : ''}</td><td>${lv(p.level)}</td>${cols.map((c) => `<td>${c[1](p)}</td>`).join('')}</tr>`).join('')}${tot ? `<tr class="tot"><td>팀</td><td></td>${cols.map((c) => `<td>${c[1](tot)}</td>`).join('')}</tr>` : ''}</tbody></table></div>` : '<p class="sub">기록이 없어요.</p>';
  const batTable = (seg, roles) => {
    const ord = (p) => (roles[p.name] && roles[p.name].order) || 99;
    return tbl(BATC, [...seg.bat].sort((x, y) => ord(x) - ord(y) || (y.ops ?? -1) - (x.ops ?? -1)), (p) => (ord(p) < 99 ? `<small>${ord(p)}번</small> ` : ''), seg.batTeam);
  };
  const pitTable = (seg, roles, sp) => {
    const role = (p) => (roles[p.name] && roles[p.name].role) || '';
    const at = (p) => { const i = RC.ROLES.indexOf(role(p)); return i < 0 ? 99 : i; };
    return tbl(sp ? [...PITC, ...SPC] : PITC, seg.pit.filter((p) => p.sp === sp).sort((x, y) => at(x) - at(y) || (y.ip ?? 0) - (x.ip ?? 0)), (p) => (role(p) ? `<small>${role(p)}</small> ` : ''));
  };

  let shareUrl = null, shareBlob = null;
  const share = async () => {
    const out = $('#shareOut');
    shareBlob = await RC.shareImage(cur);
    if (shareUrl) URL.revokeObjectURL(shareUrl);
    shareUrl = URL.createObjectURL(shareBlob);
    const file = new File([shareBlob], `랭챌_${cur.season.id}.png`, { type: 'image/png' });
    const can = navigator.canShare && navigator.canShare({ files: [file] });
    out.innerHTML = `<section><h2>공유 이미지</h2><img class="shareImg" src="${shareUrl}" alt="랭킹 챌린지 리포트 이미지"><div class="row"><a class="btn pri" href="${shareUrl}" download="${file.name}" style="text-decoration:none">이미지 저장</a>${can ? '<button class="btn" data-act="nativeShare">다른 앱으로 보내기</button>' : ''}</div></section>`;
    out.hidden = false; out.file = file; out.scrollIntoView({ behavior: 'smooth' });
  };

  /* ---------- 타순·보직 ---------- */
  const viewRoles = () => {
    const { season, roles } = src();
    if (!season) return `<section><h2>타순·보직</h2><p class="sub">기록을 먼저 넣으면 선수 목록이 여기에 나와요.</p><div><button class="btn pri" data-tab="add">기록 넣기</button></div></section>`;
    const last = [...season.snaps].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const line = (p, kind) => {
      const r = roles[p.name] || {};
      const opts = kind === 'bat' ? Array.from({ length: 9 }, (_, i) => [i + 1, `${i + 1}번`]) : RC.ROLES.map((x) => [x, x]);
      return `<tr><td>${esc(p.name)}</td><td><select data-role="${kind}" data-name="${esc(p.name)}" aria-label="${esc(p.name)} ${kind === 'bat' ? '타순' : '보직'}"><option value="">정하지 않음</option>${opts.map(([v, n]) => `<option value="${v}" ${String(kind === 'bat' ? r.order : r.role) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></td></tr>`;
    };
    return `<section><h2>타순·보직</h2><p class="sub">기록실은 성적순이라 타순과 보직을 알 수 없어요. 한 번 정해 두면 다음 시즌에도 그대로 씁니다. 보직을 안 정한 투수는 경기당 3이닝 이상이면 선발로 봐요.</p></section>
      ${['bat', 'pit'].map((k) => `<section><h3>${k === 'bat' ? '타자' : '투수'}</h3><div class="scroll"><table><tbody>${last[k].map((p) => line(p, k)).join('')}</tbody></table></div></section>`).join('')}`;
  };

  /* ---------- 보관함 ---------- */
  const viewBox = () => {
    const ids = Object.keys(db.seasons).sort().reverse();
    return `<section><h2>보관함</h2><p class="sub">기록은 이 브라우저에만 저장돼요. 방문 기록을 지우거나 기기를 바꾸면 사라지니 가끔 백업해 두세요.</p>
      <div class="row"><button class="btn" data-act="export" ${ids.length ? '' : 'disabled'}>백업 파일 받기</button><label class="btn">백업 불러오기<input type="file" id="importF" accept=".json,application/json" hidden></label></div></section>
      ${ids.length ? ids.map((id) => `<section><h3>${id} ~ ${S.seasonEnd(id)}</h3><div class="scroll"><table><tbody>${[...db.seasons[id].snaps].sort((a, b) => (a.date < b.date ? -1 : 1)).map((s) => `<tr><td>${RC.DAYS[S.dayIndex(s.date)]}요일</td><td>${[s.lobby.w, s.lobby.d, s.lobby.l].every(num) ? `${s.lobby.w}승 ${s.lobby.d}무 ${s.lobby.l}패` : '승무패 없음'}</td><td>타자 ${s.bat.length} · 투수 ${s.pit.length}</td><td><button class="link" data-edit="${s.id}">고치기</button></td><td><button class="link" data-rm="${s.id}">삭제</button></td></tr>`).join('')}</tbody></table></div><div><button class="link" data-open="${id}">리포트 보기</button></div></section>`).join('') : '<p class="sub">저장한 시즌이 없어요.</p>'}`;
  };
  const find = (id) => Object.values(db.seasons).flatMap((s) => s.snaps).find((x) => x.id === id);
  const importFile = async (f) => {
    try {
      const j = JSON.parse(await f.text());
      if (!j || typeof j.seasons !== 'object' || !Object.values(j.seasons).every((s) => /^\d{4}-\d\d-\d\d$/.test(s.id) && Array.isArray(s.snaps) && s.snaps.every((n) => /^\d{4}-\d\d-\d\d$/.test(n.date) && /^[\w-]+$/.test(n.id) && n.lobby && Array.isArray(n.bat) && Array.isArray(n.pit)))) throw 0;
      if (Object.keys(db.seasons).length && !confirm('같은 주의 기록은 백업 파일 내용으로 바뀝니다. 계속할까요?')) return;
      for (const s of Object.values(j.seasons)) db.seasons[s.id] = s;
      db.roles = { ...db.roles, ...j.roles }; db.team = db.team || String(j.team || '');
      save(); ui.season = latest(); render(); toast('백업을 불러왔어요.');
    } catch (e) { toast('이 사이트에서 받은 백업 파일이 아니에요.'); }
  };

  /* ---------- 이벤트 ---------- */
  const ACT = {
    review: () => { makeDraft(false); go('add'); },
    manual: () => { ui.sample = null; clearShots(); makeDraft(true); go('add'); },
    clearShots: () => { clearShots(); render(); },
    saveDraft, backDraft: () => { ui.date = ui.shots.length ? ui.draft.date : null; ui.draft = null; go('add'); },
    sample: () => { ui.sample = RC.sample(); ui.a = ui.b = ui.seg = null; go('report'); },
    endSample: () => { ui.sample = null; ui.a = ui.b = ui.seg = null; go(ui.season ? 'report' : 'add'); },
    share: () => share().catch(() => toast('이미지를 만들지 못했어요. 다시 눌러 주세요.')),
    nativeShare: () => navigator.share({ files: [$('#shareOut').file] }).catch(() => {}),
    export: () => {
      const u = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: u, download: `랭챌백업_${S.toIso(new Date())}.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
    },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) return go(d.tab);
    if (d.act) return ACT[d.act]();
    if (d.mode) { db.mode = +d.mode; save(); return render(); }
    if (d.seg) { const y = scrollY; ui.seg = d.seg; render(); scrollTo(0, y); const el = $(`[data-seg="${d.seg}"]`); if (el) el.focus({ preventScroll: true }); return; }
    if (d.day || d.week) {
      const was = ui.draft ? ui.draft.date : ui.date || guessDate(true), today = S.toIso(new Date());
      let to = d.day || addDays(was, +d.week);
      if (to > today) to = today;
      if (ui.draft) ui.draft.date = to; else ui.date = to;
      render();
      const el = $(d.day ? `[data-day="${to}"]` : `[data-week="${d.week}"]`); if (el) el.focus({ preventScroll: true });
      return;
    }
    if (d.addrow) { ui.draft[d.addrow].push({ name: '' }); return render(); }
    if (d.del) { const [k, i] = d.del.split(':'); ui.draft[k].splice(+i, 1); return render(); }
    if (d.edit) { ui.sample = null; clearShots(); ui.draft = JSON.parse(JSON.stringify(find(d.edit))); for (const k of ['bat', 'pit']) ui.draft[k].forEach((p) => (p._was = p.name)); return go('add'); }
    if (d.open) { ui.sample = null; ui.season = d.open; ui.a = ui.b = ui.seg = null; return go('report'); }
    if (d.rm && confirm('이 기록을 삭제할까요? 되돌릴 수 없어요.')) {
      for (const s of Object.values(db.seasons)) { s.snaps = s.snaps.filter((x) => x.id !== d.rm); if (!s.snaps.length) delete db.seasons[s.id]; }
      if (!db.seasons[ui.season]) ui.season = latest();
      save(); render();
    }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target, d = t.dataset;
    if (t.id === 'files') return addFiles(t.files);
    if (t.id === 'importF') return t.files[0] && importFile(t.files[0]);
    if (t.id === 'seasonSel') { ui.season = t.value; ui.a = ui.b = ui.seg = null; return render(); }
    const y = scrollY;
    if (t.id === 'selA' || t.id === 'selB') { ui[{ selA: 'a', selB: 'b' }[t.id]] = t.value; render(); return scrollTo(0, y); }
    if (d.shot !== undefined && t.value) { const s = ui.shots[+d.shot]; s.state = 'wait'; ui.busy = true; render(); await readShot(s, t.value); ui.busy = false; return render(); }
    if (d.role) {
      const roles = src().roles, r = (roles[d.name] = roles[d.name] || {});
      if (d.role === 'bat') r.order = +t.value || undefined; else r.role = t.value || undefined;
      if (!ui.sample) save();
      return;
    }
    if (!ui.draft) return;
    if (t.id === 'dTeam') { db.team = t.value.trim(); return void save(); }
    if (d.lobby) { ui.draft.lobby[d.lobby] = t.value === '' ? null : Math.max(0, Math.round(+t.value)); delete ui.draft.lobby.warn; $('#iss').innerHTML = issueList(); return; }
    if (d.f) {
      const p = ui.draft[d.k][+d.i];
      if (d.f === 'name') p.name = t.value.trim();
      else {
        const c = t.value.trim() === '' ? { v: null } : RC.parse.cell(t.value, RC.FIELDS[d.k][d.f].type);
        if (c.v === null && t.value.trim()) { toast('숫자로 적어 주세요.'); t.classList.add('chk'); return; }
        p[d.f] = c.v; if (p._low) delete p._low[d.f];
        t.value = show(d.k, d.f, c.v);
      }
      // 표를 다시 그리면 입력 위치를 잃으므로 강조 표시만 갱신한다
      $('#iss').innerHTML = issueList();
      for (const kind of ['bat', 'pit']) issues(kind).forEach((x, i) => {
        const bad = new Set(x.flatMap((q) => q.fields)), q = ui.draft[kind][i];
        document.querySelectorAll(`input[data-k="${kind}"][data-i="${i}"]`).forEach((el) => {
          const f = el.dataset.f;
          el.classList.toggle('chk', f === 'name' ? !q.name || q.name.startsWith('이름 확인') : bad.has(f) || !!(q._low && q._low[f]));
        });
      });
    }
  });
  for (const ev of ['dragover', 'dragleave', 'drop']) document.addEventListener(ev, (e) => {
    const dz = $('#drop'); if (!dz) return;
    e.preventDefault(); dz.classList.toggle('over', ev === 'dragover');
    if (ev === 'drop') addFiles(e.dataTransfer.files);
  });
  const tip = (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]'), el = $('#tip');
    if (!t) { el.hidden = true; return; }
    el.textContent = t.dataset.tip; el.hidden = false;
    const r = t.getBoundingClientRect(), w = el.offsetWidth;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    el.style.top = `${Math.max(8, r.top - el.offsetHeight - 10)}px`;
  };
  document.addEventListener('pointerover', tip);
  document.addEventListener('focusin', tip);
  addEventListener('beforeunload', (e) => { if (ui.draft || ui.busy) e.preventDefault(); });
  render();
  RC._unzip = unzip; RC._addFiles = addFiles; // 테스트용
})();
