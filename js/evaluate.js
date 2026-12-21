/* 평가 엔진: Trait 비트마스크 해독, 역할 판정, 종합 점수/등급, 평가 문구, 시트 총평
 * 입력은 표준 행(BASE_HEADERS 순서, +3 및 강화 보정 적용 후)입니다. */
(function (FC) {
  'use strict';

  const { TRAIT_MAP, UNUSED_TRAIT_IDS, TRAIT_WEIGHTS, ALL_CLASS_LIST } = FC.constants;
  const { toNumber, fmt, avg, compactSentence } = FC.utils;

  // ---------- Trait ----------

  function parseTraitMask(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'bigint') return value;
    const raw = String(value).trim().replace(/,/g, '');
    if (!raw) return null;
    if (/^[+-]?\d+$/.test(raw)) {
      try { return BigInt(raw); } catch (_) { return null; }
    }
    const num = Number(raw);
    if (!Number.isFinite(num)) return null;
    try { return BigInt(Math.trunc(num)); } catch (_) { return null; }
  }

  function decodeTraitBucket(bitValue, startId, endId) {
    const mask = parseTraitMask(bitValue);
    const out = [];
    if (mask === null) return out;
    const maxBits = endId - startId + 1;
    for (let bit = 0; bit < maxBits; bit++) {
      const bitSet = ((mask >> BigInt(bit)) & 1n) === 1n;
      if (!bitSet) continue;
      const traitId = startId + bit;
      if (!(traitId in TRAIT_MAP)) continue;
      out.push({ id: traitId, name: TRAIT_MAP[traitId], source: startId === 50 ? 'trait3' : startId === 30 ? 'trait2' : 'trait1' });
    }
    return out;
  }

  function decodeTraits(row) {
    const t1 = decodeTraitBucket(row[5], 0, 29);
    const t2 = decodeTraitBucket(row[6], 30, 49);
    const t3 = decodeTraitBucket(row[7], 50, 81); // trait3: 32비트, 특성 50~81 (100번 이상은 무시)

    const ordered = [...t3, ...t1, ...t2];
    const seen = new Set();
    const merged = [];
    for (const item of ordered) {
      if (seen.has(item.name)) continue;
      seen.add(item.name);
      merged.push({ ...item, bold: false, unused: UNUSED_TRAIT_IDS.has(item.id) });
    }
    return merged;
  }

  // ---------- 비교 기준 클래스 풀 ----------

  let referencePoolCache = null;
  function getReferencePool() {
    if (!referencePoolCache) referencePoolCache = ALL_CLASS_LIST.map((name) => ({ name, tier: classBaseScore(name) }));
    return referencePoolCache;
  }

  // ---------- 선수 평가 ----------

  function roleByStats(values) {
    const n = (i) => toNumber(values[i]) ?? 0;
    const attack = avg([n(37), n(35), n(18), n(17), n(13), n(14), n(16), n(27), n(34), n(42)]);
    const defense = avg([n(36), n(39), n(40), n(41), n(29), n(20), n(21), n(22), n(23), n(24)]);
    const mid = avg([n(9), n(10), n(11), n(12), n(13), n(14), n(27), n(33), n(34), n(42)]);
    const gk = avg([n(20), n(21), n(22), n(23), n(24)]);
    const scores = { ATT: attack, DEF: defense, MID: mid, GK: gk };
    const role = Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
    return { role, scores };
  }

  function weightedTraitBonus(traits) {
    let total = 0;
    for (const t of traits) {
      if (t.unused) continue;
      total += TRAIT_WEIGHTS[t.name] ?? 0;
    }
    return total;
  }

  function buildImprovementNotes(ctx) {
    const { role, speed, skill, shooting, defense, passing, gk, weakFoot, traitBonus, salary } = ctx;
    const notes = [];
    const gap = (val, target, label, tip) => {
      if (val < target) notes.push(`${label} ${fmt(val, 1)} → 목표 ${target} (${fmt(target - val, 1)} 부족): ${tip}`);
    };

    if (role === 'ATT') {
      gap(speed, 90, '속도', '가속/스피드 계열 보완(강화·팀컬러) 시 침투·역습 체감이 확 좋아짐');
      gap(shooting, 90, '슈팅', '결정력·슛파워 보완 시 마무리 안정성이 올라감');
      gap(passing, 85, '연계 패스', '짧은 패스·시야 보완 시 전방 압박 상황 탈압박이 쉬워짐');
      if (weakFoot < 4) notes.push(`약발 ${weakFoot} → 4 이상 권장: 역발 마무리 상황에서 편차가 줄어듦`);
    } else if (role === 'MID') {
      gap(passing, 89, '패스', '롱패스·시야 보완 시 전개 속도와 정확도가 개선됨');
      gap(skill, 88, '볼 컨트롤', '드리블·컨트롤 보완 시 탈압박 안정성이 올라감');
      gap(defense, 84, '수비 기여', '가로채기·대인수비 보완 시 중원 밸런스가 강화됨');
      if (weakFoot < 4) notes.push(`약발 ${weakFoot} → 4 이상 권장: 중원 전개 시 패스 방향 제약이 줄어듦`);
    } else if (role === 'DEF') {
      gap(defense, 90, '수비', '대인수비·태클 보완 시 1대1 대응력이 올라감');
      gap(speed, 84, '스피드', '뒷공간 커버를 위해 속도 보완이 필요함');
      gap(passing, 82, '빌드업 패스', '롱패스 정확도 보완 시 후방 빌드업 기여가 올라감');
    } else {
      gap(gk, 90, 'GK 핵심 스탯', '반응속도·핸들링 보완 시 선방 안정성이 올라감');
    }

    if (salary > 22) notes.push(`급여 ${salary}로 부담이 큼: 스쿼드 급여 여유를 확보한 뒤 기용하는 편이 좋음`);
    if (traitBonus < 6) notes.push('메타 특성 비중이 낮음: 강화 단계를 올리기보다 특성 조합/트레이닝 자원 확보가 우선순위');
    if (!notes.length) notes.push('현재 지표만으로도 실사용 밸런스가 준수함: 강화 단계별 투자 효율만 검토하면 충분함');
    return notes;
  }

  function evaluateRow(row, traits) {
    const ovr = toNumber(row[8]) ?? 0;
    const salary = toNumber(row[2]) ?? 0;
    const weakFoot = toNumber(row[3]) ?? 0;
    const rolePack = roleByStats(row);
    const role = rolePack.role;
    const roleScore = rolePack.scores[role] ?? 0;
    const traitBonus = weightedTraitBonus(traits);

    const speed = avg([toNumber(row[37]) ?? 0, toNumber(row[9]) ?? 0, toNumber(row[33]) ?? 0, toNumber(row[10]) ?? 0]);
    const skill = avg([toNumber(row[13]) ?? 0, toNumber(row[14]) ?? 0, toNumber(row[15]) ?? 0, toNumber(row[16]) ?? 0, toNumber(row[17]) ?? 0, toNumber(row[35]) ?? 0]);
    const shooting = avg([toNumber(row[18]) ?? 0, toNumber(row[28]) ?? 0, toNumber(row[35]) ?? 0, toNumber(row[43]) ?? 0]);
    const defense = avg([toNumber(row[29]) ?? 0, toNumber(row[36]) ?? 0, toNumber(row[39]) ?? 0, toNumber(row[40]) ?? 0, toNumber(row[41]) ?? 0]);
    const passing = avg([toNumber(row[27]) ?? 0, toNumber(row[34]) ?? 0, toNumber(row[42]) ?? 0, toNumber(row[15]) ?? 0]);
    const gk = avg([toNumber(row[20]) ?? 0, toNumber(row[21]) ?? 0, toNumber(row[22]) ?? 0, toNumber(row[23]) ?? 0, toNumber(row[24]) ?? 0]);

    const salaryBonus = salary <= 15 ? 1.3 : salary <= 18 ? 0.8 : salary <= 22 ? 0.35 : -0.6;
    const weakFootAdj = role === 'ATT'
      ? (weakFoot - 3) * 1.8
      : role === 'MID'
        ? (weakFoot - 3) * 1.3
        : role === 'DEF'
          ? (weakFoot - 3) * 0.7
          : (weakFoot - 3) * 0.4;
    const calibration = role === 'ATT' ? -6.5 : role === 'MID' ? -5.5 : role === 'DEF' ? -5 : -4.5;
    const composite = (ovr * 0.58) + (roleScore * 0.18) + (speed * 0.07) + (skill * 0.06) + (shooting * 0.05) + (defense * 0.04) + (passing * 0.04) + (gk * 0.01) + (traitBonus * 0.36) + salaryBonus + weakFootAdj + calibration;
    const grade = gradeFromPercentile(classPercentile(composite));
    const compare = compareClasses(composite);

    const strengths = [];
    const weaknesses = [];

    if (role === 'ATT') {
      if (speed >= 90) strengths.push('속도/가속 체감이 좋다.');
      if (shooting >= 90) strengths.push('결정력과 슛 파워가 강하다.');
      if (weakFoot >= 4) strengths.push('약발 활용도가 좋아 마무리 변수가 적다.');
      if (weakFoot <= 2) weaknesses.push('약발 의존 상황에서 마무리 편차가 생길 수 있다.');
      if (traits.some((t) => ['라인 브레이커', '체이서', '프레데터', '스피드스터', '아크로바틱 피니셔', '크로스 포쳐'].includes(t.name))) strengths.push('메타 핵심 공격 특성이 잘 붙어 있다.');
      if (avg([toNumber(row[29]) ?? 0, toNumber(row[40]) ?? 0]) < 85) weaknesses.push('몸싸움/경합에서 밀릴 수 있다.');
      if (passing < 84) weaknesses.push('연계형 플레이는 다소 아쉬울 수 있다.');
    } else if (role === 'DEF') {
      if (defense >= 90) strengths.push('수비 지표가 매우 좋다.');
      if (traits.some((t) => ['블로커', '타이탄', '커맨더', '와일드 태클러', '강력한 헤딩', '아크로바틱 클리어'].includes(t.name))) strengths.push('수비 메타 특성이 강하다.');
      if (toNumber(row[40]) >= 88 || toNumber(row[29]) >= 88) strengths.push('피지컬 경합 대응이 좋다.');
      if (speed < 84) weaknesses.push('뒷공간 커버가 아쉬울 수 있다.');
      if (passing < 82) weaknesses.push('빌드업 연결은 제한적일 수 있다.');
    } else if (role === 'MID') {
      if (passing >= 89) strengths.push('전개와 짧은 패스가 강하다.');
      if (skill >= 88) strengths.push('볼 컨트롤과 체감이 좋다.');
      if (weakFoot >= 4) strengths.push('약발 활용이 좋아 중원 전개가 안정적이다.');
      if (weakFoot <= 2) weaknesses.push('약발 전환 시 패스/마무리 안정성이 떨어질 수 있다.');
      if (traits.some((t) => ['(AI)플레이 메이커', '(AI)긴 패스 선호', '따돌리기 패스', '테크니컬 드리블러'].includes(t.name))) strengths.push('중원 조율 특성이 좋다.');
      if (defense < 84 && shooting < 84) weaknesses.push('공수 특화가 약하면 범용성만 남을 수 있다.');
    } else {
      if (gk >= 90) strengths.push('골키퍼 핵심 스탯이 강하다.');
      if (weakFoot >= 4) strengths.push('약발 관여가 적은 포지션 특성상 안정성이 높다.');
      if (weakFoot <= 2) weaknesses.push('약발 영향은 낮지만 빌드업 연결에는 손해가 있을 수 있다.');
      if (traits.some((t) => ['GK 날렵한 펀칭', 'GK 멀리 던지기', 'GK 일대일 선방', 'GK 적극적 크로스 수비', 'GK 빠른 반응', 'GK 공중볼 장악', 'GK 데드아이', '스위퍼 키퍼'].includes(t.name))) strengths.push('GK 핵심 특성이 잘 붙어 있다.');
      if (gk < 84) weaknesses.push('실사용 GK로는 불안 요소가 있다.');
    }

    if (strengths.length === 0) strengths.push('핵심 지표가 무난해 범용성은 확보된다.');
    if (weaknesses.length === 0) weaknesses.push('치명적인 약점은 적다.');

    const market = marketText(grade, ovr, salary, traitBonus, role);
    const invest = investmentText(grade, ovr, salary, traitBonus);
    const useCase = useCaseText(role, grade, composite);
    const improvementNotes = buildImprovementNotes({ role, speed, skill, shooting, defense, passing, gk, weakFoot, traitBonus, salary });
    const body = [
      `[${roleLabel(role)} 기준 ${grade}]`,
      '',
      `약발 반영: ${weakFoot || '-'} / ${role === 'ATT' ? '공격 핵심' : role === 'MID' ? '중원 핵심' : role === 'DEF' ? '수비 보조' : 'GK 보조'}`,
      '',
      '장점',
      ...strengths.map((x) => `* ${x}`),
      '',
      '단점',
      ...weaknesses.map((x) => `* ${x}`),
      '',
      '비교',
      ...compare.map((x) => `* ${x}`),
      '',
      '실사용 개선 포인트',
      ...improvementNotes.map((x) => `* ${x}`),
      '',
      '추천 강화',
      `* ${recommendEnhance(grade, ovr)}` ,
      '',
      '급여 효율',
      `* ${salaryEfficiency(salary, grade)}` ,
      '',
      '시장성',
      `* ${market}` ,
      '',
      '투자 가치',
      `* ${invest}` ,
      '',
      '실사용 포지션',
      ...useCase.map((x) => `* ${x}`)
    ].join('\n');

    const tableLine1 = `${roleLabel(role)} · ${compactSentence(strengths[0] || weaknesses[0] || '범용성 확보', 18)} · ${compactSentence(market, 18)}`;
    const tableLine2 = `${compactSentence(compare[0] || '전체 클래스 풀 기준 비교', 26)} · ${compactSentence(invest, 18)}`;

    return {
      grade,
      role,
      roleLabel: roleLabel(role),
      composite,
      compare,
      strengths,
      weaknesses,
      improvementNotes,
      market,
      invest,
      useCase,
      body,
      summaryCore: tableLine1,
      tableText: tableLine2,
      scoreBands: {
        speed,
        skill,
        shooting,
        defense,
        passing,
        gk,
      }
    };
  }

  function roleLabel(role) {
    return {
      ATT: '공격형 포지션',
      MID: '미드필더형',
      DEF: '수비형',
      GK: '골키퍼형'
    }[role] || '범용형';
  }

  function gradeFromScore(score) {
    if (score >= 101) return 'S+';
    if (score >= 98) return 'S';
    if (score >= 95) return 'A+';
    if (score >= 92) return 'A';
    if (score >= 89) return 'B';
    return 'C';
  }

  function classBaseScore(name) {
    const n = String(name || '').trim().toUpperCase();
    const yr = (n.match(/^(\d{2})/) || [])[1] ? Number((n.match(/^(\d{2})/) || [])[1]) : null;
    if (n === '26TOTY') return 110;
    if (n === '26TOTY-N') return 108;
    if (n === '25TOTY') return 107;
    if (n === '25TOTY-N') return 105;
    if (n === '24TOTY') return 103;
    if (n === '24TOTY-N') return 101;
    if (n === '23TOTY') return 99;
    if (n === '23TOTY-N') return 97;
    if (n === '22TOTY') return 95;
    if (n === '22TOTY-N') return 93;
    if (n === '21TOTY') return 92;
    if (n === '21TOTY-N') return 90;
    if (n === '20TOTY') return 89;
    if (n === '20TOTY-N') return 87;
    if (n === '19TOTY') return 86;
    if (n === '19TOTY-N') return 84;
    if (n.includes('TOTY')) return 90 - (Number.isFinite(yr) ? Math.max(0, 26 - yr) : 0);

    if (n === '25TOTS') return 103;
    if (n === '24TOTS') return 101;
    if (n === '23TOTS') return 99;
    if (n === '22TOTS') return 97;
    if (n === '21TOTS') return 95;
    if (n === '20TOTS') return 93;
    if (n === '19TOTS') return 91;

    if (n === '26HEROES') return 101;
    if (n === '25HEROES') return 99;
    if (n === '24HEROES') return 97;
    if (n === '23HEROES') return 95;
    if (n === '22HEROES') return 93;

    if (n === 'ICON TM') return 103;
    if (n === 'ICON') return 100;
    if (n === 'NHD') return 84;
    if (n === 'TB') return 85;
    if (n === 'TT') return 86;
    if (n === 'GR') return 86;
    if (n === 'TC') return 85;

    if (['CH','LE','NO.7','WB','GRU','BLD','BDO','CU','MDL','EU24','LD','UT','JNM','DC'].includes(n)) return 94;
    if (['LN','SPL','LOL','FA','CC','HG','RTN','BWC','MC','CAP','EBS','BTB'].includes(n)) return 92;
    if (['VTR','MOG','LH','OTW','COC','HOT'].includes(n)) return 88;
    if (['24EP','FC','23HW','WC22','UP','E21','NTG','23NG','22NG','21NG','20NG','19NG'].includes(n)) return 87;
    if (['25IM','SH','TK','PTG','KHD','WG','FAC','25DP','WS','FSL','DCB'].includes(n)) return 88;
    if (['26TY','25TY','24TY','23TY','22TY','21TY','20TY','19TY'].includes(n)) return 90;
    if (['K19','K18','12KH','26KL','25KL','24KL','23KL','22KL','21KL','20KL','K23','K22','K21'].includes(n)) return 86;
    if (['25KB','24KB','23KB','22KB','21KB','20KB'].includes(n)) return 84;
    if (['25PL','24PL','23PL','22PL','21PL'].includes(n)) return 85;
    if (['20','21','22','23','24','25'].includes(n)) return 82;
    return 83;
  }

  function gradeFromPercentile(pct) {
    if (pct >= 0.985) return 'S+';
    if (pct >= 0.92) return 'S';
    if (pct >= 0.82) return 'A+';
    if (pct >= 0.68) return 'A';
    if (pct >= 0.48) return 'B';
    return 'C';
  }

  function gradeFromRelativePercentile(pct) {
    if (pct >= 0.995) return 'S+';
    if (pct >= 0.95) return 'S';
    if (pct >= 0.82) return 'A+';
    if (pct >= 0.60) return 'A';
    if (pct >= 0.35) return 'B';
    return 'C';
  }

  function classPercentile(score) {
    const pool = getReferencePool();
    if (!pool.length) return 0;
    const ranked = pool.filter((item) => score >= item.tier).length;
    return ranked / pool.length;
  }

  function compareClasses(score) {
    const pool = getReferencePool();
    const ranked = pool
      .map((item) => ({ ...item, delta: Math.abs(item.tier - score) }))
      .sort((a, b) => a.delta - b.delta || b.tier - a.tier)
      .slice(0, 4);
    const top = ranked[0]?.name || '전체 클래스';
    const second = ranked[1]?.name || top;
    const third = ranked[2]?.name || second;
    const pct = pool.length ? Math.max(0, Math.min(100, ((pool.findIndex((x) => x.name === top) + 1) / pool.length) * 100)) : 0;
    return [
      `전체 ${pool.length}개 클래스 풀 기준 ${top} 근접`,
      `${second} / ${third}와 직접 비교`,
      `체감 기준 상위 ${pct.toFixed(1)}% 수준`
    ];
  }

  function recommendEnhance(grade, ovr) {
    if (grade === 'S+' || ovr >= 98) return '11카 우선 검토';
    if (grade === 'S' || ovr >= 95) return '8카 우선 추천';
    if (grade === 'A+' || ovr >= 92) return '8카 가치 높음';
    if (grade === 'A') return '5~8카 범위 검토';
    return '저강화 가성비 검토';
  }

  function salaryEfficiency(salary, grade) {
    if (!salary) return '급여 정보 없음';
    if (salary <= 15 && (grade === 'S+' || grade === 'S' || grade === 'A+')) return '매우 우수';
    if (salary <= 18 && (grade === 'S+' || grade === 'S' || grade === 'A+')) return '우수';
    if (salary <= 20) return '보통';
    return '급여 부담 큼';
  }

  function marketText(grade, ovr, salary, traitBonus, role) {
    let tier = '보통';
    if (grade === 'S+' || (ovr >= 98 && traitBonus >= 10)) tier = '매우 강세';
    else if (grade === 'S' || ovr >= 95) tier = '강세';
    else if (grade === 'A+' || ovr >= 92) tier = '초반 강세';
    else if (salary <= 15 && traitBonus >= 6) tier = '가성비 수요';

    const roleTail = role === 'ATT'
      ? '공격 메타 특성상 출시 초반 가격 탄력이 크다.'
      : role === 'DEF'
        ? '수비형은 체감과 경합 검증 후 안정화된다.'
        : role === 'GK'
          ? 'GK는 체감 차이가 커서 상위 자원에 수요가 몰린다.'
          : '중원형은 범용 수요가 꾸준하다.';
    return `${tier} / ${roleTail}`;
  }

  function investmentText(grade, ovr, salary, traitBonus) {
    if (grade === 'S+' && ovr >= 98) return '상당히 높음. 초기 거래량 급증 가능성이 있다.';
    if (grade === 'S' && traitBonus >= 10) return '높음. 강특성 자원은 시장 프리미엄이 붙기 쉽다.';
    if (grade === 'A+' && salary <= 18) return '중상. 가성비 수요가 꾸준할 수 있다.';
    if (salary <= 15) return '중간. 급여 효율이 좋아 실사용 수요가 붙을 수 있다.';
    return '보통. 강점이 명확할 때만 투자 메리트가 있다.';
  }

  function useCaseText(role, grade, score) {
    if (role === 'ATT') {
      return [`ST : ${grade}`, `CF : ${gradeFromScore(score - 1.5)}`, `CAM : ${gradeFromScore(score - 3)}`];
    }
    if (role === 'DEF') {
      return [`CB : ${grade}`, `CDM : ${gradeFromScore(score - 2)}`, `FB : ${gradeFromScore(score - 4)}`];
    }
    if (role === 'MID') {
      return [`CM : ${grade}`, `CAM : ${gradeFromScore(score - 1.5)}`, `CDM : ${gradeFromScore(score - 2.5)}`];
    }
    return [`GK : ${grade}`, `빌드업 GK : ${gradeFromScore(score - 1)}`];
  }

  // ---------- 시트 총평 ----------

  function buildSheetSummary(rows) {
    if (!rows.length) return null;
    const grades = { 'S+': 0, 'S': 0, 'A+': 0, 'A': 0, 'B': 0, 'C': 0 };
    const roleCounts = { ATT: 0, MID: 0, DEF: 0, GK: 0 };
    const traitCounts = new Map();
    const ovrVals = [];
    const card8Vals = [];
    const card11Vals = [];
    const traitCoverage = [];
    let scoreSum = 0;
    let totalTrait = 0;

    rows.forEach((r) => {
      grades[r.evaluation.grade] += 1;
      roleCounts[r.evaluation.role] += 1;
      const ovr = toNumber(r.cleanRow[8]);
      const c8 = toNumber(r.card8);
      const c11 = toNumber(r.card11);
      if (ovr !== null) ovrVals.push(ovr);
      if (c8 !== null) card8Vals.push(c8);
      if (c11 !== null) card11Vals.push(c11);
      scoreSum += r.evaluation.composite;
      totalTrait += r.traits.length;
      if (r.traits.length) traitCoverage.push(1);
      r.traits.forEach((t) => {
        traitCounts.set(t.name, (traitCounts.get(t.name) || 0) + 1);
      });
    });

    const topTraits = [...traitCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const avgScore = scoreSum / rows.length;
    const avgOvr = avg(ovrVals);
    const avg8 = avg(card8Vals);
    const avg11 = avg(card11Vals);
    const decodeRate = rows.length ? (traitCoverage.length / rows.length) * 100 : 0;
    const sPlusRate = rows.length ? (grades['S+'] / rows.length) * 100 : 0;

    const dominantRole = Object.entries(roleCounts).sort((a, b) => b[1] - a[1])[0][0];
    const metaText = dominantRole === 'ATT'
      ? '침투형/득점형 메타 비중이 높아 26TOTY 계열과 직접 비교가 잘 된다.'
      : dominantRole === 'DEF'
        ? '수비형 메타 비중이 높아 25TOTS, 24TOTS, DC 계열과 비교가 잘 된다.'
        : dominantRole === 'GK'
          ? 'GK 변별력이 큰 분포라 26TOTY급 상위 자원 수요가 몰릴 가능성이 있다.'
          : '중원형 비중이 높아 LN, BWC, BTB, EBS 계열과의 체감 비교가 핵심이다.';

    const marketText = avgScore >= 95
      ? '시장 영향도 매우 높음 · 26TOTY 상단권과 같은 급의 수요 가능'
      : avgScore >= 92
        ? '시장 영향도 높음 · 25TOTY / 25TOTS 교차 수요 가능'
        : avgScore >= 88
          ? '시장 영향도 보통 이상 · DC / LN / BWC와 직접 경쟁'
          : '시장 영향도 제한적 · 가성비/특화 포지션 중심';

    const investText = sPlusRate >= 40
      ? '투자 가치 높음 · 초반 고강 수요 기대'
      : sPlusRate >= 20
        ? '투자 가치 중상 · 강화 효율 확인 후 접근'
        : '투자 가치는 선별적 · 포지션 특화 기준';

    const community = avgScore >= 95
      ? '출시 초반 높은 가격 형성 및 높은 관심 예상'
      : avgScore >= 90
        ? '초기 기대감은 크지만 가격 안정화 가능성도 존재'
        : '가성비/특화 포지션 중심의 실사용 평가가 우세';

    const pool = getReferencePool().slice().sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));
    const poolCount = pool.length;
    const topClass = pool[0]?.name || '26TOTY';
    const altCompare = `전체 ${poolCount}개 클래스 기준 ${topClass}부터 일괄 비교`;

    return {
      avgScore,
      avgOvr,
      avg8,
      avg11,
      decodeRate,
      sPlusRate,
      topTraits,
      grades,
      roleCounts,
      dominantRole,
      metaText,
      marketText,
      investText,
      community,
      altCompare,
      totalTrait,
      rows: rows.length,
    };
  }

  FC.evaluate = { decodeTraits, evaluateRow, gradeFromRelativePercentile, buildSheetSummary };
})(window.FC = window.FC || {});
