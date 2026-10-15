/* 공통 유틸: DOM 헬퍼, 숫자/문자 변환, 엑셀 열 문자 변환 */
(function (FC) {
  'use strict';

  const el = (id) => document.getElementById(id);

  function setText(id, text) {
    const node = el(id);
    if (node) node.textContent = text;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));
  }

  function isNumeric(value) {
    return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(String(value).replace(/,/g, '')));
  }

  function toNumber(value) {
    if (!isNumeric(value)) return null;
    return Number(String(value).replace(/,/g, ''));
  }

  function toCsvCell(value) {
    const s = String(value ?? '').replace(/\r?\n/g, '\n');
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function normalFoot(v) {
    if (v === null || v === undefined || v === '') return '';
    if (String(v).trim() === '1') return '오른발';
    if (String(v).trim() === '2') return '왼발';
    return v;
  }

  function fmt(n, digits = 1) {
    if (n === null || n === undefined || Number.isNaN(n)) return '-';
    return Number(n).toFixed(digits);
  }

  function avg(nums) {
    const arr = nums.filter((n) => Number.isFinite(n));
    if (!arr.length) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function compactSentence(text, maxLen = 16) {
    const clean = String(text || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, Math.max(0, maxLen - 1)).trimEnd() + '…';
  }

  /** 'A' -> 0, 'AA' -> 26 */
  function colToIndex(col) {
    let n = 0;
    for (let i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64);
    return n - 1;
  }

  FC.utils = { el, setText, escapeHtml, isNumeric, toNumber, toCsvCell, normalFoot, fmt, avg, compactSentence, colToIndex };
})(window.FC = window.FC || {});
