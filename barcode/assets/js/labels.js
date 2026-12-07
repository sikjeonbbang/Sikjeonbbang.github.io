/* labels.js — 라벨 프리셋 · 배치 계산 · 경고 · SVG/PNG/PDF 내보내기 */
(function () {
  'use strict';

  const MMPT = 25.4 / 72;          // 1pt = 0.3528mm
  const PTMM = 72 / 25.4;          // 1mm = 2.8346pt
  const FONT_CSS = '"NanumGothic","Apple SD Gothic Neo","Malgun Gothic","맑은 고딕","Noto Sans KR",sans-serif';
  const FONT_CANVAS = '"BarcodeLabelKR",' + FONT_CSS;

  /* 제조사 공개 규격 기반 프리셋 --------------------------------------------
     A-one 31511: A4 210×297, 66×33.9mm, 24면(3열×8단), 첫 칸 좌 5.44·상 12.71mm,
                 열/행 피치 66.00·33.92mm (제조사 테스트 인쇄용 PDF ZT31511_A.pdf 실측)
     A-one 72221: A4 210×297, 63.5×38.1mm, 21면(3열×7단), 첫 칸 좌 7.36·상 15.29mm,
                 피치 66.1·38.1mm (ZT72221_A.pdf 실측)
  ------------------------------------------------------------------------- */
  const PRESETS = {
    aone31511: {
      id: 'aone31511', name: 'A-one 31511 · 66×33.9mm (A4 24면)', w: 66, h: 33.9,
      vendor: 'A-one', format: 'F24A4-3',
      sheet: { cols: 3, rows: 8, ox: 5.44, oy: 12.71, px: 66.0, py: 33.92, pageW: 210, pageH: 297 },
      note: '프린터兼用 매트지, 10시트 240매. 주소·상품 라벨로 가장 흔한 규격.'
    },
    aone72221: {
      id: 'aone72221', name: 'A-one 72221 · 63.5×38.1mm (A4 21면)', w: 63.5, h: 38.1,
      vendor: 'A-one', format: 'F21A4-3',
      sheet: { cols: 3, rows: 7, ox: 7.36, oy: 15.29, px: 66.1, py: 38.1, pageW: 210, pageH: 297 },
      note: '네 귀퉁이 둥근(角丸) 21면. 주소 라벨 표준 규격.'
    },
    'book-back': {
      id: 'book-back', name: '책 뒤표지 50×25mm (A4 자유 배치)', w: 50, h: 25,
      note: '스티커 용지에 자유롭게 배치해 잘라 쓰는 규격.'
    },
    'book-spine': {
      id: 'book-spine', name: '책등 20×60mm (A4 자유 배치)', w: 20, h: 60,
      note: '좁은 책등에는 Code128보다 QR이 잘 읽힙니다. 경고가 뜨면 QR을 권장합니다.'
    },
    formtec3105: {
      id: 'formtec3105', name: '폼텍 3105 · 63.5×38.1mm (A4 21면)', w: 63.5, h: 38.1,
      vendor: 'Formtec', format: '3105',
      sheet: { cols: 3, rows: 7, ox: 8.0, oy: 15.8, px: 66.0, py: 38.1, pageW: 210, pageH: 297 },
      note: '폼텍 주소용 라벨(LS-3105/LQ-3105). 여백·간격은 폼텍이 배포한 Word 라벨 규격 값(위 15.8mm·양쪽 8mm·가로 간격 66mm·세로 간격 38.1mm)을 씁니다.'
    },
    custom: { id: 'custom', name: '사용자 지정 (mm 직접 입력)', w: 50, h: 25, note: '라벨 크기·여백·간격을 직접 정합니다. 다른 폼텍 규격(3107·3108 등)도 여기서 치수를 넣어 쓰세요.' }
  };

  const DEFAULT_SETTINGS = {
    preset: 'aone31511',
    type: 'ean13',
    label: { w: 66, h: 33.9 },
    page: { w: 210, h: 297, margin: 10, gapX: 3, gapY: 3 },
    padX: 2, padY: 1.8,
    showOrg: true, org: '',
    showHri: true,
    showCaption: true,
    footerNote: true,
    pngDpi: 600,
    captionAlign: 'center',
    withQr: false,
    qrValue: '',
    qrEcc: 'M'
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function settingsFor(presetId, base) {
    const s = clone(base || DEFAULT_SETTINGS);
    const p = PRESETS[presetId] || PRESETS.custom;
    s.preset = p.id;
    s.label = { w: p.w, h: p.h };
    return s;
  }

  function grid(cfg) {
    const p = PRESETS[cfg.preset];
    if (p && p.sheet) return Object.assign({}, p.sheet);
    const { w, h } = cfg.label;
    const pg = cfg.page || DEFAULT_SETTINGS.page;
    const pw = +pg.w || 210, ph = +pg.h || 297;
    const margin = Math.max(0, +pg.margin || 0);
    const gapX = Math.max(0, +pg.gapX || 0);
    const gapY = Math.max(0, +pg.gapY || 0);
    const cols = Math.max(1, Math.floor((pw - 2 * margin + gapX) / (w + gapX)));
    const rows = Math.max(1, Math.floor((ph - 2 * margin + gapY) / (h + gapY)));
    const ox = (pw - (cols * w + (cols - 1) * gapX)) / 2;
    return { cols, rows, ox, oy: margin, px: w + gapX, py: h + gapY, pageW: pw, pageH: ph };
  }

  /* 텍스트 계측(mm) ------------------------------------------------------- */
  let _ctx;
  function measure(text, sizeMM, weight) {
    if (!text) return 0;
    try {
      if (!_ctx) _ctx = document.createElement('canvas').getContext('2d');
      const K = 12;
      _ctx.font = `${weight || 400} ${sizeMM * K}px ${FONT_CSS}`;
      return _ctx.measureText(text).width / K;
    } catch (e) {
      return text.length * sizeMM * 0.55;
    }
  }

  function fitText(text, sizeMM, maxW, minMM, weight) {
    let s = sizeMM;
    let guard = 0;
    while (s > minMM && measure(text, s, weight) > maxW && guard++ < 40) s *= 0.95;
    if (measure(text, s, weight) <= maxW) return { text, size: s, truncated: false };
    let t = String(text);
    let g2 = 0;
    while (t.length > 1 && measure(t + '…', s, weight) > maxW && g2++ < 400) t = t.slice(0, -1);
    return { text: t + '…', size: s, truncated: true };
  }

  /* 라벨 1장 레이아웃 ----------------------------------------------------- */
  function layoutItem(item, cfg) {
    const def = BC.TYPES[cfg.type];
    let enc;
    try {
      enc = BC.encode(cfg.type, item.value, { ecc: cfg.qrEcc });
    } catch (e) {
      return { ok: false, error: e.message, item };
    }
    const L = cfg.label;
    const warnings = [];
    const padX = Math.max(0, +cfg.padX || 0);
    const padY = Math.max(0, +cfg.padY || 0);
    const innerW = L.w - padX * 2;
    const innerH = L.h - padY * 2;

    // 글자 크기: 라벨 높이에 비례(작은 라벨에서 과대해지지 않도록 상한)
    let orgSize = Math.min(2.4, Math.max(1.6, L.h * 0.075));
    let hriSize = Math.min(3.2, Math.max(1.7, L.h * 0.085));
    let capSize = Math.min(3.8, Math.max(1.8, L.h * 0.10));

    const orgText = cfg.showOrg && (cfg.org || '').trim();
    const capRaw = cfg.showCaption ? String(item.caption || '').trim() : '';
    const capFitInit = capRaw ? fitText(capRaw, capSize, innerW, 1.5, 500) : null;

    let orgH = orgText ? orgSize * 1.35 : 0;
    let hriH = (cfg.showHri && !enc.square) ? hriSize * 1.35 : 0;
    let capH = capFitInit ? capFitInit.size * 1.4 : 0;

    let barArea = innerH - orgH - hriH - capH;
    if (barArea < innerH * 0.35) {
      // 글자를 한 단계 줄여 바코드 자리를 확보
      orgSize *= 0.85; hriSize *= 0.85; capSize *= 0.85;
      orgH = orgText ? orgSize * 1.35 : 0;
      hriH = cfg.showHri ? hriSize * 1.35 : 0;
      capH = capRaw ? Math.min(capSize, 2.6) * 1.4 : 0;
      barArea = innerH - orgH - hriH - capH;
    }
    if (barArea < 3.5) {
      warnings.push({ level: 'err', text: '라벨이 너무 작아 바코드 높이가 3.5mm 미만입니다. 라벨을 키우거나 상호명·캡션 표시를 끄세요.' });
    }

    const qzTotal = enc.qz[0] + enc.qz[1];
    let xdim, symW, symH, barsTop, qx, qr = null, qrError = '';
    if (enc.square) {
      const side = Math.min(innerW, Math.max(3, barArea));
      xdim = side / (enc.modules + 8);
      symW = side; symH = side;
      qx = padX + (innerW - side) / 2;
      barsTop = padY + orgH + Math.max(0, (barArea - side) / 2);
      qr = { enc, x: qx + 4 * xdim, y: barsTop + 4 * xdim, size: enc.modules * xdim, module: xdim };
    } else {
      // 1D 바코드 (+ 선택: 같은 라벨에 정적 QR 함께 배치)
      let qrSide = 0, gap = 0, qenc = null;
      if (cfg.withQr && (cfg.qrValue || '').trim()) {
        try {
          qenc = BC.encode('qr', cfg.qrValue, { ecc: cfg.qrEcc });
          qrSide = Math.max(8, Math.min(barArea, innerW * 0.36));
          gap = Math.min(2, innerW * 0.03);
        } catch (e) {
          qrError = e.message;
        }
      }
      const barW = Math.max(4, innerW - (qrSide ? qrSide + gap : 0));
      xdim = barW / (enc.modules + qzTotal);
      symW = barW;
      symH = Math.max(3, barArea);
      qx = padX + enc.qz[0] * xdim;
      barsTop = padY + orgH;
      if (qenc && qrSide) {
        const qm = qrSide / (qenc.modules + 8);
        qr = {
          enc: qenc,
          x: padX + barW + gap + 4 * qm,
          y: barsTop + Math.max(0, (barArea - qrSide) / 2) + 4 * qm,
          size: qenc.modules * qm, module: qm
        };
      }
    }

    const sx = xdim / enc.unit;              // mm / 기하단위
    const sy = enc.square ? sx : symH / enc.vh;

    // 캡션·상호명 실제 배치
    const orgFit = orgText ? fitText(orgText, orgSize, innerW, 1.4, 700) : null;
    const capFit = capRaw ? fitText(capRaw, capSize, innerW, 1.5, 500) : null;
    const hriText = cfg.showHri ? (cfg.type === 'qr' ? '' : BC.humanize(cfg.type, enc.value)) : '';
    const hriFit = hriText ? fitText(hriText, hriSize, innerW, 1.4, 600) : null;

    // 글자는 아래쪽 기준으로 붙여 라벨 하단 여백을 일정하게 유지한다
    const capBaseline = capFit ? (L.h - padY - capFit.size * 0.18) : null;
    let hriBaseline = hriFit ? (barsTop + symH + hriFit.size * 1.05) : null;
    if (hriFit && capFit && hriBaseline > capBaseline - capFit.size * 0.9) {
      hriBaseline = capBaseline - capFit.size * 1.12;
    }
    const boxes = {
      org: orgFit ? { text: orgFit.text, size: orgFit.size, baseline: padY + orgFit.size * 0.82 } : null,
      hri: hriFit ? { text: hriFit.text, size: hriFit.size, baseline: hriBaseline } : null,
      cap: capFit ? { text: capFit.text, size: capFit.size, baseline: capBaseline } : null
    };

    // ---- 경고 ----
    const spec = def.spec;
    if (!enc.square) {
      if (xdim < 0.25) {
        warnings.push({ level: 'err', text: `모듈 폭(X-dim) ${xdim.toFixed(3)}mm — 0.25mm보다 작습니다. 잉크 번짐·스캔 실패가 잦아집니다. 라벨 폭을 키우거나 값을 줄이세요.` });
      }
      if (xdim < spec.xMin && xdim >= 0.25) warnings.push({ level: 'err', text: `모듈 폭 ${xdim.toFixed(3)}mm — ${def.short} 표준 최소 ${spec.xMin}mm보다 작습니다.` });
      if (xdim > spec.xMax) warnings.push({ level: 'warn', text: `모듈 폭 ${xdim.toFixed(3)}mm — ${def.short} 표준 최대 ${spec.xMax}mm보다 큽니다. 굵은 바가 붙어 읽히지 않을 수 있습니다.` });
      if (xdim < spec.xNom) warnings.push({ level: 'warn', text: `권장 모듈 폭 ${spec.xNom}mm보다 작습니다(현재 ${xdim.toFixed(3)}mm). 실물 스캔 확인이 꼭 필요합니다.` });
      if (symH < spec.hMin) warnings.push({ level: 'warn', text: `바 높이 ${symH.toFixed(1)}mm — ${def.short} 표준 최소 높이 ${spec.hMin}mm보다 낮습니다.` });
      else if (spec.hNom && symH < spec.hNom * 0.8) warnings.push({ level: 'warn', text: `바 높이 ${symH.toFixed(1)}mm — 권장 ${spec.hNom}mm보다 낮습니다. 스캔 각도가 좁아집니다.` });
    } else {
      if (symW < 10) warnings.push({ level: 'warn', text: `QR 한 변이 ${symW.toFixed(1)}mm입니다. 15mm 이상이면 폰 카메라로 읽기 쉽습니다.` });
      if (enc.modules >= 45) warnings.push({ level: 'warn', text: 'QR 내용이 길어 모듈이 촘촘합니다(버전 ' + Math.round((enc.modules - 21) / 4 + 1) + '). 라벨을 키우세요.' });
    }
    if (qrError) warnings.push({ level: 'err', text: '함께 넣은 QR 값을 만들 수 없습니다: ' + qrError });
    if (qr) {
      if (qr.module < 0.3) {
        warnings.push({ level: 'err', text: `QR 모듈 크기 ${qr.module.toFixed(2)}mm — 0.3mm보다 작아 폰 카메라로 읽기 어렵습니다. 라벨을 키우거나 QR을 단독으로 쓰세요.` });
      } else if (qr.module < 0.5) {
        warnings.push({ level: 'warn', text: `QR 모듈 크기 ${qr.module.toFixed(3)}mm — 권장 0.5mm보다 작습니다. 인쇄 후 꼭 스캔해 확인하세요.` });
      }
      if (qr.size < 12) warnings.push({ level: 'warn', text: `QR 한 변이 ${qr.size.toFixed(1)}mm로 작습니다(권장 15mm 이상).` });
      if (qr.module * 8 > qr.size) warnings.push({ level: 'err', text: 'QR이 라벨 영역을 넘칩니다. 라벨을 키우세요.' });
    }
    if (capFit && capFit.truncated) warnings.push({ level: 'warn', text: `캡션이 라벨 폭을 넘어 줄임표(…)로 잘렸습니다: “${capFit.text}”` });
    if (orgFit && orgFit.truncated) warnings.push({ level: 'warn', text: `상호명이 라벨 폭을 넘어 잘렸습니다: “${orgFit.text}”` });
    if (innerW <= 0 || innerH <= 0) warnings.push({ level: 'err', text: '여백이 라벨 크기보다 큽니다. 여백을 줄여 주세요.' });

    // 규격 정보(성공 표시)
    const notes = [];
    if (!enc.square) {
      notes.push(`모듈 폭 ${xdim.toFixed(3)}mm · 바 높이 ${symH.toFixed(1)}mm · 좌우 여백 ${enc.qz[0]}X/${enc.qz[1]}X (${(enc.qz[0] * xdim).toFixed(1)}/${(enc.qz[1] * xdim).toFixed(1)}mm)`);
    } else {
      notes.push(`한 변 ${symW.toFixed(1)}mm · 여백 4모듈(${(4 * xdim).toFixed(1)}mm) · 버전 ${Math.round((enc.modules - 21) / 4 + 1)}`);
    }

    const textCX = enc.square ? (qx + symW / 2) : (padX + symW / 2);
    return {
      ok: true, item, enc, def, xdim, symW, symH, sx, sy, qx, barsTop, innerW, innerH, textCX,
      qr, boxes, warnings, notes, orgText: orgText || '', capText: capFit ? capFit.text : ''
    };
  }

  /* ---------- SVG ---------- */
  function svgNumber(n) { return Math.round(n * 1000) / 1000; }

  function labelMarkup(L, cfg) {
    const parts = [];
    const W = cfg.label.w, H = cfg.label.h;
    parts.push(`<rect x="0" y="0" width="${svgNumber(W)}" height="${svgNumber(H)}" fill="#ffffff"/>`);
    const L0 = L;
    // 바
    parts.push('<g fill="#000000">');
    for (const bar of L0.enc.bars) {
      const x = L0.qx + bar.x * L0.sx;
      const w = bar.w * L0.sx;
      const y = L0.barsTop + (bar.y0 != null ? bar.y0 * L0.sy : 0);
      const h = bar.y1 != null ? (bar.y1 - bar.y0) * L0.sy : L0.symH;
      parts.push(`<rect x="${svgNumber(x)}" y="${svgNumber(y)}" width="${svgNumber(Math.max(w, 0.06))}" height="${svgNumber(h)}"/>`);
    }
    // ITF-14 베어러 프레임
    if (L0.enc.frame) {
      const f = L0.enc.frame;
      const x0 = L0.qx + f.outer.x * L0.sx;
      const y0 = L0.barsTop + f.outer.y * L0.sy;
      const x1 = L0.qx + (f.outer.x + f.outer.w) * L0.sx;
      const y1 = L0.barsTop + (f.outer.y + f.outer.h) * L0.sy;
      const ix0 = L0.qx + f.inner.x * L0.sx;
      const iy0 = L0.barsTop + f.inner.y * L0.sy;
      const ix1 = L0.qx + (f.inner.x + f.inner.w) * L0.sx;
      const iy1 = L0.barsTop + (f.inner.y + f.inner.h) * L0.sy;
      parts.push(`<rect x="${svgNumber(x0)}" y="${svgNumber(y0)}" width="${svgNumber(x1 - x0)}" height="${svgNumber(iy0 - y0)}"/>`);
      parts.push(`<rect x="${svgNumber(x0)}" y="${svgNumber(iy1)}" width="${svgNumber(x1 - x0)}" height="${svgNumber(y1 - iy1)}"/>`);
      parts.push(`<rect x="${svgNumber(x0)}" y="${svgNumber(iy0)}" width="${svgNumber(ix0 - x0)}" height="${svgNumber(iy1 - iy0)}"/>`);
      parts.push(`<rect x="${svgNumber(ix1)}" y="${svgNumber(iy0)}" width="${svgNumber(x1 - ix1)}" height="${svgNumber(iy1 - iy0)}"/>`);
    }
    parts.push('</g>');
    // QR(벡터 경로) — 단독 또는 바코드와 함께
    if (L0.qr) {
      const q = L0.qr, qs = q.size / q.enc.vw;
      parts.push(`<g transform="translate(${svgNumber(q.x)} ${svgNumber(q.y)}) scale(${svgNumber(qs)})" fill="#000000">`);
      for (const f of q.enc.fills) parts.push(`<path d="${f.d}"/>`);
      parts.push('</g>');
    }
    // 글자
    const font = `font-family='${FONT_CSS.replace(/"/g, "'")}'`;
    if (L0.boxes.org) {
      parts.push(`<text x="${svgNumber(L0.textCX)}" y="${svgNumber(L0.boxes.org.baseline)}" font-size="${svgNumber(L0.boxes.org.size)}" font-weight="700" text-anchor="middle" ${font} fill="#000">${U.esc(L0.boxes.org.text)}</text>`);
    }
    if (L0.boxes.hri) {
      parts.push(`<text x="${svgNumber(L0.textCX)}" y="${svgNumber(L0.boxes.hri.baseline)}" font-size="${svgNumber(L0.boxes.hri.size)}" font-weight="600" letter-spacing="0.15" text-anchor="middle" ${font} fill="#000">${U.esc(L0.boxes.hri.text)}</text>`);
    }
    if (L0.boxes.cap) {
      parts.push(`<text x="${svgNumber(L0.textCX)}" y="${svgNumber(L0.boxes.cap.baseline)}" font-size="${svgNumber(L0.boxes.cap.size)}" font-weight="500" text-anchor="middle" ${font} fill="#111">${U.esc(L0.boxes.cap.text)}</text>`);
    }
    return parts.join('');
  }

  function labelSVG(L, cfg) {
    const W = cfg.label.w, H = cfg.label.h;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${labelMarkup(L, cfg)}</svg>`;
  }

  /* ---------- 시트 미리보기 ---------- */
  function sheetSVG(items, cfgs, maxLabels) {
    const g = grid(cfgs);
    const layouts = [];
    const cap = Math.min(items.length, maxLabels || 12);
    for (let i = 0; i < cap; i++) {
      const L = layoutItem(items[i], cfgs);
      layouts.push({ L, i });
    }
    const perPage = g.cols * g.rows;
    const pageItems = layouts.slice(0, perPage);
    const parts = [`<rect x="0" y="0" width="${g.pageW}" height="${g.pageH}" fill="#ffffff"/>`];
    // 라벨 칸 안내(인쇄물에는 없음 — 미리보기 전용 옅은 점선)
    for (const { L, i } of pageItems) {
      if (!L.ok) continue;
      const col = i % g.cols, row = Math.floor(i / g.cols);
      const x = g.ox + col * g.px, y = g.oy + row * g.py;
      parts.push(`<g transform="translate(${svgNumber(x)} ${svgNumber(y)})">${labelMarkup(L, Object.assign({}, cfgs, { label: { w: cfgs.label.w, h: cfgs.label.h } }))}</g>`);
    }
    // 라벨 경계(미리보기 안내선)
    for (let i = 0; i < Math.min(items.length, perPage); i++) {
      const col = i % g.cols, row = Math.floor(i / g.cols);
      const x = g.ox + col * g.px, y = g.oy + row * g.py;
      parts.push(`<rect x="${svgNumber(x)}" y="${svgNumber(y)}" width="${svgNumber(cfgs.label.w)}" height="${svgNumber(cfgs.label.h)}" fill="none" stroke="#dfe6ec" stroke-width="0.2" stroke-dasharray="0.8 0.8"/>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.pageW}mm" height="${g.pageH}mm" viewBox="0 0 ${g.pageW} ${g.pageH}">${parts.join('')}</svg>`;
  }

  /* ---------- 지연 로딩 ---------- */
  const loaded = {};
  function loadScript(src, globalName) {
    if (loaded[globalName]) return Promise.resolve(window[globalName]);
    if (window[globalName]) { loaded[globalName] = true; return Promise.resolve(window[globalName]); }
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => { loaded[globalName] = true; res(window[globalName]); };
      s.onerror = () => rej(new Error('스크립트를 불러오지 못했습니다: ' + src));
      document.head.appendChild(s);
    });
  }
  const engine = {
    pdf: () => loadScript('vendor/pdf-lib.min.js', 'PDFLib'),
    fontkit: () => loadScript('vendor/fontkit.umd.min.js', 'fontkit'),
    zip: () => loadScript('vendor/jszip.min.js', 'JSZip'),
    jsqr: () => loadScript('vendor/jsqr.js', 'jsQR')
  };

  /* 캔버스(PNG)에서도 한글이 시스템 폰트에 의존하지 않도록 웹폰트로 등록 */
  let fontFacePromise = null;
  function ensureCanvasFont() {
    if (fontFacePromise) return fontFacePromise;
    fontFacePromise = (async () => {
      try {
        if (!document.fonts || typeof FontFace !== 'function') return null;
        if (document.fonts.check('12px "BarcodeLabelKR"')) return 'BarcodeLabelKR';
        const bytes = await fontBytes();
        const face = new FontFace('BarcodeLabelKR', bytes.slice(0));
        await face.load();
        document.fonts.add(face);
        return 'BarcodeLabelKR';
      } catch (e) { return null; }
    })();
    return fontFacePromise;
  }

  let fontBytesPromise = null;
  function fontBytes() {
    if (!fontBytesPromise) {
      fontBytesPromise = fetch('assets/fonts/NanumGothic-Regular.ttf').then(r => {
        if (!r.ok) throw new Error('폰트를 불러오지 못했습니다.');
        return r.arrayBuffer();
      }).catch(e => { fontBytesPromise = null; throw e; });
    }
    return fontBytesPromise;
  }

  /* ---------- PDF ---------- */
  async function exportPDF(items, cfg, hooks) {
    const opt = hooks || {};
    const PDFLib = await engine.pdf();
    await engine.fontkit();
    const bytes = await fontBytes();
    const doc = await PDFLib.PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    const font = await doc.embedFont(bytes, { subset: false });
    const g = grid(cfg);
    const perPage = g.cols * g.rows;
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const PW = g.pageW * PTMM, PH = g.pageH * PTMM;
    const layouts = [];

    for (let p = 0; p < totalPages; p++) {
      const page = doc.addPage([PW, PH]);
      const start = p * perPage;
      const end = Math.min(total, start + perPage);
      for (let i = start; i < end; i++) {
        const L = layoutItem(items[i], cfg);
        if (!L.ok) continue;
        layouts.push(L);
        const col = (i - start) % g.cols, row = Math.floor((i - start) / g.cols);
        const lx = g.ox + col * g.px, ly = g.oy + row * g.py; // 좌상단 mm
        // 라벨 좌상단 기준 상대 mm → 페이지 pt (PDF는 아래에서 위)
        const yTop = (yRel) => PH - (ly + yRel) * PTMM;
        const yTopH = (yRel, h) => PH - (ly + yRel + h) * PTMM;
        // 바
        for (const bar of L.enc.bars) {
          const x = lx + L.qx + bar.x * L.sx;
          const yRel = L.barsTop + (bar.y0 != null ? bar.y0 * L.sy : 0);
          const w = Math.max(bar.w * L.sx, 0.05);
          const h = bar.y1 != null ? (bar.y1 - bar.y0) * L.sy : L.symH;
          page.drawRectangle({ x: x * PTMM, y: yTopH(yRel, h), width: w * PTMM, height: h * PTMM, color: PDFLib.rgb(0, 0, 0) });
        }
        // ITF-14 베어러 프레임
        if (L.enc.frame) {
          const f = L.enc.frame;
          const x0 = lx + L.qx + f.outer.x * L.sx;
          const x1 = lx + L.qx + (f.outer.x + f.outer.w) * L.sx;
          const y0 = L.barsTop + f.outer.y * L.sy;
          const y1 = L.barsTop + (f.outer.y + f.outer.h) * L.sy;
          const ix0 = lx + L.qx + f.inner.x * L.sx;
          const ix1 = lx + L.qx + (f.inner.x + f.inner.w) * L.sx;
          const iy0 = L.barsTop + f.inner.y * L.sy;
          const iy1 = L.barsTop + (f.inner.y + f.inner.h) * L.sy;
          const rect = (x, yRel, w, h) => page.drawRectangle({ x: x * PTMM, y: yTopH(yRel, h), width: w * PTMM, height: h * PTMM, color: PDFLib.rgb(0, 0, 0) });
          rect(x0, y0, x1 - x0, iy0 - y0);
          rect(x0, iy1, x1 - x0, y1 - iy1);
          rect(x0, iy0, ix0 - x0, iy1 - iy0);
          rect(ix1, iy0, x1 - ix1, iy1 - iy0);
        }
        // QR 은 600dpi 래스터로 삽입(벡터 경로 변환의 부작용을 피하고 인쇄 정밀도 확보)
        if (L.qr) {
          const png = qrPngBytes(L.qr, 600);
          const img = await doc.embedPng(png);
          const q = L.qr;
          page.drawImage(img, { x: (lx + q.x) * PTMM, y: yTopH(q.y, q.size), width: q.size * PTMM, height: q.size * PTMM });
        }
        // 글자
        const drawText = (box, weight) => {
          if (!box) return;
          const sizePt = box.size * PTMM;
          let w = font.widthOfTextAtSize(box.text, sizePt);
          const maxW = L.innerW * PTMM;
          let size = sizePt, text = box.text, guard = 0;
          while (w > maxW && size > 1.3 * PTMM && guard++ < 30) {
            size *= 0.94; w = font.widthOfTextAtSize(text, size);
          }
          while (w > maxW && text.length > 1 && guard++ < 400) {
            text = text.slice(0, -1);
            w = font.widthOfTextAtSize(text + '…', size);
          }
          const x = (lx + L.textCX) * PTMM - w / 2;
          const y = yTop(box.baseline);
          page.drawText(text, { x, y, size, font, color: PDFLib.rgb(0, 0, 0), lineHeight: size * 1.2 });
        };
        drawText(L.boxes.org);
        drawText(L.boxes.hri);
        drawText(L.boxes.cap);
      }
      // 실척 안내(아래 여백이 8mm 이상일 때만)
      if (cfg.footerNote && (g.pageH - (g.oy + g.rows * g.py)) >= 8) {
        const note = '인쇄: A4 · 배율 100%(실제 크기) · 페이지에 맞춤 해제 — 바코드 라벨 도구';
        page.drawText(note, { x: 8 * PTMM, y: 4.5 * PTMM, size: 2.1 * PTMM, font, color: PDFLib.rgb(0.45, 0.5, 0.55) });
      }
      if (opt.onProgress) await opt.onProgress(Math.round(((p + 1) / totalPages) * 100), p + 1, totalPages);
      await new Promise(r => setTimeout(r, 0));
    }
    const out = await doc.save();
    return new Blob([out], { type: 'application/pdf' });
  }

  /* QR 래스터(PNG bytes) — 캔버스 1회 렌더 */
  function qrPngBytes(qr, dpi) {
    const pxPerMM = dpi / 25.4;
    const size = Math.max(8, Math.round(qr.size * pxPerMM));
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    const s = size / qr.enc.vw; // viewBox 단위 → px
    // 인너 화이트 홀(파인더 패턴)이 뚫리도록 모든 서브패스를 한 번에 evenodd 로 채운다
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (const f of qr.enc.fills) {
      for (const poly of parsePolys(f.d)) {
        poly.forEach((p, idx) => { const x = p[0] * s, y = p[1] * s; idx ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.closePath();
      }
    }
    ctx.fill('evenodd');
    return dataURLToBytes(c.toDataURL('image/png'));
  }

  function parsePolys(d) {
    const polys = [];
    const subRe = /M([\d.]+) ([\d.]+)((?:L[\d.]+ [\d.]+)+)Z?/g;
    let m;
    while ((m = subRe.exec(d))) {
      const poly = [[parseFloat(m[1]), parseFloat(m[2])]];
      const lm = m[3].matchAll(/L([\d.]+) ([\d.]+)/g);
      for (const p of lm) poly.push([parseFloat(p[1]), parseFloat(p[2])]);
      polys.push(poly);
    }
    return polys;
  }

  function dataURLToBytes(dataURL) {
    const b64 = dataURL.split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  /* ---------- PNG ---------- */
  function labelCanvas(L, cfg, dpi) {
    const pxPerMM = dpi / 25.4;
    const c = document.createElement('canvas');
    c.width = Math.max(4, Math.round(cfg.label.w * pxPerMM));
    c.height = Math.max(4, Math.round(cfg.label.h * pxPerMM));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000';
    const X = (mm) => mm * pxPerMM;
    for (const bar of L.enc.bars) {
      const x = L.qx + bar.x * L.sx;
      const w = Math.max(bar.w * L.sx, 0.05);
      const y = L.barsTop + (bar.y0 != null ? bar.y0 * L.sy : 0);
      const h = bar.y1 != null ? (bar.y1 - bar.y0) * L.sy : L.symH;
      ctx.fillRect(X(x), X(y), Math.max(1, X(w)), X(h));
    }
    if (L.enc.frame) {
      const f = L.enc.frame;
      const x0 = L.qx + f.outer.x * L.sx, x1 = L.qx + (f.outer.x + f.outer.w) * L.sx;
      const y0 = L.barsTop + f.outer.y * L.sy, y1 = L.barsTop + (f.outer.y + f.outer.h) * L.sy;
      const ix0 = L.qx + f.inner.x * L.sx, ix1 = L.qx + (f.inner.x + f.inner.w) * L.sx;
      const iy0 = L.barsTop + f.inner.y * L.sy, iy1 = L.barsTop + (f.inner.y + f.inner.h) * L.sy;
      ctx.fillRect(X(x0), X(y0), X(x1 - x0), X(iy0 - y0));
      ctx.fillRect(X(x0), X(iy1), X(x1 - x0), X(y1 - iy1));
      ctx.fillRect(X(x0), X(iy0), X(ix0 - x0), X(iy1 - iy0));
      ctx.fillRect(X(ix1), X(iy0), X(x1 - ix1), X(iy1 - iy0));
    }
    if (L.qr) {
      const q = L.qr;
      const s = X(q.size / q.enc.vw);
      ctx.save();
      ctx.translate(X(q.x), X(q.y));
      ctx.scale(s, s);
      ctx.beginPath();
      for (const f of q.enc.fills) {
        for (const poly of parsePolys(f.d)) {
          poly.forEach((p, idx) => idx ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
          ctx.closePath();
        }
      }
      ctx.fill('evenodd');
      ctx.restore();
    }
    const drawText = (box, weight) => {
      if (!box) return;
      const px = X(box.size);
      ctx.font = `${weight} ${px}px ${FONT_CANVAS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = weight >= 700 ? '#000' : '#111';
      ctx.fillText(box.text, X(L.textCX), X(box.baseline));
    };
    drawText(L.boxes.org, 700);
    drawText(L.boxes.hri, 600);
    drawText(L.boxes.cap, 500);
    return c;
  }

  async function exportPNGZip(items, cfg, opts) {
    await ensureCanvasFont();
    const JSZip = await engine.zip();
    const dpi = opts && opts.dpi ? opts.dpi : cfg.pngDpi || 600;
    const zip = new JSZip();
    const folder = zip.folder(`png-${dpi}dpi`);
    const total = items.length;
    for (let i = 0; i < total; i++) {
      const L = layoutItem(items[i], cfg);
      if (!L.ok) continue;
      const canvas = labelCanvas(L, cfg, dpi);
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      folder.file(`${String(i + 1).padStart(4, '0')}_${U.safeName(items[i].value)}.png`, blob);
      if (opts && opts.onProgress && (i % 5 === 0 || i === total - 1)) opts.onProgress(Math.round(((i + 1) / total) * 100));
      if (i % 20 === 0) await new Promise(r => setTimeout(r, 0));
    }
    return zip.generateAsync({ type: 'blob' }, meta => { if (opts && opts.onProgress) opts.onProgress(Math.round(meta.percent)); });
  }

  async function exportSVGZip(items, cfg, opts) {
    const JSZip = await engine.zip();
    const zip = new JSZip();
    const folder = zip.folder('svg');
    const total = items.length;
    for (let i = 0; i < total; i++) {
      const L = layoutItem(items[i], cfg);
      if (!L.ok) continue;
      folder.file(`${String(i + 1).padStart(4, '0')}_${U.safeName(items[i].value)}.svg`, labelSVG(L, cfg));
      if (opts && opts.onProgress && (i % 20 === 0 || i === total - 1)) opts.onProgress(Math.round(((i + 1) / total) * 100));
      if (i % 50 === 0) await new Promise(r => setTimeout(r, 0));
    }
    return zip.generateAsync({ type: 'blob' }, meta => { if (opts && opts.onProgress) opts.onProgress(Math.round(meta.percent)); });
  }

  window.LBL = {
    PRESETS, DEFAULT_SETTINGS, clone, settingsFor, grid, layoutItem, measure, fitText,
    labelSVG, labelMarkup, sheetSVG, labelCanvas, exportPDF, exportPNGZip, exportSVGZip,
    engine, fontBytes, ensureCanvasFont
  };
})();
