/* barcode.js — 심볼로지 정의 · 검증 · bwip-js 인코딩 · 기하 파싱 */
(function () {
  'use strict';

  const SCALE = 2;              // bwip-js 렌더 배율(기하 단위). 1모듈 = SCALE 단위
  const MM_PER_PT = 25.4 / 72;

  const TYPES = {
    ean13: {
      id: 'ean13', name: 'EAN-13 (JAN)', short: 'EAN-13', group: 'product',
      bodyLen: 12, fullLen: 13, qz: [11, 7], digits: true,
      spec: { xMin: 0.264, xNom: 0.33, xMax: 0.66, hMin: 18.28, hNom: 22.85 },
      hint: '국내 유통 상품의 13자리 코드입니다. 12자리를 넣으면 체크디지트를 자동 계산합니다.',
      placeholder: '880123456001',
      example: '880123456001'
    },
    upca: {
      id: 'upca', name: 'UPC-A', short: 'UPC-A', group: 'product',
      bodyLen: 11, fullLen: 12, qz: [9, 9], digits: true,
      spec: { xMin: 0.264, xNom: 0.33, xMax: 0.66, hMin: 18.28, hNom: 22.85 },
      hint: '북미 유통용 12자리 코드입니다. 국내·해외 구분 없이 EAN-13을 쓰는 경우가 많으니 거래처에 먼저 확인하세요.',
      placeholder: '01234567890',
      example: '01234567890'
    },
    itf14: {
      id: 'itf14', name: 'ITF-14 (물류)', short: 'ITF-14', group: 'product',
      bodyLen: 13, fullLen: 14, qz: [10, 10], digits: true,
      spec: { xMin: 0.495, xNom: 0.495, xMax: 1.016, hMin: 31.75, hNom: 31.75 },
      hint: '박스·팔레트 같은 물류 단위용 14자리 코드입니다. POS 계산대에서는 읽지 않습니다.',
      placeholder: '1880123456001',
      example: '1880123456001'
    },
    code128: {
      id: 'code128', name: 'Code 128', short: 'Code 128', group: 'library',
      qz: [10, 10], digits: false,
      spec: { xMin: 0.25, xNom: 0.33, xMax: 1.0, hMin: 8, hNom: 15 },
      hint: '영문·숫자·기호를 담는 관리번호용 코드입니다. 한글은 넣을 수 없고 캡션으로만 표시됩니다.',
      placeholder: 'SUA-0001',
      example: 'SUA-0001'
    },
    qr: {
      id: 'qr', name: 'QR 코드', short: 'QR', group: 'library',
      qz: [4, 4], digits: false, square: true,
      spec: { xMin: 0.2, xNom: 0.4, xMax: 1.0, hMin: 8, hNom: 15 },
      hint: '관리번호·URL·한글 제목까지 담을 수 있습니다. 라벨이 작으면 QR이 유리합니다.',
      placeholder: 'SUA-0001',
      example: 'SUA-0001'
    }
  };

  const TYPE_ORDER = ['ean13', 'upca', 'itf14', 'code128', 'qr'];

  /* GS1 체크디지트: 검증숫자 바로 왼쪽부터 3,1,3,1… 가중치 */
  function gs1Check(body) {
    let sum = 0, w = 3;
    for (let i = body.length - 1; i >= 0; i--) {
      sum += (body.charCodeAt(i) - 48) * w;
      w = w === 3 ? 1 : 3;
    }
    return String((10 - (sum % 10)) % 10);
  }

  function strip(s) {
    return String(s == null ? '' : s).replace(/[\s\u00a0-]/g, '');
  }

  /**
   * 입력 검증·정규화
   * @returns {{ok:boolean, value?:string, body?:string, check?:string, autoCheck?:boolean, message?:string, gs1?:string}}
   */
  function normalize(type, raw) {
    const def = TYPES[type];
    if (!def) return { ok: false, message: '알 수 없는 바코드 종류입니다.' };
    const clean = def.digits ? strip(raw).replace(/[^0-9]/g, '') : String(raw == null ? '' : raw).trim();

    if (def.digits) {
      const rawStripped = strip(raw);
      if (!rawStripped) return { ok: false, message: '값을 입력하세요.' };
      if (!/^[0-9]+$/.test(rawStripped)) {
        return { ok: false, message: `${def.short}에는 숫자만 입력할 수 있습니다. (문자·공백·하이픈 제외)` };
      }
      if (clean.length === def.bodyLen) {
        const check = gs1Check(clean);
        return { ok: true, value: clean + check, body: clean, check, autoCheck: true };
      }
      if (clean.length === def.fullLen) {
        const body = clean.slice(0, def.bodyLen);
        const given = clean.slice(def.bodyLen);
        const check = gs1Check(body);
        if (given !== check) {
          return {
            ok: false,
            message: `${def.short} 체크디지트가 맞지 않습니다. 13번째 자리 대신 ${check}가 와야 합니다. 앞 ${def.bodyLen}자리만 넣으면 자동으로 계산해 드립니다.`
              .replace('13번째 자리', `${def.fullLen}번째 자리`)
          };
        }
        return { ok: true, value: clean, body, check, autoCheck: false };
      }
      return {
        ok: false,
        message: `${def.short} 형식은 ${def.bodyLen}자리(체크디지트 자동) 또는 ${def.fullLen}자리(체크디지트 포함)입니다. 지금 ${clean.length}자리입니다.`
      };
    }

    if (type === 'code128') {
      if (!/^[\x20-\x7E]+$/.test(clean)) {
        return { ok: false, message: 'Code 128에는 영문·숫자·기호만 넣을 수 있습니다. 한글은 캡션 칸에 입력하세요.' };
      }
      if (clean.length > 48) {
        return { ok: false, message: 'Code 128 값이 너무 깁니다. 48자 이내로 줄이거나 QR 코드를 쓰세요.' };
      }
      return { ok: true, value: clean };
    }

    if (type === 'qr') {
      if (clean.length > 500) {
        return { ok: false, message: 'QR 값이 너무 깁니다. 500자 이내로 줄여 주세요.' };
      }
      return { ok: true, value: clean, note: clean.length > 160 ? '내용이 길면 QR 모듈이 촘촘해져 작은 라벨에서 잘 읽히지 않을 수 있습니다.' : '' };
    }

    return { ok: true, value: clean };
  }

  const ECC_LEVELS = ['L', 'M', 'Q', 'H'];

  function bwipOptions(type, value, opts) {
    const base = { scale: SCALE, includetext: false, backgroundcolor: 'FFFFFF' };
    switch (type) {
      case 'ean13': return Object.assign(base, { bcid: 'ean13', text: value.slice(0, 12), height: 20 });
      case 'upca': return Object.assign(base, { bcid: 'upca', text: value.slice(0, 11), height: 20 });
      case 'itf14': return Object.assign(base, { bcid: 'itf14', text: value.slice(0, 13), height: 25 });
      case 'code128': return Object.assign(base, { bcid: 'code128', text: value, height: 15 });
      case 'qr': {
        const ecc = ECC_LEVELS.includes((opts || {}).ecc) ? opts.ecc : 'M';
        return Object.assign(base, { bcid: 'qrcode', text: value, eclevel: ecc });
      }
      default: throw new Error('지원하지 않는 형식');
    }
  }

  /* 벡터 지오메트리 파싱: <svg viewBox="0 0 W H"><path stroke-width=.. d="M x y L x y".../> … */
  function parseSVG(svg, type) {
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    if (!vb) throw new Error('바코드 렌더 결과를 읽지 못했습니다.');
    const vw = parseFloat(vb[1]), vh = parseFloat(vb[2]);
    const bars = [];
    const fills = [];
    const pathRe = /<path([^>]*?)\/?>(?:<\/path>)?/g;
    let m;
    while ((m = pathRe.exec(svg))) {
      const attrs = m[1];
      const dMatch = /d="([^"]*)"/.exec(attrs);
      if (!dMatch) continue;
      const d = dMatch[1];
      const swMatch = /stroke-width="([\d.]+)"/.exec(attrs);
      if (swMatch) {
        const sw = parseFloat(swMatch[1]);
        const lineRe = /M([\d.]+) ([\d.]+)\s*L\1 ([\d.]+)/g;
        let lm;
        while ((lm = lineRe.exec(d))) {
          const x = parseFloat(lm[1]);
          const y1 = parseFloat(lm[2]), y2 = parseFloat(lm[3]);
          bars.push({ x: x - sw / 2, w: sw, y0: Math.min(y1, y2), y1: Math.max(y1, y2) });
        }
      } else if (/fill="(?!none)/.test(attrs) || type === 'qr' || type === 'itf14') {
        fills.push({ d });
      }
    }
    bars.sort((a, b) => a.x - b.x);
    // 동일 x의 중복 제거(안전)
    const dedup = [];
    for (const bar of bars) {
      const last = dedup[dedup.length - 1];
      if (last && Math.abs(last.x - bar.x) < 1e-6 && Math.abs(last.w - bar.w) < 1e-6) continue;
      dedup.push(bar);
    }
    return { vw, vh, bars: dedup, fills };
  }

  /* ITF-14 베어러 프레임: "M0 0L0 157L327 157L327 0ZM8 8L319 8L319 149L8 149Z" → 두 사각형 */
  function frameFromFills(fills) {
    for (const f of fills) {
      const rects = [];
      const subRe = /M([\d.]+) ([\d.]+)((?:L[\d.]+ [\d.]+)+)Z/g;
      let sm;
      while ((sm = subRe.exec(f.d))) {
        const xs = [parseFloat(sm[1])], ys = [parseFloat(sm[2])];
        const lm = sm[3].matchAll(/L([\d.]+) ([\d.]+)/g);
        for (const p of lm) { xs.push(parseFloat(p[1])); ys.push(parseFloat(p[2])); }
        rects.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
      }
      if (rects.length === 2) {
        const outer = rects[0], inner = rects[1];
        if (inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w + 1e-6) {
          return { outer, inner, thickness: inner.y - outer.y };
        }
      }
    }
    return null;
  }

  /**
   * 인코딩 — 결과에 mm 변환용 기하 정보를 담는다.
   */
  function encode(type, rawValue, opts) {
    const def = TYPES[type];
    if (typeof bwipjs === 'undefined') throw new Error('바코드 엔진을 불러오지 못했습니다. 페이지를 새로 고쳐 주세요.');
    const n = normalize(type, rawValue);
    if (!n.ok) { const e = new Error(n.message); e.code = 'invalid'; throw e; }
    let svg;
    try {
      svg = bwipjs.toSVG(bwipOptions(type, n.value, opts));
    } catch (err) {
      throw new Error(koreanBwipError(err, type));
    }
    const geo = parseSVG(svg, type);
    let unit = SCALE;
    if (type === 'qr') {
      // QR은 파인더 패턴(7모듈) 폭으로 실제 모듈 단위를 역산한다 (bwip-js는 2D를 scale*2로 그린다)
      const first = geo.fills[0];
      const fm = first && /^M([\d.]+) ([\d.]+)((?:L[\d.]+ [\d.]+)+)Z/.exec(first.d);
      if (fm) {
        const xs = [parseFloat(fm[1])], ys = [parseFloat(fm[2])];
        for (const m2 of fm[3].matchAll(/L([\d.]+) ([\d.]+)/g)) { xs.push(parseFloat(m2[1])); ys.push(parseFloat(m2[2])); }
        const w = Math.max(...xs) - Math.min(...xs);
        if (w > 0) unit = w / 7;
      }
    }
    const modules = geo.vw / unit;
    const out = {
      type, value: n.value, autoCheck: !!n.autoCheck, check: n.check, ecc: (opts || {}).ecc || (type === 'qr' ? 'M' : null),
      svg, vw: geo.vw, vh: geo.vh, bars: geo.bars, fills: geo.fills,
      modules, unit, qz: def.qz.slice(),
      square: !!def.square
    };
    if (type === 'itf14') out.frame = frameFromFills(geo.fills);
    return out;
  }

  function koreanBwipError(err, type) {
    const msg = String(err && err.message || err);
    const name = (TYPES[type] && TYPES[type].short) || '바코드';
    if (/badCheckDigit/i.test(msg)) return `${name} 체크디지트가 맞지 않습니다. 체크디지트를 뺀 자리까지만 넣어 주세요.`;
    if (/badLength|badCharacter|badValue|badNumber/i.test(msg)) return `${name} 값의 길이나 글자가 규격과 맞지 않습니다.`;
    if (/not supported|unknown/i.test(msg)) return `${name} 인코딩을 지원하지 않습니다.`;
    return `${name} 생성 오류: ${msg.replace(/^bwipp\.[^:]+:\s*/, '')}`;
  }

  /* 값 표시용(인간 판독) — EAN-13은 1자리 + 6 + 6, UPC는 1+5+5+1 */
  function humanize(type, value) {
    if (type === 'ean13' && value.length === 13) return `${value[0]} ${value.slice(1, 7)} ${value.slice(7)}`;
    if (type === 'upca' && value.length === 12) return `${value[0]} ${value.slice(1, 6)} ${value.slice(6, 11)} ${value[11]}`;
    return value;
  }

  function describeGS1(value) {
    if (!/^\d{13}$/.test(value)) return '';
    const prefix = value.slice(0, 3);
    if (prefix === '880') return 'GS1 국가코드 880(대한민국)으로 시작하는 코드입니다. 정식 발급 없이 880으로 시작하는 번호를 임의로 만들면 GS1 표준 위반입니다.';
    if (prefix === '000' || prefix === '020' || prefix === '040' || prefix === '200' || prefix === '290') return '이 접두어는 GS1 내부·제한용(리스트릭티드 서큘레이션) 대역입니다. 일반 상품 판매용이 아닙니다.';
    return `GS1 국가코드 ${prefix} 대역입니다. 판매용 상품이라면 해당 국가의 GS1 회원기관에서 발급받은 번호인지 확인하세요.`;
  }

  window.BC = { TYPES, TYPE_ORDER, ECC_LEVELS, SCALE, MM_PER_PT, gs1Check, normalize, encode, humanize, describeGS1, parseSVG };
})();
