# CONTRACT_TOOL 변경 기록

> 위가 새 판. 판 번호는 화면 (`LEENAI.init` version) · 이 파일 · `index.html` 머리 주석 세 곳이 같다.
> `v3/` 줄 (`## v3/ …`) 은 `v3/index.html` 의 판 (개발판 · 따로 셈). 직원 화면 판은 `## v숫자` 줄.

## v3/ 3.0.0-dev.1 — 2026-11-29

- 새 판 v3 을 `v3/` 아래에 둠 (형님 결정 #21) — 공개 주소 `…/CONTRACT_TOOL/v3/` · **직원 메뉴 · v2.0.1 화면 연결 0** (기존 `index.html` 그대로)
- `v3/index.html` — ④ 契約書・送付 ① 一覧 (보기만): COMPASS 購買契約 · 明細 · 業者 GET + 購買先住所録 (Address) · 前金 설정 (prepay.json) · 送付記録リスト 읽기 → 상태 · 前金 · 宛先 (MAIL1 = To · MAIL2~ = CC · 결정 #12) · 点検 (宛先なし → 手動送付 · 支払条件 차이 · 前金率 ↔ 支払条件 문구) · PDF 作成 · 承認 · 送付 버튼은 다음 판
- `v3/lib/list.js` v0.1 — 一覧 데이터 부품 (fetch 0)
- `v3/lib/doc.js` v0.2 — 古着 納入条件 · 梱包 · 備考 １~５ = 설계서 v0.5 부록 D-3 (R6 의 자리 표시 없앰)
- 판 번호 세 곳: 화면 (`LEENAI.init` version) · 이 줄 · `v3/index.html` 머리 주석

## v2.0.1 — 2026-11-29

- 화면 기능 변경 없음 (레포 정리)
- `.gitattributes` 추가 — 줄 끝 LF 고정 (`* text=auto eol=lf`) · 그림 · 문서 · 엑셀은 binary
- 옛 판 백업 `index_v1_5_backup.html` 을 레포에서 뺌 (형님 결정 #8 ③ · git 이력에는 남아 있음)
- 판 번호 표기 세 곳 맞춤 (화면 · CHANGELOG · `index.html` 머리 주석)
- 저장 JSON 의 `meta.version: 'v1.3'` 은 저장 파일 형식 번호라 이번에 바꾸지 않음 (v3.0 에서 정리)

## v2.0 — 2026-10-08

- LEENAI_COMMON v1 적용 (공통 CSS · JS · 로그인 화면 · 바닥글)
- v1.5 판을 `index_v1_5_backup.html` 로 남김 · 정합성 시험 `_test_compare.js` 추가
- git: `2d29be5`

## v1.5 — 2026-08-18

- 화면 테마 바꾸기 (UI 표준 v1.8 · 4단계 순환) · 머리 · 바닥 판 표기 v1.5
- git: `a514d8c`

## v1.4 — 2026-05-26

- 첫 배포 (새 레포)
- git: `ed75dab`

---

✦ Powered by LEENAI Automation System
