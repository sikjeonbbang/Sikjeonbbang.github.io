/* util.js — 공통 유틸 (전역 네임스페이스 없이 window.U로 노출) */
(function () {
  'use strict';

  const U = {};

  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  U.esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  U.mm = (v) => {
    const n = Number(v);
    if (!isFinite(n)) return '–';
    return (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  };

  U.nf = (n) => Number(n).toLocaleString('ko-KR');

  U.debounce = (fn, ms) => {
    let t = 0;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms || 120);
    };
  };

  U.toast = (msg, ms) => {
    const box = document.getElementById('toast');
    if (!box) return;
    box.textContent = msg;
    box.classList.add('show');
    clearTimeout(U._toastT);
    U._toastT = setTimeout(() => box.classList.remove('show'), ms || 2600);
  };

  U.download = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  U.safeName = (s) => String(s || 'label').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_').slice(0, 60) || 'label';

  U.pad = (n, width) => String(n).padStart(width, '0');

  U.readText = (file) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(file, 'utf-8');
  });

  U.readBuffer = (file) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsArrayBuffer(file);
  });

  /* CSV/TSV 파서 (따옴표 지원) */
  U.parseDelimited = (text, delim) => {
    const rows = [];
    let row = [], cell = '', q = false;
    const s = String(text).replace(/\r\n?/g, '\n');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += ch;
      } else if (ch === '"') {
        q = true;
      } else if (ch === delim) {
        row.push(cell); cell = '';
      } else if (ch === '\n') {
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows.map(r => r.map(c => c.trim()));
  };

  U.guessDelimiter = (text) => {
    const first = String(text).split('\n').find(l => l.trim().length);
    if (!first) return ',';
    const counts = [[',', (first.match(/,/g) || []).length], ['\t', (first.match(/\t/g) || []).length], [';', (first.match(/;/g) || []).length]];
    counts.sort((a, b) => b[1] - a[1]);
    return counts[0][1] > 0 ? counts[0][0] : ',';
  };

  /* XLSX: 첫 시트의 A·B열만 읽는다 (ZIP + SharedStrings + sheet1.xml) — 외부 시트 라이브러리 없이 처리 */
  U.parseXLSX = async (arrayBuffer, JSZipRef) => {
    const zip = await JSZipRef.loadAsync(arrayBuffer);
    const shared = [];
    const ssFile = zip.file('xl/sharedStrings.xml');
    if (ssFile) {
      const xml = await ssFile.async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      doc.querySelectorAll('si').forEach(si => {
        let t = '';
        si.querySelectorAll('t').forEach(node => { t += node.textContent || ''; });
        shared.push(t);
      });
    }
    // 첫 워크시트 경로 찾기
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wbFile = zip.file('xl/workbook.xml');
    if (wbFile) {
      try {
        const wb = new DOMParser().parseFromString(await wbFile.async('string'), 'application/xml');
        const rel = wb.querySelector('sheet');
        const rid = rel && (rel.getAttribute('r:id') || rel.getAttribute('id'));
        if (rid) {
          const rels = zip.file('xl/_rels/workbook.xml.rels');
          if (rels) {
            const rd = new DOMParser().parseFromString(await rels.async('string'), 'application/xml');
            const r = Array.from(rd.querySelectorAll('Relationship')).find(x => x.getAttribute('Id') === rid);
            if (r && r.getAttribute('Target')) {
              const t = r.getAttribute('Target').replace(/^\/?xl\//, '');
              sheetPath = 'xl/' + t.replace(/^\.\//, '');
            }
          }
        }
      } catch (e) { /* 기본 경로 사용 */ }
    }
    const sheetFile = zip.file(sheetPath) || zip.file('xl/worksheets/sheet1.xml');
    if (!sheetFile) throw new Error('엑셀 파일에서 워크시트를 찾지 못했습니다.');
    const xml = await sheetFile.async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const rows = [];
    const colIndex = (ref) => {
      const m = /^([A-Z]+)/.exec(ref || '');
      if (!m) return -1;
      let n = 0;
      for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
      return n - 1;
    };
    doc.querySelectorAll('sheetData > row').forEach(rowEl => {
      const cells = [];
      rowEl.querySelectorAll('c').forEach(c => {
        const idx = colIndex(c.getAttribute('r'));
        if (idx < 0 || idx > 1) return;
        let v = '';
        const t = c.getAttribute('t');
        if (t === 'inlineStr') {
          const is = c.querySelector('is');
          v = is ? Array.from(is.querySelectorAll('t')).map(n => n.textContent).join('') : '';
        } else {
          const vEl = c.querySelector('v');
          v = vEl ? vEl.textContent : '';
          if (t === 's') v = shared[Number(v)] != null ? shared[Number(v)] : '';
        }
        cells[idx] = v;
      });
      if (cells.length) rows.push([cells[0] || '', cells[1] || '']);
    });
    return rows;
  };

  U.nowStamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${U.pad(d.getMonth() + 1, 2)}-${U.pad(d.getDate(), 2)} ${U.pad(d.getHours(), 2)}:${U.pad(d.getMinutes(), 2)}`;
  };

  U.uuid = () => 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  U.csvCell = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  U.downloadCSV = (rows, filename) => {
    const text = '\ufeff' + rows.map(r => r.map(U.csvCell).join(',')).join('\r\n');
    U.download(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename);
  };

  window.U = U;
})();
