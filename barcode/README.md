# 바코드 라벨 도구 — 상품·도서·자산 라벨 (MVP)

한국 소상공인·동네 미니도서관을 위한 **무료 바코드 라벨 도구**입니다.
가입·서버·유료 API·광고 없이 브라우저에서만 동작하며, 입력한 값은 어디로도 전송되지 않습니다.

```
projects/barcode/
├── index.html               # 앱 셸(단일 페이지, 해시 라우팅)
├── manifest.json            # PWA 매니페스트(상대경로 start_url·scope)
├── sw.js                    # 서비스워커(오프라인 캐시)
├── icons/                   # 180·192·512 PNG 아이콘
├── assets/
│   ├── css/style.css
│   ├── fonts/NanumGothic-Regular.ttf (+ OFL.txt)
│   └── js/
│       ├── util.js          # DOM·CSV·XLSX 파서·다운로드 유틸
│       ├── store.js         # localStorage(스캔·템플릿·대출·재고·설정)
│       ├── barcode.js       # 심볼로지 정의·검증·체크디지트·bwip-js 인코딩·기하 파싱
│       ├── labels.js        # 라벨 프리셋·배치 계산·경고·SVG/PDF/PNG 내보내기
│       ├── scan.js          # 카메라(BarcodeDetector) + 파일(jsQR) 스캔
│       └── app.js           # 라우터·화면·상호작용
├── vendor/                  # 외부 라이브러리(로컬 호스팅, CDN 호출 없음)
├── screenshots/             # 페이지별 스크린샷
└── tests/                   # Playwright·zxing-cpp 검증 스크립트와 산출물
```

## 두 가지 모드

| 모드 | 기기 | 하는 일 |
|---|---|---|
| **문서 모드** | PC | 엑셀/CSV → 라벨 미리보기 → 실척 PDF·SVG/PNG → 인쇄 |
| **웹앱 모드** | 폰 | 스캔 검증 · 대출/반납 장부 · 재고 수량 체크 · PWA 홈 화면 |

상단의 **라벨 만들기 / 스캔·기록** 전환으로 모드가 바뀌고, 내비게이션도 모드별로 바뀝니다.
데이터는 모두 `localStorage`에 저장되며(계정·서버 없음), **데이터·백업** 화면에서 CSV/JSON으로
내보내기·가져오기 합니다.

### 문서 모드
- 첫 화면 용도 분기: 상품·유통 / 도서·자산 관리번호 / "바코드가 필요한가?" 판정
- **EAN-13(JAN)·UPC-A·ITF-14·Code128** — 체크디지트 자동 계산·검증(한국어 오류 메시지), ITF-14 베어러 바 포함
- **정적 QR** — 텍스트·URL / 와이파이(SSID·암호·WPA) / 리뷰 링크 / 대출 페이지 링크 프리셋, 오류정정 L·M·Q·H
  (동적 QR·리다이렉트·스캔 집계는 서버가 필요해 **지원하지 않음**을 화면에 명시)
- **입력 3모드** — 단건 / 시리얼(접두어+시작~끝, 예 `SUA-0001`) / 벌크(붙여넣기·CSV·XLSX, `값,캡션` 2열, 첫 5행 실시간 미리보기, 실패 행 요약·스킵, 최대 5,000행 청크 처리)
- **라벨 빌더** — 라벨지 프리셋 + 커스텀(mm), 캡션(한글)·상호명·HRI 표시, **바코드+QR 동시 배치**
- **내보내기** — A4 다중 페이지 실척 **PDF**(한글 벡터, 1D 바 벡터), 라벨별 **SVG ZIP**, **PNG ZIP(300/600dpi)**
- **규격 경고**(한국어) — 모듈 폭 0.25mm 미만, 심볼로지별 표준 최소/최대, 바 높이 부족, quiet zone, 캡션 잘림, QR 모듈 0.5mm 권장 미달
- **가이드 3편** — GTIN 발급 필요/면제, A-one·폼텍 라벨지 규격과 실척 인쇄, ITF-14 물류 표시

### 웹앱 모드
- **스캔 검증** — `BarcodeDetector` 지원 시 카메라 실시간, 미지원 시 사진 파일 + jsQR 폴백(QR)
- **스캔 이력 → 라벨 재출력** — 스캔 값을 localStorage에 남기고 "이 코드로 라벨 만들기" 한 번으로 빌더 이동, 재고 품목이면 "재고 +1"
- **미니도서관 대출 체크** — 관리번호·제목 등록, 스캐너/검색으로 대출·반납, CSV 내보내기
- **재고 수량 체크** — 코드·이름·수량·최소 수량, +/− 버튼, 최소 이하 경고, CSV 내보내기/가져오기
- **데이터·백업** — 대출 장부·재고(CSV), 스캔 이력(CSV), 템플릿(JSON) 내보내기·가져오기, 전체 지우기
- **PWA** — 홈 화면 설치 안내, 오프라인 캐시(앱 셸 + 엔진 + 폰트), 바로가기(스캔·빌더)

## 사용한 라이브러리와 라이선스

모두 `vendor/`에 로컬 복사했고 CDN을 호출하지 않습니다(오프라인 동작 보장).

| 라이브러리 | 버전 | 라이선스 | 용도 |
|---|---|---|---|
| [bwip-js](https://github.com/metafloor/bwip-js) | 4.7.0 | MIT | 모든 심볼로지 인코딩·벡터 지오메트리 |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | MIT | 실척 A4 PDF 생성 |
| [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) | 1.1.1 | MIT | 한글 TTF 임베드 |
| [JSZip](https://github.com/Stuk/jszip) | 3.10.1 | MIT / GPLv3 (듀얼, MIT 선택) | SVG·PNG ZIP, XLSX 읽기 |
| [jsQR](https://github.com/cozmo/jsQR) | 1.4.0 | Apache-2.0 | QR 파일 판독 폴백 |
| [NanumGothic](https://fonts.google.com/specimen/Nanum+Gothic) | Regular | SIL OFL 1.1 | 한글 캡션·HRI 벡터 글자 |

> PDF의 한글은 NanumGothic을 **서브셋 없이 전체 임베드**합니다(약 700KB/문서).
> pdf-lib의 서브셋 기능이 이 폰트에서 일부 글자를 누락시켜(검증 중 발견) 전체 임베드로 확정했습니다.

## 라벨 프리셋 근거

| 프리셋 | 규격 | 근거 |
|---|---|---|
| A-one 31511 | A4 24면(3×8) · 66×33.9mm, F24A4-3 · 첫 칸 좌 5.44/상 12.71mm · 피치 66.00×33.92mm | 제품 페이지 <https://www.a-one.co.jp/product/search/detail.php?id=31511> · 제조사 테스트 인쇄용 PDF <https://www.a-one.co.jp/img_pdf/ZT31511_A.pdf>의 라벨 테두리 좌표를 실측 |
| A-one 72221 | A4 21면(3×7) · 63.5×38.1mm, F21A4-3 · 첫 칸 좌 7.36/상 15.29mm · 피치 66.1×38.1mm | <https://www.a-one.co.jp/product/search/detail.php?id=72221> · <https://www.a-one.co.jp/img_pdf/ZT72221_A.pdf> |
| 폼텍 3105 | A4 21면(3×7) · 63.5×38.1mm · 위 15.8/좌 8mm · 피치 66×38.1mm | 폼텍 공식 제품소개 <https://www.formtec.co.kr/bbs/board.php?bo_table=m01_02&sca=%EC%A3%BC%EC%86%8C%EC%9A%A9> (3105 63.5×38.1mm) · 여백·간격은 폼텍 배포 Word 라벨 규격 값(위 1.58cm·양쪽 0.80cm·가로 6.6cm·세로 3.81cm) 기준 |
| 책 뒤표지 / 책등 | 50×25mm, 20×60mm | 자유 배치(스티커 용지), A4 안에서 자동 그리드 |

A-one·폼텍은 각 사의 상표이며, 이 도구는 제휴·보증 관계가 없습니다. 제품명은 호환 규격을 고르기 위한 목적으로만 표기합니다.

## 규격 계산·경고 기준

- **X-dim(모듈 폭)** = (라벨 폭 − 좌우 여백) ÷ (심볼 모듈 수 + 좌우 quiet zone 모듈 수)
- quiet zone: EAN-13 11X/7X, UPC-A 9X/9X, ITF-14 10X/10X, Code128 10X/10X, QR 4모듈
- 표준값: EAN-13·UPC-A X 0.264–0.660mm(권장 0.330), 높이 최소 18.28mm(권장 22.85) /
  ITF-14 X 0.495–1.016mm, 높이 31.75mm 이상 / QR 모듈 0.5mm 권장
- 경고: 0.25mm 미만이면 오류, 심볼로지 표준 최소·최대 이탈, 바 높이 부족, 캡션 잘림, QR 모듈 미달 — 전부 한국어

## 검증 결과

로컬 `python3 -m http.server` + Chromium(Playwright)에서 실행하고, 내보낸 PDF/PNG를 **zxing-cpp**로 디코드했습니다.

| 대상 | 값 | 결과 |
|---|---|---|
| EAN-13 | 8801234560016 | ✅ `EAN13` |
| UPC-A | 012345678905 | ✅ `UPCA` (일부 리더는 `EAN13 0012345678905`로 읽음 — 동일 심볼) |
| ITF-14 | 18801234560013 | ✅ `ITF` (베어러 바 포함) |
| Code128 | SUA-0001 | ✅ `Code128` |
| QR | SUA-0001 | ✅ `QRCode` |
| QR(ECC H) | https://sua-library.example.com/books/12 | ✅ `QRCode` |
| 바코드+QR 동시 배치 | EAN-13 + 리뷰 URL | ✅ 둘 다 디코드 |

- **A4 24면 시트**: 26개 항목 → 2페이지, 1페이지 24개·2페이지 2개 모두 디코드.
  라벨 위치 실측 — 캡션 중심 x 38.44/104.44/170.44mm, y 41.34/75.26/109.18mm → A-one 31511 템플릿(5.44 + 66n, 12.71 + 33.92n)과 일치.
- **기능 테스트**(`tests/ui_flows.py`, `ui_builder.py`, `ui_more.py`, `qr_export.py`): 벌크 26행·실패 행 스킵, 시리얼 12개, 템플릿 저장/복원, 스캔 파일 판독→이력→라벨 재출력, 대출 등록/대출/CSV, 재고 +/−, 판정 분기, PWA 등록.
- **오프라인**(`tests/perf_offline.py`, `offline_pdf.py`): 서비스워커 설치 후 네트워크 차단 상태에서 홈·빌더·PDF 내보내기 정상.
- **로딩**: 로컬 0.13~0.15초(load), 0.19~0.26초(h1 표시). 초기 전송 약 1.2MB(전부 로컬 파일).
- **서브경로**(`tests/subpath.py`): `http://…/barcode/index.html`로 열어 ①모든 요청이 `/barcode/` 하위 ②매니페스트 scope 해석 `/barcode/` ③SW scope `/barcode/` ④PDF·오프라인 정상 확인.

## 스크린샷

`screenshots/` (1280px 데스크톱 전폭, 모바일은 390×844)

| 파일 | 화면 |
|---|---|
| 01-홈.png | 홈(두 모드 소개·최근 작업·설치 안내) |
| 02-상품바코드.png | 상품·유통 EAN-13 |
| 03-도서관리번호.png | 도서·자산 관리번호(QR) |
| 03b-정적QR.png | 정적 QR(리뷰 링크 프리셋) |
| 04-GTIN판정.png | GTIN 필요 여부 판정 결과 |
| 05-라벨빌더.png | 라벨 빌더(시리얼 8개·미리보기·경고 없음) |
| 05b-라벨빌더-바코드+QR.png | 바코드+QR 동시 배치 |
| 06-라벨빌더-A4배치.png | A4 배치 미리보기 |
| 07-스캔확인.png | 스캔 결과·이력 |
| 08-대출체크.png | 대출 장부 |
| 09-가이드-목록.png, 09a-가이드-GTIN.png, 09b-가이드-라벨지규격.png, 09c-가이드-ITF14.png | 가이드 3편 |
| 10~12-모바일-*.png | 모바일 홈·빌더·스캔 |
| 13-재고수량.png | 재고 수량 체크 |
| 14-데이터백업.png | 데이터·백업 |

## 서브경로 배포 방법 (`muincafe.xyz/barcode/` 등)

이 앱은 **하위 디렉터리에 그대로 올려도 동작하도록** 모든 경로를 상대경로로만 씁니다.

1. `projects/barcode/` 폴더 내용을 그대로 서버의 원하는 디렉터리(예: `/var/www/muincafe/barcode/`)에 복사합니다.
2. `https://muincafe.xyz/barcode/index.html` 로 접속해 동작을 확인합니다.
3. `manifest.json`의 `start_url`(`./index.html#/`)·`scope`(`./`)가 상대경로라 `/barcode/` 기준으로 해석되고,
   `sw.js`도 자기 위치 기준으로 등록되어 서비스워커 scope가 `/barcode/`가 됩니다(테스트 완료).
4. nginx 예시:
   ```nginx
   location /barcode/ {
     alias /var/www/muincafe/barcode/;
     index index.html;
     try_files $uri $uri/ /barcode/index.html;
     # 매니페스트 MIME (필요 시)
     types { application/manifest+json json; }
     gzip on;
     gzip_types text/css application/javascript application/json image/svg+xml;
   }
   ```
5. 서비스워커를 갱신 배포할 때는 `sw.js`의 `VERSION` 상수를 올리면 이전 캐시가 지워집니다.
6. 루트 절대경로(`/assets/…`)를 쓰지 않았으므로 별도 base 설정이 필요 없습니다. (검증: 하위 경로에서 모든 요청이 그 하위로만 발생)

## 알려진 한계

- **동적 QR 미지원** — 리다이렉트·스캔 집계는 서버가 필요합니다. QR은 내용이 코드에 고정됩니다.
- **GTIN 발급 대행 아님** — 번호의 적법성·규격 준수를 보증하지 않습니다. 판매용 상품 번호는 GS1 Korea에서 발급받아야 합니다.
- **ITF-14 표준 높이(31.75mm)** 는 66×33.9mm 라벨에 상호명·캡션까지 넣으면 부족해 경고가 뜹니다(의도된 경고). 큰 라벨을 쓰세요.
- **스캔 폴백은 QR만** — `BarcodeDetector`가 없는 브라우저(사파리·파이어폭스·리눅스 크롬)에서는 1D 바코드를 사진으로 읽지 못합니다. 1D는 Chrome(안드로이드·맥) 카메라 또는 실물 스캐너를 쓰세요.
- **재고/대출 데이터는 기기 1대 한정** — 동기화가 없고, 브라우저 데이터 삭제 시 사라집니다(CSV 백업 필요).
- **XLSX는 첫 시트 A·B열만** 읽습니다(수식 결과값 기준). 구형 `.xls`는 CSV로 저장해 주세요.
- **PDF 용량** — 한글 폰트 전체 임베드로 문서당 약 730KB(항목 수와 무관).
- 폼텍 3105의 좌우 여백은 프린터·제품에 따라 1mm 안팎 차이가 날 수 있어, 첫 장 확인을 권합니다.
- 배포·도메인 연결·GitHub 푸시는 하지 않았습니다(검수 후 진행).
