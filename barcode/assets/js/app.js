/* app.js — 라우터 · 화면 · 상호작용 */
(function () {
  'use strict';

  const $ = U.$;
  const $$ = U.$$;
  const esc = U.esc;

  const APP_VERSION = '1.0.0';
  const MAX_BULK = 5000;

  const S = {
    cfg: null,
    items: [],
    demo: {},
    scan: { last: null, streaming: false, results: [] },
    exporting: false,
    installPrompt: null,
    bulkParsed: null
  };

  function loadSettings() {
    const saved = STORE.settings();
    const base = LBL.clone(LBL.DEFAULT_SETTINGS);
    if (saved && typeof saved === 'object') {
      Object.assign(base, saved);
      base.label = Object.assign({ w: 66, h: 33.9 }, saved.label || {});
      base.page = Object.assign({ w: 210, h: 297, margin: 10, gapX: 3, gapY: 3 }, saved.page || {});
    }
    if (!LBL.PRESETS[base.preset]) base.preset = 'aone31511';
    return base;
  }
  S.cfg = loadSettings();

  function persistCfg() {
    STORE.saveSettings(S.cfg);
  }

  function newItem(value, caption) {
    return { id: U.uuid(), value: String(value), caption: String(caption || '') };
  }

  function demoValue(type) {
    return BC.TYPES[type] ? BC.TYPES[type].example : '';
  }

  function demoItem(type, cfg) {
    const t = type || S.cfg.type;
    const v = demoValue(t);
    const cap = t === 'qr' ? '수아 도서관 · 과학동화 12'
      : t === 'code128' ? '수아 도서관 · 관리번호'
        : t === 'itf14' ? '수아상회 · 꿀시리얼 8개입 박스'
          : '수아상회 · 꿀시리얼 500g';
    return newItem(v, cap);
  }

  /* ------------------------------------------------------------------ */
  /* 라벨 미리보기 계산                                                  */
  /* ------------------------------------------------------------------ */
  function currentItem() {
    return S.items[0] || demoItem(S.cfg.type);
  }

  function currentLayout() {
    return LBL.layoutItem(currentItem(), S.cfg);
  }

  function labelInlineSVG(L) {
    return LBL.labelSVG(L, S.cfg).replace(/^<\?xml[^>]*\?>\s*/, '');
  }

  function warningsHTML(L) {
    if (!L.ok) return `<li class="err"><span class="ic">!</span><span>${esc(L.error)}</span></li>`;
    if (!L.warnings.length) {
      return `<li class="okl"><span class="ic">✓</span><span>규격 경고 없음 — 이 크기로 인쇄해도 됩니다. 그래도 실물 스캔 확인을 권합니다.</span></li>`;
    }
    return L.warnings.map(w => `<li class="${w.level === 'err' ? 'err' : ''}"><span class="ic">${w.level === 'err' ? '!' : '△'}</span><span>${esc(w.text)}</span></li>`).join('');
  }

  function metaHTML(L) {
    if (!L.ok) return '';
    const g = LBL.grid(S.cfg);
    const perPage = g.cols * g.rows;
    const label = `<span>라벨 <b>${U.mm(S.cfg.label.w)}×${U.mm(S.cfg.label.h)}mm</b></span>
      <span>한 장 <b>${perPage}개</b> · ${g.cols}열×${g.rows}단</span>`;
    if (L.enc.square) {
      return `<span>QR 한 변 <b>${L.symW.toFixed(1)}mm</b></span>
        <span>모듈 <b>${L.xdim.toFixed(3)}mm</b></span>
        <span>버전 <b>${Math.round((L.enc.modules - 21) / 4 + 1)}</b> · 오류정정 ${esc(L.enc.ecc || 'M')}</span>
        ${label}`;
    }
    return `<span>모듈 폭 <b>${L.xdim.toFixed(3)}mm</b></span>
      <span>바 높이 <b>${L.symH.toFixed(1)}mm</b></span>
      ${L.qr ? `<span>QR <b>${L.qr.size.toFixed(1)}mm</b> (모듈 ${L.qr.module.toFixed(2)}mm)</span>` : ''}
      ${label}`;
  }

  function refreshPreview() {
    const wrap = $('#previewWrap');
    if (!wrap) return;
    const L = currentLayout();
    if (L.ok) {
      wrap.innerHTML = labelInlineSVG(L);
    } else {
      wrap.innerHTML = `<div class="note danger mb0">${esc(L.error)}</div>`;
    }
    const meta = $('#previewMeta');
    if (meta) meta.innerHTML = metaHTML(L);
    const warn = $('#previewWarn');
    if (warn) warn.innerHTML = warningsHTML(L);
    const tag = $('#previewTag');
    if (tag) tag.textContent = S.items.length ? `1 / ${U.nf(S.items.length)}` : '예시 라벨';
    const gi = $('#gridInfo');
    if (gi) {
      const g = LBL.grid(S.cfg);
      gi.textContent = `A4 한 장에 ${g.cols}열 × ${g.rows}단 = ${g.cols * g.rows}개 · 첫 칸 위치 ${U.mm(g.ox)}mm/${U.mm(g.oy)}mm`;
    }
    refreshSheet();
  }

  function refreshSheet() {
    const box = $('#sheetWrap');
    if (!box || box.hidden) return;
    const items = S.items.length ? S.items : [currentItem()];
    const svg = LBL.sheetSVG(items, S.cfg, 24).replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'class="sheet-page"');
    box.innerHTML = `<div class="sheet-wrap">${svg}</div>`;
  }

  function refreshItems() {
    const list = $('#itemList');
    if (!list) return;
    if (!S.items.length) {
      list.innerHTML = `<li><span class="muted">아직 값이 없습니다. 위에서 값을 추가하면 이 라벨로 PDF를 만듭니다.</span></li>`;
    } else {
      const shown = S.items.slice(0, 30);
      list.innerHTML = shown.map((it, i) => `<li>
        <span class="v">${esc(it.value)}</span>
        <span class="c">${esc(it.caption || '')}</span>
        <button class="x" data-remove="${it.id}" title="삭제" aria-label="삭제">✕</button>
      </li>`).join('') + (S.items.length > shown.length ? `<li><span class="muted">… 외 ${U.nf(S.items.length - shown.length)}개</span></li>` : '');
    }
    const n = $('#itemCount');
    if (n) n.textContent = S.items.length ? `${U.nf(S.items.length)}개` : '비어 있음';
    const ec = $('#exportCount');
    if (ec) ec.textContent = S.items.length ? `${U.nf(S.items.length)}장` : '예시 1장';
    $$('[data-remove]', list).forEach(btn => {
      btn.addEventListener('click', () => {
        S.items = S.items.filter(x => x.id !== btn.dataset.remove);
        refreshItems(); refreshPreview();
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* 라우터                                                              */
  /* ------------------------------------------------------------------ */
  /* 두 모드: doc(PC 문서) / app(폰 웹앱) */
  const MODE_OF = {
    '': 'doc', product: 'doc', library: 'doc', qr: 'doc', check: 'doc', builder: 'doc', guide: 'doc',
    scan: 'app', loans: 'app', inventory: 'app', data: 'app'
  };
  const NAV_DOC = [['product', '상품 바코드'], ['library', '관리번호'], ['qr', 'QR'], ['check', '필요 여부'], ['builder', '라벨 빌더'], ['guide', '가이드']];
  const NAV_APP = [['scan', '스캔 확인'], ['loans', '대출 체크'], ['inventory', '재고 수량'], ['data', '데이터·백업']];

  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query] = raw.split('?');
    return { path: path || '', params: new URLSearchParams(query || '') };
  }

  function setNav(path) {
    const key = path.split('/')[0] || '';
    const mode = MODE_OF[key] || 'doc';
    const items = mode === 'doc' ? NAV_DOC : NAV_APP;
    const nav = $('#nav');
    if (nav) {
      nav.innerHTML = items.map(([k, label]) =>
        `<a href="#/${k}" data-nav="${k}"${k === key ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    }
    $$('#modeSwitch a').forEach(a => a.setAttribute('aria-selected', String(a.dataset.mode === mode)));
  }

  function render() {
    const { path, params } = parseRoute();
    setNav(path);
    const app = $('#app');
    let view;
    switch (path) {
      case '': case 'home': view = ViewHome(); break;
      case 'product': view = ViewProduct(params.get('type') || 'ean13'); break;
      case 'library': view = ViewLibrary(params.get('type') || 'code128'); break;
      case 'qr': view = ViewQR(); break;
      case 'check': view = ViewCheck(); break;
      case 'builder': view = ViewBuilder(); break;
      case 'scan': view = ViewScan(); break;
      case 'loans': view = ViewLoans(); break;
      case 'inventory': view = ViewInventory(); break;
      case 'data': view = ViewData(); break;
      case 'guide': view = ViewGuideIndex(); break;
      case 'guide/gtin': view = ViewGuideGTIN(); break;
      case 'guide/aone': view = ViewGuideAone(); break;
      case 'guide/itf14': view = ViewGuideITF14(); break;
      case 'about': view = ViewAbout(); break;
      default: view = ViewHome();
    }
    app.innerHTML = view.html;
    try { view.bind && view.bind(); } catch (e) { console.error(e); }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  /* ------------------------------------------------------------------ */
  /* 홈                                                                  */
  /* ------------------------------------------------------------------ */
  function ViewHome() {
    const tpls = STORE.templates();
    const recent = STORE.recentLists();
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    const html = `
      <section class="hero">
        <div class="eyebrow" style="color:var(--brand);font-weight:800;font-size:.82rem;letter-spacing:.02em;margin-bottom:8px">소상공인 · 동네 미니도서관용</div>
        <h1>가입 없이, 오늘 바로 쓰는 <br class="hero-br">바코드 라벨 도구</h1>
        <p class="lede">상품 유통 바코드부터 도서관 관리번호까지 — 값을 넣고, 라벨 규격을 고르고, A4 라벨지에 <b>100% 크기</b>로 인쇄하세요. 모든 계산과 저장은 이 브라우저 안에서만 일어납니다.</p>
        <div class="chips">
          <span class="chip">EAN-13 · UPC-A · ITF-14 · Code128 · QR</span>
          <span class="chip gray">A-one · 폼텍 라벨 규격 내장</span>
          <span class="chip gray">실척 PDF · SVG · 600dpi PNG</span>
          <span class="chip gray">폰 카메라로 스캔 검증</span>
        </div>
      </section>

      <section class="section">
        <div class="mode-head"><span class="tag">두 가지 모드</span><span class="muted small">같은 사이트, 같은 데이터 — PC에서는 인쇄, 폰에서는 스캔</span></div>
        <div class="mode-cards">
          <div class="mode-card">
            <div class="mode-head"><span class="tag">문서 모드 · PC</span></div>
            <h3>라벨 만들기</h3>
            <p class="sub">엑셀·CSV 목록 → 라벨 미리보기 → 실척 PDF·SVG/PNG → 인쇄</p>
            <ul>
              <li>상품·유통 바코드: EAN-13(JAN)·UPC-A·ITF-14·Code128</li>
              <li>도서·자산 관리번호, 정적 QR(텍스트·와이파이·리뷰·대출 링크)</li>
              <li>GTIN 발급이 필요한지 5문항 판정</li>
              <li>A-one 라벨지 프리셋 · 모듈 폭/여백 경고</li>
            </ul>
            <div class="btn-row">
              <a class="btn primary" href="#/builder">라벨 빌더 열기</a>
              <a class="btn" href="#/product">상품 바코드</a>
              <a class="btn" href="#/qr">QR</a>
            </div>
          </div>
          <div class="mode-card">
            <div class="mode-head"><span class="tag app">웹앱 모드 · 폰</span></div>
            <h3>스캔·기록</h3>
            <p class="sub">바코드를 찍어 대출·반납과 재고를 기록하고, 홈 화면 앱으로 바로 열기</p>
            <ul>
              <li>스캔으로 인쇄 라벨 검증 · 이력에서 바로 재출력</li>
              <li>미니도서관 대출·반납 장부(이 기기)</li>
              <li>재고 수량 체크(+ / −)와 최소 수량 경고</li>
              <li>CSV 내보내기·가져오기로 백업(계정·서버 없음)</li>
            </ul>
            <div class="btn-row">
              <a class="btn primary" href="#/scan">스캔 열기</a>
              <a class="btn" href="#/loans">대출 체크</a>
              <a class="btn" href="#/inventory">재고 수량</a>
              <a class="btn" href="#/data">데이터·백업</a>
            </div>
          </div>
        </div>
      </section>

      <div class="note brand section">
        <b>책에는 이미 ISBN 바코드가 있습니다.</b> ISBN은 서점·도서관 유통을 위한 번호이고, 우리 도서관의 관리번호(예: <code>SUA-0001</code>)는 그와 별개로 붙이는 라벨입니다. 관리번호는 GTIN 발급 없이 Code128이나 QR로 만들어 쓰시면 됩니다. <a href="#/library">관리번호 만들기 →</a>
      </div>

      <div class="grid grid-2 section">
        <div class="card">
          <div class="card-head"><h2>최근 작업</h2><a class="small" href="#/builder">라벨 빌더 →</a></div>
          ${tpls.length ? `<ul class="items">${tpls.slice(0, 4).map(t => `<li><span class="v">${esc(t.name)}</span><span class="c">${esc((BC.TYPES[t.cfg.type] || {}).short || '')} · ${U.nf((t.items || []).length)}개</span><button class="btn small" data-load-tpl="${esc(t.id)}">불러오기</button></li>`).join('')}</ul>` : `<p class="muted small mb0">저장한 템플릿이 아직 없습니다. 빌더에서 ‘템플릿 저장’을 누르면 여기에 쌓입니다.</p>`}
          ${recent.length ? `<p class="tiny muted mt12 mb0">최근 목록: ${recent.slice(0, 3).map(r => `${esc(BC.TYPES[r.type] ? BC.TYPES[r.type].short : '')} ${U.nf(r.count)}개`).join(' · ')}</p>` : ''}
        </div>
        <div class="card">
          <div class="card-head"><h2>${standalone ? '앱으로 설치됨' : '홈 화면에 추가'}</h2><span class="badge-soft">오프라인 동작</span></div>
          <p class="small muted">한 번 열어 두면 인터넷이 끊겨도 라벨을 만들 수 있습니다. 홈 화면에 두면 ‘스캔 확인’이 한 번에 열립니다.</p>
          ${standalone
        ? `<div class="note ok mb0">지금 앱 모드로 실행 중입니다. 홈 화면 아이콘으로 바로 열 수 있습니다.</div>`
        : `<div id="installBox">
                <button class="btn primary" id="btnInstall" hidden>홈 화면에 추가</button>
                <div class="small muted" id="installHelp">
                  <b>Android Chrome</b>: 오른쪽 위 ⋮ → ‘앱 설치’ 또는 ‘홈 화면에 추가’<br>
                  <b>iPhone Safari</b>: 공유 버튼 → ‘홈 화면에 추가’
                </div>
              </div>`}
        </div>
      </div>

      <div class="grid grid-3 section">
        <div class="card tight"><h3>규격을 숫자로 확인</h3><p class="small muted mb0">라벨 폭에 맞춰 모듈 폭(X-dim)을 계산하고, 0.25mm 미만·조용한 여백 부족·바 높이 부족을 한국어로 알려 줍니다.</p></div>
        <div class="card tight"><h3>스캔 이력 → 라벨 재출력</h3><p class="small muted mb0">인쇄한 라벨을 스캔해 값을 남겨 두면, 이력에서 ‘이 코드로 라벨 만들기’로 바로 다시 뽑을 수 있습니다.</p></div>
        <div class="card tight"><h3>이 기기에만 저장</h3><p class="small muted mb0">대출 장부·템플릿·이력은 서버가 아니라 이 브라우저(localStorage)에만 남습니다. 브라우저 데이터를 지우면 함께 사라집니다.</p></div>
      </div>`;

    return {
      html,
      bind() {
        $$('[data-load-tpl]').forEach(b => b.addEventListener('click', () => loadTemplate(b.dataset.loadTpl)));
        const btn = $('#btnInstall');
        if (btn && S.installPrompt) {
          btn.hidden = false;
          btn.addEventListener('click', async () => {
            const p = S.installPrompt;
            S.installPrompt = null;
            btn.hidden = true;
            try { p.prompt(); await p.userChoice; } catch (e) { }
          });
        }
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 공통: 라벨 타입 선택 + 미리보기 카드                                 */
  /* ------------------------------------------------------------------ */
  function typeSegments(type) {
    const bar = ['ean13', 'upca', 'itf14', 'code128'];
    return `<div class="segmented" id="typeSeg" role="group" aria-label="코드 종류">
      ${bar.map(t => `<button data-type="${t}" aria-pressed="${type === t}">${BC.TYPES[t].short}</button>`).join('')}
      <span style="width:1px;background:#d7e0e8;margin:4px 2px" aria-hidden="true"></span>
      <button data-type="qr" aria-pressed="${type === 'qr'}">QR (정적)</button>
    </div>`;
  }

  function previewCard(idPrefix) {
    return `
      <div class="card">
        <div class="card-head"><h2>미리보기</h2><span class="badge-soft" id="${idPrefix}Tag">예시 라벨</span></div>
        <div class="preview-wrap" id="${idPrefix}Wrap"></div>
        <div class="preview-meta" id="${idPrefix}Meta"></div>
        <ul class="warnings" id="${idPrefix}Warn"></ul>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* 상품 · 관리번호 공통 폼                                              */
  /* ------------------------------------------------------------------ */
  function quickFormHTML(type, group) {
    const def = BC.TYPES[type];
    return `
      <div class="field">
        <label for="qValue">바코드 값</label>
        <input id="qValue" class="mono" inputmode="${def.digits ? 'numeric' : 'text'}" placeholder="${esc(def.placeholder)}" value="${esc(def.example)}" autocomplete="off" spellcheck="false">
        <div class="hint" id="qHint">${esc(def.hint)}</div>
      </div>
      <div class="field">
        <label for="qCaption">캡션 <span class="muted small">(상품명·제목, 한글 가능)</span></label>
        <input id="qCaption" placeholder="${group === 'library' ? '예: 수아 도서관 · 과학동화 12' : '예: 수아상회 · 꿀시리얼 500g'}" value="${group === 'library' ? '수아 도서관 · 과학동화 12' : '수아상회 · 꿀시리얼 500g'}">
      </div>
      <div class="field">
        <label for="qOrg">기관·상호명 줄 <span class="muted small">(선택)</span></label>
        <input id="qOrg" placeholder="예: 수서동 미니도서관" value="${esc(S.cfg.org || '')}">
      </div>
      <div class="field">
        <label for="qPreset">라벨 규격</label>
        <select id="qPreset">${Object.values(LBL.PRESETS).map(p => `<option value="${p.id}" ${S.cfg.preset === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      </div>
      <div class="btn-row">
        <button class="btn primary" id="qAdd">이 라벨로 빌더 열기</button>
        <button class="btn" id="qPdf">바로 PDF 받기</button>
      </div>
      <div id="qStatus" class="mt12"></div>`;
  }

  function bindQuickForm(group) {
    const valEl = $('#qValue');
    const capEl = $('#qCaption');
    const orgEl = $('#qOrg');
    const hintEl = $('#qHint');
    const statusEl = $('#qStatus');

    const sync = () => {
      S.cfg.org = orgEl.value.trim();
      S.cfg.showOrg = !!S.cfg.org;
      const n = BC.normalize(S.cfg.type, valEl.value);
      if (!n.ok) {
        hintEl.innerHTML = `<span style="color:var(--danger)">${esc(n.message)}</span>`;
      } else {
        const parts = [esc(BC.TYPES[S.cfg.type].hint)];
        if (n.autoCheck) parts.push(`<b>체크디지트 ${n.check} 자동 계산</b> → <code>${esc(n.value)}</code>`);
        if (S.cfg.type === 'ean13' || S.cfg.type === 'upca') {
          const gs1 = BC.describeGS1(n.value);
          if (gs1) parts.push(esc(gs1));
        }
        hintEl.innerHTML = parts.join('<br>');
      }
      statusEl.innerHTML = '';
      refreshQuickPreview();
    };

    valEl.addEventListener('input', sync);
    capEl.addEventListener('input', refreshQuickPreview);
    orgEl.addEventListener('input', refreshQuickPreview);
    $('#qPreset').addEventListener('change', e => {
      const p = LBL.settingsFor(e.target.value, S.cfg);
      S.cfg = Object.assign(S.cfg, { preset: p.preset, label: p.label });
      persistCfg();
      refreshQuickPreview();
    });

    function currentQuickItem() {
      const n = BC.normalize(S.cfg.type, valEl.value);
      return newItem(n.ok ? n.value : valEl.value, capEl.value.trim());
    }

    function refreshQuickPreview() {
      S.cfg.org = (orgEl.value || '').trim();
      S.cfg.showOrg = !!S.cfg.org;
      const item = currentQuickItem();
      const L = LBL.layoutItem(item, S.cfg);
      const wrap = $('#qWrap');
      wrap.innerHTML = L.ok ? labelInlineSVG(L) : `<div class="note danger mb0">${esc(L.error)}</div>`;
      $('#qMeta').innerHTML = L.ok ? metaHTML(L) : '';
      $('#qWarn').innerHTML = warningsHTML(L);
      $('#qTag').textContent = BC.TYPES[S.cfg.type].short;
    }

    $('#qAdd').addEventListener('click', () => {
      const n = BC.normalize(S.cfg.type, valEl.value);
      if (!n.ok) { U.toast(n.message); return; }
      S.cfg.type = S.cfg.type;
      S.items = [newItem(n.value, capEl.value.trim())];
      persistCfg();
      go('#/builder');
    });

    $('#qPdf').addEventListener('click', async () => {
      const n = BC.normalize(S.cfg.type, valEl.value);
      if (!n.ok) { U.toast(n.message); return; }
      const item = newItem(n.value, capEl.value.trim());
      const btn = $('#qPdf');
      btn.disabled = true; btn.textContent = 'PDF 만드는 중…';
      try {
        const blob = await LBL.exportPDF([item], S.cfg, {});
        U.download(blob, `barcode-label_${U.safeName(item.value)}.pdf`);
        U.toast('PDF를 저장했습니다. 인쇄 배율을 100%로 두세요.');
      } catch (e) {
        U.toast('PDF 생성에 실패했습니다: ' + e.message);
      } finally {
        btn.disabled = false; btn.textContent = '바로 PDF 받기';
      }
    });

    sync();
  }

  /* ------------------------------------------------------------------ */
  /* 상품 페이지                                                          */
  /* ------------------------------------------------------------------ */
  function ViewProduct(type) {
    if (!BC.TYPES[type] || BC.TYPES[type].group !== 'product') type = 'ean13';
    S.cfg.type = type;
    const html = `
      <div class="page-head">
        <div class="eyebrow">상품 · 유통</div>
        <h1>상품 바코드 만들기</h1>
        <p>마트·편의점·온라인에 납품하는 상품 라벨입니다. EAN-13은 12자리만 넣으면 체크디지트를 계산합니다. 번호는 GS1 Korea에서 정식 발급받은 것을 사용하세요.</p>
      </div>
      <div class="split">
        <div>
          <div class="card">
            <div class="card-head"><h2>바코드 종류</h2><span class="badge-soft">체크디지트 자동</span></div>
            ${typeSegments(type)}
            <div class="mt12" id="typeExplain"></div>
          </div>
          <div class="card section">
            <h2>값과 캡션</h2>
            ${quickFormHTML(type, 'product')}
          </div>
          <div class="note section">
            <b>임의 번호 주의</b> — 880으로 시작하는 13자리를 만들어 붙이면 GS1 표준 위반입니다. 판매용 상품은 <a href="https://www.gs1kr.org/front/board/appl/member.asp" target="_blank" rel="noopener">GS1 Korea 회원가입</a> 후 번호를 발급받으세요. 자세한 기준은 <a href="#/guide/gtin">가이드 1</a>에 정리했습니다.
          </div>
        </div>
        <div>${previewCard('q')}</div>
      </div>`;

    return {
      html,
      bind() {
        $$('#typeSeg button').forEach(b => b.addEventListener('click', () => {
          if (b.dataset.type === 'qr') { go('#/qr'); return; }
          go('#/product?type=' + b.dataset.type);
        }));
        $('#typeExplain').innerHTML = `<p class="small muted mb0">${esc(BC.TYPES[type].hint)}</p>`;
        bindQuickForm('product');
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 관리번호 페이지                                                      */
  /* ------------------------------------------------------------------ */
  function ViewLibrary(type) {
    if (type !== 'qr') type = 'code128';
    S.cfg.type = type;
    const html = `
      <div class="page-head">
        <div class="eyebrow">도서 · 자산</div>
        <h1>도서 · 자산 관리번호</h1>
        <p>책·기자재에 붙이는 <b>우리 기관 관리번호</b> 라벨입니다. ISBN과는 별개이며, GTIN 발급이 필요 없습니다.</p>
      </div>
      <div class="note brand">
        <b>책에는 이미 ISBN 바코드가 있습니다.</b> ISBN은 서점·도서관 유통용 번호라 우리가 새로 만들 수 없습니다. 관리번호(<code>SUA-0001</code>)를 Code128·QR로 만들어 책 뒤표지나 뒤편에 함께 붙이세요. 스캔하면 대출 장부와 바로 연결됩니다.
      </div>
      <div class="split section">
        <div>
          <div class="card">
            <div class="card-head"><h2>코드 종류</h2>
              <div class="segmented" id="typeSeg" role="group" aria-label="코드 종류">
                <button data-type="code128" aria-pressed="${type === 'code128'}">Code 128</button>
                <button data-type="qr" aria-pressed="${type === 'qr'}">QR 코드</button>
              </div>
            </div>
            <div id="typeExplain"></div>
          </div>
          <div class="card section">
            <h2>값과 캡션</h2>
            ${quickFormHTML(type, 'library')}
          </div>
          <div class="note section">
            <b>대출 장부와 연결</b> — 이 관리번호를 <a href="#/loans">대출 체크</a>에 등록해 두면, 바코드 스캐너나 폰 카메라로 대출·반납을 기록할 수 있습니다. 장부는 이 기기에만 저장됩니다.
          </div>
        </div>
        <div>${previewCard('q')}</div>
      </div>`;

    return {
      html,
      bind() {
        $$('#typeSeg button').forEach(b => b.addEventListener('click', () => go('#/library?type=' + b.dataset.type)));
        $('#typeExplain').innerHTML = `<p class="small muted mb0">${esc(BC.TYPES[type].hint)}</p>`;
        bindQuickForm('library');
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 정적 QR                                                             */
  /* ------------------------------------------------------------------ */
  const QR_PRESETS = {
    text: { name: '텍스트 · URL', hint: '안내 문구, 홈페이지 주소, 전화번호 등 무엇이든 담을 수 있습니다.' },
    wifi: { name: '와이파이', hint: 'SSID와 암호를 담아 손님이 QR만 찍으면 접속되게 합니다.' },
    review: { name: '리뷰 링크', hint: '네이버 플레이스·구글 지도 리뷰 작성 페이지 주소를 담습니다.' },
    loan: { name: '대출 페이지 링크', hint: '도서관 홈페이지·구글폼·노션 등 외부 대출 안내 페이지 주소를 담습니다.' }
  };

  const QR_STATE = {
    kind: 'text', text: 'https://', ssid: '', password: '', security: 'WPA', hidden: false,
    url: '', caption: '수아 도서관'
  };

  function wifiEscape(v) {
    return String(v || '').replace(/([\\;,":])/g, '\\$1');
  }

  function qrPayload(st) {
    if (st.kind === 'wifi') {
      const sec = st.security === 'nopass' ? 'nopass' : st.security;
      let out = `WIFI:T:${sec};S:${wifiEscape(st.ssid)};`;
      if (sec !== 'nopass' && st.password) out += `P:${wifiEscape(st.password)};`;
      if (st.hidden) out += 'H:true;';
      return out + ';';
    }
    if (st.kind === 'review' || st.kind === 'loan') return (st.url || '').trim();
    return (st.text || '').trim();
  }

  function ViewQR() {
    const st = QR_STATE;
    const cfg = S.cfg;
    const html = `
      <div class="page-head">
        <div class="eyebrow">정적 QR</div>
        <h1>QR 코드 만들기 (정적)</h1>
        <p>내용이 코드 안에 그대로 들어가는 <b>정적 QR</b>입니다. 서버·계정 없이 만들고, 인쇄해서 바로 붙일 수 있습니다.</p>
      </div>
      <div class="note warn">
        <b>동적 QR(리다이렉트·클릭 추적)은 지원하지 않습니다.</b> 주소를 나중에 바꾸거나 스캔 수를 집계하려면 서버와 단축 URL 서비스가 필요합니다. 이 도구의 QR은 인쇄한 뒤 내용을 바꿀 수 없으니, 링크가 오래 유지되는지 확인하고 인쇄하세요.
      </div>
      <div class="split section">
        <div>
          <div class="card">
            <div class="card-head"><h2>1. 무엇을 담을까요</h2><span class="badge-soft">정적</span></div>
            <div class="segmented" id="qrKind" role="group" aria-label="QR 프리셋">
              ${Object.entries(QR_PRESETS).map(([k, v]) => `<button data-kind="${k}" aria-pressed="${st.kind === k}">${esc(v.name)}</button>`).join('')}
            </div>
            <p class="small muted mt12 mb0" id="qrKindHint">${esc(QR_PRESETS[st.kind].hint)}</p>
            <div class="mt16" id="qrFields"></div>
          </div>
          <div class="card section">
            <h2>2. 라벨에 인쇄할 문구</h2>
            <div class="field">
              <label for="qrCaption">캡션</label>
              <input id="qrCaption" value="${esc(st.caption)}" placeholder="예: 리뷰 남겨 주세요">
            </div>
            <div class="field">
              <label for="qrOrg">기관·상호명 줄 <span class="muted small">(선택)</span></label>
              <input id="qrOrg" value="${esc(cfg.org || '')}" placeholder="예: 수아상회">
            </div>
            <div class="row-2">
              <div class="field">
                <label for="qrEcc">오류정정 레벨</label>
                <select id="qrEcc">
                  ${BC.ECC_LEVELS.map(l => `<option value="${l}" ${((cfg.qrEcc || 'M') === l) ? 'selected' : ''}>${l} — ${l === 'L' ? '7% 복원' : l === 'M' ? '15% 복원 (기본)' : l === 'Q' ? '25% 복원' : '30% 복원 (가장 강함)'}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="qrPresetSel">라벨 규격</label>
                <select id="qrPresetSel">
                  ${Object.values(LBL.PRESETS).map(p => `<option value="${p.id}" ${cfg.preset === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="btn-row">
              <button class="btn primary" id="qrToBuilder">라벨 빌더로</button>
              <button class="btn" id="qrPdf">바로 PDF 받기</button>
            </div>
            <div id="qrStatus" class="mt12"></div>
          </div>
        </div>
        <div>${previewCard('qr')}</div>
      </div>`;

    return {
      html,
      bind() {
        function drawFields() {
          const box = $('#qrFields');
          const k = QR_STATE.kind;
          if (k === 'text') {
            box.innerHTML = `<div class="field mb0"><label for="fText">내용</label>
              <textarea id="fText" placeholder="https://example.com 또는 안내 문구">${esc(QR_STATE.text)}</textarea>
              <div class="hint">한글도 그대로 담깁니다(UTF-8). 160자를 넘으면 QR이 촘촘해집니다.</div></div>`;
          } else if (k === 'wifi') {
            box.innerHTML = `
              <div class="row-2">
                <div class="field"><label for="fSsid">와이파이 이름(SSID)</label><input id="fSsid" value="${esc(QR_STATE.ssid)}" placeholder="SUA_Guest"></div>
                <div class="field"><label for="fSec">보안 방식</label>
                  <select id="fSec">
                    <option value="WPA" ${QR_STATE.security === 'WPA' ? 'selected' : ''}>WPA / WPA2 / WPA3</option>
                    <option value="WEP" ${QR_STATE.security === 'WEP' ? 'selected' : ''}>WEP</option>
                    <option value="nopass" ${QR_STATE.security === 'nopass' ? 'selected' : ''}>암호 없음</option>
                  </select></div>
              </div>
              <div class="field"><label for="fPass">암호</label><input id="fPass" value="${esc(QR_STATE.password)}" placeholder="공용 와이파이 암호" ${QR_STATE.security === 'nopass' ? 'disabled' : ''}></div>
              <label class="check"><input type="checkbox" id="fHidden" ${QR_STATE.hidden ? 'checked' : ''}><span><span class="t">숨겨진 네트워크</span><span class="d">SSID를 브로드캐스트하지 않는 경우</span></span></label>
              <p class="hint mt8 mb0">암호는 QR 안에 그대로 들어갑니다. 손님용으로만 쓰고, 나중에 바꾸려면 새로 인쇄해야 합니다.</p>`;
          } else if (k === 'review') {
            box.innerHTML = `<div class="field mb0"><label for="fUrl">리뷰 페이지 주소</label>
              <input id="fUrl" class="mono" value="${esc(QR_STATE.url)}" placeholder="https://map.naver.com/... 또는 https://g.page/...">
              <div class="hint">손님이 QR을 찍으면 바로 리뷰 작성 화면으로 이동합니다. 플레이스 관리자 화면에서 ‘리뷰 링크’를 복사해 붙여넣으세요.</div></div>`;
          } else {
            box.innerHTML = `<div class="field mb0"><label for="fUrl">대출·안내 페이지 주소</label>
              <input id="fUrl" class="mono" value="${esc(QR_STATE.url)}" placeholder="https://도서관홈페이지/대출 또는 구글폼 주소">
              <div class="hint">이 도구는 서버가 없어 대출 장부를 웹 주소로 열어 줄 수 없습니다. 도서관 홈페이지·구글폼·노션처럼 이미 있는 페이지 주소를 담으세요.</div></div>`;
          }
          bindFields();
          update();
        }

        function bindFields() {
          const k = QR_STATE.kind;
          const f = $('#fText');
          if (f) f.addEventListener('input', () => { QR_STATE.text = f.value; update(); });
          const ssid = $('#fSsid');
          if (ssid) ssid.addEventListener('input', () => { QR_STATE.ssid = ssid.value; update(); });
          const pass = $('#fPass');
          if (pass) pass.addEventListener('input', () => { QR_STATE.password = pass.value; update(); });
          const sec = $('#fSec');
          if (sec) sec.addEventListener('change', () => {
            QR_STATE.security = sec.value;
            const p = $('#fPass'); if (p) p.disabled = sec.value === 'nopass';
            update();
          });
          const hid = $('#fHidden');
          if (hid) hid.addEventListener('change', () => { QR_STATE.hidden = hid.checked; update(); });
          const url = $('#fUrl');
          if (url) url.addEventListener('input', () => { QR_STATE.url = url.value; update(); });
        }

        function currentPayload() { return qrPayload(QR_STATE); }

        function update() {
          const payload = currentPayload();
          const cap = $('#qrCaption').value.trim();
          const org = $('#qrOrg').value.trim();
          S.cfg.org = org;
          S.cfg.showOrg = !!org;
          S.cfg.qrEcc = $('#qrEcc').value;
          S.cfg.type = 'qr';
          const item = newItem(payload || ' ', cap);
          const status = $('#qrStatus');
          const start = ($('#qrWrap'));
          const isUrlPreset = QR_STATE.kind === 'review' || QR_STATE.kind === 'loan';
          if (isUrlPreset && payload && !/^https?:\/\//i.test(payload)) {
            status.innerHTML = '<span style="color:var(--danger)">주소는 http:// 또는 https:// 로 시작해야 합니다.</span>';
          } else if (QR_STATE.kind === 'wifi' && !QR_STATE.ssid.trim()) {
            status.innerHTML = '<span style="color:var(--danger)">와이파이 이름(SSID)을 입력하세요.</span>';
          } else if (!payload.trim()) {
            status.innerHTML = '<span style="color:var(--danger)">담을 내용을 입력하세요.</span>';
          } else {
            status.innerHTML = '';
          }
          const L = LBL.layoutItem(item, S.cfg);
          start.innerHTML = L.ok ? labelInlineSVG(L) : `<div class="note danger mb0">${esc(L.error)}</div>`;
          $('#qrMeta').innerHTML = L.ok ? metaHTML(L) : '';
          $('#qrWarn').innerHTML = warningsHTML(L);
          $('#qrTag').textContent = 'QR · ' + ($('#qrEcc').value);
        }

        $('#qrKind').addEventListener('click', e => {
          const b = e.target.closest('button');
          if (!b) return;
          QR_STATE.kind = b.dataset.kind;
          $$('#qrKind button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          $('#qrKindHint').textContent = QR_PRESETS[QR_STATE.kind].hint;
          drawFields();
        });

        $('#qrCaption').addEventListener('input', () => { QR_STATE.caption = $('#qrCaption').value; update(); });
        $('#qrOrg').addEventListener('input', update);
        $('#qrEcc').addEventListener('change', update);
        $('#qrPresetSel').addEventListener('change', e => {
          const p = LBL.settingsFor(e.target.value, S.cfg);
          S.cfg.preset = p.preset; S.cfg.label = p.label;
          persistCfg(); update();
        });

        function validNow() {
          const payload = currentPayload();
          const isUrlPreset = QR_STATE.kind === 'review' || QR_STATE.kind === 'loan';
          if (!payload.trim()) return '담을 내용을 입력하세요.';
          if (isUrlPreset && !/^https?:\/\//i.test(payload)) return '주소는 http:// 또는 https:// 로 시작해야 합니다.';
          if (QR_STATE.kind === 'wifi' && !QR_STATE.ssid.trim()) return '와이파이 이름(SSID)을 입력하세요.';
          return '';
        }

        $('#qrToBuilder').addEventListener('click', () => {
          const err = validNow();
          if (err) { U.toast(err); return; }
          S.cfg.type = 'qr';
          S.items = [newItem(currentPayload(), $('#qrCaption').value.trim())];
          persistCfg();
          go('#/builder');
        });

        $('#qrPdf').addEventListener('click', async () => {
          const err = validNow();
          if (err) { U.toast(err); return; }
          const btn = $('#qrPdf');
          btn.disabled = true; btn.textContent = 'PDF 만드는 중…';
          try {
            const item = newItem(currentPayload(), $('#qrCaption').value.trim());
            const blob = await LBL.exportPDF([item], S.cfg, {});
            U.download(blob, `qr-label_${U.safeName(QR_PRESETS[QR_STATE.kind].name)}.pdf`);
            U.toast('PDF를 저장했습니다.');
          } catch (e) {
            U.toast('PDF 생성 실패: ' + e.message);
          } finally {
            btn.disabled = false; btn.textContent = '바로 PDF 받기';
          }
        });

        drawFields();
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* GTIN 필요 여부 판정                                                  */
  /* ------------------------------------------------------------------ */
  const CHECK_QUESTIONS = [
    { id: 'sell', q: '이 물건을 다른 사업자(마트·편의점·온라인 마켓)를 통해 판매하거나 납품하나요?', d: '매장 계산대(POS)에서 읽혀야 하는 상품' },
    { id: 'buyer', q: '거래처·플랫폼이 “바코드 번호(GTIN)”를 요구했나요?', d: '입점 서류에 GTIN을 적어야 하는 경우' },
    { id: 'logistics', q: '상품이 아니라 박스·팔레트 같은 물류 단위에 붙일 라벨인가요?', d: '택배 박스 여러 개를 하나로 묶은 출하 단위' },
    { id: 'internal', q: '우리 가게·도서관·사무실 안에서만 쓰는 라벨인가요?', d: '진열·재고·대출 관리용, 외부에 판매하지 않음' },
    { id: 'haveCode', q: '이미 GS1 Korea에서 발급받은 13자리 번호가 있나요?', d: '코리안넷에서 생성한 번호 보유' }
  ];

  function ViewCheck() {
    const html = `
      <div class="page-head">
        <div class="eyebrow">3분 판정</div>
        <h1>바코드(GTIN)가 필요한가요?</h1>
        <p>다섯 가지만 답하면 결론이 나옵니다. 이 도구는 발급 대행이 아니며, 최종 판단은 GS1 Korea(02-6050-1400~5)에 확인하세요.</p>
      </div>
      <div class="split">
        <div class="card">
          <h2>질문</h2>
          ${CHECK_QUESTIONS.map((q, i) => `
            <div class="check" style="display:block;padding:14px 0">
              <div class="t"><b>${i + 1}.</b> ${esc(q.q)}</div>
              <div class="d mb8">${esc(q.d)}</div>
              <div class="segmented" data-q="${q.id}">
                <button data-v="yes" aria-pressed="false">예</button>
                <button data-v="no" aria-pressed="false">아니요</button>
              </div>
            </div>`).join('')}
          <p class="tiny muted mb0">‘예/아니요’를 고르면 오른쪽 결론이 바로 바뀝니다.</p>
        </div>
        <div>
          <div class="card" id="verdictCard">
            <h2>결론</h2>
            <div id="verdictBox"></div>
          </div>
          <div class="card section">
            <h3>공식 안내</h3>
            <ul class="small muted mb0" style="line-height:1.9">
              <li><a href="https://www.gs1kr.org/front/board/appl/GTIN.asp" target="_blank" rel="noopener">GTIN이란 · 유형과 구조</a> (GS1 Korea)</li>
              <li><a href="https://www.gs1kr.org/front/board/appl/member.asp" target="_blank" rel="noopener">유통표준코드 회원가입 안내</a></li>
              <li><a href="https://www.gs1kr.org/front/board/appl/cmdtBrcdCret.asp" target="_blank" rel="noopener">상품정보 등록 · 바코드 생성(코리안넷)</a></li>
              <li><a href="https://www.gs1kr.org/front/std/appl/issuRules.asp" target="_blank" rel="noopener">새 GTIN이 필요한지 — 문답형 발급 규칙</a></li>
            </ul>
          </div>
        </div>
      </div>`;

    return {
      html,
      bind() {
        const answers = {};
        $$('[data-q]').forEach(group => {
          group.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            $$('button', group).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            answers[group.dataset.q] = b.dataset.v;
            renderVerdict(answers);
          });
        });
        renderVerdict(answers);
      }
    };
  }

  function renderVerdict(a) {
    const box = $('#verdictBox');
    if (!box) return;
    const v = decide(a);
    box.innerHTML = `
      <div class="verdict ${v.kind}">
        <span class="badge">${esc(v.badge)}</span>
        <div>
          <h3 style="margin:0 0 4px">${esc(v.title)}</h3>
          <p class="small mb0">${v.body}</p>
        </div>
      </div>
      <div class="btn-row mt12">${v.actions || ''}</div>`;
  }

  function decide(a) {
    const known = Object.keys(a).length;
    if (!known) {
      return {
        kind: 'unknown', badge: '대기', title: '질문에 답해 주세요',
        body: '왼쪽에서 ‘예/아니요’를 고르면 결론이 표시됩니다.'
      };
    }
    if (a.haveCode === 'yes' && a.logistics !== 'yes') {
      return {
        kind: 'no', badge: '발급 불필요',
        title: '이미 번호가 있습니다 — 다시 발급받지 마세요',
        body: '코리안넷에서 생성한 번호를 그대로 쓰면 됩니다. 이 도구의 EAN-13에 번호를 넣어 라벨만 만들면 됩니다.',
        actions: '<a class="btn primary" href="#/product?type=ean13">EAN-13 라벨 만들기</a><a class="btn" href="https://www.koreannet.or.kr" target="_blank" rel="noopener">코리안넷 열기</a>'
      };
    }
    if (a.logistics === 'yes') {
      return {
        kind: 'yes', badge: 'GTIN 필요',
        title: '물류 단위 GTIN-14 + ITF-14가 필요합니다',
        body: '박스·팔레트에는 GTIN-14를 부여하고 ITF-14로 표시합니다. GTIN-14는 GS1 회원이 코리안넷에서 상품 코드를 만든 뒤 물류 단위에 맞게 파생시키는 번호입니다. 이 도구로 ITF-14 라벨을 만들 수 있지만, 번호 자체는 GS1 Korea에서 발급받아야 합니다.',
        actions: '<a class="btn primary" href="#/product?type=itf14">ITF-14 라벨 만들기</a><a class="btn" href="#/guide/itf14">ITF-14 가이드</a>'
      };
    }
    if (a.sell === 'yes' || a.buyer === 'yes') {
      return {
        kind: 'yes', badge: 'GTIN 필요',
        title: 'GS1 Korea에서 GTIN을 발급받아야 합니다',
        body: '대형마트·편의점·온라인 마켓은 GS1 표준 번호만 받습니다. 회원가입 후 코리안넷에서 상품 정보를 등록하면 GTIN과 바코드 이미지가 생성됩니다. 이 도구는 그 번호로 라벨을 다시 예쁘게 뽑거나, 라벨지를 골라 인쇄할 때 쓰세요.',
        actions: '<a class="btn primary" href="https://www.gs1kr.org/front/board/appl/member.asp" target="_blank" rel="noopener">GS1 Korea 회원가입</a><a class="btn" href="#/product?type=ean13">번호를 받은 뒤 라벨 만들기</a>'
      };
    }
    if (a.internal === 'yes') {
      return {
        kind: 'no', badge: '발급 불필요',
        title: '우리 가게 안에서만 쓰는 라벨이면 GTIN이 필요 없습니다',
        body: '재고·진열·대출 관리용 라벨은 Code128이나 QR로 자유롭게 만들면 됩니다. 다만 이 번호를 상품 포장에 인쇄해 외부에 판매하면 GTIN 규정 위반이 될 수 있습니다.',
        actions: '<a class="btn primary" href="#/library?type=code128">Code128 관리번호 만들기</a><a class="btn" href="#/loans">대출 체크 장부 열기</a>'
      };
    }
    return {
      kind: 'unknown', badge: '확인 필요',
      title: '판매 경로를 조금 더 알려 주세요',
      body: '‘다른 사업자를 통해 판매’ 또는 ‘거래처가 GTIN 요구’ 중 하나라도 해당하면 발급이 필요합니다. 애매하면 GS1 Korea(02-6050-1400~5)에 한 번 전화해 확인하는 편이 가장 정확합니다.'
    };
  }

  /* ------------------------------------------------------------------ */
  /* 라벨 빌더                                                           */
  /* ------------------------------------------------------------------ */
  function ViewBuilder() {
    const cfg = S.cfg;
    if (!BC.TYPES[cfg.type]) cfg.type = 'ean13';
    const html = `
      <div class="page-head">
        <div class="eyebrow">라벨 빌더</div>
        <h1>라벨 만들기</h1>
        <p>값을 넣고 규격을 고르면 A4 실척 PDF·SVG·PNG로 내보냅니다. 라벨지 프리셋을 고르면 여백과 간격이 제조사 규격으로 자동 설정됩니다.</p>
      </div>
      <div class="split">
        <div>
          <div class="card">
            <div class="card-head"><h2>1. 담을 값</h2><span class="badge-soft" id="typeBadge">${esc(BC.TYPES[cfg.type].short)}</span></div>
            ${typeSegments(cfg.type)}
            <p class="tiny muted mt8 mb0">왼쪽 네 가지는 1D 바코드, QR은 <b>정적 QR</b>입니다. 동적 QR(리다이렉트·스캔 집계)은 서버가 필요해 지원하지 않습니다.</p>
            <div class="segmented mt12" id="modeSeg" role="group" aria-label="입력 방식">
              <button data-mode="single" aria-pressed="true">단건</button>
              <button data-mode="serial" aria-pressed="false">시리얼 생성</button>
              <button data-mode="bulk" aria-pressed="false">벌크(CSV·엑셀)</button>
            </div>
            <div id="modePanel" class="mt12"></div>
          </div>

          <div class="card section">
            <h2>2. 라벨 규격</h2>
            <div class="field">
              <label for="presetSel">프리셋</label>
              <select id="presetSel">
                ${Object.values(LBL.PRESETS).map(p => `<option value="${p.id}" ${cfg.preset === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
              </select>
              <div class="hint" id="presetNote"></div>
            </div>
            <div id="customFields" class="row-3" ${cfg.preset === 'custom' ? '' : 'hidden'}>
              <div class="field"><label for="lw">라벨 폭(mm)</label><input type="number" id="lw" step="0.1" min="10" value="${cfg.label.w}"></div>
              <div class="field"><label for="lh">라벨 높이(mm)</label><input type="number" id="lh" step="0.1" min="8" value="${cfg.label.h}"></div>
              <div class="field"><label for="pm">페이지 여백(mm)</label><input type="number" id="pm" step="1" min="0" value="${cfg.page.margin}"></div>
              <div class="field"><label for="gx">가로 간격(mm)</label><input type="number" id="gx" step="0.1" min="0" value="${cfg.page.gapX}"></div>
              <div class="field"><label for="gy">세로 간격(mm)</label><input type="number" id="gy" step="0.1" min="0" value="${cfg.page.gapY}"></div>
            </div>
            <div class="row-2 mt12">
              <div class="field"><label for="padX">안쪽 여백 좌우(mm)</label><input type="number" id="padX" step="0.1" min="0" value="${cfg.padX}"></div>
              <div class="field"><label for="padY">안쪽 여백 위아래(mm)</label><input type="number" id="padY" step="0.1" min="0" value="${cfg.padY}"></div>
            </div>
            <div class="hint" id="gridInfo"></div>
          </div>

          <div class="card section">
            <h2>3. 표시 옵션</h2>
            <label class="check"><input type="checkbox" id="optOrg" ${cfg.showOrg ? 'checked' : ''}><span><span class="t">상호·기관명 줄</span><span class="d">라벨 위쪽에 작게 표시</span></span></label>
            <div class="field mt8"><input id="orgInput" placeholder="예: 수서동 미니도서관" value="${esc(cfg.org || '')}"></div>
            <label class="check"><input type="checkbox" id="optHri" ${cfg.showHri ? 'checked' : ''}><span><span class="t">바코드 값 표시</span><span class="d">바 아래에 숫자·문자열을 작게 표시</span></span></label>
            <label class="check"><input type="checkbox" id="optCap" ${cfg.showCaption ? 'checked' : ''}><span><span class="t">캡션(상품명·제목)</span><span class="d">한글 캡션을 벡터 글자로 인쇄</span></span></label>
            <label class="check"><input type="checkbox" id="optWithQr" ${cfg.withQr ? 'checked' : ''} ${cfg.type === 'qr' ? 'disabled' : ''}><span><span class="t">QR 코드 함께 넣기 (정적)</span><span class="d">${cfg.type === 'qr' ? 'QR 단독 모드에서는 쓸 수 없습니다' : '바코드 옆에 같은 QR을 함께 인쇄합니다'}</span></span></label>
            <div id="withQrBox" class="mt8" ${cfg.withQr && cfg.type !== 'qr' ? '' : 'hidden'}>
              <div class="field mb0">
                <label for="qrValue">QR에 담을 내용</label>
                <textarea id="qrValue" style="min-height:62px" placeholder="https://... 또는 텍스트">${esc(cfg.qrValue || '')}</textarea>
                <div class="hint">모든 라벨에 같은 QR이 들어갑니다(가게 리뷰 링크·와이파이 안내 등).</div>
              </div>
            </div>
            <div class="field mt16">
              <label for="qrEcc">QR 오류정정 레벨</label>
              <select id="qrEcc">${BC.ECC_LEVELS.map(l => `<option value="${l}" ${(cfg.qrEcc || 'M') === l ? 'selected' : ''}>${l} — ${l === 'L' ? '7% 복원' : l === 'M' ? '15% 복원 (기본)' : l === 'Q' ? '25% 복원' : '30% 복원 (가장 강함)'}</option>`).join('')}</select>
              <div class="hint">레벨이 높을수록 손상에 강하지만 모듈이 많아져 같은 크기에서 더 촘촘해집니다.</div>
            </div>
            <label class="check"><input type="checkbox" id="optFooter" ${cfg.footerNote ? 'checked' : ''}><span><span class="t">PDF 아래 여백에 인쇄 안내 문구</span><span class="d">아래 여백이 8mm 이상일 때만 들어갑니다</span></span></label>
          </div>

          <div class="card section">
            <div class="card-head"><h2>목록</h2><span class="muted small" id="itemCount"></span></div>
            <ul class="items" id="itemList"></ul>
            <div class="btn-row mt12">
              <button class="btn small" id="btnDemo">예시 넣기</button>
              <button class="btn small" id="btnClearItems">전체 비우기</button>
            </div>
          </div>
        </div>

        <div>
          ${previewCard('preview')}
          <div class="card section" hidden id="sheetCard">
            <div class="card-head"><h2>A4 배치 미리보기</h2><span class="badge-soft">첫 장</span></div>
            <div id="sheetWrap"></div>
          </div>
          <div class="card section">
            <div class="card-head"><h2>내보내기</h2><span class="badge-soft" id="exportCount"></span></div>
            <div class="btn-row">
              <button class="btn primary" id="btnPdf">PDF (A4 실척)</button>
              <button class="btn" id="btnSvg">SVG ZIP</button>
              <button class="btn" id="btnPng">PNG ZIP</button>
              <select id="dpiSel" style="width:auto">
                <option value="300" ${cfg.pngDpi === 300 ? 'selected' : ''}>300dpi</option>
                <option value="600" ${cfg.pngDpi === 600 ? 'selected' : ''}>600dpi</option>
              </select>
            </div>
            <div id="progressWrap" hidden class="mt12">
              <div class="progress"><i id="progressBar"></i></div>
              <div class="tiny muted mt8" id="progressText"></div>
            </div>
            <p class="tiny muted mt12 mb0">인쇄는 반드시 <b>100% (실제 크기)</b>, ‘페이지에 맞춤’ 해제. PDF 첫 장 아래 여백에 같은 안내가 인쇄됩니다.</p>
          </div>
          <div class="card section">
            <h2>템플릿 · 최근 목록</h2>
            <div class="inline">
              <input id="tplName" placeholder="템플릿 이름 (예: 도서관 관리번호)" style="flex:1">
              <button class="btn small" id="btnSaveTpl">저장</button>
            </div>
            <div id="tplList" class="mt12"></div>
          </div>
        </div>
      </div>`;

    return {
      html,
      bind() {
        bindBuilder();
      }
    };
  }

  function modePanelHTML(mode) {
    const type = S.cfg.type;
    const def = BC.TYPES[type];
    if (mode === 'single') {
      let item = S.items[0];
      if (!item || !BC.normalize(type, item.value).ok) item = demoItem(type);
      return `
        <div class="field">
          <label for="qValue">값</label>
          <input id="qValue" class="mono" placeholder="${esc(def.placeholder)}" value="${esc(item.value)}" spellcheck="false" autocomplete="off">
          <div class="hint" id="qHint">${esc(def.hint)}</div>
        </div>
        <div class="field">
          <label for="qCaption">캡션</label>
          <input id="qCaption" placeholder="예: 수아상회 · 꿀시리얼 500g" value="${esc(item.caption || (type === 'qr' || type === 'code128' ? '수아 도서관 · 과학동화 12' : '수아상회 · 꿀시리얼 500g'))}">
        </div>
        <div class="btn-row"><button class="btn primary" id="btnAddItem">목록에 추가</button></div>
        <div id="singleStatus" class="mt8 small"></div>`;
    }
    if (mode === 'serial') {
      return `
        <div class="row-3">
          <div class="field"><label for="serPrefix">접두어</label><input id="serPrefix" value="SUA-" spellcheck="false"></div>
          <div class="field"><label for="serStart">시작 번호</label><input type="number" id="serStart" value="1" min="1"></div>
          <div class="field"><label for="serEnd">끝 번호</label><input type="number" id="serEnd" value="50" min="1"></div>
        </div>
        <div class="row-2">
          <div class="field"><label for="serWidth">숫자 자릿수</label><input type="number" id="serWidth" value="4" min="1" max="8"></div>
          <div class="field"><label for="serCap">캡션 접두어 <span class="muted small">(선택)</span></label><input id="serCap" placeholder="예: 수아 도서관 · "></div>
        </div>
        <div class="btn-row"><button class="btn primary" id="btnSerial">시리얼 목록 만들기</button><span class="hint" id="serHint"></span></div>`;
    }
    return `
      <div class="field">
        <label for="bulkText">값, 캡션 — 붙여넣기 또는 파일</label>
        <textarea id="bulkText" placeholder="SUA-0001,과학동화 12&#10;SUA-0002,과학동화 13&#10;SUA-0003,과학동화 14"></textarea>
        <div class="hint">2열(값, 캡션). 첫 줄이 <code>값,캡션</code> 머리글이면 건너뜁니다. 최대 5,000행까지 처리합니다.</div>
      </div>
      <div class="btn-row">
        <label class="btn small" style="cursor:pointer">CSV·엑셀 파일<input type="file" id="bulkFile" accept=".csv,.txt,.tsv,.xlsx" hidden></label>
        <button class="btn primary" id="btnBulkApply">목록에 추가</button>
        <span class="hint" id="bulkFileNote"></span>
      </div>
      <div id="bulkPreview" class="mt12"></div>`;
  }

  function bindBuilder() {
    const cfg = S.cfg;

    function rerender() { render(); }

    // 타입
    $$('#typeSeg button').forEach(b => b.addEventListener('click', () => {
      cfg.type = b.dataset.type;
      persistCfg();
      rerender();
    }));

    // 입력 모드
    let mode = 'single';
    $('#modeSeg').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      mode = b.dataset.mode;
      $$('#modeSeg button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      $('#modePanel').innerHTML = modePanelHTML(mode);
      bindMode(mode);
    });
    $('#modePanel').innerHTML = modePanelHTML(mode);
    bindMode(mode);

    // 프리셋
    $('#presetSel').addEventListener('change', e => {
      const p = LBL.settingsFor(e.target.value, cfg);
      cfg.preset = p.preset;
      cfg.label = p.label;
      persistCfg();
      rerender();
    });
    const presetNote = LBL.PRESETS[cfg.preset];
    $('#presetNote').textContent = presetNote ? (presetNote.note || '') : '';
    if (presetNote && presetNote.sheet) {
      $('#presetNote').textContent = `${presetNote.note || ''} 제조사 공개 규격: 첫 칸 ${U.mm(presetNote.sheet.ox)}/${U.mm(presetNote.sheet.oy)}mm, 피치 ${U.mm(presetNote.sheet.px)}×${U.mm(presetNote.sheet.py)}mm.`;
    }

    // 커스텀 입력
    const numeric = (id, fn) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = parseFloat(el.value);
        if (isFinite(v)) { fn(v); persistCfg(); refreshPreview(); }
      });
    };
    numeric('#lw', v => { cfg.label.w = Math.max(10, v); });
    numeric('#lh', v => { cfg.label.h = Math.max(8, v); });
    numeric('#pm', v => { cfg.page.margin = Math.max(0, v); });
    numeric('#gx', v => { cfg.page.gapX = Math.max(0, v); });
    numeric('#gy', v => { cfg.page.gapY = Math.max(0, v); });
    numeric('#padX', v => { cfg.padX = Math.max(0, v); });
    numeric('#padY', v => { cfg.padY = Math.max(0, v); });

    // 옵션
    $('#optOrg').addEventListener('change', e => { cfg.showOrg = e.target.checked; persistCfg(); refreshPreview(); });
    $('#orgInput').addEventListener('input', e => { cfg.org = e.target.value; cfg.showOrg = cfg.showOrg || !!e.target.value; persistCfg(); refreshPreview(); });
    $('#optHri').addEventListener('change', e => { cfg.showHri = e.target.checked; persistCfg(); refreshPreview(); });
    $('#optCap').addEventListener('change', e => { cfg.showCaption = e.target.checked; persistCfg(); refreshPreview(); });
    $('#optFooter').addEventListener('change', e => { cfg.footerNote = e.target.checked; persistCfg(); });
    $('#optWithQr').addEventListener('change', e => {
      cfg.withQr = e.target.checked;
      const box = $('#withQrBox');
      if (box) box.hidden = !cfg.withQr || cfg.type === 'qr';
      persistCfg(); refreshPreview();
    });
    const qrv = $('#qrValue');
    if (qrv) qrv.addEventListener('input', () => { cfg.qrValue = qrv.value; persistCfg(); refreshPreview(); });
    const qe = $('#qrEcc');
    if (qe) qe.addEventListener('change', () => { cfg.qrEcc = qe.value; persistCfg(); refreshPreview(); });
    $('#dpiSel').addEventListener('change', e => { cfg.pngDpi = Number(e.target.value); persistCfg(); });

    // 목록
    $('#btnDemo').addEventListener('click', () => {
      S.items = [demoItem(cfg.type)];
      const v = $('#qValue'), c = $('#qCaption');
      if (v) v.value = S.items[0].value;
      if (c) c.value = S.items[0].caption;
      refreshItems(); refreshPreview();
    });
    $('#btnClearItems').addEventListener('click', () => {
      if (!S.items.length) return;
      S.items = [];
      refreshItems(); refreshPreview();
    });

    // 내보내기
    $('#btnPdf').addEventListener('click', () => doExport('pdf'));
    $('#btnSvg').addEventListener('click', () => doExport('svg'));
    $('#btnPng').addEventListener('click', () => doExport('png'));

    // 템플릿
    $('#btnSaveTpl').addEventListener('click', () => {
      const name = ($('#tplName').value || '').trim() || `${LBL.PRESETS[cfg.preset].name} · ${BC.TYPES[cfg.type].short}`;
      const tpl = {
        id: U.uuid(), name, at: Date.now(),
        cfg: LBL.clone(cfg),
        items: S.items.slice(0, 1000).map(x => ({ value: x.value, caption: x.caption }))
      };
      if (!STORE.saveTemplate(tpl)) { U.toast('저장 공간이 부족합니다. 오래된 템플릿을 지워 주세요.'); return; }
      $('#tplName').value = '';
      renderTemplates();
      U.toast('템플릿을 저장했습니다.');
    });
    renderTemplates();

    // 시트 미리보기 토글
    const sheetCard = $('#sheetCard');
    const toggle = document.createElement('button');
    toggle.className = 'btn small';
    toggle.id = 'btnSheet';
    toggle.textContent = 'A4 배치 보기';
    $('#previewWrap').closest('.card').querySelector('.card-head').appendChild(toggle);
    toggle.addEventListener('click', () => {
      sheetCard.hidden = !sheetCard.hidden;
      toggle.textContent = sheetCard.hidden ? 'A4 배치 보기' : '배치 접기';
      if (!sheetCard.hidden) refreshSheet();
    });

    refreshItems();
    refreshPreview();
    const ec = $('#exportCount');
    if (ec) ec.textContent = S.items.length ? `${U.nf(S.items.length)}장` : '예시 1장';
  }

  function renderTemplates() {
    const box = $('#tplList');
    if (!box) return;
    const list = STORE.templates();
    if (!list.length) {
      box.innerHTML = `<p class="small muted mb0">저장된 템플릿이 없습니다. 지금 설정(규격·옵션·종류)과 목록을 저장해 두면 다음에 한 번에 복원됩니다.</p>`;
      return;
    }
    box.innerHTML = `<ul class="items">${list.slice(0, 8).map(t => `<li>
        <span class="v">${esc(t.name)}</span>
        <span class="c">${esc((BC.TYPES[t.cfg.type] || {}).short || '')} · ${U.nf((t.items || []).length)}개</span>
        <button class="btn small" data-load-tpl="${esc(t.id)}">불러오기</button>
        <button class="x" data-del-tpl="${esc(t.id)}" title="삭제">✕</button>
      </li>`).join('')}</ul>`;
    $$('[data-load-tpl]', box).forEach(b => b.addEventListener('click', () => loadTemplate(b.dataset.loadTpl)));
    $$('[data-del-tpl]', box).forEach(b => b.addEventListener('click', () => {
      STORE.removeTemplate(b.dataset.delTpl);
      renderTemplates();
    }));
  }

  function loadTemplate(id) {
    const t = STORE.templates().find(x => x.id === id);
    if (!t) return;
    S.cfg = Object.assign(LBL.clone(LBL.DEFAULT_SETTINGS), t.cfg);
    S.cfg.label = Object.assign({ w: 66, h: 33.9 }, t.cfg.label || {});
    S.cfg.page = Object.assign({ w: 210, h: 297, margin: 10, gapX: 3, gapY: 3 }, t.cfg.page || {});
    S.items = (t.items || []).map(x => newItem(x.value, x.caption));
    persistCfg();
    U.toast(`템플릿 ‘${t.name}’을 불러왔습니다.`);
    go('#/builder');
    if (location.hash === '#/builder') render();
  }

  function bindMode(mode) {
    if (mode === 'single') {
      const valEl = $('#qValue');
      const capEl = $('#qCaption');
      const hint = $('#qHint');
      const status = $('#singleStatus');
      const check = () => {
        const n = BC.normalize(S.cfg.type, valEl.value);
        if (!n.ok) {
          hint.innerHTML = `<span style="color:var(--danger)">${esc(n.message)}</span>`;
          status.innerHTML = '';
        } else {
          hint.innerHTML = `${esc(BC.TYPES[S.cfg.type].hint)}${n.autoCheck ? ` · <b>체크디지트 ${n.check}</b> 자동 계산 → <code>${esc(n.value)}</code>` : ''}`;
          const L = LBL.layoutItem(newItem(n.value, capEl.value), S.cfg);
          status.innerHTML = L.ok ? `<span class="muted">미리보기 기준: 모듈 폭 ${L.xdim.toFixed(3)}mm · 바 높이 ${L.symH.toFixed(1)}mm</span>` : `<span style="color:var(--danger)">${esc(L.error)}</span>`;
        }
      };
      valEl.addEventListener('input', () => { check(); previewFromInput(); });
      capEl.addEventListener('input', previewFromInput);
      function previewFromInput() {
        const n = BC.normalize(S.cfg.type, valEl.value);
        if (!n.ok) return;
        const L = LBL.layoutItem(newItem(n.value, capEl.value), S.cfg);
        if (L.ok) {
          // 목록이 한 개뿐이면 입력값을 그 라벨에 그대로 반영한다(미리보기와 내보내기 일치)
          if (S.items.length === 1) {
            S.items[0].value = n.value;
            S.items[0].caption = capEl.value.trim();
            refreshItems();
            const ec = $('#exportCount'); if (ec) ec.textContent = '1장';
          }
          const w = $('#previewWrap'), m = $('#previewMeta'), wn = $('#previewWarn');
          if (w) w.innerHTML = labelInlineSVG(L);
          if (m) m.innerHTML = metaHTML(L);
          if (wn) wn.innerHTML = warningsHTML(L);
        }
      }
      $('#btnAddItem').addEventListener('click', () => {
        const n = BC.normalize(S.cfg.type, valEl.value);
        if (!n.ok) { U.toast(n.message); return; }
        const caption = capEl.value.trim();
        const dup = S.items.findIndex(x => x.value === n.value);
        if (dup >= 0) S.items[dup].caption = caption;
        else S.items.unshift(newItem(n.value, caption));
        refreshItems(); refreshPreview();
        const ec = $('#exportCount'); if (ec) ec.textContent = `${U.nf(S.items.length)}장`;
        U.toast('목록에 추가했습니다.');
      });
      check();
      return;
    }

    if (mode === 'serial') {
      const hint = $('#serHint');
      const upd = () => {
        const prefix = $('#serPrefix').value;
        const s = Math.max(1, parseInt($('#serStart').value, 10) || 1);
        const e = Math.max(1, parseInt($('#serEnd').value, 10) || 1);
        const w = Math.min(8, Math.max(1, parseInt($('#serWidth').value, 10) || 4));
        const n = Math.max(0, e - s + 1);
        const first = prefix + U.pad(s, w), last = prefix + U.pad(Math.max(s, e), w);
        const sample = BC.normalize(S.cfg.type, first);
        hint.innerHTML = `${U.nf(n)}개 생성 예정 · <code>${esc(first)}</code> … <code>${esc(last)}</code>${n > MAX_BULK ? ' · <span style="color:var(--danger)">5,000개를 넘습니다</span>' : ''}${sample.ok ? '' : ` · <span style="color:var(--danger)">${esc(sample.message)}</span>`}`;
      };
      ['#serPrefix', '#serStart', '#serEnd', '#serWidth'].forEach(id => $(id).addEventListener('input', upd));
      upd();
      $('#btnSerial').addEventListener('click', () => {
        const prefix = $('#serPrefix').value;
        const s = Math.max(1, parseInt($('#serStart').value, 10) || 1);
        const e = Math.max(1, parseInt($('#serEnd').value, 10) || 1);
        const w = Math.min(8, Math.max(1, parseInt($('#serWidth').value, 10) || 4));
        const capPrefix = $('#serCap').value || '';
        const count = Math.abs(e - s) + 1;
        if (count > MAX_BULK) { U.toast('한 번에 5,000개까지 만들 수 있습니다.'); return; }
        const step = s <= e ? 1 : -1;
        const out = [];
        for (let n = s; count >= out.length + 1 && out.length < count; n += step) {
          out.push(newItem(prefix + U.pad(n, w), capPrefix ? capPrefix + U.pad(n, w) : ''));
        }
        // 검증
        const bad = out.filter(it => !BC.normalize(S.cfg.type, it.value).ok);
        if (bad.length) {
          U.toast(`값 ${bad.length}개가 규격에 맞지 않습니다. 예: ${bad[0].value}`);
          return;
        }
        S.items = out;
        STORE.addRecentList({ signature: `serial:${S.cfg.type}:${prefix}:${count}`, type: S.cfg.type, count });
        refreshItems(); refreshPreview();
        const ec = $('#exportCount'); if (ec) ec.textContent = `${U.nf(S.items.length)}장`;
        U.toast(`${U.nf(out.length)}개를 목록에 넣었습니다.`);
      });
      return;
    }

    // 벌크
    const textEl = $('#bulkText');
    const previewBox = $('#bulkPreview');
    const note = $('#bulkFileNote');

    const parse = () => {
      const text = textEl.value;
      if (!text.trim()) { previewBox.innerHTML = ''; S.bulkParsed = null; return; }
      const delim = U.guessDelimiter(text);
      const rows = U.parseDelimited(text, delim);
      const items = [], errors = [];
      let total = 0;
      rows.forEach((r, i) => {
        if (!r.length) return;
        const v = (r[0] || '').trim();
        const c = (r[1] || '').trim();
        if (i === 0 && /^(값|value|code|번호|바코드)$/i.test(v) && /(캡션|caption|제목|title|name|이름)$/i.test(c)) return;
        if (!v) return;
        total++;
        if (total > MAX_BULK) return;
        const n = BC.normalize(S.cfg.type, v);
        if (!n.ok) errors.push({ line: i + 1, value: v, message: n.message });
        else items.push({ value: n.value, caption: c });
      });
      S.bulkParsed = { items, errors, total };
      const head = items.slice(0, 5).map(it => `<tr><td><code>${esc(it.value)}</code></td><td>${esc(it.caption || '—')}</td><td class="num">✓</td></tr>`).join('');
      const bad = errors.slice(0, 5).map(e => `<tr><td><code>${esc(e.value)}</code></td><td>${esc(e.message)}</td><td class="num" style="color:var(--danger)">✕</td></tr>`).join('');
      previewBox.innerHTML = `
        <table class="data">
          <thead><tr><th>값 (앞 5행)</th><th>캡션</th><th class="num">검사</th></tr></thead>
          <tbody>${head || '<tr><td colspan="3" class="muted">읽을 수 있는 행이 없습니다.</td></tr>'}</tbody>
        </table>
        ${errors.length ? `<div class="note danger mt12 mb0"><b>실패 ${errors.length}행은 건너뜁니다.</b>
          <table class="data mt8"><tbody>${bad}</tbody></table>
          ${errors.length > 5 ? `<span class="small">… 외 ${errors.length - 5}행</span>` : ''}</div>` : ''}
        <p class="tiny muted mt8 mb0">정상 ${U.nf(items.length)}행 · 실패 ${U.nf(errors.length)}행${total > MAX_BULK ? ` · 5,000행까지만 처리` : ''}</p>`;
    };
    const debounced = U.debounce(parse, 180);
    textEl.addEventListener('input', debounced);

    $('#bulkFile').addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        let rows = [];
        if (/\.xlsx$/i.test(file.name)) {
          const JSZip = await LBL.engine.zip();
          const buf = await U.readBuffer(file);
          rows = await U.parseXLSX(buf, JSZip);
          textEl.value = rows.map(r => `${r[0] || ''},${r[1] || ''}`).join('\n');
        } else {
          textEl.value = await U.readText(file);
        }
        note.textContent = `${file.name} 읽음`;
        parse();
      } catch (err) {
        note.innerHTML = `<span style="color:var(--danger)">${esc(err.message)}</span>`;
      }
    });

    $('#btnBulkApply').addEventListener('click', async () => {
      parse();
      if (!S.bulkParsed || !S.bulkParsed.items.length) { U.toast('추가할 정상 행이 없습니다.'); return; }
      const items = S.bulkParsed.items;
      const btn = $('#btnBulkApply');
      btn.disabled = true; btn.textContent = '추가 중…';
      const out = [];
      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        for (const it of chunk) out.push(newItem(it.value, it.caption));
        btn.textContent = `${U.nf(Math.min(items.length, i + 200))} / ${U.nf(items.length)}`;
        await new Promise(r => setTimeout(r, 0));
      }
      S.items = out;
      STORE.addRecentList({ signature: `bulk:${S.cfg.type}:${out.length}`, type: S.cfg.type, count: out.length });
      btn.disabled = false; btn.textContent = '목록에 추가';
      refreshItems(); refreshPreview();
      const ec = $('#exportCount'); if (ec) ec.textContent = `${U.nf(S.items.length)}장`;
      U.toast(`${U.nf(out.length)}개를 목록에 넣었습니다${S.bulkParsed.errors.length ? ` (실패 ${S.bulkParsed.errors.length}행 제외)` : ''}.`);
    });
  }

  async function doExport(kind) {
    if (S.exporting) return;
    if (!S.items.length) { U.toast('먼저 목록에 값을 추가하세요. (예시로 미리보기만 하는 중입니다)'); return; }
    if (kind === 'png' && S.items.length > 1000) { U.toast('PNG ZIP은 1,000장까지입니다. PDF를 사용하세요.'); return; }
    S.exporting = true;
    const wrap = $('#progressWrap'), bar = $('#progressBar'), txt = $('#progressText');
    wrap.hidden = false;
    const setP = (p, msg) => { bar.style.width = Math.max(2, Math.min(100, p)) + '%'; txt.textContent = msg || `${p}%`; };
    const btns = ['#btnPdf', '#btnSvg', '#btnPng'].map(s => $(s));
    btns.forEach(b => { b.disabled = true; });
    setP(2, '준비 중…');
    const stamp = new Date();
    const fname = `barcode-labels_${stamp.getFullYear()}${U.pad(stamp.getMonth() + 1, 2)}${U.pad(stamp.getDate(), 2)}_${U.pad(stamp.getHours(), 2)}${U.pad(stamp.getMinutes(), 2)}`;
    try {
      if (kind === 'pdf') {
        const blob = await LBL.exportPDF(S.items, S.cfg, {
          onProgress: (p, page, pages) => setP(p, `${U.nf(page)} / ${U.nf(pages)}쪽 만드는 중…`)
        });
        U.download(blob, fname + '.pdf');
        U.toast('PDF를 저장했습니다. 인쇄 배율을 100%로 확인하세요.');
      } else if (kind === 'svg') {
        const blob = await LBL.exportSVGZip(S.items, S.cfg, { onProgress: p => setP(p, `SVG ${p}%`) });
        U.download(blob, fname + '_svg.zip');
        U.toast('SVG ZIP을 저장했습니다.');
      } else {
        const blob = await LBL.exportPNGZip(S.items, S.cfg, { dpi: S.cfg.pngDpi, onProgress: p => setP(p, `PNG ${p}%`) });
        U.download(blob, fname + `_png${S.cfg.pngDpi}.zip`);
        U.toast('PNG ZIP을 저장했습니다.');
      }
      setP(100, '완료');
    } catch (e) {
      console.error(e);
      U.toast('내보내기 실패: ' + e.message);
      txt.textContent = '실패: ' + e.message;
    } finally {
      S.exporting = false;
      btns.forEach(b => { b.disabled = false; });
      setTimeout(() => { wrap.hidden = true; bar.style.width = '0'; }, 1800);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 스캔 확인                                                           */
  /* ------------------------------------------------------------------ */
  function formatLabel(f) {
    const map = {
      ean_13: 'EAN-13', ean_8: 'EAN-8', upc_a: 'UPC-A', upc_e: 'UPC-E',
      code_128: 'Code 128', code_39: 'Code 39', itf: 'ITF', qr_code: 'QR',
      data_matrix: 'Data Matrix', pdf417: 'PDF417'
    };
    return map[f] || f;
  }

  function typeForFormat(f) {
    if (f === 'qr_code') return 'qr';
    if (f === 'ean_13') return 'ean13';
    if (f === 'upc_a') return 'upca';
    if (f === 'itf') return 'itf14';
    return 'code128';
  }

  function ViewScan() {
    const supported = Scan.detectorSupported();
    const history = STORE.scans();
    const html = `
      <div class="page-head">
        <div class="eyebrow">스캔 검증</div>
        <h1>인쇄한 라벨이 읽히나요?</h1>
        <p>인쇄한 라벨을 비춰 확인하세요. 폰 카메라(Chrome Android·데스크톱 크롬)는 실시간으로, 그 밖의 브라우저는 라벨 사진 파일로 QR을 확인합니다.</p>
      </div>
      <div class="split">
        <div>
          <div class="card">
            <div class="card-head"><h2>카메라로 확인</h2><span class="badge-soft">${supported ? 'BarcodeDetector 사용 가능' : '이 브라우저 미지원'}</span></div>
            ${supported
        ? `<video id="scanVideo" class="scan" playsinline muted></video>
                 <div class="btn-row mt12">
                   <button class="btn primary" id="btnCamStart">카메라 켜기</button>
                   <button class="btn" id="btnCamStop" hidden>끄기</button>
                 </div>
                 <p class="tiny muted mt8 mb0">카메라는 이 기기 안에서만 쓰이고, 영상은 어디에도 전송되지 않습니다.</p>`
        : `<div class="note warn mb0">이 브라우저는 <code>BarcodeDetector</code>를 지원하지 않습니다(사파리·파이어폭스, 데스크톱 크롬 일부). 아래 <b>사진 파일</b>로 QR 라벨을 확인할 수 있고, 1D 바코드는 Chrome(안드로이드·맥)에서 카메라로 확인하세요.</div>
                 <video id="scanVideo" class="scan mt12" playsinline muted hidden></video>`}
          </div>
          <div class="card section">
            <div class="card-head"><h2>사진 파일로 확인</h2><span class="badge-soft">jsQR 폴백</span></div>
            <div class="drop" id="dropZone">
              <p class="mb8"><b>라벨을 찍은 사진을 끌어다 놓거나 선택하세요.</b></p>
              <p class="tiny muted">이미지는 브라우저 밖으로 나가지 않습니다.</p>
              <label class="btn" style="cursor:pointer;margin-top:12px">사진 선택<input type="file" id="scanFile" accept="image/*" hidden></label>
            </div>
            <div id="fileResult" class="mt12"></div>
          </div>
        </div>
        <div>
          <div class="card">
            <div class="card-head"><h2>스캔 결과</h2><span class="badge-soft" id="scanMode">대기</span></div>
            <div id="scanResult" class="note mb0">아직 읽은 코드가 없습니다.</div>
          </div>
          <div class="card section">
            <div class="card-head"><h2>스캔 이력</h2><button class="btn small" id="btnClearScans">지우기</button></div>
            <div id="scanHistory"></div>
          </div>
          <div class="note section">
            <b>읽히지 않을 때</b> — ① 인쇄 배율이 100%인지 확인 ② 라벨 좌우 여백이 잘리지 않았는지 확인 ③ 잉크젯이면 번짐 때문에 모듈 폭 0.3mm 이상으로 ④ 폰 카메라를 10~15cm 거리에서 천천히.
          </div>
        </div>
      </div>`;

    return {
      html,
      bind() {
        renderHistory();
        const video = $('#scanVideo');
        const startBtn = $('#btnCamStart');
        const stopBtn = $('#btnCamStop');

        if (startBtn) {
          startBtn.addEventListener('click', async () => {
            try {
              video.hidden = false;
              startBtn.disabled = true;
              const r = await Scan.startCamera(video, onScan, msg => onScan(null, msg));
              $('#scanMode').textContent = r.mode === 'live' ? '카메라 인식 중' : '카메라 미리보기';
              if (stopBtn) stopBtn.hidden = false;
            } catch (e) {
              U.toast('카메라를 열 수 없습니다: ' + e.message);
              startBtn.disabled = false;
            }
          });
          if (stopBtn) stopBtn.addEventListener('click', () => {
            Scan.stopCamera();
            video.hidden = true;
            stopBtn.hidden = true;
            startBtn.disabled = false;
            $('#scanMode').textContent = '중지됨';
          });
        }

        $('#scanFile').addEventListener('change', async e => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          const box = $('#fileResult');
          box.innerHTML = '<span class="muted small">읽는 중…</span>';
          try {
            const res = await Scan.detectImage(f);
            if (!res.results.length) {
              box.innerHTML = `<div class="note warn mb0">코드를 찾지 못했습니다. (엔진: ${esc(res.engine)}) 라벨이 크게·선명하게 나온 사진으로 다시 시도해 보세요. 1D 바코드는 이 폴백으로 읽지 못합니다.</div>`;
              return;
            }
            box.innerHTML = res.results.map((r, i) => `<div class="note ok mb0">${i ? '<br>' : ''}<b>${esc(formatLabel(r.format))}</b> · <span class="scan-result">${esc(r.value)}</span></div>`).join('');
            onScan({ value: res.results[0].value, format: res.results[0].format, source: 'file' });
          } catch (err) {
            box.innerHTML = `<div class="note danger mb0">${esc(err.message)}</div>`;
          }
        });

        // 드래그 앤 드롭
        const drop = $('#dropZone');
        ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hover'); }));
        ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hover'); }));
        drop.addEventListener('drop', e => {
          const f = e.dataTransfer.files && e.dataTransfer.files[0];
          if (!f) return;
          const dt = new DataTransfer();
          dt.items.add(f);
          const input = $('#scanFile');
          input.files = dt.files;
          input.dispatchEvent(new Event('change'));
        });

        $('#btnClearScans').addEventListener('click', () => {
          STORE.clearScans();
          renderHistory();
          U.toast('스캔 이력을 지웠습니다.');
        });

        function onScan(r, msg) {
          if (msg) {
            $('#scanResult').innerHTML = `<span class="muted">${esc(msg)}</span>`;
            return;
          }
          if (!r) return;
          S.scan.last = r;
          STORE.addScan({ value: r.value, format: r.format, source: r.source });
          renderHistory();
          const matched = S.items.find(it => it.value === r.value);
          const invList = STORE.inventory().items || [];
          const invIdx = invList.findIndex(i => String(i.code).toLowerCase() === String(r.value).toLowerCase());
          const invHit = invIdx >= 0 ? { idx: invIdx, item: invList[invIdx] } : null;
          $('#scanMode').textContent = r.source === 'camera' ? '카메라' : '파일';
          $('#scanResult').innerHTML = `
            <div class="small muted mb8">${esc(formatLabel(r.format))} · ${r.source === 'camera' ? '카메라' : '사진 파일'}${matched ? ' · <b style="color:var(--ok)">현재 목록에 있는 값</b>' : ''}</div>
            <div class="scan-result mb12">${esc(r.value)}</div>
            <div class="btn-row">
              <button class="btn primary small" id="btnScanToLabel">이 코드로 라벨 만들기</button>
              <button class="btn small" id="btnScanCopy">값 복사</button>
              ${invHit ? '<button class="btn small" id="btnScanInv">재고 +1</button>' : ''}
            </div>`;
          $('#btnScanToLabel').addEventListener('click', () => useScannedValue(r));
          const invBtn = $('#btnScanInv');
          if (invBtn && invHit) {
            invBtn.addEventListener('click', () => {
              const inv = STORE.inventory();
              inv.items[invHit.idx].qty = (Number(inv.items[invHit.idx].qty) || 0) + 1;
              inv.items[invHit.idx].updated = Date.now();
              STORE.saveInventory(inv);
              U.toast(`${invHit.item.name} 재고를 ${inv.items[invHit.idx].qty}개로 기록했습니다.`);
            });
          }
          $('#btnScanCopy').addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(r.value); U.toast('복사했습니다.'); }
            catch (e) { U.toast('복사할 수 없습니다. 값을 길게 눌러 복사하세요.'); }
          });
        }

        function renderHistory() {
          const list = STORE.scans();
          const box = $('#scanHistory');
          if (!box) return;
          if (!list.length) {
            box.innerHTML = '<p class="small muted mb0">스캔한 값이 없습니다. 한 번 읽으면 이 기기에 최근 60개까지 남습니다.</p>';
            return;
          }
          box.innerHTML = `<ul class="items">${list.slice(0, 8).map((h, i) => `<li>
            <span class="v">${esc(h.value)}</span>
            <span class="c">${esc(formatLabel(h.format))} · ${new Date(h.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            <button class="btn small" data-use-scan="${i}">라벨</button>
          </li>`).join('')}</ul>`;
          $$('[data-use-scan]', box).forEach(b => b.addEventListener('click', () => {
            const h = STORE.scans()[Number(b.dataset.useScan)];
            if (h) useScannedValue(h);
          }));
        }

        function useScannedValue(r) {
          S.cfg.type = typeForFormat(r.format);
          S.cfg.showHri = true;
          const item = newItem(r.value, '');
          const norm = BC.normalize(S.cfg.type, r.value);
          if (!norm.ok) {
            // 형식이 안 맞으면 Code128로 재시도
            S.cfg.type = 'code128';
            item.value = r.value;
          } else item.value = norm.value;
          S.items = [item];
          persistCfg();
          go('#/builder');
        }
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 미니도서관 대출 체크                                                 */
  /* ------------------------------------------------------------------ */
  function ViewLoans() {
    const lib = STORE.library();
    const books = lib.books || [];
    const outCount = books.filter(b => b.status === 'out').length;
    const html = `
      <div class="page-head">
        <div class="eyebrow">이 기기 전용</div>
        <h1>미니도서관 대출 체크</h1>
        <p>관리번호와 제목을 등록해 두고, 바코드 스캐너나 검색으로 대출·반납을 기록합니다. 계정도 서버도 없이 <b>이 브라우저에만</b> 저장됩니다.</p>
      </div>
      <div class="note warn">
        <b>이 기기에서만 동작합니다.</b> 장부는 localStorage에 저장되므로 브라우저 데이터를 지우거나 다른 기기에서 열면 보이지 않습니다. 중요하면 아래 <b>CSV 내보내기</b>로 백업하세요(엑셀에서 바로 열립니다).
      </div>

      <div class="grid grid-3 section">
        <div class="card tight"><span class="muted small">등록된 책</span><div style="font-size:1.6rem;font-weight:800">${U.nf(books.length)}권</div></div>
        <div class="card tight"><span class="muted small">대출 중</span><div style="font-size:1.6rem;font-weight:800">${U.nf(outCount)}권</div></div>
        <div class="card tight"><span class="muted small">서가에 있음</span><div style="font-size:1.6rem;font-weight:800">${U.nf(books.length - outCount)}권</div></div>
      </div>

      <div class="split section">
        <div>
          <div class="card">
            <div class="card-head"><h2>스캔 · 검색</h2><span class="badge-soft">바코드 스캐너는 입력창에 자동 입력됩니다</span></div>
            <div class="inline">
              <input id="loanCode" class="mono" placeholder="관리번호 입력 후 Enter (예: SUA-0001)" autocomplete="off" style="flex:1">
              <button class="btn" id="btnLoanFind">찾기</button>
            </div>
            <div id="loanFindResult" class="mt12"></div>
          </div>

          <div class="card section">
            <div class="card-head"><h2>책 등록</h2><span class="muted small">번호는 관리번호와 같게</span></div>
            <div class="row-2">
              <div class="field mb0"><label for="bookNo">관리번호</label><input id="bookNo" class="mono" placeholder="SUA-0001"></div>
              <div class="field mb0"><label for="bookTitle">제목</label><input id="bookTitle" placeholder="과학동화 12"></div>
            </div>
            <div class="btn-row mt12"><button class="btn primary small" id="btnAddBook">등록</button></div>
            <details class="disclosure">
              <summary>여러 권 한꺼번에 등록 (번호, 제목)</summary>
              <textarea id="bookBulk" placeholder="SUA-0001,과학동화 12&#10;SUA-0002,과학동화 13"></textarea>
              <div class="btn-row mt8"><button class="btn small" id="btnBulkBooks">일괄 등록</button></div>
            </details>
            <div id="bookMsg" class="small mt8"></div>
          </div>
        </div>

        <div>
          <div class="card">
            <div class="card-head"><h2>장부</h2>
              <div class="btn-row">
                <button class="btn small" id="btnExportCsv">CSV 내보내기</button>
                <button class="btn small" id="btnClearLib">비우기</button>
              </div>
            </div>
            <div id="bookTable"></div>
          </div>
          <div class="card section">
            <div class="card-head"><h2>최근 기록</h2><span class="badge-soft">이 기기</span></div>
            <div id="loanLog"></div>
          </div>
        </div>
      </div>`;

    return {
      html,
      bind() {
        function refresh() { render(); }
        renderTable();

        function renderTable() {
          const lib = STORE.library();
          const books = lib.books || [];
          const box = $('#bookTable');
          if (!books.length) {
            box.innerHTML = '<p class="small muted mb0">등록된 책이 없습니다. 위에서 관리번호와 제목을 추가하세요.</p>';
          } else {
            box.innerHTML = `<table class="data">
              <thead><tr><th>관리번호</th><th>제목</th><th>상태</th><th></th></tr></thead>
              <tbody>${books.map((b, i) => `<tr>
                <td><code>${esc(b.no)}</code></td>
                <td>${esc(b.title)}</td>
                <td>${b.status === 'out' ? '<span class="badge-soft" style="background:#fff7e6;border-color:#f1d6a8;color:#7a4a00">대출 중</span>' : '<span class="badge-soft" style="background:#eaf7ef;border-color:#c7e8d5;color:#145c37">서가</span>'}</td>
                <td class="num"><button class="btn small" data-toggle="${i}">${b.status === 'out' ? '반납' : '대출'}</button>
                <button class="x" data-delbook="${i}" title="삭제">✕</button></td>
              </tr>`).join('')}</tbody></table>
              <p class="tiny muted mt8 mb0">총 ${U.nf(books.length)}권 · 대출 ${U.nf(books.filter(b => b.status === 'out').length)}권</p>`;
            $$('[data-toggle]', box).forEach(btn => btn.addEventListener('click', () => toggle(Number(btn.dataset.toggle))));
            $$('[data-delbook]', box).forEach(btn => btn.addEventListener('click', () => {
              const lib2 = STORE.library();
              lib2.books.splice(Number(btn.dataset.delbook), 1);
              STORE.saveLibrary(lib2);
              render();
            }));
          }
          const log = (lib.log || []).slice(0, 8);
          $('#loanLog').innerHTML = log.length
            ? `<ul class="items">${log.map(l => `<li><span class="v">${esc(l.no)}</span><span class="c">${esc(l.title)} · ${l.action === 'out' ? '대출' : '반납'}</span><span class="tiny muted">${new Date(l.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></li>`).join('')}</ul>`
            : '<p class="small muted mb0">기록이 없습니다.</p>';
        }

        function toggle(idx) {
          const lib = STORE.library();
          const b = lib.books[idx];
          if (!b) return;
          const now = Date.now();
          if (b.status === 'out') {
            b.status = 'in'; b.borrower = ''; b.since = ''; b.returnedAt = now;
            lib.log.unshift({ at: now, no: b.no, title: b.title, action: 'in' });
            U.toast(`${b.no} 반납 처리했습니다.`);
          } else {
            b.status = 'out'; b.borrower = ''; b.since = now;
            lib.log.unshift({ at: now, no: b.no, title: b.title, action: 'out' });
            U.toast(`${b.no} 대출 처리했습니다.`);
          }
          STORE.saveLibrary(lib);
          render();
        }

        $('#btnLoanFind').addEventListener('click', findBook);
        $('#loanCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findBook(); } });

        function findBook() {
          const code = ($('#loanCode').value || '').trim();
          const box = $('#loanFindResult');
          if (!code) { box.innerHTML = ''; return; }
          const lib = STORE.library();
          const idx = lib.books.findIndex(b => b.no.toLowerCase() === code.toLowerCase());
          if (idx < 0) {
            const titleHit = lib.books.map((b, i) => ({ b, i })).filter(x => x.b.title.includes(code));
            if (titleHit.length) {
              box.innerHTML = `<div class="note">${titleHit.slice(0, 5).map(x => `<div>${esc(x.b.no)} · ${esc(x.b.title)} <button class="btn small" data-pick="${x.i}">${x.b.status === 'out' ? '반납' : '대출'}</button></div>`).join('')}</div>`;
              $$('[data-pick]', box).forEach(btn => btn.addEventListener('click', () => toggle(Number(btn.dataset.pick))));
            } else {
              box.innerHTML = `<div class="note warn mb0">‘${esc(code)}’가 장부에 없습니다. <button class="btn small" id="btnRegFromScan">이 번호로 책 등록</button></div>`;
              const reg = $('#btnRegFromScan');
              if (reg) reg.addEventListener('click', () => {
                $('#bookNo').value = code;
                $('#bookTitle').focus();
                box.innerHTML = '<span class="small muted">아래 ‘책 등록’에 제목을 넣고 등록을 누르세요.</span>';
              });
            }
            return;
          }
          const b = lib.books[idx];
          box.innerHTML = `<div class="note ${b.status === 'out' ? 'warn' : 'ok'} mb0">
            <b>${esc(b.no)}</b> · ${esc(b.title)} — ${b.status === 'out' ? '대출 중' : '서가에 있음'}
            <div class="btn-row mt8"><button class="btn primary small" id="btnToggleFound">${b.status === 'out' ? '반납 처리' : '대출 처리'}</button></div>
          </div>`;
          $('#btnToggleFound').addEventListener('click', () => toggle(idx));
        }

        $('#btnAddBook').addEventListener('click', () => {
          const no = ($('#bookNo').value || '').trim();
          const title = ($('#bookTitle').value || '').trim();
          const msg = $('#bookMsg');
          if (!no || !title) { msg.innerHTML = '<span style="color:var(--danger)">번호와 제목을 모두 입력하세요.</span>'; return; }
          const lib = STORE.library();
          if (lib.books.some(b => b.no.toLowerCase() === no.toLowerCase())) {
            msg.innerHTML = '<span style="color:var(--danger)">이미 등록된 번호입니다.</span>'; return;
          }
          lib.books.unshift({ no, title, status: 'in', borrower: '', since: '', addedAt: Date.now() });
          STORE.saveLibrary(lib);
          msg.innerHTML = '<span style="color:var(--ok)">등록했습니다.</span>';
          render();
        });

        $('#btnBulkBooks').addEventListener('click', () => {
          const text = $('#bookBulk').value || '';
          const rows = U.parseDelimited(text, U.guessDelimiter(text));
          const lib = STORE.library();
          let added = 0, skipped = 0;
          rows.forEach(r => {
            const no = (r[0] || '').trim(), title = (r[1] || '').trim();
            if (!no || !title) return;
            if (lib.books.some(b => b.no.toLowerCase() === no.toLowerCase())) { skipped++; return; }
            lib.books.push({ no, title, status: 'in', borrower: '', since: '', addedAt: Date.now() });
            added++;
          });
          STORE.saveLibrary(lib);
          $('#bookMsg').innerHTML = `<span style="color:var(--ok)">${added}권 등록${skipped ? `, 중복 ${skipped}건 건너뜀` : ''}.</span>`;
          render();
        });

        $('#btnExportCsv').addEventListener('click', () => {
          const lib = STORE.library();
          if (!lib.books.length) { U.toast('내보낼 장부가 없습니다.'); return; }
          const rows = [['관리번호', '제목', '상태', '대출일시', '비고']];
          lib.books.forEach(b => rows.push([b.no, b.title, b.status === 'out' ? '대출중' : '서가', b.since ? new Date(b.since).toLocaleString('ko-KR') : '', '']));
          U.downloadCSV(rows, `library-ledger_${new Date().toISOString().slice(0, 10)}.csv`);
          U.toast('CSV를 저장했습니다. 엑셀에서 바로 열립니다.');
        });

        $('#btnClearLib').addEventListener('click', () => {
          if (!confirm('이 기기의 장부와 기록을 모두 지울까요? 되돌릴 수 없습니다.')) return;
          STORE.saveLibrary({ books: [], log: [] });
          render();
          U.toast('장부를 비웠습니다.');
        });
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 재고 수량 체크 (웹앱 모드)                                           */
  /* ------------------------------------------------------------------ */
  function ViewInventory() {
    const inv = STORE.inventory();
    const items = (inv.items || []).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const lowCount = items.filter(i => Number(i.min) > 0 && Number(i.qty) <= Number(i.min)).length;
    const html = `
      <div class="page-head">
        <div class="eyebrow">웹앱 모드 · 이 기기</div>
        <h1>재고 수량 체크</h1>
        <p>바코드를 찍거나 코드를 입력해 수량을 <b>+ / −</b>로 기록합니다. 계정·서버 없이 이 브라우저에만 저장되고, CSV로 백업합니다.</p>
      </div>
      <div class="note warn">
        <b>이 기기에서만 동작합니다.</b> 데이터는 localStorage에 있어 다른 기기와 자동으로 맞춰지지 않습니다. 중요하면 <a href="#/data">데이터·백업</a>에서 CSV로 내보내 두세요.
      </div>

      <div class="grid grid-3 section">
        <div class="card tight"><span class="muted small">등록 품목</span><div style="font-size:1.6rem;font-weight:800">${U.nf(items.length)}종</div></div>
        <div class="card tight"><span class="muted small">최소 수량 이하</span><div style="font-size:1.6rem;font-weight:800" class="${lowCount ? 'low' : ''}">${U.nf(lowCount)}종</div></div>
        <div class="card tight"><span class="muted small">총 수량</span><div style="font-size:1.6rem;font-weight:800">${U.nf(items.reduce((a, i) => a + (Number(i.qty) || 0), 0))}개</div></div>
      </div>

      <div class="split section">
        <div class="card">
          <div class="card-head"><h2>스캔 · 코드 입력</h2><span class="badge-soft">스캐너는 입력창에 자동 입력</span></div>
          <div class="inline">
            <input id="invCode" class="mono" placeholder="코드 입력 후 Enter (예: 8801234560016)" autocomplete="off" style="flex:1">
            <button class="btn" id="btnInvFind">찾기</button>
          </div>
          <div id="invFindResult" class="mt12"></div>
        </div>
        <div class="card">
            <div class="card-head"><h2>품목 등록</h2><button class="btn small" id="btnInvCsv">CSV 내보내기</button></div>
            <div class="row-2">
              <div class="field mb0"><label for="invNewCode">코드</label><input id="invNewCode" class="mono" placeholder="8801234560016 또는 SUA-0001"></div>
              <div class="field mb0"><label for="invNewName">이름</label><input id="invNewName" placeholder="꿀시리얼 500g"></div>
            </div>
            <div class="row-2 mt12">
              <div class="field mb0"><label for="invNewQty">초기 수량</label><input type="number" id="invNewQty" value="0" min="0"></div>
              <div class="field mb0"><label for="invNewMin">최소 수량(경고)</label><input type="number" id="invNewMin" value="0" min="0"></div>
            </div>
            <div class="btn-row mt12"><button class="btn primary small" id="btnInvAdd">등록</button></div>
            <details class="disclosure">
              <summary>여러 품목 한꺼번에 등록 (코드, 이름, 수량, 최소)</summary>
              <textarea id="invBulk" placeholder="8801234560016,꿀시리얼 500g,24,6&#10;8801234560023,꿀시리얼 1kg,10,3"></textarea>
              <div class="btn-row mt8"><button class="btn small" id="btnInvBulk">일괄 등록</button></div>
            </details>
            <div id="invMsg" class="small mt8"></div>
        </div>
      </div>

      <div class="card section">
        <div class="card-head"><h2>재고 목록</h2><span class="muted small">${U.nf(items.length)}종 · 최소 수량 이하 ${U.nf(lowCount)}종</span></div>
        <div id="invTable"></div>
      </div>`;

    return {
      html,
      bind() {
        function save(inv) { STORE.saveInventory(inv); render(); }

        function changeQty(idx, delta) {
          const inv = STORE.inventory();
          const it = inv.items[idx];
          if (!it) return;
          const before = Number(it.qty) || 0;
          it.qty = Math.max(0, before + delta);
          it.updated = Date.now();
          inv.log = (inv.log || []).slice(0, 199);
          inv.log.unshift({ at: Date.now(), code: it.code, name: it.name, delta: it.qty - before, qty: it.qty });
          save(inv);
        }

        function setQty(idx, value) {
          const inv = STORE.inventory();
          const it = inv.items[idx];
          if (!it) return;
          const before = Number(it.qty) || 0;
          it.qty = Math.max(0, Math.floor(Number(value) || 0));
          it.updated = Date.now();
          inv.log = (inv.log || []).slice(0, 199);
          inv.log.unshift({ at: Date.now(), code: it.code, name: it.name, delta: it.qty - before, qty: it.qty });
          save(inv);
        }

        function removeItem(idx) {
          const inv = STORE.inventory();
          inv.items.splice(idx, 1);
          save(inv);
        }

        function renderTable() {
          const inv2 = STORE.inventory();
          const list = inv2.items || [];
          const box = $('#invTable');
          if (!box) return;
          if (!list.length) {
            box.innerHTML = '<p class="small muted mb0">등록된 품목이 없습니다. 위에서 코드와 이름을 등록하거나, CSV를 불러오세요.</p>';
            return;
          }
          box.innerHTML = `<table class="data inv">
            <thead><tr><th>코드</th><th>이름</th><th>수량</th><th class="num">최소</th><th></th></tr></thead>
            <tbody>${list.map((it, i) => {
            const isLow = Number(it.min) > 0 && Number(it.qty) <= Number(it.min);
            return `<tr>
              <td><code>${esc(it.code)}</code></td>
              <td>${esc(it.name)}${isLow ? ' <span class="low">부족</span>' : ''}</td>
              <td><div class="qty">
                <button data-dec="${i}" aria-label="줄이기">−</button>
                <input data-set="${i}" type="number" min="0" value="${Number(it.qty) || 0}" aria-label="수량">
                <button data-inc="${i}" aria-label="늘리기">+</button>
              </div></td>
              <td class="num">${Number(it.min) || 0}</td>
              <td class="num"><button class="x" data-del="${i}" title="삭제">✕</button></td>
            </tr>`;
          }).join('')}</tbody></table>
          <p class="tiny muted mt8 mb0">최근 기록 ${U.nf((inv2.log || []).length)}건 · 수량은 이 기기에만 저장됩니다.</p>`;
          $$('[data-inc]', box).forEach(b => b.addEventListener('click', () => changeQty(Number(b.dataset.inc), 1)));
          $$('[data-dec]', box).forEach(b => b.addEventListener('click', () => changeQty(Number(b.dataset.dec), -1)));
          $$('[data-set]', box).forEach(inp => {
            inp.addEventListener('change', () => setQty(Number(inp.dataset.set), inp.value));
            inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setQty(Number(inp.dataset.set), inp.value); } });
          });
          $$('[data-del]', box).forEach(b => b.addEventListener('click', () => {
            if (confirm('이 품목을 목록에서 지울까요?')) removeItem(Number(b.dataset.del));
          }));
        }

        renderTable();

        function find() {
          const code = ($('#invCode').value || '').trim();
          const box = $('#invFindResult');
          if (!code) { box.innerHTML = ''; return; }
          const inv2 = STORE.inventory();
          const idx = inv2.items.findIndex(i => String(i.code).toLowerCase() === code.toLowerCase());
          if (idx < 0) {
            const hits = inv2.items.map((i, k) => ({ i, k })).filter(x => x.i.name.includes(code));
            if (hits.length) {
              box.innerHTML = `<div class="note">${hits.slice(0, 5).map(x => `<div>${esc(x.i.code)} · ${esc(x.i.name)} <b>${x.i.qty}개</b>
                <button class="btn small" data-hit="${x.k}">수정</button></div>`).join('')}</div>`;
              $$('[data-hit]', box).forEach(b => b.addEventListener('click', () => {
                const inp = document.querySelector(`[data-set="${b.dataset.hit}"]`);
                if (inp) { inp.focus(); inp.select(); }
              }));
            } else {
              box.innerHTML = `<div class="note warn mb0">‘${esc(code)}’가 목록에 없습니다. <button class="btn small" id="btnInvRegister">이 코드로 등록</button></div>`;
              $('#btnInvRegister').addEventListener('click', () => {
                $('#invNewCode').value = code;
                $('#invNewName').focus();
                box.innerHTML = '<span class="small muted">아래 ‘품목 등록’에 이름을 넣고 등록을 누르세요.</span>';
              });
            }
            return;
          }
          const it = inv2.items[idx];
          box.innerHTML = `<div class="note ok mb0">
            <b>${esc(it.name)}</b> · <code>${esc(it.code)}</code> — 현재 <b>${it.qty}개</b>
            <div class="btn-row mt8">
              <button class="btn small" id="btnQtyMinus">− 1</button>
              <button class="btn primary small" id="btnQtyPlus">+ 1</button>
              <button class="btn small" id="btnQtyFocus">수량 직접 입력</button>
            </div>
          </div>`;
          $('#btnQtyPlus').addEventListener('click', () => changeQty(idx, 1));
          $('#btnQtyMinus').addEventListener('click', () => changeQty(idx, -1));
          $('#btnQtyFocus').addEventListener('click', () => {
            const inp = document.querySelector(`[data-set="${idx}"]`);
            if (inp) { inp.focus(); inp.select(); }
          });
        }

        $('#btnInvFind').addEventListener('click', find);
        $('#invCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });

        $('#btnInvAdd').addEventListener('click', () => {
          const code = ($('#invNewCode').value || '').trim();
          const name = ($('#invNewName').value || '').trim();
          const qty = Math.max(0, parseInt($('#invNewQty').value, 10) || 0);
          const min = Math.max(0, parseInt($('#invNewMin').value, 10) || 0);
          const msg = $('#invMsg');
          if (!code || !name) { msg.innerHTML = '<span style="color:var(--danger)">코드와 이름을 모두 입력하세요.</span>'; return; }
          const inv2 = STORE.inventory();
          if (inv2.items.some(i => String(i.code).toLowerCase() === code.toLowerCase())) {
            msg.innerHTML = '<span style="color:var(--danger)">이미 등록된 코드입니다.</span>'; return;
          }
          inv2.items.unshift({ code, name, qty, min, updated: Date.now() });
          STORE.saveInventory(inv2);
          render();
        });

        $('#btnInvBulk').addEventListener('click', () => {
          const text = $('#invBulk').value || '';
          const rows = U.parseDelimited(text, U.guessDelimiter(text));
          const inv2 = STORE.inventory();
          let added = 0;
          rows.forEach(r => {
            const code = (r[0] || '').trim(), name = (r[1] || '').trim();
            if (!code || !name) return;
            if (inv2.items.some(i => String(i.code).toLowerCase() === code.toLowerCase())) return;
            inv2.items.push({ code, name, qty: Math.max(0, parseInt(r[2], 10) || 0), min: Math.max(0, parseInt(r[3], 10) || 0), updated: Date.now() });
            added++;
          });
          STORE.saveInventory(inv2);
          $('#invMsg').innerHTML = `<span style="color:var(--ok)">${added}종 등록.</span>`;
          render();
        });

        $('#btnInvCsv').addEventListener('click', () => {
          const inv2 = STORE.inventory();
          if (!inv2.items.length) { U.toast('내보낼 품목이 없습니다.'); return; }
          const rows = [['코드', '이름', '수량', '최소']];
          inv2.items.forEach(i => rows.push([i.code, i.name, i.qty, i.min]));
          U.downloadCSV(rows, `inventory_${new Date().toISOString().slice(0, 10)}.csv`);
          U.toast('CSV를 저장했습니다.');
        });
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 데이터 · 백업 (웹앱 모드)                                            */
  /* ------------------------------------------------------------------ */
  function ViewData() {
    const lib = STORE.library();
    const inv = STORE.inventory();
    const tpls = STORE.templates();
    const scans = STORE.scans();
    const html = `
      <div class="page-head">
        <div class="eyebrow">웹앱 모드 · 이 기기</div>
        <h1>데이터 · 백업</h1>
        <p>이 브라우저에 저장된 기록입니다. 계정·서버가 없으므로 <b>CSV로 내보내 두는 것</b>이 유일한 백업입니다.</p>
      </div>
      <div class="note">
        <b>저장 위치</b> — 스캔 이력·템플릿·대출 장부·재고는 localStorage에, 라벨 PDF 같은 파일은 저장되지 않습니다. 브라우저 데이터를 지우거나 시크릿 창을 닫으면 함께 사라집니다. 기기 간 자동 동기화는 없습니다.
      </div>

      <div class="section stat-row">
        <div class="stat"><b>${U.nf(scans.length)}</b><span>스캔 이력</span></div>
        <div class="stat"><b>${U.nf(tpls.length)}</b><span>템플릿</span></div>
        <div class="stat"><b>${U.nf((lib.books || []).length)}</b><span>대출 장부(권)</span></div>
        <div class="stat"><b>${U.nf((inv.items || []).length)}</b><span>재고 품목</span></div>
      </div>

      <div class="grid grid-2 section">
        <div class="card">
          <div class="card-head"><h2>대출 장부</h2><span class="badge-soft">CSV</span></div>
          <p class="small muted">관리번호, 제목, 상태, 대출일시, 비고.</p>
          <div class="btn-row">
            <button class="btn small" id="expLoans">내보내기</button>
            <label class="btn small" style="cursor:pointer">가져오기<input type="file" id="impLoans" accept=".csv,.txt" hidden></label>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2>재고 수량</h2><span class="badge-soft">CSV</span></div>
          <p class="small muted">코드, 이름, 수량, 최소. 같은 코드는 건너뜁니다.</p>
          <div class="btn-row">
            <button class="btn small" id="expInv">내보내기</button>
            <label class="btn small" style="cursor:pointer">가져오기<input type="file" id="impInv" accept=".csv,.txt" hidden></label>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2>스캔 이력</h2><span class="badge-soft">CSV</span></div>
          <p class="small muted">값, 형식, 시각. 최근 60건까지 남습니다.</p>
          <div class="btn-row"><button class="btn small" id="expScans">내보내기</button></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>템플릿</h2><span class="badge-soft">JSON</span></div>
          <p class="small muted">라벨 설정과 목록을 파일로 보관합니다.</p>
          <div class="btn-row">
            <button class="btn small" id="expTpl">내보내기</button>
            <label class="btn small" style="cursor:pointer">가져오기<input type="file" id="impTpl" accept=".json" hidden></label>
          </div>
        </div>
      </div>

      <div class="card section">
        <h2>모두 지우기</h2>
        <p class="small muted">이 브라우저에 저장된 스캔 이력·템플릿·대출 장부·재고를 모두 삭제합니다. 되돌릴 수 없으니 먼저 내보내 두세요.</p>
        <button class="btn small" id="wipeAll" style="color:var(--danger);border-color:var(--danger-line)">이 기기 데이터 모두 지우기</button>
      </div>

      <div class="card section">
        <h2>홈 화면에 추가</h2>
        <p class="small muted">폰에서 열어 두면 앱처럼 실행되고, 오프라인에서도 라벨·스캔이 동작합니다.</p>
        <p class="small mb0">Android Chrome: 오른쪽 위 ⋮ → ‘앱 설치’ · iPhone Safari: 공유 → ‘홈 화면에 추가’</p>
        <div id="installBox2" class="mt12"><button class="btn small primary" id="btnInstall2" hidden>지금 설치</button></div>
      </div>`;

    return {
      html,
      bind() {
        $('#expLoans').addEventListener('click', () => {
          const l = STORE.library();
          if (!l.books.length) { U.toast('장부가 비어 있습니다.'); return; }
          const rows = [['관리번호', '제목', '상태', '대출일시', '비고']];
          l.books.forEach(b => rows.push([b.no, b.title, b.status === 'out' ? '대출중' : '서가', b.since ? new Date(b.since).toLocaleString('ko-KR') : '', '']));
          U.downloadCSV(rows, `library-ledger_${new Date().toISOString().slice(0, 10)}.csv`);
        });
        $('#impLoans').addEventListener('change', async e => {
          const f = e.target.files && e.target.files[0]; if (!f) return;
          const text = await U.readText(f);
          const rows = U.parseDelimited(text, U.guessDelimiter(text));
          const l = STORE.library(); let added = 0;
          rows.forEach((r, i) => {
            const no = (r[0] || '').trim(), title = (r[1] || '').trim();
            if (!no || !title) return;
            if (i === 0 && /관리번호|코드|번호/.test(no)) return;
            if (l.books.some(b => String(b.no).toLowerCase() === no.toLowerCase())) return;
            const out = /대출/.test(r[2] || '');
            l.books.push({ no, title, status: out ? 'out' : 'in', borrower: '', since: out ? Date.now() : '', addedAt: Date.now() });
            added++;
          });
          STORE.saveLibrary(l);
          U.toast(`${added}권을 가져왔습니다.`);
          render();
        });

        $('#expInv').addEventListener('click', () => {
          const v = STORE.inventory();
          if (!v.items.length) { U.toast('품목이 없습니다.'); return; }
          const rows = [['코드', '이름', '수량', '최소']];
          v.items.forEach(i => rows.push([i.code, i.name, i.qty, i.min]));
          U.downloadCSV(rows, `inventory_${new Date().toISOString().slice(0, 10)}.csv`);
        });
        $('#impInv').addEventListener('change', async e => {
          const f = e.target.files && e.target.files[0]; if (!f) return;
          const text = await U.readText(f);
          const rows = U.parseDelimited(text, U.guessDelimiter(text));
          const v = STORE.inventory(); let added = 0;
          rows.forEach((r, i) => {
            const code = (r[0] || '').trim(), name = (r[1] || '').trim();
            if (!code || !name) return;
            if (i === 0 && /코드|code/i.test(code)) return;
            if (v.items.some(x => String(x.code).toLowerCase() === code.toLowerCase())) return;
            v.items.push({ code, name, qty: Math.max(0, parseInt(r[2], 10) || 0), min: Math.max(0, parseInt(r[3], 10) || 0), updated: Date.now() });
            added++;
          });
          STORE.saveInventory(v);
          U.toast(`${added}종을 가져왔습니다.`);
          render();
        });

        $('#expScans').addEventListener('click', () => {
          const sc = STORE.scans();
          if (!sc.length) { U.toast('스캔 이력이 없습니다.'); return; }
          const rows = [['값', '형식', '시각']];
          sc.forEach(s => rows.push([s.value, formatLabel(s.format), new Date(s.at).toLocaleString('ko-KR')]));
          U.downloadCSV(rows, `scan-history_${new Date().toISOString().slice(0, 10)}.csv`);
        });

        $('#expTpl').addEventListener('click', () => {
          const t = STORE.templates();
          U.download(new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }), `barcode-templates_${new Date().toISOString().slice(0, 10)}.json`);
        });
        $('#impTpl').addEventListener('change', async e => {
          const f = e.target.files && e.target.files[0]; if (!f) return;
          try {
            const arr = JSON.parse(await U.readText(f));
            if (!Array.isArray(arr)) throw new Error('형식이 맞지 않습니다.');
            let added = 0;
            arr.forEach(t => {
              if (!t || !t.cfg || !t.name) return;
              const copy = Object.assign({}, t, { id: U.uuid() });
              STORE.saveTemplate(copy); added++;
            });
            U.toast(`${added}개 템플릿을 가져왔습니다.`);
            render();
          } catch (err) { U.toast('가져오기 실패: ' + err.message); }
        });

        $('#wipeAll').addEventListener('click', () => {
          if (!confirm('스캔 이력·템플릿·대출 장부·재고를 모두 지울까요? 되돌릴 수 없습니다.')) return;
          ['scans', 'templates', 'recentLists', 'library', 'inventory'].forEach(k => STORE.remove(k));
          U.toast('이 기기의 데이터를 모두 지웠습니다.');
          render();
        });

        const bi = $('#btnInstall2');
        if (bi && S.installPrompt) {
          bi.hidden = false;
          bi.addEventListener('click', async () => {
            const p = S.installPrompt; S.installPrompt = null; bi.hidden = true;
            try { p.prompt(); await p.userChoice; } catch (e) { }
          });
        }
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 가이드                                                              */
  /* ------------------------------------------------------------------ */
  function ViewGuideIndex() {
    return {
      html: `
        <div class="page-head">
          <div class="eyebrow">가이드</div>
          <h1>바코드·라벨 기초 지식</h1>
          <p>짧지만 정확하게 정리했습니다. 공식 문서 링크를 함께 두었으니, 실제 발급·규격 판단은 원문을 확인하세요.</p>
        </div>
        <div class="guide-list">
          <a class="guide-link" href="#/guide/gtin"><span class="k">1</span><span><h3>유통바코드(GTIN) 발급이 필요한 경우 / 면제</h3><p class="small muted mb0">마트·온라인 입점, 내부 관리용 라벨, ISBN이 있는 책 — 무엇이 다르고 어디서 발급받는지.</p></span></a>
          <a class="guide-link" href="#/guide/aone"><span class="k">2</span><span><h3>라벨지 규격과 실척 인쇄 (A-one·폼텍)</h3><p class="small muted mb0">31511·72221과 폼텍 3105의 실제 치수·여백, 100% 배율 인쇄 방법.</p></span></a>
          <a class="guide-link" href="#/guide/itf14"><span class="k">3</span><span><h3>ITF-14 물류 포장 표시</h3><p class="small muted mb0">14자리 구조, 베어러 바, X-dim과 높이 기준 — 박스에 붙이는 물류 바코드.</p></span></a>
        </div>
        <div class="note section">
          <b>공통 원칙</b> — 이 도구가 만드는 이미지는 ‘번호를 그림으로 바꾸는’ 역할만 합니다. 번호의 발급·적합성 판단은 GS1 Korea(대한상공회의소 유통물류진흥원, 02-6050-1400~5)의 안내를 따르세요.
        </div>`
    };
  }

  function guideShell(title, eyebrow, body) {
    return {
      html: `
        <div class="page-head">
          <div class="eyebrow">${esc(eyebrow)}</div>
          <h1>${esc(title)}</h1>
        </div>
        <div class="prose">${body}</div>
        <div class="note section"><a href="#/guide">← 가이드 목록</a> · <a href="#/builder">라벨 빌더 열기</a></div>`
    };
  }

  function ViewGuideGTIN() {
    return guideShell('유통바코드(GTIN) 발급이 필요한 경우 / 면제', '가이드 1', `
      <p>상품에 붙이는 13자리 바코드는 ‘그림’이 아니라 <b>번호</b>가 핵심입니다. 이 번호를 GTIN(Global Trade Item Number, 유통표준코드)이라고 하고, 대한민국에서는 <b>대한상공회의소 유통물류진흥원(GS1 Korea)</b>만 발급합니다.</p>

      <h2>1. GTIN이 필요한 경우</h2>
      <ul>
        <li><b>대형마트·슈퍼·편의점·백화점 식품관</b>처럼 계산대(POS)에서 바코드를 읽는 매장에 납품할 때.</li>
        <li><b>온라인 마켓플레이스</b>가 입점 상품에 GTIN을 요구할 때(플랫폼마다 다릅니다).</li>
        <li><b>거래처·바이어가 서류상 GTIN을 요구</b>할 때.</li>
        <li><b>박스·팔레트 같은 물류 단위</b>를 식별해야 할 때 → GTIN-14 + ITF-14.</li>
      </ul>
      <p class="src">근거: GS1 Korea ‘GTIN’ 안내 — 유통업종별 필요 여부 표(대형마트 O, 슈퍼 O, 편의점 O, 펜시·문구·전문점 △, 온라인 마켓 △).</p>

      <h2>2. GTIN이 필요 없는 경우</h2>
      <ul>
        <li><b>우리 가게·도서관·사무실 안에서만</b> 쓰는 진열·재고·대출 관리 라벨. 이때는 Code128이나 QR로 자유롭게 번호를 만들면 됩니다.</li>
        <li><b>ISBN이 이미 인쇄된 책.</b> 책의 유통은 ISBN 바코드로 이루어지므로, 도서관 관리번호는 ISBN과 별개로 붙이는 내부 라벨입니다.</li>
        <li><b>사내 자산(기자재·비품)</b>에 붙이는 관리 스티커.</li>
      </ul>
      <div class="callout">단, 내부용으로 만든 번호를 상품 포장에 인쇄해 외부에 판매하면 GTIN 규정 위반이 될 수 있습니다. ‘판매용인가?’가 기준입니다.</div>

      <h2>3. 번호는 어떻게 받나</h2>
      <ol class="steps">
        <li>GS1 Korea 회원가입 — 대한상공회의소 유통물류진흥원(서울 중구 세종대로 39, 17층 / 02-6050-1400~5). 회원 자격은 3년이며 3년마다 갱신합니다.</li>
        <li>코리안넷(<a href="https://www.koreannet.or.kr" target="_blank" rel="noopener">koreannet.or.kr</a>) 로그인 → 유통표준코드 생성 → 상품 정보 입력.</li>
        <li>GTIN과 바코드 이미지가 생성되면 상품에 적용합니다. 유통사에 따라 상품 이미지 등록·승인 절차가 이어집니다.</li>
      </ol>
      <p class="src">출처: <a href="https://www.gs1kr.org/front/board/appl/GTIN.asp" target="_blank" rel="noopener">GTIN이란</a> · <a href="https://www.gs1kr.org/front/board/appl/member.asp" target="_blank" rel="noopener">회원가입 안내</a> · <a href="https://www.gs1kr.org/front/board/appl/cmdtBrcdCret.asp" target="_blank" rel="noopener">바코드 생성 절차</a></p>

      <h2>4. 번호 구조와 880</h2>
      <p>GTIN-13은 <b>국가코드 3자리 + 업체코드 + 상품코드 + 체크디지트 1자리</b>로 이루어집니다. 대한민국의 국가코드는 <b>880</b>입니다(원산지를 뜻하지는 않습니다). 그래서 국내 상품 바코드는 대부분 880으로 시작합니다.</p>
      <p><b>880으로 시작하는 번호를 임의로 만들어 붙이면 안 됩니다.</b> 이 도구가 체크디지트를 계산해 주더라도, 그것은 수학적으로 맞는 숫자일 뿐 <b>발급된 번호가 아닙니다</b>. GS1 회원만 발급·사용할 수 있습니다.</p>

      <h2>5. 이 도구에서 할 수 있는 일 / 없는 일</h2>
      <table class="data">
        <thead><tr><th>할 수 있음</th><th>할 수 없음</th></tr></thead>
        <tbody>
          <tr><td>발급받은 번호로 EAN-13 라벨을 예쁘게 다시 뽑기</td><td>GTIN 신규 발급·대행</td></tr>
          <tr><td>체크디지트 계산·검증, 규격 경고</td><td>번호의 적법성 보증</td></tr>
          <tr><td>라벨지 규격에 맞춘 실척 PDF</td><td>GS1 인증·검증 서비스 대체</td></tr>
        </tbody>
      </table>
      <p class="src">이 문서는 일반 안내이며 법적 조언이 아닙니다. 발급·규격 판단은 GS1 Korea 공식 안내를 따르세요.</p>
    `);
  }

  function ViewGuideAone() {
    return guideShell('라벨지 규격과 실척 인쇄 (A-one·폼텍)', '가이드 2', `
      <p>라벨이 어긋나는 가장 흔한 이유는 <b>배율</b>과 <b>여백</b>입니다. 이 도구는 제조사가 공개한 규격을 그대로 쓰고, PDF를 A4 실척으로 만듭니다. 프리셋은 A-one 2종과 폼텍 3105를 넣었습니다.</p>

      <h2>1. A-one 31511 — A4 24면 · 66×33.9mm</h2>
      <table class="data">
        <tbody>
          <tr><th>시트</th><td>A4 210×297mm</td></tr>
          <tr><th>한 칸</th><td>66 × 33.9mm · 3열 × 8단(24면)</td></tr>
          <tr><th>포맷 번호</th><td>F24A4-3</td></tr>
          <tr><th>첫 칸 위치</th><td>왼쪽 5.44mm · 위 12.71mm</td></tr>
          <tr><th>칸 간격(피치)</th><td>가로 66.00mm · 세로 33.92mm (칸 사이 여백 없음)</td></tr>
        </tbody>
      </table>
      <p class="src">출처: <a href="https://www.a-one.co.jp/product/search/detail.php?id=31511" target="_blank" rel="noopener">A-one 제품 페이지(31511)</a> · 제조사 테스트 인쇄용 PDF <a href="https://www.a-one.co.jp/img_pdf/ZT31511_A.pdf" target="_blank" rel="noopener">ZT31511_A.pdf</a>의 라벨 테두리 좌표를 실측한 값입니다.</p>

      <h2>2. A-one 72221 — A4 21면 · 63.5×38.1mm</h2>
      <table class="data">
        <tbody>
          <tr><th>한 칸</th><td>63.5 × 38.1mm · 3열 × 7단(21면), 네 귀퉁이 둥근(角丸)</td></tr>
          <tr><th>포맷 번호</th><td>F21A4-3</td></tr>
          <tr><th>첫 칸 위치</th><td>왼쪽 7.36mm · 위 15.29mm</td></tr>
          <tr><th>칸 간격(피치)</th><td>가로 약 66.1mm · 세로 38.1mm</td></tr>
        </tbody>
      </table>
      <p class="src">출처: <a href="https://www.a-one.co.jp/product/search/detail.php?id=72221" target="_blank" rel="noopener">A-one 제품 페이지(72221)</a> · <a href="https://www.a-one.co.jp/img_pdf/ZT72221_A.pdf" target="_blank" rel="noopener">ZT72221_A.pdf</a></p>

      <h2>3. 폼텍 3105 — A4 21면 · 63.5×38.1mm</h2>
      <table class="data">
        <tbody>
          <tr><th>한 칸</th><td>63.5 × 38.1mm · 3열 × 7단(21면)</td></tr>
          <tr><th>제품</th><td>LS-3105 / LQ-3105 (폼텍 주소용 라벨, 20·100매)</td></tr>
          <tr><th>첫 칸 위치</th><td>왼쪽 8mm · 위 15.8mm</td></tr>
          <tr><th>칸 간격(피치)</th><td>가로 66mm · 세로 38.1mm</td></tr>
        </tbody>
      </table>
      <p>여백·간격은 폼텍이 배포한 Word 라벨 규격 값(위쪽 1.58cm·양쪽 0.80cm·가로 간격 6.6cm·세로 간격 3.81cm)을 기준으로 했습니다. 좌우 여백은 제품·프린터에 따라 1mm 안팎 차이가 날 수 있으니 첫 장을 인쇄해 칸에 맞는지 확인하세요. 3107·3108 같은 다른 규격은 ‘사용자 지정’에서 치수를 직접 넣어 쓰면 됩니다.</p>
      <p class="src">출처: <a href="https://www.formtec.co.kr/bbs/board.php?bo_table=m01_02&amp;sca=%EC%A3%BC%EC%86%8C%EC%9A%A9" target="_blank" rel="noopener">폼텍 공식 제품소개(주소용)</a> — 3105 63.5×38.1mm, 20/100매</p>

      <h2>4. 100% 배율로 인쇄하기</h2>
      <ol class="steps">
        <li>PDF를 엽니다(크롬·엣지·아크로뱃 모두 같습니다).</li>
        <li>인쇄 대화상자에서 용지를 <b>A4</b>, 배율을 <b>100% / 실제 크기</b>로 고릅니다.</li>
        <li><b>‘페이지에 맞춤’, ‘용지 크기에 맞게 축소’를 끕니다.</b> 이 옵션이 켜지면 90~95%로 줄어 칸에서 밀립니다.</li>
        <li>여백은 ‘없음’ 또는 ‘최소’로 두고, 프린터 속성의 배율도 100%인지 확인합니다.</li>
        <li>첫 장을 인쇄해 <b>자로 66mm(또는 63.5mm)</b>를 재 보세요. 다르면 배율 문제입니다.</li>
      </ol>
      <div class="callout">프린터마다 용지 급지 위치가 1~2mm 다를 수 있습니다. 라벨지에 맞춰 인쇄가 밀리면 프린터 속성의 ‘용지 위치/오프셋’을 조정하거나, 여백이 넉넉한 31511(66×33.9)을 권합니다.</div>

      <h2>5. 바코드가 잘 읽히게</h2>
      <ul>
        <li><b>모듈 폭(X-dim)</b>을 0.3mm 이상으로. 이 도구는 라벨 폭에 맞춰 자동 계산하고, 0.25mm 미만이면 경고합니다.</li>
        <li>EAN-13은 좌우 조용한 여백(11X·7X)이 잘리지 않아야 합니다. 캡션이나 테두리를 바코드에 붙이지 마세요.</li>
        <li>잉크젯은 번짐이 있어 0.33mm 이상이 안전합니다. 레이저·감열은 0.264mm까지 가능합니다.</li>
        <li>인쇄 후 반드시 실제 스캐너로 확인하세요(<a href="#/scan">스캔 확인</a>).</li>
      </ul>
      <p class="src">A-one(에이원)은 라벨 제조사 상표입니다. 이 도구는 해당 회사와 제휴·보증 관계가 없고, 제품명은 호환 규격을 고르기 위한 목적으로만 표기합니다. 제품 사양은 판매처·제조사 표기를 우선 확인하세요.</p>
    `);
  }

  function ViewGuideITF14() {
    return guideShell('ITF-14 물류 포장 표시', '가이드 3', `
      <p>ITF-14는 <b>박스·팔레트</b>에 붙이는 물류용 바코드입니다. 매장 계산대에서 읽는 상품 바코드가 아니며, 보통 골판지 박스에 직접 인쇄하거나 라벨로 붙입니다.</p>

      <h2>1. 14자리의 구조</h2>
      <table class="data">
        <thead><tr><th>물류식별코드</th><th>국가코드</th><th>업체코드</th><th>상품코드</th><th>체크디지트</th></tr></thead>
        <tbody><tr><td>1자리 (1~8)</td><td>3자리 (한국 880)</td><td>4~6자리</td><td>3~5자리</td><td>1자리</td></tr>
        <tr><td>1</td><td>880</td><td>123456</td><td>001</td><td>3</td></tr></tbody>
      </table>
      <p>맨 앞 <b>물류식별코드</b>는 같은 상품을 몇 개 묶은 포장인지 구분하는 숫자로 1~8을 씁니다(0과 9는 국제 약속상 쓰지 않습니다). 이 도구는 13자리를 넣으면 체크디지트를 계산해 14자리로 만듭니다.</p>
      <p class="src">출처: <a href="https://www.gs1kr.org/front/board/appl/GTIN.asp" target="_blank" rel="noopener">GS1 Korea GTIN 안내</a></p>

      <h2>2. 규격(일반 유통 스캐닝)</h2>
      <table class="data">
        <tbody>
          <tr><th>X-dim(가장 좁은 바)</th><td>최소 0.495mm · 권장 0.495mm · 최대 1.016mm</td></tr>
          <tr><th>바 높이</th><td>최소 31.75mm (베어러 바 제외)</td></tr>
          <tr><th>조용한 여백</th><td>좌우 각각 10X 이상</td></tr>
          <tr><th>굵은 바 : 좁은 바</th><td>권장 2.5 : 1 (2.25~3 : 1 허용)</td></tr>
          <tr><th>베어러 바</th><td>위·아래 테두리. 판(plate) 인쇄면 사방 프레임, 라벨 인쇄면 위아래 바</td></tr>
        </tbody>
      </table>
      <p class="src">출처: <a href="https://gs1.se/en/guides/how-to-guides/size-guide/" target="_blank" rel="noopener">GS1 Sweden — Guidelines for size</a> · <a href="https://ref.gs1.org/standards/genspecs/gscn/2014/WR-14-163-ITF-Maximum-X-Dimensions.pdf" target="_blank" rel="noopener">GS1 General Specifications 발췌(ITF-14)</a></p>

      <h2>3. 인쇄할 때</h2>
      <ul>
        <li><b>골판지에 직접 인쇄</b>하면 X-dim 0.635mm 이상을 권장합니다(판 인쇄 번짐).</li>
        <li><b>라벨로 붙일 때</b>는 0.495mm로도 읽히며, 위아래 베어러 바가 있으면 스캔이 안정적입니다.</li>
        <li>박스 모서리에서 <b>최소 10mm 이상</b> 떨어뜨려 붙이세요. 접힘·마모로 잘 읽히지 않습니다.</li>
        <li>라벨은 되도록 <b>평평한 면</b>에, 바가 수직으로 서도록 붙입니다.</li>
      </ul>
      <div class="callout">이 도구의 라벨 프리셋 중 66×33.9mm(A4 24면)로는 ITF-14의 표준 높이 31.75mm를 담기 어렵습니다. 위 경고가 뜨면 더 큰 라벨(예: 99.1×67.7mm 8면)이나 사용자 지정 크기를 쓰세요.</div>

      <h2>4. 자주 하는 실수</h2>
      <ul>
        <li>매장 판매용 상품에 ITF-14를 붙이는 것 — POS에서는 읽히지 않습니다. 상품에는 EAN-13을 쓰세요.</li>
        <li>물류식별코드 없이 13자리를 그대로 인쇄하는 것 — 14자리여야 합니다.</li>
        <li>베어러 바를 임의로 없애는 것 — 판 인쇄에서는 반드시 포함해야 합니다.</li>
      </ul>
    `);
  }

  function ViewAbout() {
    return {
      html: `
        <div class="page-head"><div class="eyebrow">소개</div><h1>이 도구에 대하여</h1></div>
        <div class="prose">
          <p>한국 소상공인과 동네 미니도서관을 위한 무료 바코드 라벨 도구입니다. 가입·워터마크·서버 없이 브라우저에서만 동작하며, 입력한 값은 어디로도 전송되지 않습니다.</p>
          <p>버전 ${APP_VERSION} · 오픈소스 라이브러리: bwip-js(MIT), pdf-lib(MIT), JSZip(MIT/GPLv3 듀얼), jsQR(Apache-2.0), NanumGothic(SIL OFL 1.1).</p>
        </div>`
    };
  }

  /* ------------------------------------------------------------------ */
  /* 설치 · 서비스워커                                                    */
  /* ------------------------------------------------------------------ */
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    S.installPrompt = e;
    const btn = $('#btnInstall');
    if (btn) { btn.hidden = false; }
  });

  window.addEventListener('appinstalled', () => {
    S.installPrompt = null;
    U.toast('홈 화면에 추가했습니다.');
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW 등록 실패', err));
    });
  }

  window.addEventListener('hashchange', render);
  document.addEventListener('DOMContentLoaded', () => {
    if (!location.hash) location.replace('#/');
    render();
  });
  if (document.readyState !== 'loading') {
    if (!location.hash) location.replace('#/');
    render();
  }

  window.APP = { S, render };
})();
