/* 앱 전역 상태 (모든 모듈이 같은 객체를 공유) */
(function (FC) {
  'use strict';

  FC.state = {
    fileName: '',
    workbook: null,          // { analyses: [...], byName: { 시트명: 분석결과 } }
    activeSheet: '',
    activeClass: '',         // '' = 시트 전체
    mode: 'processed',       // processed | raw | summary
    controls: { enhance: 1, adapt: 1, teamColor: 0 },
    rawHeaders: [],
    displayHeaders: [],
    rows: [],
    filteredRows: [],
    summary: null,
    selectedIndex: -1,
    selectedRow: null,
    sort: { index: -1, dir: 'desc', header: '오버롤' },
    processedCache: {},
  };
})(window.FC = window.FC || {});
