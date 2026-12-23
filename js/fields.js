/* 기록실 화면 정의. 게임 업데이트로 표기가 바뀌면 이 파일의 labels만 고치면 된다. */
(function () {
  const RC = (window.RC = window.RC || {});

  // type: int 정수 / r3 소수 셋째 자리(타율류) / r2 소수 둘째 자리(ERA류) / ip 이닝(아웃 수로 저장) / pct 백분율
  const f = (name, type, ...labels) => ({ name, type, labels: labels.length ? labels : [name] });

  RC.FIELDS = {
    bat: {
      ops: f('OPS', 'r3'),
      avg: f('타율', 'r3'),
      h: f('안타', 'int'),
      hr: f('홈런', 'int'),
      rbi: f('타점', 'int'),
      r: f('득점', 'int'),
      obp: f('출루율', 'r3'),
      slg: f('장타율', 'r3'),
      g: f('경기', 'int', '경기수', '경기'),
      ab: f('타수', 'int'),
      d2: f('2루타', 'int'),
      d3: f('3루타', 'int'),
      bb: f('볼넷', 'int'),
      so: f('삼진', 'int'),
      bbk: f('BB/K', 'r3'),
      sb: f('도루', 'int'),
      cs: f('도실', 'int', '도루실패', '도루자', '도실'),
      sbp: f('도루성공률', 'pct', '도루성공률', '도루성공', '도루%', '성공률'),
      hbp: f('사구', 'int', 'HBP', '몸에맞는볼', '사구'),
      sf: f('희생플라이', 'int', '희생플라이', '희생타', '희플'),
      gidp: f('병살타', 'int', '병살타', '병살'),
      rispab: f('득점권 타수', 'int', '득점권타수'),
      risph: f('득점권 안타', 'int', '득점권안타'),
      rispavg: f('득점권 타율', 'r3', '득점권타율'),
      iso: f('ISO', 'r3'),
      babip: f('BABIP', 'r3'),
    },
    pit: {
      era: f('ERA', 'r2', 'ERA', '평균자책점', '평균자책', '방어율'),
      g: f('경기', 'int', '경기수', '경기'),
      w: f('승', 'int', '승리', '승'),
      l: f('패', 'int', '패전', '패배', '패'),
      sv: f('세이브', 'int'),
      hld: f('홀드', 'int'),
      ip: f('이닝', 'ip'),
      sho: f('완봉', 'int', '완봉승', '완봉'),
      cg: f('완투', 'int', '완투승', '완투'),
      so: f('탈삼진', 'int', '탈삼진', '삼진'),
      bb: f('볼넷', 'int'),
      ha: f('피안타', 'int'),
      hra: f('피홈런', 'int'),
      er: f('자책점', 'int', '자책점', '자책'),
      ra: f('실점', 'int'),
      hbp: f('사구', 'int', 'HBP', '몸에맞는볼', '사구'),
      whip: f('WHIP', 'r2'),
      oavg: f('피안타율', 'r3'),
      oobp: f('피출루율', 'r3'),
      oslg: f('피장타율', 'r3'),
      oops: f('피OPS', 'r3'),
      k9: f('K/9', 'r3'),
      bb9: f('BB/9', 'r3'),
      hr9: f('HR/9', 'r3'),
      kbb: f('K/BB', 'r3'),
      pbabip: f('BABIP', 'r3'),
      fip: f('FIP', 'r3'),
    },
  };

  // need: 1 간편 / 2 기본 / 3 정밀에서만 필요
  RC.SCREENS = [
    { id: 'L', kind: 'lobby', need: 1, title: '랭챌 로비', fields: [] },
    { id: 'B1', kind: 'bat', need: 1, title: '타자 1', fields: ['ops', 'avg', 'h', 'hr'] },
    { id: 'B2', kind: 'bat', need: 1, title: '타자 2', fields: ['rbi', 'r', 'obp', 'slg'] },
    { id: 'B3', kind: 'bat', need: 1, title: '타자 3', fields: ['g', 'ab', 'd2', 'd3'] },
    { id: 'B4', kind: 'bat', need: 2, title: '타자 4', fields: ['bb', 'so', 'bbk', 'sb'] },
    { id: 'B5', kind: 'bat', need: 2, title: '타자 5', fields: ['cs', 'sbp', 'hbp', 'sf'] },
    { id: 'B6', kind: 'bat', need: 2, title: '타자 6', fields: ['gidp', 'rispab', 'risph', 'rispavg'] },
    { id: 'B7', kind: 'bat', need: 3, title: '타자 7', fields: ['risph', 'rispavg', 'iso', 'babip'] },
    { id: 'P1', kind: 'pit', need: 1, title: '투수 1', fields: ['era', 'g', 'w', 'l'] },
    { id: 'P2', kind: 'pit', need: 1, title: '투수 2', fields: ['sv', 'hld', 'ip', 'sho'] },
    { id: 'P3', kind: 'pit', need: 1, title: '투수 3', fields: ['cg', 'so', 'bb', 'ha'] },
    { id: 'P4', kind: 'pit', need: 1, title: '투수 4', fields: ['hra', 'er', 'ra', 'hbp'] },
    { id: 'P5', kind: 'pit', need: 3, title: '투수 5', fields: ['whip', 'oavg', 'oobp', 'oslg'] },
    { id: 'P6', kind: 'pit', need: 3, title: '투수 6', fields: ['oops', 'k9', 'bb9', 'hr9'] },
    { id: 'P7', kind: 'pit', need: 3, title: '투수 7', fields: ['hr9', 'kbb', 'pbabip', 'fip'] },
  ];
  RC.screenById = (id) => RC.SCREENS.find((s) => s.id === id);

  // 차감 가능한 원시 기록
  RC.RAW = {
    bat: ['g', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'bb', 'so', 'sb', 'cs', 'hbp', 'sf', 'gidp', 'rispab', 'risph'],
    pit: ['g', 'w', 'l', 'sv', 'hld', 'ip', 'sho', 'cg', 'so', 'bb', 'ha', 'hra', 'er', 'ra', 'hbp'],
  };

  // 기록실 열 순서. 가로 스크롤 위치는 사람마다 달라서 화면 번호가 아니라 이 순서로 열을 맞춘다
  RC.ORDER = {};
  for (const kind of ['bat', 'pit']) RC.ORDER[kind] = [...new Set(RC.SCREENS.filter((s) => s.kind === kind).flatMap((s) => s.fields))];
  // 선수 합 = 구단 합계가 성립하는 지표
  RC.SUMS = { bat: RC.RAW.bat.filter((k) => k !== 'g'), pit: RC.RAW.pit.filter((k) => k !== 'g') };

  RC.ROLES = ['선발 1', '선발 2', '선발 3', '선발 4', '선발 5', '승리조 1', '승리조 2', '승리조 3', '추격조 1', '추격조 2', '추격조 3', '롱릴리프', '마무리'];
  RC.DAYS = ['월', '화', '수', '목', '금', '토', '일'];
})();
