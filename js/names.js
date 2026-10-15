/* 선수명: 영문 이름 -> 공식 한글 선수명 조회
 * 이름 맵(data/player_names.js, 약 5MB)은 페이지를 막지 않도록 백그라운드로 불러옵니다.
 * <script> 주입 방식이라 GitHub Pages와 로컬 file:// 실행 모두에서 동작합니다. */
(function (FC) {
  'use strict';

  const NAME_MAP_SRC = 'data/player_names.js';
  let nameMap = {};
  let loadPromise = null;

  function extractEntries(payload) {
    if (!payload || typeof payload !== 'object') return {};
    return payload.entries && typeof payload.entries === 'object' ? payload.entries : payload;
  }

  /** 여러 번 호출해도 한 번만 로드합니다. 실패해도 빈 맵으로 계속 진행합니다. */
  function loadNameMap() {
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve) => {
      if (window.PLAYER_NAME_MAP) {
        nameMap = extractEntries(window.PLAYER_NAME_MAP);
        resolve(nameMap);
        return;
      }
      const script = document.createElement('script');
      script.src = NAME_MAP_SRC;
      script.async = true;
      script.onload = () => {
        nameMap = extractEntries(window.PLAYER_NAME_MAP);
        resolve(nameMap);
      };
      script.onerror = () => {
        console.warn(`${NAME_MAP_SRC} 로드 실패: 영문 이름 그대로 표시합니다.`);
        nameMap = {};
        resolve(nameMap);
      };
      document.head.appendChild(script);
    });
    return loadPromise;
  }

  function normalizeNameKey(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^a-z\s-]/g, ' ')
      .replace(/[-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function lookupOfficialPlayerName(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const candidates = [raw, raw.replace(/[\/|]+/g, ' '), raw.replace(/[_.]+/g, ' '), raw.replace(/\s+/g, ' ').trim()];
    for (const candidate of candidates) {
      const key = normalizeNameKey(candidate);
      if (!key) continue;
      const hit = nameMap[key] || nameMap[key.replace(/\s+/g, '')];
      if (hit) return hit;
    }
    return '';
  }

  /** first/last 가 한글이면 그대로, 영문이면 공식 한글명으로 변환. 못 찾으면 원문 유지 */
  function fullPlayerName(first, last) {
    first = String(first ?? '').trim();
    last = String(last ?? '').trim();
    const joined = [first, last].filter(Boolean).join(' ').trim().replace(/[\/|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!joined) return '-';
    if (/[ㄱ-힣]/.test(joined)) return joined;
    const candidates = [joined, first, last, `${first} ${last}`.trim()];
    for (const candidate of candidates) {
      const hit = lookupOfficialPlayerName(candidate);
      if (hit) return hit;
    }
    return joined;
  }

  FC.names = { loadNameMap, fullPlayerName };
})(window.FC = window.FC || {});
