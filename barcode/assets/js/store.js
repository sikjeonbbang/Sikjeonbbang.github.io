/* store.js — localStorage 기반 로컬 저장(계정·서버 없음) */
(function () {
  'use strict';

  const P = 'bct.v1.';
  const hasLS = (() => {
    try { localStorage.setItem(P + 'probe', '1'); localStorage.removeItem(P + 'probe'); return true; }
    catch (e) { return false; }
  })();
  const mem = {};

  function read(key, fallback) {
    try {
      if (!hasLS) return key in mem ? mem[key] : fallback;
      const raw = localStorage.getItem(P + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function write(key, value) {
    try {
      if (!hasLS) { mem[key] = value; return true; }
      localStorage.setItem(P + key, JSON.stringify(value));
      return true;
    } catch (e) {
      // 용량 초과 등 — 조용히 실패하되 호출부에 알린다
      return false;
    }
  }

  const STORE = {
    available: hasLS,
    read, write,
    remove(key) { try { if (hasLS) localStorage.removeItem(P + key); else delete mem[key]; } catch (e) {} },

    /* 환경설정 */
    settings() { return read('settings', null); },
    saveSettings(s) { return write('settings', s); },

    /* 스캔 이력 */
    scans() { return read('scans', []); },
    addScan(rec) {
      const list = STORE.scans();
      list.unshift(Object.assign({ at: Date.now() }, rec));
      STORE.write('scans', list.slice(0, 60));
    },
    clearScans() { STORE.write('scans', []); },

    /* 작업 템플릿 */
    templates() { return read('templates', []); },
    saveTemplate(tpl) {
      const list = STORE.templates();
      const i = list.findIndex(x => x.id === tpl.id);
      if (i >= 0) list[i] = tpl; else list.unshift(tpl);
      return STORE.write('templates', list.slice(0, 30));
    },
    removeTemplate(id) {
      STORE.write('templates', STORE.templates().filter(t => t.id !== id));
    },

    /* 최근 값 목록(빌더 복원용) */
    recentLists() { return read('recentLists', []); },
    addRecentList(rec) {
      const list = STORE.recentLists().filter(x => x.signature !== rec.signature);
      list.unshift(rec);
      STORE.write('recentLists', list.slice(0, 5));
    },

    /* 미니도서관 대출 장부 */
    library() { return read('library', { books: [], log: [] }); },
    saveLibrary(lib) { return write('library', lib); },

    /* 재고 수량 */
    inventory() { return read('inventory', { items: [], log: [] }); },
    saveInventory(inv) { return write('inventory', inv); }
  };

  window.STORE = STORE;
})();
