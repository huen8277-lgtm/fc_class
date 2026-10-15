/* 가공 파이프라인: 표준 행 -> (+3 보정, 강화/적응도/팀컬러 보너스) -> 평가 -> 화면/CSV용 행 */
(function (FC) {
  'use strict';

  const { STAT_ORDER, BASE_HEADERS, DISPLAY_HEADERS, ENHANCE_BONUS } = FC.constants;
  const { isNumeric, toNumber, normalFoot } = FC.utils;
  const { decodeTraits, evaluateRow, gradeFromRelativePercentile, buildSheetSummary } = FC.evaluate;
  const { fullPlayerName } = FC.names;
  const { renderTraitChips } = FC.render;

  const OVR = 8;          // 표준 행에서 오버롤 위치. 이 위치부터 끝까지가 능력치 열
  const BASE_CORRECTION = 3; // DB 원본값 -> 인게임 표기값 보정

  function totalAbilityBonus(controls) {
    const enhance = ENHANCE_BONUS[Number(controls.enhance) || 1] ?? 0;
    const adapt = Number(controls.adapt) === 5 ? 4 : 0;
    const team = Number(controls.teamColor) || 0;
    return enhance + adapt + team;
  }

  function addBonus(row, bonus) {
    const out = row.slice();
    for (let i = OVR; i < out.length; i++) {
      if (isNumeric(out[i])) out[i] = Number(out[i]) + bonus;
    }
    return out;
  }

  /** canonRows: schema.toCanonicalRows 결과 (헤더 없음) */
  function processRows(canonRows, controls) {
    const rawHeaders = BASE_HEADERS.slice();
    const displayHeaders = DISPLAY_HEADERS.slice();
    const out = [];
    const traitCounter = new Map();
    const gradeCounter = { 'S+': 0, 'S': 0, 'A+': 0, 'A': 0, 'B': 0, 'C': 0 };
    let sumOvr = 0;
    let countOvr = 0;
    const totalBonus = totalAbilityBonus(controls);

    for (const mapped of canonRows) {
      const cleanRow = addBonus(mapped, BASE_CORRECTION);
      cleanRow[4] = normalFoot(cleanRow[4]);
      const adjustedRow = addBonus(cleanRow, totalBonus);

      const traits = decodeTraits(cleanRow);
      const trait3Traits = traits.filter((t) => t.source === 'trait3');
      const traitHtml = renderTraitChips(trait3Traits);
      const traitText = traits.length ? traits.map((t) => t.name).join(' / ') : '-';
      const trait3Text = trait3Traits.length ? trait3Traits.map((t) => t.name).join(' / ') : (traits[0]?.name || '-');
      const position = String(adjustedRow[adjustedRow.length - 1] ?? '').trim();
      const ovr = toNumber(adjustedRow[OVR]);
      const evaluation = evaluateRow(adjustedRow, traits);
      const playerName = fullPlayerName(adjustedRow[0], adjustedRow[1]);

      gradeCounter[evaluation.grade] = (gradeCounter[evaluation.grade] || 0) + 1;
      if (ovr !== null) {
        sumOvr += ovr;
        countOvr += 1;
      }
      traits.forEach((t) => traitCounter.set(t.name, (traitCounter.get(t.name) || 0) + 1));

      const statValues = STAT_ORDER.map((s) => adjustedRow[BASE_HEADERS.indexOf(s.src)] ?? '');
      const foot = normalFoot(adjustedRow[4]);
      const displayRow = [
        position,
        playerName,
        adjustedRow[2],
        foot,
        adjustedRow[3],
        { type: 'html', html: `<div class="trait-inline">${traitHtml}</div>` },
        adjustedRow[OVR],
        ...statValues,
        { type: 'grade', value: evaluation.grade, title: evaluation.body, text: evaluation.summaryCore }
      ];

      // DISPLAY_HEADERS 와 같은 열 순서 (특성 칸은 텍스트로)
      const csvRow = [position, playerName, adjustedRow[2], foot, adjustedRow[3], trait3Text, adjustedRow[OVR], ...statValues, evaluation.body];

      const searchBlob = [
        playerName,
        adjustedRow.join(' '),
        position,
        traitText,
        foot,
        String(adjustedRow[3] ?? ''),
        evaluation.body,
        evaluation.grade,
        evaluation.roleLabel,
        evaluation.compare.join(' '),
      ].join(' ').toLowerCase();

      out.push({
        rawRow: mapped,
        cleanRow,
        adjustedRow,
        displayRow,
        csvRow,
        traits,
        traitText,
        trait3Text,
        traitHtml,
        position,
        evaluation,
        displayName: playerName,
        searchBlob,
      });
    }

    // 업로드한 시트 안에서의 상대 순위로 최종 등급 확정
    if (out.length) {
      const ranked = out.slice().sort((a, b) => b.evaluation.composite - a.evaluation.composite);
      const denom = Math.max(1, ranked.length - 1);
      ranked.forEach((row, idx) => {
        const grade = gradeFromRelativePercentile(1 - (idx / denom));
        row.evaluation.grade = grade;
        row.evaluation.body = row.evaluation.body.replace(/^\[[^\]]+\]/, `[${row.evaluation.roleLabel} 기준 ${grade}]`);
        row.evaluation.summary = `${grade} · ${row.evaluation.summaryCore}`;
        row.displayRow[row.displayRow.length - 1] = { type: 'grade', value: grade, title: row.evaluation.body, text: row.evaluation.summaryCore };
        row.csvRow[row.csvRow.length - 1] = row.evaluation.body;
      });
    }

    const summary = buildSheetSummary(out);
    if (summary) {
      summary.topTraits = [...traitCounter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
      summary.avgOvr = countOvr ? sumOvr / countOvr : 0;
      summary.avg8 = countOvr ? (sumOvr / countOvr) + 15 : 0;
      summary.avg11 = countOvr ? (sumOvr / countOvr) + 21 : 0;
      summary.rows = out.length;
      summary.gradeCounts = gradeCounter;
    }

    return { rawHeaders, displayHeaders, rows: out, summary };
  }

  FC.process = { processRows };
})(window.FC = window.FC || {});
