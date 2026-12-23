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

  const ui = { tab: 'add', season: null, sample: null, a: null, b: null, seg: null, busy: false,
    page: 'sum', // 리포트 안의 쪽
    sets: [],    // 넣는 중인 기록. 하루치가 하나다: { id, name, shots, date, log, draft }
    cur: null,   // 지금 확인하는 하루치
    all: null }; // 숫자 전체 표를 펼쳤는지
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
    if (ui.tab === 'add' && ui.cur) drawCrops();
  };
  const go = (tab) => { ui.tab = tab; render(); scrollTo(0, 0); };

  /* ---------- 날짜 ---------- */
  const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return S.toIso(new Date(y, m - 1, d + n)); };
  const md = (iso) => iso.slice(5).split('-').map(Number).join('/');
  const dayName = (iso) => RC.DAYS[S.dayIndex(iso)];
  // 새벽 5시 전이면 전날, 월요일은 시즌이 열리는 8시 전이면 일요일로 본다
  const playDay = (time) => { const d = new Date(time); if (d.getHours() < (d.getDay() === 1 ? 8 : 5)) d.setDate(d.getDate() - 1); return S.toIso(d); };
  const stamp = (f) => { // 갤러리의 스크린샷은 이름에 찍은 시각이 들어 있다
    const m = f.name.match(/screenshot\D{0,3}(20\d\d)(\d\d)(\d\d)\D?(\d\d)(\d\d)/i);
    return m ? +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : f.lastModified;
  };
  const lobbyOf = (set) => { const s = set.shots.find((x) => x.res && x.res.type === 'lobby'); return s ? s.res.lobby : null; };
  const gamesOf = (set) => {
    const L = lobbyOf(set); if (L) return L.w + L.d + L.l;
    return Math.max(0, ...set.shots.flatMap((s) => (s.res && s.res.table && s.res.table.team && s.res.table.team.g ? [s.res.table.team.g.v || 0] : [])));
  };
  /* 어느 요일까지의 기록인지 짐작한다. 주는 로비의 시즌 기간, 요일은 압축파일 이름이나 찍은 시각,
     순서는 누적 경기 수로 정한다. 자신이 없으면 unsure를 남겨 확인을 부탁한다 */
  const guessDates = () => {
    const today = playDay(Date.now());
    for (const set of ui.sets) {
      if (set.picked || !set.shots.length) continue;
      const L = lobbyOf(set), week = L && L.week, inWeek = (d) => d && (!week || S.seasonOf(d) === week), hint = RC.parse.dateHint(set.name);
      const shot = playDay(Math.max(...set.shots.map((s) => stamp(s.file)))), day = hint && num(hint.day) ? addDays(week || S.seasonOf(shot), hint.day) : null;
      const sure = [hint && hint.date, day, shot].find((d) => inWeek(d) && d <= today);
      const end = week ? S.seasonEnd(week) : today;
      set.date = sure || (end < today ? end : today);
      set.unsure = !sure;
    }
    const weeks = {};
    for (const set of ui.sets) (weeks[S.seasonOf(set.date)] ||= []).push(set);
    for (const [mon, l] of Object.entries(weeks)) {
      l.sort((x, y) => gamesOf(x) - gamesOf(y));
      for (let i = l.length - 2; i >= 0; i--) if (l[i].date >= l[i + 1].date && !l[i].picked) {
        const d = addDays(l[i + 1].date, -1);
        l[i].date = d < mon ? mon : d; l[i].unsure = true;
      }
    }
    ui.sets.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : gamesOf(x) - gamesOf(y)));
  };
  const days = (set) => {
    const today = S.toIso(new Date()), mon = S.seasonOf(set.date), saved = new Set(((db.seasons[mon] || {}).snaps || []).filter((x) => x.id !== set.id).map((x) => x.date));
    return `<div class="days">${RC.DAYS.map((n, i) => { const iso = addDays(mon, i); return `<button data-day="${iso}" data-set="${set.id}" aria-pressed="${iso === set.date}" ${iso > today ? 'disabled' : ''}><b>${n}</b><span>${iso === today ? '오늘' : md(iso)}</span>${saved.has(iso) ? '<em>저장됨</em>' : ''}</button>`; }).join('')}</div>`;
  };
  const dayPick = (set) => {
    const today = S.toIso(new Date()), { date } = set, mon = S.seasonOf(date), prev = prevSnap(date, set.id);
    const range = S.rangeLabel(prev, { date }), from = prev ? S.dayIndex(prev.date) + 1 : 0, many = S.dayIndex(date) > from;
    return `<div class="dayBox" role="group" aria-label="며칠 경기까지 들어 있는 기록인지">
      <div class="row end"><h3>${set.unsure ? '어느 요일 경기까지 들어 있나요?' : `${md(date)} ${dayName(date)}요일 경기까지가 맞나요?`}</h3><div class="row"><button class="link" data-week="-7">지난주</button>${addDays(mon, 7) <= today ? '<button class="link" data-week="7">다음 주</button>' : ''}</div></div>
      ${days(set)}
      <p class="sub"><b>${range}요일 성적</b>으로 계산해요. ${prev ? `${dayName(prev.date)}요일까지의 지난 기록을 뺍니다.` : '이 주에 이보다 앞선 기록이 없어서 월요일부터 전부 들어가요.'}${many ? ' 이 안에서 하루씩 나눌 수는 없어요.' : ''}</p></div>`;
  };

  /* ---------- 기록 넣기 ---------- */
  const readable = (set) => set.shots.some((s) => s.res && s.res.type === 'table');
  const viewAdd = () => {
    if (ui.busy) return viewBusy();
    if (ui.cur) return viewDraft();
    if (ui.sets.length) return viewSets();
    return `<section>
      <h2>기록실 스크린샷을 올려 주세요</h2>
      <p class="sub">랭킹 챌린지는 전날 점수로 상대가 잡혀서 뒤로 갈수록 강한 팀을 만나요. 기록을 나눠 넣으면 <b>상대가 강해졌을 때 누가 버티는지</b> 알려 드려요. 매일 한 번이면 가장 정확하고, 화·금·일 세 번도 좋아요.</p>
      ${drop('사진이나 압축파일(zip) 고르기', '여러 날을 한꺼번에 올려도 돼요. 하루치씩 압축하거나 폴더로 나눠 두면 요일별로 알아서 나눠요.')}
      <p class="sub">사진은 이 기기 안에서만 읽고, 저장하거나 전송하지 않아요.</p>
      <div class="row"><button class="link" data-act="manual">사진 없이 직접 입력</button>${ui.sample ? '' : '<button class="link" data-act="sample">샘플 리포트 먼저 보기</button>'}</div>
    </section>${guide()}`;
  };
  const drop = (title, text) => `<label class="drop" id="drop"><input type="file" id="files" accept="image/*,.zip,application/zip" multiple><b>${title}</b><span class="sub">${text}</span></label>`;
  const viewBusy = () => {
    const all = ui.sets.flatMap((q) => q.shots), n = all.filter((s) => s.state !== 'wait').length;
    return `<section aria-live="polite"><h2 id="busyT">사진을 읽는 중이에요 (${n}/${all.length}장)</h2><progress id="busyP" max="${all.length}" value="${n}"></progress>
      <p class="sub">첫 몇 장은 표 위치를 찾느라 조금 걸리고, 그다음부터는 빨라져요. 다 읽으면 확인 화면으로 넘어가요.</p></section>`;
  };
  const tick = () => {
    if (ui.tab !== 'add' || !$('#busyT')) return;
    const all = ui.sets.flatMap((q) => q.shots), n = all.filter((s) => s.state !== 'wait').length;
    $('#busyT').textContent = `사진을 읽는 중이에요 (${n}/${all.length}장)`; $('#busyP').max = all.length; $('#busyP').value = n;
  };

  /* 찍는 순서. 긴 표를 옆으로 밀면서 네 칸씩 찍는 모습을 그대로 그린다 */
  const guide = () => {
    const by = (kind, m = db.mode) => RC.SCREENS.filter((s) => s.kind === kind && s.need <= m), count = (m) => RC.SCREENS.filter((s) => s.need <= m).length;
    const strip = (kind) => `<div class="strip" tabindex="0" role="list">${by(kind).map((s, i) => `<div class="fr" role="listitem"><em>${i + 1}</em><div class="cols">${s.fields.map((k) => `<span>${RC.FIELDS[kind][k].name}</span>`).join('')}</div><i></i><i></i><i></i></div>`).join('')}</div>`;
    return `<section><div class="row end"><h2>이렇게 ${count(db.mode)}장만 찍으면 돼요</h2>
        <div class="modes" role="group" aria-label="분석 단계">${[[1, '간편'], [2, '기본'], [3, '정밀']].map(([v, n]) => `<button data-mode="${v}" aria-pressed="${db.mode === v}">${n} ${count(v)}장</button>`).join('')}</div></div>
      <p class="sub">${['', '볼넷 화면이 없어서 출루율과 OPS가 추정치(≈)로 나와요.', '대부분은 이걸로 충분해요. 득점권 성적까지 나옵니다.', '게임이 보여 주는 WHIP·FIP 같은 비율까지 찍어서 숫자를 한 번 더 맞춰 봐요.'][db.mode]}</p>
      <ol class="steps">
        <li><h3>랭킹 챌린지 로비 1장</h3><p class="sub">승무패와 챌린지 포인트, 시즌 기간이 보이게 찍어 주세요.</p></li>
        <li><h3>기록실 타격 ${by('bat').length}장</h3><p class="sub">1위 선수가 가려지지 않게 표를 맨 위로 올리고, 옆으로 밀면서 찍어 주세요. 칸이 겹치거나 밀려도 괜찮아요.</p>${strip('bat')}</li>
        <li><h3>기록실 투구 ${by('pit').length}장</h3><p class="sub">투수가 화면 아래로 넘치면 표를 내려서 한 번 더 찍어 주세요.</p>${strip('pit')}</li>
      </ol></section>`;
  };

  /* ---------- 여러 날 한꺼번에 ---------- */
  const clash = () => { const d = ui.sets.map((s) => s.date); return new Set(d.filter((x, i) => d.indexOf(x) !== i)); };
  const viewSets = () => {
    const ok = ui.sets.filter(readable), twice = clash();
    const card = (set) => {
      if (!readable(set)) return `<div class="set"><div><b>${esc(set.name || '사진')}</b><p class="sub">기록실 표를 찾지 못했어요. 화면 종류를 골라 주거나 빼 주세요.</p></div>${unread(set)}<div><button class="link" data-drop="${set.id}">이 묶음 빼기</button></div></div>`;
      const L = set.draft.lobby, n = issueItems(set.draft).length, bad = twice.has(set.date);
      return `<div class="set"><div class="row end"><div><b>${md(set.date)} ${dayName(set.date)}요일까지</b><p class="sub">${[L.w, L.d, L.l].every(num) ? `${L.w}승 ${L.d}무 ${L.l}패 · ` : ''}사진 ${set.shots.length}장${set.name ? ` · ${esc(set.name)}` : ''}</p></div>
          <button class="${n ? 'btn' : 'link'}" data-open-set="${set.id}">${n ? `확인할 곳 ${n}건` : '숫자 보기'}</button></div>
        ${bad ? '<p class="bad"><b>같은 날짜가 두 개예요.</b> 요일을 다시 골라 주세요.</p>' : set.unsure ? '<p class="ask"><b>요일을 확인해 주세요.</b> 사진만으로는 알 수 없어서 경기 수 순서로 짐작했어요.</p>' : ''}
        ${days(set)}</div>`;
    };
    const left = ok.reduce((n, s) => n + issueItems(s.draft).length, 0);
    return `<section><h2>${ok.length > 1 ? `${ok.length}일치를 읽었어요` : '읽은 사진을 확인해 주세요'}</h2>
        <p class="sub">${ok.length > 1 ? '요일이 맞는지만 봐 주세요. 날짜 순서대로 앞 기록을 빼서 요일별 성적을 계산해요.' : ''}</p>
        <div class="sets">${ui.sets.map(card).join('')}</div>
        ${ok.length ? `<div class="row"><button class="btn pri" data-act="saveSets" ${twice.size ? 'disabled' : ''}>${ok.length > 1 ? '모두 저장하고 리포트 보기' : '저장하고 리포트 보기'}</button><button class="link" data-act="reset">모두 취소</button></div>` : '<div><button class="link" data-act="reset">처음으로</button></div>'}
        ${left ? '<p class="sub">확인할 곳이 남아 있어도 저장할 수 있고, 보관함에서 나중에 고칠 수 있어요.</p>' : ''}
        ${drop('다른 날 사진 더 넣기', '압축파일이나 사진을 더 고르면 하루치로 추가돼요.')}</section>`;
  };
  /* 못 읽은 사진. 라인업이나 카드 화면은 건너뛰는 게 맞으므로 조용히 접어 둔다 */
  const unread = (set) => {
    const l = set.shots.map((s, i) => [s, i]).filter(([s]) => !s.res);
    if (!l.length) return '';
    const opt = RC.SCREENS.map((x) => `<option value="${x.id}">${x.kind === 'lobby' ? '로비' : (x.kind === 'bat' ? '타격 ' : '투구 ') + RC.FIELDS[x.kind][x.fields[0]].name + '~'}</option>`).join('');
    return `<details ${readable(set) ? '' : 'open'}><summary>건너뛴 사진 ${l.length}장</summary><p class="sub">로비나 기록실 화면이 맞다면 종류를 골라 주세요. 왼쪽 첫 지표 이름으로 고르면 돼요.</p><div class="shots">${l.map(([s, i]) => `<div class="shot"><img src="${s.url}" alt=""><div>${s.state === 'err' ? `<span class="bad">${esc(s.err)}</span>` : '알아보지 못한 화면'}<div class="nm">${esc(s.file.name)}</div></div>${s.state === 'err' ? '' : `<select data-shot="${set.id}:${i}" aria-label="${esc(s.file.name)} 화면 종류"><option value="">화면 종류</option>${opt}</select>`}</div>`).join('')}</div></details>`;
  };

  const readShot = async (s, forced, slot) => {
    try {
      const r = await RC.ocr.read(s.file, forced, slot);
      if (r.table) r.table.src = s; // 확인 화면에서 그 칸의 사진을 보여 줄 때 쓴다
      s.res = r.type === 'unknown' ? null : r;
      s.state = 'done';
    } catch (e) { s.state = 'err'; s.err = e.message || '읽지 못했어요.'; s.res = null; }
  };
  /* 압축파일(zip)에서 사진만 꺼낸다. 브라우저에 들어 있는 압축 풀기 기능을 써서 파일이 밖으로 나가지 않는다 */
  const isZip = (f) => /\.zip$/i.test(f.name) || /zip/.test(f.type);
  const unzip = async (file) => {
    if (file.size > 300e6) throw new Error('압축파일이 너무 커요. 날짜별로 나눠 주세요.');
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
      if (out.length >= 200) throw new Error('사진이 200장을 넘어요. 몇 번에 나눠서 올려 주세요.');
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = new Blob([u8.subarray(from, from + size)]);
      const blob = how ? await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : part;
      const f = new File([blob], name, { type: `image/${type}`, lastModified: +new Date((d >> 9) + 1980, ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63) });
      f.dir = path.split(/[\\/]/).slice(0, -1).join('/');
      out.push(f);
    }
    if (!out.length) throw new Error('압축파일 안에 사진이 없어요.');
    return out;
  };
  const group = (list, key) => { const m = new Map(); for (const f of list) { const k = key(f); m.set(k, [...(m.get(k) || []), f]); } return [...m]; };
  const newSet = (name, files = []) => ({ id: `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`, name, date: S.toIso(new Date()), log: [], shots: files.map(toShot) });
  const toShot = (file) => ({ file, url: URL.createObjectURL(file), state: 'wait' });
  /* 올린 파일을 하루치씩 나눈다: 압축파일마다, 그 안에서는 폴더마다, 낱장은 찍은 날마다 */
  const addFiles = async (files) => {
    if (ui.busy) return;
    const list = [...files], zips = list.filter(isZip), imgs = list.filter((f) => !isZip(f) && f.type.startsWith('image/')), fresh = [];
    for (const z of zips) try {
      const base = z.name.replace(/\.zip$/i, ''), dirs = group(await unzip(z), (f) => f.dir);
      for (const [dir, l] of dirs) fresh.push(newSet(dirs.length > 1 && dir ? dir.split('/').pop() : base, l));
    } catch (e) { return toast(/[가-힣]/.test(e.message) ? e.message : `${z.name}을 풀지 못했어요. 사진을 직접 올려 주세요.`); }
    if (imgs.length) {
      const by = group(imgs, (f) => playDay(stamp(f))), split = by.length > 1 && by.every(([, l]) => l.length >= 5);
      if (ui.cur && ui.cur.shots.length && !split) ui.cur.shots.push(...imgs.map(toShot)); // 확인 화면에서 더한 사진은 그날 기록에 합친다
      else for (const [, l] of split ? by : [['', imgs]]) fresh.push(newSet('', l));
    }
    if ((!fresh.length && !imgs.length) || ui.busy) return;
    ui.sample = null;
    if (fresh.length) { if (ui.cur && !ui.cur.shots.length) ui.sets = []; ui.cur = null; }
    ui.sets.push(...fresh);
    ui.busy = true; go('add');
    const queue = ui.sets.flatMap((q) => q.shots).filter((s) => s.state === 'wait');
    await Promise.all(Array.from({ length: RC.ocr.size }, async (_, slot) => { for (let s; (s = queue.shift()); ) { await readShot(s, '', slot); tick(); } }));
    ui.busy = false;
    settle();
    if (ui.tab === 'add') go('add'); else toast('사진을 다 읽었어요. 기록 넣기에서 확인해 주세요.');
  };
  /* 읽은 결과로 날짜를 정하고 하루치씩 표를 만든다. 하루치뿐이면 바로 확인 화면을 연다 */
  const settle = () => {
    guessDates(); rebuild();
    if (ui.sets.length === 1 && readable(ui.sets[0])) { ui.cur = ui.sets[0]; ui.all = null; }
  };
  const reset = () => { ui.sets.forEach((q) => q.shots.forEach((s) => URL.revokeObjectURL(s.url))); bitmaps.clear(); ui.sets = []; ui.cur = null; ui.all = null; };

  /* 바로 앞 기록. 아직 저장하지 않은 다른 날도 함께 본다 */
  const prevSnap = (date, id) => {
    const wait = ui.sets.filter((q) => q.draft && q.id !== id).map((q) => ({ ...q.draft, date: q.date })), taken = new Set(wait.map((q) => q.date)), s = db.seasons[S.seasonOf(date)];
    return [...wait, ...(s ? s.snaps.filter((x) => x.id !== id && !taken.has(x.date)) : [])].filter((x) => x.date < date && S.seasonOf(x.date) === S.seasonOf(date)).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
  };
  const allNames = (kind, id) => [...new Set([...Object.values(db.seasons).flatMap((s) => s.snaps), ...ui.sets.filter((q) => q.draft && q.id !== id).map((q) => q.draft)].flatMap((n) => (n[kind] || []).map((p) => p.name)))];
  /* 날짜가 바뀌면 이어지는 선수도 달라지므로 다시 만들고, 손으로 고친 내용(log)을 그 위에 되살린다 */
  const build = (set) => {
    const tables = set.shots.filter((s) => s.res && s.res.type === 'table').map((s) => s.res.table), L = lobbyOf(set);
    const m = RC.parse.merge(tables, { bat: allNames('bat', set.id), pit: allNames('pit', set.id) });
    const { week, ...lob } = L || { w: null, d: null, l: null, pts: null, rank: null, total: null };
    const d = { id: set.id, date: set.date, lobby: lob, bat: m.bat, pit: m.pit, team: m.team }, before = prevSnap(set.date, set.id);
    for (const k of ['bat', 'pit']) { if (before) RC.parse.relink(d[k], before[k] || []); d[k].forEach((p) => (p._was = p._was || p.name)); }
    set.draft = d;
    for (const e of set.log) replay(d, e);
  };
  const replay = (d, e) => {
    if (e.lobby) { d.lobby[e.lobby] = e.v; delete d.lobby.warn; return; }
    if (e.add) return void d[e.add].push({ name: '' });
    const i = d[e.k].findIndex((p) => p.name === e.n);
    if (i < 0) return;
    if (e.del) d[e.k].splice(i, 1);
    else if (e.f === 'name') d[e.k][i].name = e.v;
    else { d[e.k][i][e.f] = e.v; if (d[e.k][i]._low) delete d[e.k][i]._low[e.f]; }
  };
  const edit = (e) => { ui.cur.log.push(e); replay(ui.cur.draft, e); };
  const rebuild = () => {
    const l = ui.sets.filter((q) => q.shots.length && readable(q)).sort((x, y) => (x.date < y.date ? -1 : 1));
    l.forEach((q) => { q.draft = null; });
    l.forEach(build);
    ui.sets.forEach((q) => { if (q.draft) q.draft.date = q.date; });
  };
  const manual = () => {
    const set = newSet(''), date = (set.date = playDay(Date.now())), p = prevSnap(date), blankRows = (n) => Array.from({ length: n }, () => ({ name: '' }));
    set.draft = { id: set.id, date, lobby: { w: null, d: null, l: null, pts: null, rank: null, total: null }, team: { bat: {}, pit: {} }, bat: p ? p.bat.map((x) => ({ name: x.name })) : blankRows(9), pit: p ? p.pit.map((x) => ({ name: x.name })) : blankRows(10) };
    for (const k of ['bat', 'pit']) set.draft[k].forEach((q) => (q._was = q.name));
    return set;
  };

  const draftFields = (kind) => {
    const used = new Set(ui.cur.draft[kind].flatMap((p) => Object.keys(p).filter((k) => RC.FIELDS[kind][k] && num(p[k]))));
    const order = RC.SCREENS.filter((s) => s.kind === kind).flatMap((s) => s.fields.map((k) => [k, s.need]));
    const seen = new Set();
    return order.filter(([k, n]) => !seen.has(k) && seen.add(k) && (used.has(k) || (n <= db.mode && RC.RAW[kind].includes(k)))).map(([k]) => k);
  };
  const show = (kind, k, v) => {
    if (!num(v)) return '';
    const t = RC.FIELDS[kind][k].type;
    return t === 'ip' ? S.editIp(v) : t === 'r3' ? S.r3(v) : t === 'r2' ? S.r2(v) : String(v);
  };
  const issues = (kind, d) => {
    const prev = prevSnap(d.date, d.id);
    return d[kind].map((p) => S.check(p, kind, prev && (prev[kind] || []).find((x) => x.name === p.name), d.lobby));
  };
  const editTable = (kind) => {
    const d = ui.cur.draft, fs = draftFields(kind), iss = issues(kind, d);
    const head = `<tr><th>선수</th>${fs.map((k) => `<th>${RC.FIELDS[kind][k].name}</th>`).join('')}<th></th></tr>`;
    const rows = d[kind].map((p, i) => {
      const bad = new Set(iss[i].flatMap((x) => x.fields));
      const nameBad = !p.name || p.name.startsWith('이름 확인');
      return `<tr><td><input data-k="${kind}" data-i="${i}" data-f="name" class="${nameBad ? 'chk' : ''}" value="${esc(p.name)}" aria-label="선수 이름" placeholder="이름"></td>` +
        fs.map((k) => `<td><input data-k="${kind}" data-i="${i}" data-f="${k}" inputmode="decimal" class="${bad.has(k) || (p._low && p._low[k]) ? 'chk' : ''}" value="${show(kind, k, p[k])}" aria-label="${esc(p.name)} ${RC.FIELDS[kind][k].name}"></td>`).join('') +
        `<td><button class="x" data-del="${kind}:${i}" aria-label="${esc(p.name)} 줄 삭제">✕</button></td></tr>`;
    }).join('');
    return `<div class="scroll"><table class="edit"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  };
  /* 구단 합계 줄과 선수 합을 맞춰 본다. 맞은 열의 흐린 칸은 확정한다 */
  const sums = (d, kind) => {
    const T = (d.team && d.team[kind]) || {}, gap = [], good = new Set();
    for (const k of RC.SUMS[kind]) {
      if (!num(T[k]) || !d[kind].some((p) => num(p[k])) || (kind === 'bat' && !d[kind].every((p) => num(p[k])))) continue;
      const diff = T[k] - d[kind].reduce((a, p) => a + (p[k] || 0), 0);
      if (diff) gap.push([k, diff]); else { good.add(k); d[kind].forEach((p) => p._low && delete p._low[k]); }
    }
    return { gap, good };
  };
  const sumIssues = (d) => {
    const li = [];
    for (const kind of ['bat', 'pit']) {
      if (!d[kind].length) continue;
      const T = (d.team && d.team[kind]) || {}, { gap } = sums(d, kind);
      const txt = (q) => q.map(([k, v]) => `${RC.FIELDS[kind][k].name} ${k === 'ip' ? S.fmtIp(Math.abs(v)) : Math.abs(v)}`).join(', ');
      if (kind === 'pit' && (gap.length > 1 || d.pit.length >= 10) && gap.length && gap.every((q) => q[1] > 0)) li.push(`투수 기록이 구단 합계보다 적어요(${txt(gap)}). <b>표 위나 아래에 가려진 투수가 있어요.</b> 표를 맨 위와 맨 아래로 움직여 찍은 사진을 추가하면 자동으로 합쳐집니다.`);
      else if (gap.length) li.push(`${kind === 'bat' ? '타자' : '투수'} 합이 구단 합계와 달라요: ${txt(gap)} 차이. 이 열에 잘못 읽힌 숫자가 있어요.`);
      const L = d.lobby;
      if (num(T.g) && [L.w, L.d, L.l].every(num) && T.g !== L.w + L.d + L.l) li.push(`기록실 경기 수(${T.g})와 로비 승무패 합(${L.w + L.d + L.l})이 달라요. 같은 시점에 찍은 사진인지 봐 주세요.`);
    }
    const anon = [...d.bat, ...d.pit].filter((p) => p.name.startsWith('이름 확인')).length;
    if (anon) li.push(`이름을 못 읽은 선수가 ${anon}명 있어요. 이름 칸에 한 번만 적어 두면 다음부터는 알아서 찾습니다.`);
    if (d.lobby.warn) li.push('로비의 승무패를 승률로 확인하지 못했어요. 승·무·패 숫자를 봐 주세요.');
    return [...new Set(li)];
  };
  const issueItems = (d) => {
    const li = sumIssues(d);
    for (const kind of ['bat', 'pit']) issues(kind, d).forEach((x, i) => x.forEach((q) => li.push(`<b>${esc(d[kind][i].name || '이름 없음')}</b> ${esc(q.msg)}`)));
    const prev = prevSnap(d.date, d.id);
    if (prev) for (const kind of ['bat', 'pit']) {
      const names = new Set(d[kind].flatMap((p) => [p.name, p._was]));
      const gone = (prev[kind] || []).filter((p) => !names.has(p.name)).map((p) => esc(p.name));
      if (gone.length) li.push(`지난 기록에 있던 <b>${gone.join(', ')}</b> 선수가 없어요. 카드를 바꿨다면 괜찮고, 아니면 이름이 잘못 읽힌 거예요.`);
    }
    const low = ['bat', 'pit'].reduce((s, k) => s + d[k].reduce((t, p) => t + Object.values(p._low || {}).filter(Boolean).length, 0), 0);
    if (low) li.push(`흐리게 읽힌 숫자가 ${low}칸 있어요.`);
    return li;
  };
  const issueList = () => {
    const li = issueItems(ui.cur.draft);
    return li.length ? `<div class="note"><ul>${li.slice(0, 12).map((x) => `<li>${x}</li>`).join('')}${li.length > 12 ? `<li>외 ${li.length - 12}건</li>` : ''}</ul></div>` : '<p class="okay">구단 합계와 화면끼리의 숫자를 맞춰 봤고, 어긋난 곳이 없어요.</p>';
  };
  /* 고칠 칸만 모은 목록. 칸마다 사진에서 그 자리를 잘라 옆에 보여 준다 */
  const fixes = () => {
    const d = ui.cur.draft, out = [];
    let left = 0;
    for (const kind of ['bat', 'pit']) { const { gap, good } = sums(d, kind), diff = new Map(gap), all = issues(kind, d); all.forEach((x, i) => {
      const p = d[kind][i], noName = p.name.startsWith('이름 확인');
      // 한 가지 검산에 여러 칸이 걸리면, 구단 합계와 안 맞는 열의 칸을 먼저 의심하고 합계와 맞는 열은 뺀다
      const doubt = x.flatMap((q) => { const off = q.fields.filter((f) => diff.has(f)), rest = q.fields.filter((f) => !good.has(f)); return off.length ? off : rest.length ? rest : q.fields; });
      const fs = [...new Set([...(noName ? ['name'] : []), ...doubt, ...Object.keys(p._low || {}).filter((k) => p._low[k])])];
      const hint = (f) => (kind === 'bat' && diff.has(f) && all.every((y, n) => n === i || !(y.some((q) => q.fields.includes(f)) || (d.bat[n]._low && d.bat[n]._low[f]))) && (p[f] || 0) + diff.get(f) >= 0 ? `<small>합계로 계산하면 ${(p[f] || 0) + diff.get(f)}</small>` : '');
      if (!fs.length) return;
      if (out.length >= 12) { left++; return; }
      const crop = (f) => ((f === 'name' ? p._face : p._at && p._at[f]) ? `<canvas width="${f === 'name' ? 300 : 200}" height="80" data-crop="${kind}:${i}:${f}" role="img" aria-label="사진에서 잘라 온 자리"></canvas>` : '');
      out.push(`<div class="fix"><b>${esc(p.name || '이름 없음')}</b><div>${fs.map((f) => `<label class="f">${f === 'name' ? '이름' : RC.FIELDS[kind][f].name}${crop(f)}<input data-k="${kind}" data-i="${i}" data-f="${f}" class="chk" ${f === 'name' ? 'maxlength="12"' : 'inputmode="decimal"'} value="${f === 'name' ? '' : show(kind, f, p[f])}" ${f === 'name' ? 'placeholder="이름 적기"' : ''}>${hint(f)}</label>`).join('')}</div></div>`);
    }); }
    return out.length ? `<div class="fixes">${out.join('')}</div>${left ? `<p class="sub">나머지 ${left}명은 아래 전체 표에서 노란 칸을 봐 주세요.</p>` : ''}` : '';
  };
  const bitmaps = new Map();
  const drawCrops = () => document.querySelectorAll('canvas[data-crop]').forEach(async (c) => {
    const [kind, i, f] = c.dataset.crop.split(':'), p = ui.cur.draft[kind][i], q = f === 'name' ? p._face : p._at[f];
    if (!q || !q.at || !q.s) return c.remove();
    try {
      if (!bitmaps.has(q.s)) { if (bitmaps.size > 6) bitmaps.delete(bitmaps.keys().next().value); bitmaps.set(q.s, createImageBitmap(q.s.file)); }
      const im = await bitmaps.get(q.s), [x, y, gap, w] = q.at, z = im.width / w, g = c.getContext('2d');
      const [x0, y0, ww, hh] = f === 'name' ? [x - gap * 0.08, y - gap * 0.36, gap * 1.5, gap * 0.4] : [x - gap * 0.5, y - gap * 0.2, gap, gap * 0.4];
      g.imageSmoothingQuality = 'high'; g.drawImage(im, x0 * z, y0 * z, ww * z, hh * z, 0, 0, c.width, c.height);
    } catch (e) { c.remove(); }
  });
  const missing = () => {
    const d = ui.cur.draft, has = (kind, k) => d[kind].some((p) => num(p[k]));
    if (!ui.cur.shots.length) return [];
    const need = RC.SCREENS.filter((s) => s.need <= db.mode && s.fields.length).flatMap((s) => s.fields.filter((k) => (RC.RAW[s.kind].includes(k) || (db.mode === 1 && k === 'obp')) && !has(s.kind, k)).map((k) => [s.kind, k]));
    const by = (kind) => need.filter((q) => q[0] === kind).map((q) => RC.FIELDS[kind][q[1]].name);
    return [...(lobbyOf(ui.cur) || num(d.lobby.w) ? [] : ['로비(승무패·포인트)']), ...(by('bat').length ? [`타격: ${by('bat').join('·')}`] : []), ...(by('pit').length ? [`투구: ${by('pit').join('·')}`] : [])];
  };
  const viewDraft = () => {
    const set = ui.cur, d = set.draft, n = issueItems(d).length, photo = set.shots.length > 0, L = d.lobby, miss = missing();
    const lf = (k, t) => `<label class="f">${t}<input type="number" min="0" inputmode="numeric" data-lobby="${k}" value="${num(L[k]) ? L[k] : ''}" style="width:96px"></label>`;
    const full = [L.w, L.d, L.l, L.pts].every(num) && !L.warn, fix = photo ? fixes() : '';
    const open = ui.all ?? (!photo || (!fix && sumIssues(d).some((x) => x.includes('이 열에'))));
    return `<section>
      <h2>${!photo ? '기록을 적거나 고쳐 주세요' : n ? `${n}곳만 확인하면 돼요` : '이상 없이 읽었어요'}</h2>
      ${dayPick(set)}
      <div id="iss">${photo || n ? issueList() : ''}</div>
      ${fix}
      ${miss.length ? `<div class="note"><b>빠진 화면이 있어요.</b> 없어도 저장할 수 있지만, 넣으면 더 정확해요.<ul>${miss.map((x) => `<li>${x}</li>`).join('')}</ul><label class="btn small">사진 더 넣기<input type="file" id="files" accept="image/*" multiple hidden></label></div>` : ''}
      <div class="row"><label class="f">구단명 (리포트에 표시)<input type="text" id="dTeam" value="${esc(db.team)}" maxlength="24" placeholder="적지 않아도 돼요" style="width:190px"></label>${full && photo ? `<p class="lob">${L.w}승 ${L.d}무 ${L.l}패 · ${S.int(L.pts)}점${num(L.rank) ? ` · ${S.int(L.rank)}위` : ''}</p>` : ''}</div>
      <div class="row"><button class="btn pri" data-act="saveDraft">${ui.sets.length > 1 ? '확인했어요' : '저장하고 리포트 보기'}</button>${ui.sets.length > 1 ? '' : '<button class="link" data-act="reset">취소</button>'}</div>
    </section>
    <details class="all" id="all" ${open ? 'open' : ''}><summary>${photo ? '읽은 숫자 모두 보기' : '숫자 적기'} (타자 ${d.bat.length}명 · 투수 ${d.pit.length}명)</summary>
      <section>
        <div class="row">${lf('w', '승')}${lf('d', '무')}${lf('l', '패')}${lf('pts', '챌린지 포인트')}${lf('rank', '포인트 순위')}${lf('total', '통합 랭킹')}</div>
        ${['bat', 'pit'].map((k) => `<div class="row end"><h3>${k === 'bat' ? '타자' : '투수'} ${d[k].length}명</h3><button class="link" data-addrow="${k}">선수 추가</button></div>${d[k].length ? editTable(k) : '<p class="sub">읽은 기록이 없어요.</p>'}`).join('')}
        <p class="sub">같은 이름의 다른 카드는 박병호'18처럼 연도를 붙이면 따로 계산돼요. 이닝은 12⅔을 12.2로 적으면 됩니다.</p>
        ${photo ? '' : '<div><button class="btn pri" data-act="saveDraft">저장하고 리포트 보기</button></div>'}
      </section></details>
    ${photo ? unread(set) : ''}
    ${photo && !miss.length ? `<div><label class="btn">이날 사진 더 넣기<input type="file" id="files" accept="image/*" multiple hidden></label></div>` : ''}`;
  };

  /* 저장할 수 있는 상태인지 보고, 문제가 있으면 그 이유를 돌려준다 */
  const tidy = (d) => {
    for (const k of ['bat', 'pit']) {
      d[k] = d[k].filter((p) => p.name.trim() && Object.keys(p).some((f) => RC.FIELDS[k][f] && num(p[f])));
      const n = d[k].map((p) => p.name.trim()), dup = n.find((x, i) => n.indexOf(x) !== i);
      if (dup) return `${dup} 선수가 두 줄이에요. 연도를 붙이거나 한 줄을 지워 주세요.`;
    }
    return d.bat.length || d.pit.length ? '' : '저장할 선수 기록이 없어요.';
  };
  const commit = (d) => {
    const sid = S.seasonOf(d.date), s = (db.seasons[sid] = db.seasons[sid] || { id: sid, snaps: [] });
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
    const clean = (p) => ({ ...Object.fromEntries(Object.entries(p).filter(([k]) => k[0] !== '_')), name: p.name.trim() });
    // 날짜를 바꿔 다른 시즌으로 옮긴 경우까지 고려해 같은 기록은 모두 걷어 낸다
    for (const q of Object.values(db.seasons)) q.snaps = q.snaps.filter((x) => x.id !== d.id && !(q.id === sid && x.date === d.date));
    s.snaps.push({ ...d, bat: d.bat.map(clean), pit: d.pit.map(clean) });
    return sid;
  };
  const saveSets = (sets) => {
    const l = [...sets].sort((x, y) => (x.date < y.date ? -1 : 1));
    for (const set of l) {
      const why = tidy(set.draft);
      if (why) { if (ui.cur !== set) { ui.cur = set; ui.all = true; go('add'); } return toast(why); }
    }
    const old = l.filter((q) => ((db.seasons[S.seasonOf(q.date)] || {}).snaps || []).some((x) => x.date === q.date && x.id !== q.id));
    if (old.length && !confirm(`${old.map((q) => `${md(q.date)}(${dayName(q.date)})`).join(', ')} 기록이 이미 있어요. 새 기록으로 바꿀까요?`)) return;
    let sid;
    for (const set of l) sid = commit(set.draft);
    for (const q of Object.values(db.seasons)) if (!q.snaps.length) delete db.seasons[q.id];
    if (save()) toast(l.length > 1 ? `${l.length}일치를 저장했어요.` : '저장했어요.');
    reset(); ui.season = sid; ui.a = ui.b = ui.seg = null; ui.page = 'sum'; go('report');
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
  /* 한 주(월~일)가 한 시즌이다. 저장한 주 가운데 하나를 골라 본다. seasons는 최근 주가 먼저다 */
  const weekName = (id) => {
    const now = S.seasonOf(S.toIso(new Date()));
    return `${md(id)} ~ ${md(S.seasonEnd(id))}${id === now ? ' (이번 주)' : id === addDays(now, -7) ? ' (지난주)' : id.slice(0, 4) !== now.slice(0, 4) ? ` (${id.slice(0, 4)}년)` : ''}`;
  };
  const weekPick = (seasons, id) => {
    const at = seasons.indexOf(id), go = (to, sign, name) => `<button class="btn" data-open="${to || ''}" aria-label="${name}" ${to ? '' : 'disabled'}>${sign}</button>`;
    return `<div class="week" role="group" aria-label="볼 기간">${go(seasons[at + 1], '‹', '앞 기간')}<select id="seasonSel" aria-label="기간">${seasons.map((x) => `<option value="${x}" ${x === id ? 'selected' : ''}>${weekName(x)}</option>`).join('')}</select>${go(seasons[at - 1], '›', '다음 기간')}</div>${seasons.length < 2 ? '<p class="sub">다른 주 기록을 넣으면 여기서 기간을 바꿔 볼 수 있어요.</p>' : ''}`;
  };
  /* 앞 요일과 뒤 요일을 겹치지 않게 나누는 경우만 만든다. 겹치면 같은 경기가 양쪽에 들어가 비교가 흐려진다 */
  const pairsOf = (an, roles) => {
    const { segs, snaps } = an, n = segs.length;
    const part = (from, to) => (to - from === 1 ? segs[from] : S.combine(segs.slice(from, to), S.rangeLabel(from ? snaps[from - 1] : null, snaps[to - 1]), roles));
    const make = (a, b, split) => ({ a, b, split, key: `${a.label} → ${b.label}` });
    const out = segs.slice(1).map((_, i) => make(part(0, i + 1), part(i + 1, n), true));
    if (n > 2) out.push(make(segs[0], segs[n - 1], false)); // 가장 약한 상대와 가장 강한 상대
    return out;
  };
  const viewReport = () => {
    const { team, season, roles } = src();
    if (!season) return `<section><h2>아직 저장한 기록이 없어요</h2><p class="sub">기록실 스크린샷을 올리면 여기에 요일별 성적이 나옵니다.</p><div class="row"><button class="btn pri" data-tab="add">기록 넣기</button><button class="btn" data-act="sample">샘플 리포트 보기</button></div></section>`;
    const an = S.analyze(season, roles), o = an.options;
    const pick = (label) => o.find((x) => x.label === label);
    const pairs = pairsOf(an, roles), pr = pairs.find((q) => q.key === ui.a) || pairs.find((q) => q.a.pts === (an.early || {}).pts && q.a.games === (an.early || {}).games && q.split) || pairs[0];
    const a = pr ? pr.a : an.segs[0], b = pr ? pr.b : null;
    const seg = pick(ui.seg) || (an.segs.length > 1 ? an.total : an.segs[0]);
    cur = { team, season, an, a, b, sample: !!ui.sample };
    const cmp = b ? S.compare(a, b) : [], hi = S.highlights(an.total, cmp), t = an.total;
    const cols = an.segs.length > 1 ? [...an.segs, t] : an.segs;
    const line = (n, get) => `<tr><td>${n}</td>${cols.map((c) => `<td class="${c === t ? 'sum' : ''}">${get(c)}</td>`).join('')}</tr>`;
    const warns = [...new Set(an.segs.flatMap((s) => s.warn))];
    const seasons = Object.keys(db.seasons).sort().reverse();
    const pages = [['sum', '요약'], ['men', '선수별'], ['tab', '성적표'], ['team', '팀 분석']], many = an.segs.length > 1;
    const pair = pairs.length > 1 ? `<label class="pick">비교할 요일 <select id="selA">${pairs.map((q) => `<option value="${q.key}" ${q === pr ? 'selected' : ''}>${q.key}</option>`).join('')}</select></label>` : '';
    const tile = (n, v, x) => `<div><dt>${n}</dt><dd>${v}</dd>${x ? `<dd class="sub">${x}</dd>` : ''}</div>`;
    const body = {
      sum: () => `${many ? `<section><div class="row end"><h2>강한 상대에게 누가 버텼나</h2>${pair}</div>${toughHead(a, b)}<div><button class="link" data-page="men">선수마다 자세히 보기</button></div></section>` : `<div class="next"><b>아직은 약한 상대와 강한 상대의 성적이 섞여 있어요</b><p>${nextTip(an.snaps[0])}</p></div>${strength(t)}`}
        ${warns.length ? `<details class="warnBox"><summary>숫자를 볼 때 알아 둘 점 ${warns.length}건</summary><ul>${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}`,
      men: () => `${many ? `<section><div class="row end"><h2>상대가 강해졌을 때 선수별 변화</h2>${pair}</div>${toughMore(a, b)}</section>` : ''}
        ${an.segs.length > 2 ? `<section><h2>선수별 요일 흐름</h2><p class="sub">흐린 숫자는 그 구간의 타석이나 이닝이 적은 기록이에요.</p>${flow('타자 OPS', an, 'bat', 'ops', S.r3, -1)}${flow('투수 ERA', an, 'pit', 'era', S.r2, 1)}</section>` : ''}
        ${watchView(t)}${rankView(t)}
        ${many && hi.length ? `<section><h2>눈에 띄는 선수</h2><dl class="hi">${hi.map((h) => `<div><dt>${h.k}</dt><dd>${esc(h.name)}</dd><dd>${h.v}</dd></div>`).join('')}</dl><p class="sub">MVP와 피홈런 주의는 주 전체, 덜 떨어진 타자와 많이 떨어진 타자는 위에서 고른 비교 구간 기준이에요. 표본이 부족한 선수는 뺐습니다.</p></section>` : ''}`,
      tab: () => `<section><h2>팀 성적</h2><div class="scroll"><table><thead><tr><th>팀</th>${cols.map((c) => `<th>${c === t && many ? '주 전체' : c.label}</th>`).join('')}</tr></thead><tbody>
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
        </tbody></table></div>
        ${many ? `<p class="sub">오른쪽으로 갈수록 높은 점수에서 만난 상대예요.</p><div class="lcs">${lineChart('팀 OPS', an.segs, (s) => s.batTeam.ops, S.r3)}${lineChart('팀 ERA (낮을수록 좋음)', an.segs, (s) => s.pitTeam.era, S.r2)}</div>` : ''}</section>
        <section id="cards"><h2>${o.length > 1 ? '선수 성적표' : `${seg.label}요일 선수 성적표`}</h2>
        ${o.length > 1 ? `<div class="segs" role="group" aria-label="성적표 구간">${[an.total, ...o.filter((x) => x !== an.total)].map((x) => `<button data-seg="${x.label}" aria-pressed="${x === seg}">${x === an.total ? '주 전체' : x.label}</button>`).join('')}</div>` : ''}
        <p class="sub">${segLine(seg)}</p>
        <h3>타자</h3>${batTable(seg, roles)}<h3>선발</h3>${pitTable(seg, roles, true)}<h3>불펜</h3>${pitTable(seg, roles, false)}
        <p class="sub">등판은 팀 경기 대비 등판 비율, 이닝 비중은 팀 전체 이닝에서 차지하는 비율이에요.${seg.bat.some((p) => p.est) ? ' ≈는 누적 출루율로 역산한 추정치입니다.' : ''}</p></section>`,
      team: () => `${many ? strength(t) : ''}${factView(t)}${many && b ? `<section><h2>${a.label} → ${b.label} 팀 변화</h2>${compareTeam(a, b)}</section>` : ''}`,
    };
    return `<div class="board">
        <div class="row end"><div><h2>${esc(team || '우리 구단')}</h2>
          ${ui.sample ? `<p class="sub">${weekName(season.id)}</p>` : weekPick(seasons, season.id)}</div>
          <button class="btn" data-act="share">공유 이미지 만들기</button></div>
        <p class="rec">${num(t.games) ? `${t.games}경기 ${t.w}승 ${t.d}무 ${t.l}패, 승률 ${S.pc(t.winp)}` : '승무패를 넣으면 경기당 기록까지 나와요'}</p>
        <dl class="tiles">${tile('팀 OPS', est(t.batTeam, S.r3(t.batTeam.ops)))}${tile('팀 ERA', S.r2(t.pitTeam.era))}${num(t.rag) ? tile('경기당 득점 : 실점', `${S.r2(t.rg)} : ${S.r2(t.rag)}`) : tile('경기당 득점', S.r2(t.rg))}${tile('챌린지 포인트', S.int(t.pts), num(t.rank) ? `${S.int(t.rank)}위` : '')}</dl></div>
      <div id="shareOut" hidden></div>
      <nav class="pages" aria-label="리포트 쪽">${pages.map(([k, n]) => `<button data-page="${k}" ${ui.page === k ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav>
      ${body[ui.page]()}`;
  };

  /* ---------- 팀 분석: 기록을 한 번만 넣어도 나온다 ---------- */
  const rankBars = (title, rows, key, fmt, team, note) => {
    const l = rows.filter((p) => num(p[key]));
    if (!l.length) return '';
    const max = Math.max(...l.map((p) => p[key]), num(team) ? team : 0) * 1.04 || 1, X = (v) => (v / max) * 100;
    return `<div class="rk"><h3>${title}</h3><p class="sub">${num(team) ? `세로선은 팀 ${fmt(team)}. ` : ''}${note}</p><ol class="rank">${l.map((p) => `<li class="${p.level === 'low' ? 'low' : ''}" tabindex="0" data-tip="${esc(p.name)} ${fmt(p[key])}, ${num(p.pa) ? `${S.int(p.pa)}타석` : `${S.fmtIp(p.ip)}이닝`}, 표본 ${S.LEVEL[p.level]}"><b>${esc(p.name)}</b><span class="t"><i style="width:${X(p[key])}%"></i>${num(team) ? `<u style="left:${X(team)}%"></u>` : ''}</span><span class="v">${p.est ? '≈' : ''}${fmt(p[key])}</span></li>`).join('')}</ol></div>`;
  };
  const strength = (t) => {
    const q = S.insight(t), li = (l, none) => (l.length ? `<ul>${l.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('')}</ul>` : `<p class="sub">${none}</p>`);
    return `<section><h2>우리 팀 강점과 약점</h2>
        <div class="gw"><div><h3 class="good">강점</h3>${li(q.good, '아직 뚜렷한 강점이 없어요.')}</div><div><h3 class="bad">약점</h3>${li(q.weak, '눈에 띄는 약점이 없어요.')}</div></div>
        <p class="sub">주 전체 성적이고, 다른 유저와 비교한 게 아니라 우리 팀 기록만 보고 고른 거예요.</p></section>`;
  };
  const factView = (t) => {
    const q = S.insight(t);
    return `${q.facts.length ? `<section><h2>팀 색깔</h2><dl class="hi two">${q.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>` : ''}
      ${q.lead.length ? `<section><h2>부문별 1위</h2><dl class="hi two">${q.lead.map((h) => `<div><dt>${h.k}</dt><dd>${esc(h.name)}</dd><dd>${h.v}</dd></div>`).join('')}</dl></section>` : ''}`;
  };
  const watchView = (t) => { const q = S.insight(t); return q.watch.length ? `<section><h2>점검해 볼 선수</h2><ul class="watch">${q.watch.map((w) => `<li><b>${esc(w.name)}</b><span>${w.why.join('<br>')}</span></li>`).join('')}</ul></section>` : ''; };
  const rankView = (t) => {
    const by = (l, key, dir) => [...l].sort((x, y) => (x.level === 'low') - (y.level === 'low') || dir * ((x[key] ?? 0) - (y[key] ?? 0)));
    const low = t.bat.some((p) => p.level === 'low') || t.pit.some((p) => p.level === 'low');
    return `<section><h2>주 전체 선수 순위</h2><div class="lcs">
        ${rankBars('타자 OPS', by(t.bat, 'ops', -1), 'ops', S.r3, t.batTeam.ops, '길수록 잘 친 선수예요.')}
        ${rankBars('선발 ERA', by(t.pit.filter((p) => p.sp), 'era', 1), 'era', S.r2, t.pitTeam.era, '짧을수록 잘 막은 투수예요.')}
        ${rankBars('불펜 ERA', by(t.pit.filter((p) => !p.sp), 'era', 1), 'era', S.r2, t.pitTeam.era, '짧을수록 잘 막은 투수예요.')}</div>
        ${low ? '<p class="sub">흐린 줄은 타석이나 이닝이 적어서 아래로 내렸어요.</p>' : ''}</section>`;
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
      <p class="sub">오른쪽 %는 ${a.label} 성적을 ${b.label}에 얼마나 지켰는지예요. 100%면 그대로, 낮을수록 많이 떨어진 거예요.</p>
      <div class="dumb">${rows.map((r) => `<div class="r ${r.level === 'low' ? 'low' : ''}"><b>${esc(r.name)}</b><div class="t" tabindex="0" data-tip="${esc(r.name)}: ${a.label} ${S.r3(r.a)}, ${b.label} ${S.r3(r.b)}, 표본 ${S.LEVEL[r.level]}"><span class="bar" style="left:${Math.min(X(r.a), X(r.b))}%;width:${Math.abs(X(r.a) - X(r.b))}%"></span><span class="dot" style="left:${X(r.a)}%;background:var(--a)"></span><span class="dot" style="left:${X(r.b)}%;background:var(--b)"></span></div><span class="v">${r.est ? '≈' : ''}${S.r3(r.a)} → ${S.r3(r.b)}</span><span class="k">${num(r.keep) ? (r.keep * 100).toFixed(1) + '%' : '–'}</span></div>`).join('')}</div>`;
  };
  /* 숫자만 늘어놓지 않고 "강한 상대에게 어땠는지"를 문장으로 적는다. 기준은 같은 구간의 우리 팀 평균이다 */
  const toughHead = (a, b) => {
    const q = S.tough(a, b), [A, B] = q.easier ? [a.label, b.label] : ['약한 상대', '강한 상대'], T = [a.batTeam.ops, b.batTeam.ops, a.pitTeam.era, b.pitTeam.era];
    const best = (l, tag) => { const m = l.filter((r) => r.tag === tag); return tag === 'up' ? m.slice(0, 3) : m.slice(-3).reverse(); }; // 앞에서부터 잘한 순
    const bat = (r) => { const d = r.b - T[1]; return Math.abs(d) < 0.0005 ? '팀 평균만큼 쳤어요' : d > 0 ? `팀 평균보다 ${S.r3(d)} 높아요` : `팀 평균보다 ${S.r3(-d)} 낮아요`; };
    const pit = (r) => { const d = r.b - T[3]; return Math.abs(d) < 0.005 ? '팀 평균만큼 막았어요' : `9이닝에 팀 평균보다 ${Math.abs(d).toFixed(2)}점 ${d < 0 ? '덜' : '더'} 줬어요`; };
    const more = (r, kind) => (kind === 'bat' ? r.b >= T[1] : r.b <= T[3]) ? ', 하지만 팀보다 훨씬 크게 나빠졌어요' : '';
    const list = (tag) => [['bat', '타자 OPS', '높을수록 좋아요', S.r3, bat], ['pit', '투수 ERA', '낮을수록 좋아요', S.r2, pit]].map(([kind, n, how, f, say]) => {
      const l = best(q[kind], tag);
      return l.length ? `<h4>${n} <small>${how}</small></h4><ul>${l.map((r) => `<li><b>${esc(r.name)}</b><span class="ab">${A} ${f(r.a)} → ${B} <strong>${f(r.b)}</strong></span><span>${say(r)}${tag === 'down' ? more(r, kind) : ''}</span></li>`).join('')}</ul>` : '';
    }).join('');
    const span = (s, from) => `${s.label}${num(s.start) ? `, ${S.int(s.start)}점에서 시작` : from ? ', 시즌 초반' : ''}`;
    const row = (n, x, y, f) => (num(x) && num(y) ? `<tr><td>${n}</td><td>${f(x)}</td><td>${f(y)}</td></tr>` : '');
    return `${q.easier ? '<div class="note"><b>뒤 구간의 시작 점수가 더 낮아요.</b> 이번에는 뒤에 만난 상대가 더 강했다고 보기 어려워요.</div>' : '<p class="sub">점수가 오를수록 강한 상대를 만나요. 그래서 점수가 낮았던 앞 요일은 <b>약한 상대</b>, 높아진 뒤 요일은 <b>강한 상대</b>로 봤어요.</p>'}
      <div class="scroll"><table class="vs"><thead><tr><th>우리 팀 평균</th><th>${A}<br><small>${span(a, !num(a.start))}</small></th><th>${B}<br><small>${span(b)}</small></th></tr></thead><tbody>${row('OPS', T[0], T[1], S.r3)}${row('ERA', T[2], T[3], S.r2)}</tbody></table></div>
      ${[a, b].some((s) => s.level === 'low') ? '<div class="note">경기 수가 적은 구간이 있어요. 결과가 우연히 튈 수 있으니 참고만 해 주세요.</div>' : ''}
      <div class="gw vsl"><div><h3 class="good">${q.easier ? '뒤 구간에도 잘한 선수' : '강한 상대에게도 잘한 선수'}</h3>${list('up') || '<p class="sub">아직 뚜렷한 선수가 없어요.</p>'}</div><div><h3 class="bad">${q.easier ? '뒤 구간에 나빠진 선수' : '강한 상대에게 약했던 선수'}</h3>${list('down') || '<p class="sub">팀보다 크게 나빠진 선수가 없어요.</p>'}</div></div>`;
  };
  const toughMore = (a, b) => {
    const q = S.tough(a, b);
    return `${dumbbell(q.bat, a, b)}
      ${q.pit.length ? `<h3>투수 ERA (${b.label}에 잘 막은 순)</h3><div class="scroll"><table><thead><tr><th>투수</th><th>${a.label}</th><th>${b.label}</th><th>변화</th><th>표본</th></tr></thead><tbody>${q.pit.map((r) => `<tr><td>${esc(r.name)}</td><td>${S.r2(r.a)}</td><td>${S.r2(r.b)}</td><td class="${r.rise <= 0 ? 'good' : 'bad'}">${r.rise > 0 ? '+' : ''}${r.rise.toFixed(2)}</td><td>${lv(r.level)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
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
    manual: () => { ui.sample = null; reset(); ui.cur = manual(); ui.sets = [ui.cur]; go('add'); },
    reset: () => { if (ui.sets.some((q) => q.shots.length) && !confirm('읽은 기록을 저장하지 않고 지울까요?')) return; reset(); go('add'); },
    saveDraft: () => { // 여러 날이면 목록으로 돌아가 한꺼번에 저장한다
      if (ui.sets.length === 1) return saveSets(ui.sets);
      const why = tidy(ui.cur.draft); if (why) return toast(why);
      ui.cur.checked = true; ui.cur = null; ui.all = null; rebuild(); go('add');
    },
    saveSets: () => saveSets(ui.sets.filter((q) => q.draft)),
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
    if (d.page) { ui.page = d.page; render(); const n = $('.pages'); if (n) { const y = n.getBoundingClientRect().top + scrollY - 8; if (scrollY > y) scrollTo(0, y); const el = $(`.pages [data-page="${d.page}"]`); if (el) el.focus({ preventScroll: true }); } return; }
    if (d.openSet) { ui.cur = ui.sets.find((q) => q.id === d.openSet); ui.all = null; return go('add'); }
    if (d.drop) { ui.sets = ui.sets.filter((q) => q.id !== d.drop); if (ui.sets.length === 1 && ui.sets[0].draft) ui.cur = ui.sets[0]; return go('add'); }
    if (d.mode) { db.mode = +d.mode; save(); return render(); }
    if (d.seg) { const y = scrollY; ui.seg = d.seg; render(); scrollTo(0, y); const el = $(`[data-seg="${d.seg}"]`); if (el) el.focus({ preventScroll: true }); return; }
    if (d.day || d.week) {
      const set = d.set ? ui.sets.find((q) => q.id === d.set) : ui.cur, today = S.toIso(new Date()), y = scrollY;
      let to = d.day || addDays(set.date, +d.week);
      if (to > today) to = today;
      set.date = to; set.picked = true; set.unsure = false;
      rebuild(); render(); scrollTo(0, y);
      const el = $(d.day ? `[data-day="${to}"][data-set="${set.id}"]` : `[data-week="${d.week}"]`); if (el) el.focus({ preventScroll: true });
      return;
    }
    if (d.addrow) { edit({ add: d.addrow }); return render(); }
    if (d.del) { const [k, i] = d.del.split(':'); edit({ k, n: ui.cur.draft[k][+i].name, del: true }); return render(); }
    if (d.edit) {
      ui.sample = null; reset();
      const draft = JSON.parse(JSON.stringify(find(d.edit))), set = { ...newSet(''), id: draft.id, date: draft.date, draft };
      for (const k of ['bat', 'pit']) draft[k].forEach((p) => (p._was = p.name));
      ui.sets = [set]; ui.cur = set; return go('add');
    }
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
    if (t.id === 'selA') { ui.a = t.value; render(); return scrollTo(0, y); }
    if (d.shot !== undefined && t.value) {
      const [id, i] = d.shot.split(':'), s = ui.sets.find((q) => q.id === id).shots[+i];
      s.state = 'wait'; ui.busy = true; render(); await readShot(s, t.value, 0); ui.busy = false;
      if (!s.res) toast('고른 화면으로도 읽지 못했어요. 표가 다 보이게 다시 찍어 주세요.');
      settle(); return render();
    }
    if (d.role) {
      const roles = src().roles, r = (roles[d.name] = roles[d.name] || {});
      if (d.role === 'bat') r.order = +t.value || undefined; else r.role = t.value || undefined;
      if (!ui.sample) save();
      return;
    }
    if (t.id === 'dTeam') { db.team = t.value.trim(); return void save(); }
    if (!ui.cur) return;
    if (d.lobby) { edit({ lobby: d.lobby, v: t.value === '' ? null : Math.max(0, Math.round(+t.value)) }); $('#iss').innerHTML = issueList(); return; }
    if (d.f) {
      const p = ui.cur.draft[d.k][+d.i], twins = document.querySelectorAll(`input[data-k="${d.k}"][data-i="${d.i}"][data-f="${d.f}"]`);
      if (d.f === 'name') { const v = t.value.trim(); if (v || !p.name.startsWith('이름 확인')) { if (p.name) edit({ k: d.k, n: p.name, f: 'name', v }); else p.name = v; } twins.forEach((el) => { el.value = v; }); }
      else {
        const c = t.value.trim() === '' ? { v: null } : RC.parse.cell(t.value, RC.FIELDS[d.k][d.f].type);
        if (c.v === null && t.value.trim()) { toast('숫자로 적어 주세요.'); t.classList.add('chk'); return; }
        if (p.name) edit({ k: d.k, n: p.name, f: d.f, v: c.v }); else p[d.f] = c.v;
        twins.forEach((el) => { el.value = show(d.k, d.f, c.v); });
      }
      // 표를 다시 그리면 입력 위치를 잃으므로 강조 표시만 갱신한다
      $('#iss').innerHTML = issueList();
      for (const kind of ['bat', 'pit']) issues(kind, ui.cur.draft).forEach((x, i) => {
        const bad = new Set(x.flatMap((q) => q.fields)), q = ui.cur.draft[kind][i];
        document.querySelectorAll(`input[data-k="${kind}"][data-i="${i}"]`).forEach((el) => {
          const f = el.dataset.f;
          el.classList.toggle('chk', f === 'name' ? !q.name || q.name.startsWith('이름 확인') : bad.has(f) || !!(q._low && q._low[f]));
        });
      });
    }
  });
  document.addEventListener('toggle', (e) => { if (e.target.id === 'all') ui.all = e.target.open; }, true);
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
  addEventListener('beforeunload', (e) => { if (ui.sets.length || ui.busy) e.preventDefault(); });
  render();
  RC._unzip = unzip; RC._addFiles = addFiles; // 테스트용
})();
