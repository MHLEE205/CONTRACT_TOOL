# CONTRACT_TOOL 변경 기록

> 위가 새 판. 판 번호는 화면 (`LEENAI.init` version) · 이 파일 · `index.html` 머리 주석 세 곳이 같다.
> `v3/` 줄 (`## v3/ …`) 은 `v3/index.html` 의 판 (개발판 · 따로 셈). 직원 화면 판은 `## v숫자` 줄.

## v3/ 3.0.0-dev.3 — 2026-11-29

- `v3/index.html` — ④ 契約書・送付 **③ メール確認・送付** 추가 (목업 `Mail.dc.html` 꼴): ① 아래 「メール確認へ →」 (리스트가 있을 때만 켜짐) → 承認済 만 · 업체 단위 묶음 (같은 업체 · 같은 To = 1통 · 첨부 = 계약마다 저장한 PDF) · 差出人 = 로그인한 사람 (결정 #18 · 「(固定)」 문구 없음) · To = MAIL1 · CC = MAIL2~ (결정 #12) · 件名 · 본문 = 목업 문구 · 「この 1 通を送付」 · 「保留にする」 (理由) · 「テスト送付 (自分宛)」
- 보내기 = 기록 다시 읽기 (전부 承認済) → 저장한 PDF 해시 대조 → 초안 → 초안 다시 읽어 대조 → `送付中` 잠금 → 보냄 → `送付済` + `sent_by` · `sent_at` · `mail_group` · `internet_message_id` · `mode` / 보내기 실패 = 承認済 로 되돌림 / 送付中 · 送付済 은 다시 보내지 않음
- ② 「PDF 作成」 — 리스트가 있으면 Graph `?format=pdf` 로 PDF 변환 → SharePoint `古紙購買契約書/YYYY-MM/` 저장 (같은 이름 있으면 멈춤 · 덮어쓰지 않음) → `pdf_path` · `pdf_sha256` 기록 · 점검 3 「保存した PDF がある (ハッシュ一致)」 켬 · 리스트가 없으면 지금처럼 docx 를 이 PC 에 저장만
- **리스트 siteId 가 비어 있는 지금은 PDF 저장 · 送付 · テスト送付 모두 꺼짐** (Graph 쓰기 · 메일 0 · 허용 주소 밖 쓰기는 코드로 거절)
- `v3/lib/mail.js` v0.1 (새) — 메일 묶음 · 件名 · 본문 · Graph message · 보내기 흐름 (fetch 0 · 쓰기는 넘겨받은 io 로만) · 서명 · 자사 CC = 자사 설정 `company.json` 의 `mail` (레포 밖)
- `v3/lib/list.js` v0.3 — 점검 3 (PDF 해시) · `recordPdf` · 행에 `person` (메일 宛名)
- 직원 화면 `index.html` (v2.0.1) 변경 0 · 직원 메뉴 연결 0

## v3/ 3.0.0-dev.2 — 2026-11-29

- `v3/index.html` — ④ 契約書・送付 **② 確認・承認** 추가 (목업 `Detail.dc.html` 꼴): ① 一覧 행 「確認 →」 → 계약서 미리보기 (`doc.js renderHtml`) · 前金 (prepay.json 규칙 · 振込予定日 입력 · 前金額 = floor(税込 × 率)) · 宛先 · 送付前の点検 7 (이번 판에서 못 보는 3 = 「次の版」) · 「承認する」 · 「保留」 (理由) · 「PDF 作成」 (Word docx 를 이 PC 에 저장만 · PDF 변환 · SharePoint 저장은 다음 판)
- 前金率 이 품목별 2종 이상 → 「契約を分ける」 안내 + 나눈 미리보기 (계약 번호 = COMPASS 정본 · 여기서 만들지 않음 · 承認 꺼짐)
- 承認 · 保留 = 送付記録リスト `A01_契約書送付` 한 행 (장부 T-1 열 이름) · 같은 Title (`契約番号#Rev`) 이면 그 행 고침 · 送付中/送付済 은 고치지 않음 (Revise 안내) · **리스트 siteId 가 비어 있는 지금은 承認 · 保留 꺼짐** (실제 쓰기 0)
- `v3/lib/list.js` v0.2 — `sendChecks` · `buildSendFields` · `approveRow` · `holdRow` (fetch 0 · 쓰기는 넘겨받은 io 로만) · 住所録 住所 · TEL · FAX 칸 · COMPASS `modifiedon`
- docx@8.5.0 = 「PDF 作成」 누를 때만 읽음 · `integrity` sha256 고정
- `v3/lib/doc.js` v0.3 — 품목 5행 이상이면 Word 표 칸 위아래 여백을 줄임 (6행 + 前金 계약도 A4 1쪽 · 4행 이하는 그대로)
- 직원 화면 `index.html` (v2.0.1) 변경 0 · 직원 메뉴 연결 0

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
