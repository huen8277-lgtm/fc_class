/* 화면 렌더링: 결과 테이블(정렬/선택), 셀 표시, 선택 행 상세, 클래스 총평 탭 */
(function (FC) {
  'use strict';

  const { STAT_ORDER, STAT_LABEL_SET, BASE_HEADERS, GRADE_SORT } = FC.constants;
  const { el, setText, escapeHtml, toNumber, normalFoot, fmt } = FC.utils;
  const state = FC.state;

  function renderTraitChips(traits) {
    if (!traits.length) return '<span class="chip">특성 정보 없음</span>';
    return `<div class="chips">${traits.map((t) => {
      const cls = ['chip'];
      if (t.unused) cls.push('unused');
      return `<span class="${cls.join(' ')}" title="trait_id ${t.id}">${escapeHtml(t.name)}</span>`;
    }).join('')}</div>`;
  }

  function abilityBand(value) {
    const n = toNumber(value);
    if (n === null) return '';
    if (n >= 170) return 'mint';
    if (n >= 160) return 'teal';
    if (n >= 150) return 'orange';
    if (n >= 140) return 'gold';
    if (n >= 130) return 'red';
    if (n >= 120) return 'magenta';
    if (n >= 110) return 'purple';
    if (n >= 100) return 'indigo';
    if (n >= 90) return 'blue';
    if (n >= 80) return 'sky';
    return 'gray';
  }

  function renderAbilityValue(value) {
    const n = toNumber(value);
    if (n === null) return escapeHtml(value ?? '');
    const band = abilityBand(n);
    return `<span class="ability ability-${band}">${escapeHtml(String(n))}</span>`;
  }

  function getSortWeight(header, cell, row, mode, colIndex) {
    const h = String(header || '').trim();
    if (!row) return { type: 'text', value: '' };
    const numHeaders = new Set(['급여', '오버롤', ...STAT_ORDER.map((s) => s.label)]);
    if (mode === 'processed') {
      if (h === '선수명') return { type: 'text', value: String(row.displayName || '').toLowerCase() };
      if (numHeaders.has(h)) return { type: 'num', value: toNumber(cell) ?? -Infinity };
      if (h === '주발') {
        const strong = String(cell ?? row.cleanRow?.[4] ?? '').trim();
        return { type: 'text', value: strong === '오른발' ? 'a오른발' : strong === '왼발' ? 'b왼발' : String(strong).toLowerCase() };
      }
      if (h === '약발') return { type: 'num', value: toNumber(cell) ?? -Infinity };
      if (h === '신규 특성' || h === '특성') return { type: 'text', value: String(row.traitText || '').toLowerCase() };
      if (h === '포지션') return { type: 'text', value: String(row.position || '').toLowerCase() };
      if (h === '평가') return { type: 'num', value: (GRADE_SORT[row.evaluation?.grade] ?? 0) * 1000 + (row.evaluation?.composite ?? 0) };
    } else {
      const raw = Array.isArray(row.rawRow) ? row.rawRow[colIndex] : '';
      if (h === '선수명') return { type: 'text', value: String(row.displayName || '').toLowerCase() };
      if (h === '급여' || h === '오버롤' || numHeaders.has(h)) return { type: 'num', value: toNumber(raw) ?? -Infinity };
      if (h === '주발') {
        const strong = String(row.cleanRow?.[4] ?? '').trim();
        return { type: 'text', value: strong === '오른발' ? 'a오른발' : strong === '왼발' ? 'b왼발' : String(strong).toLowerCase() };
      }
      if (h === '약발') return { type: 'num', value: toNumber(row.cleanRow?.[3]) ?? -Infinity };
    }
    const textValue = String((cell && typeof cell === 'object' ? (cell.text ?? cell.value ?? cell.title ?? '') : cell) ?? '').toLowerCase();
    const num = toNumber(cell && typeof cell === 'object' ? (cell.value ?? cell.text ?? '') : cell);
    if (Number.isFinite(num)) return { type: 'num', value: num };
    return { type: 'text', value: textValue };
  }

  function compareSortValues(a, b, dir = 'asc') {
    const mul = dir === 'desc' ? -1 : 1;
    if (a.type === 'num' && b.type === 'num') return (a.value - b.value) * mul;
    return String(a.value ?? '').localeCompare(String(b.value ?? ''), 'ko') * mul;
  }

  function sortRowsForTable(rows, headers, mode) {
    const sortHeader = String(state.sort?.header || headers[state.sort?.index] || '').trim();
    const idx = headers.findIndex((h) => String(h || '').trim() === sortHeader);
    if (idx < 0) return rows.slice();
    const dir = state.sort?.dir === 'desc' ? 'desc' : 'asc';
    return rows.slice().sort((ra, rb) => {
      const ca = mode === 'raw' ? ra.rawRow[idx] : ra.displayRow[idx];
      const cb = mode === 'raw' ? rb.rawRow[idx] : rb.displayRow[idx];
      const va = getSortWeight(headers[idx], ca, ra, mode, idx);
      const vb = getSortWeight(headers[idx], cb, rb, mode, idx);
      const cmp = compareSortValues(va, vb, dir);
      if (cmp !== 0) return cmp;
      const aName = String(ra.displayName || '').toLowerCase();
      const bName = String(rb.displayName || '').toLowerCase();
      return aName.localeCompare(bName, 'ko');
    });
  }

  function renderTable(headers, rows, mode) {

    const wrap = el('tableWrap');
    if (!rows.length) {
      wrap.innerHTML = '<div class="empty">표시할 데이터가 없습니다.</div>';
      return;
    }

    const q = (el('search').value || '').trim().toLowerCase();
    let filtered = rows;
    if (q) filtered = rows.filter((r) => r.searchBlob.includes(q));
    const slice = sortRowsForTable(filtered, headers, mode);
    const selectedRow = state.selectedRow && slice.includes(state.selectedRow)
      ? state.selectedRow
      : slice[0] || null;

    let html = '<table><colgroup><col><col><col><col><col></colgroup><thead><tr>';
    headers.forEach((h, idx) => {
      const active = String(state.sort?.header || '') === String(h || '');
      const arrow = active ? (state.sort.dir === 'desc' ? ' ▼' : ' ▲') : '';
      const thClass = 'sortable';
      html += `<th class="${thClass}" data-sort-index="${idx}" role="button" tabindex="0">${escapeHtml(h)}<span class="sort-arrow">${arrow}</span></th>`;
    });
    html += '</tr></thead><tbody>';

    slice.forEach((row, idx) => {
      const isSelected = selectedRow === row;
      html += `<tr data-index="${idx}" class="${isSelected ? 'selected' : ''}">`;
      const arr = mode === 'raw' ? row.rawRow : row.displayRow;
      arr.forEach((cell, cIdx) => {
        const tdClass = '';
        html += `<td${tdClass}>${renderCell(cell, headers[cIdx], mode)}</td>`;
      });
      html += '</tr>';
    });

    html += '</tbody></table>';
    wrap.innerHTML = html;

    [...wrap.querySelectorAll('tbody tr')].forEach((tr) => {
      tr.addEventListener('click', () => {
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && sel.toString().length > 0) return;
        const idx = Number(tr.getAttribute('data-index'));
        const row = slice[idx];
        if (!row) return;
        state.selectedRow = row;
        state.selectedIndex = rows.indexOf(row);
        renderDetail(row);
        renderTable(headers, rows, mode);
      });
    });

    [...wrap.querySelectorAll('thead th.sortable')].forEach((th) => {
      const idx = Number(th.getAttribute('data-sort-index'));
      const header = headers[idx];
      const activate = () => {
        if (String(state.sort.header || '') === String(header || '')) {
          state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sort.index = idx;
          state.sort.header = header;
          state.sort.dir = 'desc';
        }
        renderTable(headers, rows, mode);
      };
      th.addEventListener('click', activate);
      th.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
      });
    });

    if (!state.selectedRow && slice.length) state.selectedRow = slice[0];
    setText('rowPill', `${filtered.length} rows`);
  }

  function renderCell(cell, header, mode) {
    if (cell && typeof cell === 'object') {
      if (cell.type === 'html') return cell.html;

      if (cell.type === 'eval') return `<div class="cell-pre one-line" title="${escapeHtml(cell.title || cell.text)}">${escapeHtml(cell.text)}</div>`;
      if (cell.type === 'grade') return `<span class="grade ${escapeHtml(cell.value.replace('+', 'plus'))}" title="${escapeHtml(cell.title || cell.text || cell.value)}">${escapeHtml(cell.value)}</span>`;
      if (cell.type === 'badge') return `<span class="chip">${escapeHtml(cell.text)}</span>`;
      const txt = cell.text ?? cell.value ?? '';
      if (mode === 'processed' && STAT_LABEL_SET.has(String(header || '').trim())) return renderAbilityValue(txt);
      return escapeHtml(txt);
    }
    if (mode === 'processed' && STAT_LABEL_SET.has(String(header || '').trim())) return renderAbilityValue(cell ?? '');
    if (String(header||'').trim()==='포지션') {
      const p=String(cell??'').toUpperCase();
      const att=['ST','CF','LF','RF','LW','RW'];
      const mid=['CAM','CM','CDM','LM','RM','LAM','RAM'];
      const def=['LB','RB','LWB','RWB','CB','SW'];
      let color='#795548';
      if(att.includes(p)) color='#F44336';
      else if(mid.includes(p)) color='#4CAF50';
      else if(def.includes(p)) color='#2196F3';
      return `<span style="color:${color};font-weight:800">${escapeHtml(p)}</span>`;
    }
    return escapeHtml(cell ?? '');
  }

  function renderDetail(row) {
    if (!row) return;
    const box = el('detailBox');
    if (!box) return;

    const grade = String(row.evaluation?.grade || 'C');
    const gradeClass = grade.replace('+', 'plus');
    const position = String(row.position || '-');
    const playerName = String(row.displayName || row.cleanRow?.[0] || '-');
    const ovr = toNumber(row.adjustedRow?.[8] ?? row.cleanRow?.[8]);
    const weakFoot = normalFoot(row.cleanRow?.[3] ?? '-');
    const strongFoot = normalFoot(row.cleanRow?.[4] ?? '-');
    const traitAll = (row.traits || []);
    const traitAllHtml = traitAll.length
      ? traitAll.map((t) => `<span class="chip${t.source === 'trait3' ? ' bold' : ''}${t.name.includes('(미사용)') ? ' unused' : ''}" title="trait_id ${t.id}">${escapeHtml(t.name)}</span>`).join('')
      : '<span class="chip">특성 정보 없음</span>';

    const topEvalLines = [row.evaluation?.summaryCore, row.evaluation?.market, row.evaluation?.invest].filter(Boolean);
    const scoreBands = row.evaluation?.scoreBands || {};
    const bandCards = [
      ['속도', scoreBands.speed],
      ['체감', scoreBands.skill],
      ['슈팅', scoreBands.shooting],
      ['패스', scoreBands.passing],
      ['수비', scoreBands.defense],
      ['GK', scoreBands.gk],
    ];

    const abilityItems = STAT_ORDER.map((s) => {
      const value = row.adjustedRow?.[BASE_HEADERS.indexOf(s.src)] ?? '';
      return `
        <div class="ability-row">
          <div class="ability-label">${escapeHtml(s.label)}</div>
          <div class="ability-value">${renderAbilityValue(value)}</div>
        </div>`;
    });
    const half = Math.ceil(abilityItems.length / 2);
    const abilityGrid = [abilityItems.slice(0, half).join(''), abilityItems.slice(half).join('')].map((chunk) => `<div class="ability-column">${chunk}</div>`).join('');

    const compareHtml = Array.isArray(row.evaluation?.compare) && row.evaluation.compare.length
      ? row.evaluation.compare.map((x) => `<span class="detail-tag">${escapeHtml(x)}</span>`).join('')
      : '<span class="detail-tag">비교 정보 없음</span>';

    const strengthsList = row.evaluation?.strengths || [];
    const weaknessesList = row.evaluation?.weaknesses || [];
    const improvementNotes = row.evaluation?.improvementNotes || [];

    const positionSummary = `
      <div class="detail-section">
        <h3>포지션 요약</h3>
        <div class="detail-note-grid">
          ${bandCards.map(([k, v]) => `<div class="detail-note-card"><div class="k">${escapeHtml(k)}</div><div class="v">${fmt(v ?? 0, 1)}</div></div>`).join('')}
        </div>
        <div class="detail-tag-row" style="margin-top:10px;">${compareHtml}</div>
      </div>`;

    const strengthWeaknessSection = `
      <div class="detail-section">
        <h3>장점 / 단점 상세</h3>
        <div class="detail-note-card" style="background:rgba(127,226,173,.06);">
          <div class="k">장점</div>
          <ul class="detail-bullets">${strengthsList.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
        <div class="detail-note-card" style="margin-top:8px;background:rgba(255,143,143,.06);">
          <div class="k">단점</div>
          <ul class="detail-bullets">${weaknessesList.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
      </div>`;

    const improvementSection = `
      <div class="detail-section">
        <h3>실사용 개선 포인트</h3>
        <ul class="detail-bullets">${improvementNotes.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
      </div>`;

    box.innerHTML = `
      <div class="detail-shell">
        <div class="detail-top">
          <div class="detail-title-wrap">
            <div class="detail-kicker">선수 정보</div>
            <div class="detail-name-row">
              <div class="detail-name">${escapeHtml(playerName)}</div>
              <div class="detail-head-badges">
                <span class="pill accent">${escapeHtml(position)}</span>
                <span class="pill good detail-ovr-badge">OVR ${ovr !== null ? escapeHtml(String(ovr)) : '-'}</span>
                <span class="pill warn">${escapeHtml(String((row.traits || []).length))} traits</span>
              </div>
            </div>
          </div>
        </div>

        <div class="detail-mini-grid">
          <div class="detail-mini"><div class="k">주발</div><div class="v">${escapeHtml(strongFoot)}</div></div>
          <div class="detail-mini"><div class="k">약발</div><div class="v number">${escapeHtml(String(weakFoot))}</div></div>
          <div class="detail-mini"><div class="k">급여</div><div class="v number">${escapeHtml(String(row.adjustedRow?.[2] ?? row.cleanRow?.[2] ?? '-'))}</div></div>
        </div>

        <div class="detail-eval-card" style="width:100%;">
          <div class="detail-eval-head">
            <span class="grade ${gradeClass}">${escapeHtml(grade)}</span>
            <span class="detail-eval-title">평가 요약</span>
          </div>
          <div class="detail-eval">
            <div class="detail-eval-text">${topEvalLines.length ? topEvalLines.map((line) => `<div>${escapeHtml(line)}</div>`).join('') : '<div>평가 대기</div>'}</div>
          </div>
        </div>

        <div class="detail-panel">
          <div class="detail-section">
            <h3>능력치</h3>
            <div class="detail-ability-grid">${abilityGrid}</div>
          </div>

          <div class="detail-section">
            <h3>특성</h3>
            <div class="detail-chip-grid">${traitAllHtml}</div>
          </div>

          ${positionSummary}
          ${improvementSection}
          ${strengthWeaknessSection}
        </div>
      </div>
    `;

    el('detailPill').textContent = row.evaluation?.roleLabel || '대기';
  }

  function renderSummaryTab() {

    const wrap = el('tableWrap');
    const summary = state.summary;
    if (!summary) {
      wrap.innerHTML = '<div class="empty">요약이 없습니다.</div>';
      return;
    }
    const stars = (value) => '★★★★★☆☆☆☆☆'.slice(5 - Math.round(value), 10 - Math.round(value));
    wrap.innerHTML = `
      <div style="padding:16px;display:grid;gap:14px;min-width:0;">
        <div class="card" style="box-shadow:none;">
          <div class="head" style="padding:12px 14px;">
            <h2>클래스 총평</h2>
            <span class="pill accent">전체 클래스 기준</span>
          </div>
          <div class="body" style="display:grid;gap:8px;">
            <div class="summary-note">${escapeHtml(summary.metaText)}</div>
            <div class="summary-note">${escapeHtml(summary.marketText)}</div>
            <div class="summary-note">${escapeHtml(summary.investText)}</div>
            <div class="summary-note">커뮤니티 반응: ${escapeHtml(summary.community)}</div>
            <div class="summary-note">비교 기준: ${escapeHtml(summary.altCompare)}</div>
          </div>
        </div>
        <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));">
          <div class="stat"><div class="k">메타 적합도</div><div class="v">${summary.avgScore >= 95 ? '★★★★★' : summary.avgScore >= 92 ? '★★★★☆' : summary.avgScore >= 88 ? '★★★☆☆' : '★★☆☆☆'}</div><div class="s">${escapeHtml(summary.metaText)}</div></div>
          <div class="stat"><div class="k">시장 영향도</div><div class="v">${summary.avgScore >= 95 ? '★★★★★' : summary.avgScore >= 92 ? '★★★★☆' : summary.avgScore >= 88 ? '★★★☆☆' : '★★☆☆☆'}</div><div class="s">${escapeHtml(summary.marketText)}</div></div>
          <div class="stat"><div class="k">투자 가치</div><div class="v">${summary.sPlusRate >= 40 ? '★★★★★' : summary.sPlusRate >= 20 ? '★★★★☆' : '★★★☆☆'}</div><div class="s">${escapeHtml(summary.investText)}</div></div>
          <div class="stat"><div class="k">클래스 반응</div><div class="v">${summary.avgScore >= 95 ? '강세' : summary.avgScore >= 90 ? '혼조' : '보수적'}</div><div class="s">${escapeHtml(summary.community)}</div></div>
        </div>
        <div class="card" style="box-shadow:none;">
          <div class="head"><h2>상위 특성</h2><span class="pill accent">${summary.totalTrait} traits</span></div>
          <div class="body">
            <div class="legend-chips">${summary.topTraits.length ? summary.topTraits.map(([name, count]) => `<span class="chip bold">${escapeHtml(name)} · ${count}</span>`).join('') : '<span class="chip">없음</span>'}</div>
          </div>
        </div>
        <div class="card" style="box-shadow:none;">
          <div class="head"><h2>등급 분포</h2><span class="pill">S+ ${fmt(summary.sPlusRate,1)}%</span></div>
          <div class="body" style="display:grid;gap:8px;">
            ${Object.entries(summary.grades).map(([k, v]) => {
              const pct = summary.rows ? (v / summary.rows) * 100 : 0;
              return `<div>
                <div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px;"><strong>${k}</strong><span>${v} (${pct.toFixed(1)}%)</span></div>
                <div class="progress"><div style="width:${pct}%;"></div></div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  FC.render = { renderTraitChips, renderTable, renderDetail, renderSummaryTab };
})(window.FC = window.FC || {});
