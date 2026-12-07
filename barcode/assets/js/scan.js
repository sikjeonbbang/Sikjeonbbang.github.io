/* scan.js — 카메라 스캔(BarcodeDetector) + 파일 업로드(jsQR 폴백) */
(function () {
  'use strict';

  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix', 'pdf417'];

  function detectorSupported() {
    return typeof window.BarcodeDetector === 'function';
  }

  function supportedFormats() {
    try {
      return window.BarcodeDetector.getSupportedFormats ? window.BarcodeDetector.getSupportedFormats() : FORMATS;
    } catch (e) { return FORMATS; }
  }

  let stream = null;
  let rafId = 0;
  let detector = null;

  async function startCamera(video, onResult, onStatus) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 열 수 없습니다. 이미지 파일로 확인해 주세요.');
    }
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
    });
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    await video.play();

    if (!detectorSupported()) {
      onStatus && onStatus('이 브라우저는 카메라 판독(BarcodeDetector)을 지원하지 않습니다. 화면에 비추는 대신, 라벨을 촬영한 사진 파일을 올려 확인하세요.');
      return { stop: stopCamera, mode: 'preview-only' };
    }

    const formats = supportedFormats().filter(f => FORMATS.includes(f));
    detector = new window.BarcodeDetector({ formats: formats.length ? formats : undefined });
    let last = '', lastAt = 0;
    const tick = async () => {
      if (!stream) return;
      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video);
          if (codes && codes.length) {
            const c = codes[0];
            const now = Date.now();
            if (c.rawValue !== last || now - lastAt > 2500) {
              last = c.rawValue; lastAt = now;
              onResult({ value: c.rawValue, format: c.format, source: 'camera' });
            }
          }
        }
      } catch (e) { /* 프레임 단위 실패는 무시 */ }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return { stop: stopCamera, mode: 'live' };
  }

  function stopCamera() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    detector = null;
  }

  /* 이미지 파일 판독: BarcodeDetector 우선, 없으면 jsQR(QR 전용) */
  async function detectImage(file) {
    const bmp = await createImageBitmap(file);
    if (detectorSupported()) {
      try {
        const det = new window.BarcodeDetector({ formats: FORMATS });
        const codes = await det.detect(bmp);
        if (codes && codes.length) {
          return { results: codes.map(c => ({ value: c.rawValue, format: c.format })), engine: 'BarcodeDetector' };
        }
      } catch (e) { /* jsQR로 폴백 */ }
    }
    // jsQR 폴백
    const jsQR = await LBL.engine.jsqr();
    const canvas = document.createElement('canvas');
    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) {
      return { results: [{ value: code.data, format: 'qr_code' }], engine: 'jsQR' };
    }
    return { results: [], engine: detectorSupported() ? 'BarcodeDetector+jsQR' : 'jsQR' };
  }

  window.Scan = { detectorSupported, supportedFormats, startCamera, stopCamera, detectImage, FORMATS };
})();
