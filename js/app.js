/* 앱 진입점: 파일 업로드 -> 양식 인식 -> 시트/클래스 선택 -> 가공 -> 렌더링, 이벤트 연결 */
(function (FC) {
  'use strict';

  const { el, setText, escapeHtml, toCsvCell } = FC.utils;
  const { readWorkbookFile } = FC.reader;
  const { analyzeWorkbook, toCanonicalRows } = FC.schema;
  const { processRows } = FC.process;
  const { renderTable, renderDetail, renderSummaryTab } = FC.render;
  const { loadNameMap } = FC.names;
  const state = FC.state;

  function getUIControls() {
    return {
      enhance: Number(el('enhanceSelect')?.value || state.controls.enhance || 1),
      adapt: Number(el('adaptSelect')?.value || state.controls.adapt || 1),
      teamColor: Number(el('teamColorSelect')?.value || state.controls.teamColor || 0),
    };
  }

  // ---------- 화면 모드 / 검색 ----------

  function applyMode() {
    el('tabProcessed').classList.toggle('active', state.mode === 'processed');
    el('tabRaw').classList.toggle('active', state.mode === 'raw');
    el('tabSummary').classList.toggle('active', state.mode === 'summary');
    if (state.mode === 'processed') renderTable(state.displayHeaders, state.filteredRows, 'processed');
    else if (state.mode === 'raw') renderTable(state.rawHeaders, state.filteredRows, 'raw');
    else renderSummaryTab();
  }

  function setMode(mode) {
    state.mode = mode;
    applyMode();
  }

  function refreshFiltered() {
    const query = (el('search').value || '').trim().toLowerCase();
    state.filteredRows = query ? state.rows.filter((r) => r.searchBlob.includes(query)) : state.rows.slice();
    applyMode();
    if (!state.selectedRow || !state.filteredRows.includes(state.selectedRow)) {
      const fallback = state.filteredRows[0] || null;
      state.selectedRow = fallback;
      state.selectedIndex = fallback ? state.filteredRows.indexOf(fallback) : -1;
      if (fallback) renderDetail(fallback);
    }
  }

  function downloadCsv() {
    const isRaw = state.mode === 'raw';
    const rows = state.filteredRows.map((r) => (isRaw ? r.rawRow : r.csvRow));
    const headers = isRaw ? state.rawHeaders : state.displayHeaders;
    const csv = '﻿' + [headers, ...rows].map((row) => row.map((cell) => toCsvCell(cell)).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.fileName ? state.fileName.replace(/\.[^.]+$/, '') : 'class_daejang'}_${state.mode}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- 시트 / 클래스 선택 ----------

  function classLabel(cls) {
    if (!cls) return '전체';
    return cls.label ? `${cls.label} (${cls.code})` : cls.code || '코드 없음';
  }

  function renderSourceControls() {
    const wb = state.workbook;
    const sheetSelect = el('sheetSelect');
    const classSelect = el('classSelect');
    if (!wb) return;

    sheetSelect.innerHTML = wb.analyses.map((a) => {
      const tag = a.kind === 'delta' ? ' · 비교용' : '';
      return `<option value="${escapeHtml(a.name)}">${escapeHtml(a.name)} (${a.totalRows}명${tag})</option>`;
    }).join('');
    sheetSelect.value = state.activeSheet;
    el('sheetControl').hidden = wb.analyses.length < 2;

    const analysis = wb.byName[state.activeSheet];
    const classes = analysis && analysis.classes.length > 1
      ? analysis.classes.slice().sort((a, b) => (b.code === analysis.primaryClass) - (a.code === analysis.primaryClass) || b.count - a.count)
      : [];
    classSelect.innerHTML = classes.map((c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(classLabel(c))} · ${c.count}명</option>`).join('')
      + (classes.length ? `<option value="">전체 · ${analysis.totalRows}명</option>` : '');
    classSelect.value = state.activeClass;
    el('classControl').hidden = classes.length === 0;
  }

  function renderSourceInfo(analysis, shownCount) {
    const box = el('sourceInfo');
    if (!analysis) { box.hidden = true; return; }
    const multiClass = analysis.classes.length > 1;
    const cls = analysis.classes.find((c) => c.code === state.activeClass) || (multiClass ? null : analysis.classes[0]);
    const scope = cls && cls.code ? classLabel(cls) : (multiClass ? '전체 클래스' : '선수');
    const parts = [
      `<span class="src-chip">시트 <b>${escapeHtml(analysis.name)}</b></span>`,
      `<span class="src-chip">${escapeHtml(scope)} · <b>${shownCount}</b>명</span>`,
      `<span class="src-chip">능력치 열 ${analysis.statHits}/35 인식</span>`,
    ];
    if (analysis.kind === 'delta') parts.push('<span class="src-chip warn">이 시트는 오차/차이 값으로 보여 평가가 정확하지 않을 수 있습니다</span>');
    if (analysis.missing.length) parts.push(`<span class="src-chip warn">못 찾은 항목: ${escapeHtml(analysis.missing.join(', '))}</span>`);
    box.innerHTML = parts.join('');
    box.hidden = false;
  }

  function showSheet(sheetName, classCode) {
    const analysis = state.workbook?.byName[sheetName];
    if (!analysis) return;
    if (sheetName !== state.activeSheet) state.activeClass = analysis.primaryClass;
    if (classCode !== undefined) state.activeClass = classCode;
    state.activeSheet = sheetName;

    const { enhance, adapt, teamColor } = state.controls;
    const cacheKey = `${sheetName}|${state.activeClass}|${enhance}|${adapt}|${teamColor}`;
    const processed = state.processedCache[cacheKey]
      || (state.processedCache[cacheKey] = processRows(toCanonicalRows(analysis, state.activeClass), state.controls));

    state.rawHeaders = processed.rawHeaders;
    state.displayHeaders = processed.displayHeaders;
    state.rows = processed.rows;
    state.summary = processed.summary;
    const ovrHeaderIndex = processed.displayHeaders.indexOf('오버롤');
    if (ovrHeaderIndex >= 0) state.sort = { index: ovrHeaderIndex, dir: 'desc', header: '오버롤' };
    state.selectedRow = processed.rows[0] || null;
    state.selectedIndex = state.selectedRow ? 0 : -1;

    renderSourceControls();
    renderSourceInfo(analysis, processed.rows.length);
    refreshFiltered();
    if (state.selectedRow) renderDetail(state.selectedRow);
  }

  // ---------- 파일 처리 ----------

  function showError(message) {
    el('tableWrap').innerHTML = `<div class="empty">엑셀 처리를 실패했습니다.<br>${escapeHtml(message)}</div>`;
    el('sourceInfo').hidden = true;
  }

  async function handleFile(file) {
    if (!file) return;
    state.fileName = file.name;
    state.processedCache = {};
    el('tableWrap').innerHTML = '<div class="empty">파일을 처리하는 중입니다...</div>';
    try {
      const [sheets] = await Promise.all([readWorkbookFile(file), loadNameMap()]);
      const { analyses, defaultSheet } = analyzeWorkbook(sheets, file.name);
      if (!analyses.length) {
        throw new Error('선수 능력치 시트를 찾지 못했습니다. 첫 줄(또는 상단 10줄 안)에 overallrating/오버롤, acceleration/가속력 같은 능력치 헤더가 있어야 합니다.');
      }
      state.workbook = { analyses, byName: Object.fromEntries(analyses.map((a) => [a.name, a])) };
      state.activeSheet = '';
      showSheet(defaultSheet);
    } catch (err) {
      console.error(err);
      showError(err?.message || '알 수 없는 오류');
    }
  }

  // ---------- 초기화 ----------

  function initEvents() {
    el('file').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
      e.target.value = '';
      await handleFile(file);
    });

    el('search').addEventListener('input', () => refreshFiltered());
    el('downloadBtn').addEventListener('click', () => downloadCsv());

    ['enhanceSelect', 'adaptSelect', 'teamColorSelect'].forEach((id) => {
      el(id).addEventListener('change', () => {
        state.controls = getUIControls();
        if (state.activeSheet) showSheet(state.activeSheet);
      });
    });
    el('sheetSelect').addEventListener('change', (e) => showSheet(e.target.value));
    el('classSelect').addEventListener('change', (e) => showSheet(state.activeSheet, e.target.value));

    el('tabProcessed').addEventListener('click', () => setMode('processed'));
    el('tabRaw').addEventListener('click', () => setMode('raw'));
    el('tabSummary').addEventListener('click', () => setMode('summary'));
  }

  function boot() {
    initEvents();
    el('enhanceSelect').value = '1';
    el('adaptSelect').value = '1';
    el('teamColorSelect').value = '0';
    state.controls = getUIControls();
    // 첫 화면을 막지 않도록 선수명 맵은 백그라운드로 미리 받아 둡니다.
    setTimeout(loadNameMap, 0);
  }

  FC.app = { handleFile, showSheet };
  boot();
})(window.FC = window.FC || {});
