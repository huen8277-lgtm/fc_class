/* 파일 읽기: .xlsx/.xlsm(ZIP+XML)과 .csv/.tsv 를 외부 라이브러리 없이 2차원 배열로 변환 */
(function (FC) {
  'use strict';

  const { colToIndex } = FC.utils;

  async function readZip(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    const len = u8.length;
    const u16 = (off) => dv.getUint16(off, true);
    const u32 = (off) => dv.getUint32(off, true);
    const utf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);

    let eocd = -1;
    for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (u32(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('ZIP end record not found');

    const total = u16(eocd + 10);
    const cdOffset = u32(eocd + 16);
    const cdSize = u32(eocd + 12);
    const files = {};
    let pos = cdOffset;

    async function inflateRaw(bytes) {
      if (typeof DecompressionStream !== 'undefined') {
        for (const fmt of ['deflate-raw', 'deflate']) {
          try {
            const ds = new DecompressionStream(fmt);
            const stream = new Blob([bytes]).stream().pipeThrough(ds);
            const ab = await new Response(stream).arrayBuffer();
            return new Uint8Array(ab);
          } catch (_) {
            // try next format
          }
        }
      }
      throw new Error('이 브라우저는 XLSX 압축 해제를 지원하지 않습니다. Chrome / Edge 최신 버전으로 열어주세요.');
    }

    for (let n = 0; n < total && pos < cdOffset + cdSize; n++) {
      if (u32(pos) !== 0x02014b50) throw new Error('Central directory entry not found');
      const method = u16(pos + 10);
      const compSize = u32(pos + 20);
      const nameLen = u16(pos + 28);
      const extraLen = u16(pos + 30);
      const commentLen = u16(pos + 32);
      const localOffset = u32(pos + 42);
      const name = utf8(u8.slice(pos + 46, pos + 46 + nameLen));

      if (u32(localOffset) !== 0x04034b50) throw new Error('Local file header not found');
      const lNameLen = u16(localOffset + 26);
      const lExtraLen = u16(localOffset + 28);
      const compStart = localOffset + 30 + lNameLen + lExtraLen;
      const compData = u8.slice(compStart, compStart + compSize);

      let out;
      if (method === 0) out = compData;
      else if (method === 8) out = await inflateRaw(compData);
      else throw new Error(`Unsupported compression method: ${method}`);
      files[name] = out;
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  function parseXml(text) {
    return new DOMParser().parseFromString(text, 'application/xml');
  }

  function rawSheetToRows(xmlDoc, sharedStrings) {
    const rows = [];
    const rowNodes = [...xmlDoc.getElementsByTagName('row')];
    let maxCol = 0;
    for (const rowNode of rowNodes) {
      const row = [];
      const cellNodes = [...rowNode.getElementsByTagName('c')];
      for (const cell of cellNodes) {
        const ref = cell.getAttribute('r') || '';
        const match = ref.match(/([A-Z]+)(\d+)/);
        const col = match ? colToIndex(match[1]) : row.length;
        const type = cell.getAttribute('t') || '';
        const v = cell.getElementsByTagName('v')[0];
        let value = '';
        if (type === 's') {
          const idx = Number(v?.textContent || 0);
          value = sharedStrings[idx] ?? '';
        } else if (type === 'inlineStr') {
          const isNode = cell.getElementsByTagName('is')[0];
          value = isNode ? isNode.textContent || '' : '';
        } else if (type === 'b') {
          value = (v?.textContent || '') === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = v ? v.textContent || '' : '';
        }
        row[col] = value;
        if (col + 1 > maxCol) maxCol = col + 1;
      }
      for (let i = 0; i < maxCol; i++) {
        if (row[i] === undefined) row[i] = '';
      }
      rows.push(row);
    }
    return rows;
  }

  const decodeUtf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);

  /** 시트 이름 -> 2차원 배열. 시트 순서는 엑셀 탭 순서를 유지합니다. */
  async function readXlsx(arrayBuffer) {
    const zip = await readZip(arrayBuffer);
    if (!zip['xl/workbook.xml']) throw new Error('엑셀 통합문서(xl/workbook.xml)를 찾지 못했습니다.');
    const workbookXml = parseXml(decodeUtf8(zip['xl/workbook.xml']));
    const relsXml = parseXml(decodeUtf8(zip['xl/_rels/workbook.xml.rels']));
    const sharedStrings = zip['xl/sharedStrings.xml']
      ? [...parseXml(decodeUtf8(zip['xl/sharedStrings.xml'])).getElementsByTagName('si')].map((si) => si.textContent || '')
      : [];

    const relMap = {};
    [...relsXml.getElementsByTagName('Relationship')].forEach((r) => {
      relMap[r.getAttribute('Id')] = r.getAttribute('Target');
    });

    const sheets = [];
    for (const s of workbookXml.getElementsByTagName('sheet')) {
      const name = s.getAttribute('name') || 'Sheet';
      const rid = s.getAttribute('r:id') || s.getAttribute('id');
      const target = relMap[rid];
      if (!target) continue;
      const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
      if (!zip[path]) continue;
      try {
        sheets.push({ name, rows: rawSheetToRows(parseXml(decodeUtf8(zip[path])), sharedStrings) });
      } catch (err) {
        console.warn(`시트 처리 실패: ${name}`, err);
      }
    }
    return sheets;
  }

  /** RFC4180 CSV (따옴표/줄바꿈 포함 셀 지원). 구분자는 첫 줄에서 자동 판별 */
  function parseDelimited(text) {
    text = text.replace(/^﻿/, '');
    const nl = text.indexOf('\n');
    const firstLine = nl < 0 ? text : text.slice(0, nl);
    const counts = { '\t': 0, ',': 0, ';': 0 };
    for (const ch of firstLine) if (ch in counts) counts[ch] += 1;
    const delim = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"' && cell === '') {
        quoted = true;
      } else if (ch === delim) {
        row.push(cell); cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
      } else {
        cell += ch;
      }
    }
    row.push(cell);
    if (row.some((c) => c !== '')) rows.push(row);
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    rows.forEach((r) => { while (r.length < width) r.push(''); });
    return rows;
  }

  /** File -> [{ name, rows }] */
  async function readWorkbookFile(file) {
    const buffer = await file.arrayBuffer();
    const head = new Uint8Array(buffer.slice(0, 8));
    const isZip = head[0] === 0x50 && head[1] === 0x4b;
    const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;

    if (isZip) {
      if (/\.xlsb$/i.test(file.name)) throw new Error('.xlsb(바이너리 통합문서)는 지원하지 않습니다. 엑셀에서 .xlsx로 다시 저장해 주세요.');
      return readXlsx(buffer);
    }
    if (isOle) throw new Error('구버전 .xls 형식은 지원하지 않습니다. 엑셀에서 "다른 이름으로 저장 → .xlsx" 후 올려주세요.');

    let text = decodeUtf8(buffer);
    if (text.includes('�')) {
      try { text = new TextDecoder('euc-kr').decode(buffer); } catch (_) { /* utf-8 유지 */ }
    }
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'CSV';
    return [{ name: baseName, rows: parseDelimited(text) }];
  }

  FC.reader = { readWorkbookFile, parseDelimited };
})(window.FC = window.FC || {});
