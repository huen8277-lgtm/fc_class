/* 양식 인식: 열 '위치'가 아니라 '헤더 이름'으로 필요한 값을 찾아 표준 행(BASE_HEADERS 순서)으로 변환합니다.
 *
 * - DB 원본(players 시트: firstname / surname / overallrating ...)
 * - 리뷰 시트(Total: pnm / season_cd / trait_KR ...)
 * - 한글 헤더 시트(이름 / 급여 / 오버롤 / 가속력 ...)
 * 위 양식 모두 같은 표준 행으로 바뀌므로, 이후 평가/표시 로직은 양식과 무관하게 동일하게 동작합니다.
 * 새 양식을 지원하려면 FIELD_DEFS 의 aliases 에 그 양식의 헤더 이름만 추가하면 됩니다. */
(function (FC) {
  'use strict';

  const { BASE_HEADERS, TRAIT_MAP } = FC.constants;
  const { toNumber } = FC.utils;

  /** 헤더 비교용 정규화: 소문자, 공백/밑줄/하이픈/점/괄호 제거 */
  const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[\s_\-.()\[\]/]+/g, '');

  // 표준 슬롯(BASE_HEADERS 순서) -> 인식할 헤더 이름들. 앞에 있을수록 우선합니다.
  const FIELD_DEFS = [
    { slot: '이름', aliases: ['firstname', 'first name', 'given name'] },
    { slot: '성', aliases: ['surname', 'lastname', 'last name', 'family name'] },
    { slot: '급여', aliases: ['salary', '급여', 'pay', 'wage'] },
    { slot: '약발', aliases: ['weakfootabilitytypecode', 'weakfoot', 'weak foot', '약발'] },
    { slot: '주발', aliases: ['preferredfoot', 'preferred foot', 'foot', '주발'] },
    { slot: '특성1', aliases: ['trait1', '특성1'] },
    { slot: '특성2', aliases: ['trait2', '특성2'] },
    { slot: '특성3', aliases: ['trait3', '특성3'] },
    { slot: '오버롤', aliases: ['overallrating', 'overall', 'ovr', '오버롤'] },
    { slot: '가속력', aliases: ['acceleration'] },
    { slot: '적극성', aliases: ['aggression'] },
    { slot: '민첩성', aliases: ['agility'] },
    { slot: '밸런스', aliases: ['balance'] },
    { slot: '볼 컨트롤', aliases: ['ballcontrol'] },
    { slot: '침착성', aliases: ['composure'] },
    { slot: '크로스', aliases: ['crossing'] },
    { slot: '커브', aliases: ['curve'] },
    { slot: '드리블', aliases: ['dribbling'] },
    { slot: '골 결정력', aliases: ['finishing'] },
    { slot: '프리킥 정확도', aliases: ['freekickaccuracy', '프리킥'] },
    { slot: 'GK 다이빙', aliases: ['gkdiving'] },
    { slot: 'GK 핸들링', aliases: ['gkhandling'] },
    { slot: 'GK 킥', aliases: ['gkkicking'] },
    { slot: 'GK 위치선정', aliases: ['gkpositioning'] },
    { slot: 'GK 반응속도', aliases: ['gkreflexes'] },
    { slot: '헤더 정확도', aliases: ['headingaccuracy', '헤더'] },
    { slot: '점프', aliases: ['jumping'] },
    { slot: '롱 패스', aliases: ['longpassing', '긴 패스'] },
    { slot: '중거리 슛', aliases: ['longshots'] },
    { slot: '대인 수비', aliases: ['marking', 'defensiveawareness'] },
    { slot: '페널티 킥', aliases: ['penalties'] },
    { slot: '위치 선정', aliases: ['positioning'] },
    { slot: '포텐셜', aliases: ['potential'] },
    { slot: '반응속도', aliases: ['reactions'] },
    { slot: '짧은 패스', aliases: ['shortpassing'] },
    { slot: '슛 파워', aliases: ['shotpower'] },
    { slot: '슬라이딩 태클', aliases: ['slidingtackle'] },
    { slot: '속력', aliases: ['sprintspeed'] },
    { slot: '스태미너', aliases: ['stamina'] },
    { slot: '스탠딩 태클', aliases: ['standingtackle', '태클'] },
    { slot: '몸싸움', aliases: ['strength'] },
    { slot: '가로채기', aliases: ['interceptions'] },
    { slot: '시야', aliases: ['vision'] },
    { slot: '발리슛', aliases: ['volleys'] },
    { slot: '포지션', aliases: ['preferredposition1label', 'position', 'pos', '포지션', '주포지션'] },
  ];

  if (FIELD_DEFS.map((d) => d.slot).join('|') !== BASE_HEADERS.join('|')) {
    throw new Error('schema.js FIELD_DEFS 순서가 BASE_HEADERS 와 다릅니다.');
  }

  // 표준 슬롯 이름 자체(한글 헤더)도 항상 인식합니다.
  FIELD_DEFS.forEach((def) => def.aliases.push(def.slot));

  // 슬롯 외 보조 열
  const AUX_DEFS = {
    fullName: ['pnm', 'playername', 'player name', 'name', 'fullname', '선수명', '선수 이름', '선수', '이름'],
    commonName: ['commonname', 'playerjerseyname'],
    positionCode: ['preferredposition1'],
    traitText: ['trait_kr', 'traitkr', 'traits', '특성', '특성 목록'],
    seasonCode: ['season_cd', 'seasoncd', 'season code', '시즌코드'],
    seasonName: ['season_nm', 'seasonnm', 'season name', '시즌', '시즌명', '클래스'],
    spid: ['spid'],
    sourceFile: ['source_file', 'sourcefile'],
  };

  const STAT_SLOTS = BASE_HEADERS.slice(9, 44);
  const SLOT_INDEX = Object.fromEntries(BASE_HEADERS.map((h, i) => [h, i]));

  // FC 내부 포지션 코드 -> 라벨 (preferredposition1 숫자만 있을 때 사용)
  const POSITION_CODES = ['GK', 'SW', 'RWB', 'RB', 'RCB', 'CB', 'LCB', 'LB', 'LWB', 'RDM', 'CDM', 'LDM', 'RM', 'RCM', 'CM', 'LCM', 'LM', 'RAM', 'CAM', 'LAM', 'RF', 'CF', 'LF', 'RW', 'RS', 'ST', 'LS', 'LW'];

  // 특성 이름 -> id ("(AI)", "(미사용)", 공백 차이 무시)
  const normTrait = (name) => String(name || '').replace(/\(AI\)|\(미사용\)/g, '').replace(/\s+/g, '').toLowerCase();
  const TRAIT_ID_BY_NAME = Object.fromEntries(Object.entries(TRAIT_MAP).map(([id, name]) => [normTrait(name), Number(id)]));
  // 같은 특성을 다른 이름으로 적는 양식 대응 (리뷰 시트 trait_KR 기준)
  const TRAIT_TEXT_ALIASES = { 'GK 침착한 1:1 수비': 23, '패스 마스터': 27, '승부욕': 28 };
  Object.entries(TRAIT_TEXT_ALIASES).forEach(([name, id]) => { TRAIT_ID_BY_NAME[normTrait(name)] = id; });

  const DELTA_SHEET_RE = /error|diff|delta|오차|차이|변화량/i;

  function buildHeaderIndex(headerRow) {
    const index = new Map();
    headerRow.forEach((h, col) => {
      const key = normHeader(h);
      if (key && !index.has(key)) index.set(key, col);
    });
    return index;
  }

  function findCol(index, aliases) {
    for (const alias of aliases) {
      const col = index.get(normHeader(alias));
      if (col !== undefined) return col;
    }
    return -1;
  }

  function resolveColumns(headerRow) {
    const index = buildHeaderIndex(headerRow);
    const slots = FIELD_DEFS.map((def) => findCol(index, def.aliases));
    const aux = Object.fromEntries(Object.entries(AUX_DEFS).map(([k, aliases]) => [k, findCol(index, aliases)]));
    const statHits = STAT_SLOTS.filter((s) => slots[SLOT_INDEX[s]] >= 0).length;
    return { slots, aux, statHits };
  }

  /** 상단 10행 중 표준 능력치 헤더가 가장 많이 잡히는 행을 헤더로 사용 */
  function detectHeaderRow(rows) {
    let best = { row: -1, statHits: 0 };
    const limit = Math.min(rows.length, 10);
    for (let r = 0; r < limit; r++) {
      const resolved = resolveColumns(rows[r] || []);
      if (resolved.statHits > best.statHits) best = { row: r, statHits: resolved.statHits, resolved };
    }
    return best;
  }

  function classCodeOf(row, aux) {
    if (aux.seasonCode >= 0) {
      const code = toNumber(row[aux.seasonCode]);
      if (code !== null) return String(code);
    }
    if (aux.spid >= 0) {
      const spid = toNumber(row[aux.spid]);
      if (spid !== null && spid >= 1e6) return String(Math.floor(spid / 1e6));
    }
    return '';
  }

  // '883_26KB_MS26.11.xlsx' -> 코드 883, 라벨 26KB (앞에 다른 글자가 붙어 있어도 인식)
  const FILE_CLASS_RE = /(?:^|\D)(\d{3})_([A-Za-z0-9-]+)/;
  const codeFromFileName = (name) => (String(name || '').match(FILE_CLASS_RE) || [])[1] || '';
  const labelFromFileName = (name) => (String(name || '').match(FILE_CLASS_RE) || [])[2] || '';

  function mostCommon(values) {
    const counts = new Map();
    values.forEach((v) => { if (v) counts.set(v, (counts.get(v) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }

  /** 시트 하나를 분석: 선수 시트인지, 헤더 위치, 열 매핑, 포함된 클래스(시즌) 목록 */
  function analyzeSheet(name, rows, fileName) {
    const header = detectHeaderRow(rows);
    if (header.row < 0 || header.statHits < 20) return null;
    const { slots, aux, statHits } = header.resolved;
    if (slots[SLOT_INDEX['오버롤']] < 0) return null;

    const dataRows = rows.slice(header.row + 1).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
    if (!dataRows.length) return null;

    // 오차/차이 시트 판별: 시트명 또는 능력치에 음수가 많으면 비교용 시트로 분류
    let negatives = 0;
    let numericCells = 0;
    dataRows.slice(0, 200).forEach((r) => {
      STAT_SLOTS.forEach((s) => {
        const n = toNumber(r[slots[SLOT_INDEX[s]]]);
        if (n === null) return;
        numericCells += 1;
        if (n < 0) negatives += 1;
      });
    });
    const isDelta = DELTA_SHEET_RE.test(name) || (numericCells > 0 && negatives / numericCells > 0.05);

    // 클래스(시즌) 그룹
    const groups = new Map();
    dataRows.forEach((r) => {
      const code = classCodeOf(r, aux);
      if (!groups.has(code)) groups.set(code, { code, count: 0, names: [], files: [], ovrSum: 0 });
      const g = groups.get(code);
      g.count += 1;
      g.ovrSum += toNumber(r[slots[SLOT_INDEX['오버롤']]]) ?? 0;
      if (aux.seasonName >= 0) g.names.push(String(r[aux.seasonName] ?? '').trim());
      if (aux.sourceFile >= 0) g.files.push(labelFromFileName(r[aux.sourceFile]));
    });
    const fileCode = codeFromFileName(fileName);
    const fileLabel = labelFromFileName(fileName);
    const classes = [...groups.values()].map((g) => {
      const label = mostCommon(g.names) || mostCommon(g.files) || (g.code && g.code === fileCode ? fileLabel : '');
      return { code: g.code, label, count: g.count, avgOvr: g.ovrSum / g.count };
    });

    // 기본 클래스: 파일명의 클래스 코드 -> 없으면 행이 가장 많은 클래스(동률이면 평균 OVR이 높은 쪽 = 신규 클래스일 가능성)
    let primaryClass = '';
    if (classes.length > 1) {
      if (fileCode && groups.has(fileCode)) primaryClass = fileCode;
      else primaryClass = classes.slice().sort((a, b) => b.count - a.count || b.avgOvr - a.avgOvr)[0].code;
    }

    const missing = BASE_HEADERS.filter((h, i) => {
      if (slots[i] >= 0) return false;
      if ((h === '이름' || h === '성') && (aux.fullName >= 0 || aux.commonName >= 0)) return false;
      if (h === '포지션' && aux.positionCode >= 0) return false;
      if (/^특성\d$/.test(h) && aux.traitText >= 0) return false;
      return true;
    });

    return {
      name,
      kind: isDelta ? 'delta' : 'data',
      headerRow: header.row,
      headerCells: rows[header.row],
      slots,
      aux,
      statHits,
      missing,
      dataRows,
      classes,
      primaryClass,
      totalRows: dataRows.length,
    };
  }

  /** "얼리 크로스 선호, 예리한 감아차기" 같은 특성 텍스트 -> trait1/2/3 비트마스크 문자열 */
  function traitMasksFromText(text) {
    const masks = [0n, 0n, 0n];
    String(text || '').split(/[,/|·\n]+/).forEach((part) => {
      const id = TRAIT_ID_BY_NAME[normTrait(part)];
      if (id === undefined) return;
      if (id < 30) masks[0] |= 1n << BigInt(id);
      else if (id < 50) masks[1] |= 1n << BigInt(id - 30);
      else masks[2] |= 1n << BigInt(id - 50);
    });
    return masks.map((m) => m.toString());
  }

  /** 분석 결과 -> 표준 행 배열 (값은 원본 그대로, +3 보정 전). classCode 가 있으면 그 클래스만 */
  function toCanonicalRows(analysis, classCode) {
    const { slots, aux } = analysis;
    const out = [];
    for (const row of analysis.dataRows) {
      if (classCode && classCodeOf(row, aux) !== classCode) continue;
      const canon = slots.map((col) => (col >= 0 ? row[col] ?? '' : ''));

      if (slots[0] < 0 && slots[1] < 0) {
        const nameCol = aux.fullName >= 0 ? aux.fullName : aux.commonName;
        canon[0] = nameCol >= 0 ? row[nameCol] ?? '' : '';
      }
      if (slots[44] < 0 && aux.positionCode >= 0) {
        const code = toNumber(row[aux.positionCode]);
        canon[44] = code !== null && POSITION_CODES[code] ? POSITION_CODES[code] : '';
      }
      if (slots[5] < 0 && slots[6] < 0 && slots[7] < 0 && aux.traitText >= 0) {
        [canon[5], canon[6], canon[7]] = traitMasksFromText(row[aux.traitText]);
      }

      const hasName = String(canon[0]).trim() || String(canon[1]).trim();
      const hasOvr = String(canon[8]).trim();
      if (!hasName && !hasOvr) continue;
      out.push(canon);
    }
    return out;
  }

  /** 통합문서 전체 분석: 선수 데이터 시트만 골라 기본 선택 시트를 정합니다. */
  function analyzeWorkbook(sheets, fileName) {
    const analyses = sheets.map((s) => analyzeSheet(s.name, s.rows, fileName)).filter(Boolean);
    const dataSheets = analyses.filter((a) => a.kind === 'data');
    const pool = dataSheets.length ? dataSheets : analyses;
    const preferred = pool.find((a) => /^players$/i.test(a.name.trim()))
      || pool.find((a) => /players|total|db/i.test(a.name))
      || pool[0];
    return { analyses, defaultSheet: preferred ? preferred.name : '' };
  }

  FC.schema = { analyzeWorkbook, toCanonicalRows, traitMasksFromText };
})(window.FC = window.FC || {});
