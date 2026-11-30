/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/doc.js v0.6 (A-01 R6 v0.1 · R7 v0.2 古着 문구 = 설계서 부록 D-3 · R8 v0.3 품목 5행 이상 = 표 여백 줄임 (A4 1쪽) · R25 v0.4 D-12 ③ 고정 문구 ％ 전각 하나로 · ④ 備考 ４ 두 줄 · R31 v0.5 디자인 A (端正) = PDF · 미리보기 같은 배치 (형님 결정 11-30) · R32 v0.6 単価 소수 첫째 자리 표기 (D-16) · PDF 서명란 쪽 아래 · 前金 금액 한 줄 · 2026-11-30)
 *
 * 계약서 (売買契約書) 서류 부품:
 *   buildContractModel(input)        입력 → 문서 모델 (계산 · 문구 채우기)
 *   checkContractModel(model)        모델 → 경고 목록 [{code, msg}] (R32 PRICE_DECIMALS = 単価 소수 둘째 자리 이하 · 承認 막지 않음)
 *   priceText(price)                 単価 표시 ¥28.0 · ¥34.5 (소수 첫째 자리 · 반올림 0 · R32 D-16)
 *   splitByAdvance(input, numbers)   前金率 이 다른 품목 → 계약 여러 장 (KP1 / KP2 꼴)
 *   renderHtml(model, assets?)       화면 미리보기 HTML (디자인 A · 로고 · 서명 · 도장 · 흰 바탕 고정)
 *   renderDocx(model, assets, lib)   Word (docx@8.5.0 · 디자인 A · renderHtml 과 같은 viewA 칸) → docx.Document
 *   toDocxBytes(model, assets, lib)  → Promise<Uint8Array>
 *
 * 원칙:
 *  - 자사 (乙) 정보 · 사진 송부처 · 로고 · 서명 · 도장 = 레포에 넣지 않음 → 호출하는 쪽이 input.buyer · assets 로 넘김 (결정 #8)
 *  - 수량 합계 = 실제 합 (매크로 「合計 고정」 버그 안 옮김) · 港 = 행마다 (매크로 「3행째부터 항구 밀림」 버그 안 옮김)
 *  - 税 = floor(税抜 × 0.10) · 前金額 = floor(税込 × 率) · 중량 = 10kg 단위 (10kg 미만 버림)
 *  - 前金 규칙 저장 자리 (D-3) 는 정하지 않음 → input.advance = {rate, date} 입력값으로만 받음
 *  - 메일 · Graph · COMPASS 호출 0 (이 파일 안에 fetch 0)
 */
(function (root) {
  'use strict';

  var VERSION = '0.6';
  var POWERED = '✦ Powered by LEENAI Automation System';

  // ── 고정 문구 (옛 판 근거: tool/index.html v2.0 Excel 양식 leftRows · bikoLines · rightRows
  //    / 목업 Detail.dc.html ② / 설계서 v0.5 부록 D-3 (古紙 備考 ７ · 古着 전부) · R7 에서 한 글자씩 대조)
  var TEXT = {
    kosi: {
      label: '古紙',
      delivery: '湿度12％以下、禁忌品の紙５％以下、禁忌品の紙以外のものは１％以下',
      packing: '輸出用ベール(BALES)',
      destination: 'インドネシア、韓国、ベトナム、マレーシア、タイ向け',
      biko: [
        '１．分納可能',
        '２．契約量の±10％は、変動可能',
        '３．インドネシア向けの場合、全量コテクナ検査が必要です。',
        // ４ = 두 줄 (R25 · D-12 ④ · 한 단락이면 Word 칸 58% 안에서 낱말 중간 줄 갈림) · '\n' = 줄 바꿈 (renderHtml <br> · renderDocx w:br)
        '４．コンテナの平均重量を次のように合わせてくださるようお願いいたします。\n　　＊ 全ての品種 ： 25,000kgまで',
        '５．当社は反社会的勢力とは一切関わりがないことを保証します。',
        '６．各向け地別、必要書類は異なります。',
        '７．重量は10kg単位（10kg未満切り捨て）にて計算いたします。'
      ]
    },
    furugi: {
      label: '古着',
      // 설계서 v0.5 부록 D-3 「古着 (신설)」 칸 그대로 (R7 대조 · 2026-11-29)
      delivery: '水分12％以下、規格外品2％以下、禁忌品2％以下',
      packing: '輸出用ベール(BALES)',
      destination: 'マレーシア、韓国向け',
      biko: [
        '１．分納可能',
        '２．契約量の±10％は、変動可能',
        '３．コンテナ1本あたりの重量は23,000kgを目安にお願いいたします。',
        '４．重量は10kg単位（10kg未満切り捨て）にて計算いたします。',
        '５．当社は反社会的勢力とは一切関わりがないことを保証します。'
      ]
    },
    korea: ['＊ 韓国向けの場合', '　－ 韓国向けの放射能写真対応お願いします。'],
    photoLabel: '＊ 写真お送り先',
    clause: '甲乙は次の通り売買契約を締結する。'
  };

  // ── 작은 도구 ──
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function yen(n) { return '¥' + Math.round(num(n)).toLocaleString('ja-JP'); }
  function comma(n) { return num(n).toLocaleString('ja-JP'); }
  function ymd(s) {                       // '2026-11-02' / '2026-11-02T..' → '2026/11/02'
    if (!s) return '';
    return String(s).split('T')[0].replace(/-/g, '/');
  }
  function md(s) {                        // → 'MM/DD'
    var p = ymd(s).split('/');
    return p.length === 3 ? p[1] + '/' + p[2] : '';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // 単価 소수 둘째 자리 이하가 있나 (부동소수 오차 1e-6 무시)
  function priceMore1(p) { var t = num(p) * 10; return Math.abs(t - Math.round(t)) > 1e-6; }
  // 単価 표시 = 무조건 소수 첫째 자리 (R32 · 형님 결정 D-16) — 28 → ¥28.0 · 34.5 → ¥34.5
  //   둘째 자리 이하 (29.45) 는 반올림하지 않고 그대로 보임 (¥29.45) + checkContractModel PRICE_DECIMALS 경고 · 계산 (lineAmount) 변경 0
  function priceText(p) {
    var n = num(p);
    return '¥' + (priceMore1(n) ? String(n) : n.toFixed(1));
  }
  // 소수 단가 × 정수 kg 의 부동소수 오차 막기: 단가를 1/1000 정수로
  function lineAmount(qtyKg, price) {
    var p1000 = Math.round(num(price) * 1000);
    return Math.floor((qtyKg * p1000) / 1000);
  }
  // 率 → 정수 % (0.9 / 90 둘 다 받음)
  function toPct(rate) {
    var r = num(rate);
    if (r > 0 && r <= 1) r = r * 100;
    return Math.round(r);
  }

  /**
   * buildContractModel(input) v0.1
   * input = {
   *   kind: 'kosi'|'furugi', contractNo, contractDate, reviseDate?, deadline,
   *   seller: {name, address, tel, fax},              甲 (売主) — COMPASS / 住所録
   *   buyer:  {name, zip, address, tel, fax, rep, photoMail},  乙 (買主) — 레포 밖 설정
   *   items:  [{code, nameJa, qtyKg, count, price, port, incoterms?}],
   *   paymentTerm, advance?: {rate, date}, destination?, tokki?, to?: [], cc?: []
   * }
   */
  function buildContractModel(input) {
    input = input || {};
    var kind = input.kind === 'furugi' ? 'furugi' : 'kosi';
    var T = TEXT[kind];
    var notes = [];

    var items = (input.items || []).map(function (it, i) {
      var raw = num(it.qtyKg);
      var qty = Math.floor(raw / 10) * 10;            // 10kg 단위 · 10kg 미만 버림
      if (qty !== raw) notes.push({ code: 'QTY_ROUNDED', msg: (i + 1) + '行目 数量 ' + comma(raw) + 'kg → ' + comma(qty) + 'kg (10kg未満切り捨て)' });
      var port = it.port || '';
      var inco = it.incoterms || '港';
      return {
        no: i + 1,
        code: it.code || '',
        nameJa: it.nameJa || '',
        name: (it.code || '') + (it.nameJa ? ' (' + it.nameJa + ')' : ''),
        qtyKg: qty,
        qtyTon: Math.floor(qty / 10) / 100,         // 톤 소수 2자리
        count: num(it.count),
        price: num(it.price),
        port: port,
        condition: (port ? port + ' ' : '') + inco + '渡し',   // 행마다 자기 港
        amount: lineAmount(qty, it.price)
      };
    });

    var totalQty = items.reduce(function (s, d) { return s + d.qtyKg; }, 0);   // 실제 합
    var totalCount = items.reduce(function (s, d) { return s + d.count; }, 0);
    var subtotal = items.reduce(function (s, d) { return s + d.amount; }, 0);
    var tax = Math.floor(subtotal / 10);                                       // = floor(税抜 × 0.10)
    var total = subtotal + tax;

    var advance = null;
    if (input.advance && num(input.advance.rate) > 0) {
      var pct = toPct(input.advance.rate);
      advance = {
        pct: pct,
        date: input.advance.date || '',
        amount: Math.floor(total * pct / 100),                                 // floor(税込 × 率)
        line: '＊前金として以下の金額を ' + md(input.advance.date) + ' に貴社指定口座に振込予定です。(税込み' + yen(Math.floor(total * pct / 100)) + ')'
      };
    }

    var buyer = input.buyer || {};
    var seller = input.seller || {};
    return {
      docVersion: VERSION,
      kind: kind,
      kindLabel: T.label,
      contractNo: input.contractNo || '',
      contractDate: ymd(input.contractDate),
      reviseDate: ymd(input.reviseDate),
      seller: { name: seller.name || '', address: seller.address || '', tel: seller.tel || '', fax: seller.fax || '' },
      buyer: {
        name: buyer.name || '', zip: buyer.zip || '', address: buyer.address || '',
        tel: buyer.tel || '', fax: buyer.fax || '', rep: buyer.rep || '', photoMail: buyer.photoMail || ''
      },
      items: items,
      totalQty: totalQty,
      totalCount: totalCount,
      subtotal: subtotal,
      tax: tax,
      total: total,
      advance: advance,
      conditions: [
        ['納入条件', T.delivery],
        ['梱　　包', T.packing],
        ['出荷期限', ymd(input.deadline)],
        ['支払条件', input.paymentTerm || ''],
        ['向け先　', input.destination || T.destination]
      ],
      paymentTerm: input.paymentTerm || '',
      notesRight: TEXT.korea.concat(buyer.photoMail ? ['', TEXT.photoLabel, '　－ ' + buyer.photoMail] : []),
      biko: T.biko.slice(),
      tokki: input.tokki || '',
      clause: TEXT.clause,
      to: (input.to || []).slice(),
      cc: (input.cc || []).slice(),
      notes: notes,
      powered: POWERED
    };
  }

  // 支払条件 문구 안 前金 % 뽑기 ('90%前金、10%…' / '前金50%…') — 없으면 null
  function payPct(text) {
    var s = String(text || '');
    var m = s.match(/(\d{1,3})\s*[%％]\s*前金/) || s.match(/前金\s*(\d{1,3})\s*[%％]/);
    return m ? Number(m[1]) : null;
  }

  /** checkContractModel(model) v0.1 → [{code, msg}] (빈 배열 = 문제 없음) */
  function checkContractModel(m) {
    var w = [];
    if (!m) return [{ code: 'MODEL_INVALID', msg: 'モデルがありません' }];
    var miss = [];
    if (!m.contractNo) miss.push('契約番号');
    if (!m.contractDate) miss.push('日付');
    if (!m.seller || !m.seller.name) miss.push('甲 (売主)');
    if (!m.buyer || !m.buyer.name) miss.push('乙 (買主)');
    if (miss.length) w.push({ code: 'MODEL_INVALID', msg: '必須項目なし: ' + miss.join('・') });
    if (!m.items || !m.items.length) w.push({ code: 'NO_ITEMS', msg: '品目の行がありません' });
    if (!(m.total > 0)) w.push({ code: 'ZERO_TOTAL', msg: '合計金額が 0 です' });
    if (!m.to || !m.to.length) w.push({ code: 'NO_TO', msg: '宛先 (To) がありません' });
    (m.items || []).forEach(function (d) {
      if (!d.port) w.push({ code: 'NO_PORT', msg: d.no + '行目 港がありません' });
      if (priceMore1(d.price)) w.push({ code: 'PRICE_DECIMALS', msg: d.no + '行目 単価 ' + String(d.price) + ' に小数第2位以下があります (四捨五入しません・確認してください)' });
    });
    var p = payPct(m.paymentTerm);
    if (m.advance) {
      if (p === null) w.push({ code: 'PAY_PCT_UNKNOWN', msg: '前金 ' + m.advance.pct + '% ですが 支払条件 の文言に前金 % がありません' });
      else if (p !== m.advance.pct) w.push({ code: 'PAY_PCT_MISMATCH', msg: '支払条件 の文言 (' + p + '%前金) と 前金率 (' + m.advance.pct + '%) が違います' });
      if (!m.advance.date) w.push({ code: 'ADVANCE_NO_DATE', msg: '前金の振込予定日がありません' });
    } else if (p !== null) {
      w.push({ code: 'PAY_PCT_MISMATCH', msg: '支払条件 の文言に ' + p + '%前金 がありますが 前金の入力がありません' });
    }
    return w;
  }

  /**
   * splitByAdvance(input, numbers) v0.1 — 품목마다 advanceRate 가 다르면 계약을 率 별로 나눔
   * (KP1 / KP2 꼴 · 목업 ②「同じ月の契約」) · numbers = {率%: 契約番号} (번호는 COMPASS 가 정본 → 여기서 만들지 않음)
   */
  function splitByAdvance(input, numbers) {
    var groups = {};
    var order = [];
    (input.items || []).forEach(function (it) {
      var k = String(toPct(it.advanceRate || 0));
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(it);
    });
    return order.map(function (k) {
      var no = numbers && numbers[k];
      if (!no) throw { code: 'NO_CONTRACT_NO', msg: '前金 ' + k + '% の契約番号がありません' };
      var o = JSON.parse(JSON.stringify(input));
      o.contractNo = no;
      o.items = groups[k];
      o.advance = Number(k) > 0 ? { rate: Number(k), date: (input.advance || {}).date || '' } : null;
      if (input.paymentTerms && input.paymentTerms[k]) o.paymentTerm = input.paymentTerms[k];
      return o;
    });
  }

  // ── 디자인 A 端正 (R31 · 형님 결정 11-30 · 시안 data\mockup\契約書デザインA_v0.2.dc.html · A4 794×1123px 기준) ──
  //   renderHtml · renderDocx 가 같은 viewA(m) 칸 정의를 그림 → PDF 와 ② 미리보기가 같은 배치 · 같은 문구
  //   치수 바꿈: 1px = 15 twip (Word) = 0.75pt · 글자 크기 px × 1.5 = Word half-point
  var DA = { accent: '1F3A5F', ink: '1C1C1C', sub: '555555', rule: 'C9CED6', addr: '333333', foot: '767676', ph: '9AA3AD' };
  var SANS_CSS = "'Noto Sans JP','Yu Gothic','YuGothic','Meiryo',sans-serif";
  var SERIF_CSS = "'Noto Serif JP','Yu Mincho','YuMincho','MS Mincho',serif";
  var SANS_W = 'Yu Gothic', SERIF_W = 'Yu Mincho';      // Word (游ゴシック / 游明朝 · Noto 없는 PC 대비)
  var ITEM_HEAD = [['No.', 'c'], ['品名', 'l'], ['数量 (kg)', 'r'], ['本数', 'r'], ['単価 (税抜)', 'r'], ['受渡条件', 'l'], ['金額 (円)', 'r']];

  function jdate(s) {                     // '2026/11/02' → '2026年11月2日' (표시만 · 모델 값 그대로)
    var p = ymd(s).split('/');
    return p.length === 3 && /^\d+$/.test(p[0] + p[1] + p[2]) ? Number(p[0]) + '年' + Number(p[1]) + '月' + Number(p[2]) + '日' : String(s || '');
  }
  function telFax(o) {
    return [o.tel ? 'TEL ' + o.tel : '', o.fax ? 'FAX ' + o.fax : ''].filter(Boolean).join('　');
  }
  function repLine(b) {                   // 乙 서명 줄 = 사명　代表取締役　이름 (rep 에 직함이 있으면 그대로)
    var r = String(b.rep || '');
    if (!r) return b.name || '';
    return (b.name ? b.name + '　' : '') + (r.indexOf('代表') >= 0 ? r : '代表取締役　' + r);
  }

  /** viewA(m) — 디자인 A 의 칸 · 글자 (renderHtml · renderDocx 공통 · 모델 값 변경 0) */
  function viewA(m) {
    var b = m.buyer || {}, s = m.seller || {};
    var adv = m.advance;
    return {
      // 줄 수 많음 = 줄 간격만 줄임 (R8 dense 방식) — 품목 5행 이상 · 또는 前金 이 붙어 품목 + 2 ≥ 5 (R32 前金 줄 1개가 됐지만 규칙은 R31 그대로 · 1쪽 확인된 값)
      dense: (m.items || []).length + (adv ? 2 : 0) + (m.tokki ? 2 : 0) >= 5,
      head: [['契約番号', m.contractNo, 'ln-no'], ['契約日', jdate(m.contractDate), ''], ['Revise', m.reviseDate ? jdate(m.reviseDate) : '—', '']],
      title: '売買契約書',
      parties: [
        { label: '甲（売主）', name: s.name ? s.name + '　御中' : '', lines: [s.address, telFax(s)].filter(Boolean) },
        { label: '乙（買主）', name: b.name, lines: [(b.zip ? '〒' + b.zip + ' ' : '') + (b.address || ''), telFax(b)].filter(function (x) { return String(x).trim(); }) }
      ],
      clause: m.clause,
      // 甲 · 乙 이름 글자 = 15px · 긴 이름 (지점명 · 御中 포함 19자 이상) = 13.5px (Word 칸 안 한 줄)
      nameSize: Math.max((s.name || '').length + 3, (b.name || '').length) >= 19 ? 13.5 : 15,
      amountLabel: '契約金額（税込）',
      amount: yen(m.total) + ' −',
      rows: m.items.map(function (d) {
        return [String(d.no), d.name, comma(d.qtyKg), comma(d.count) + '本', priceText(d.price), d.condition, comma(d.amount)];
      }),
      sum: ['', '合計', comma(m.totalQty), comma(m.totalCount) + '本', '', '', comma(m.subtotal)],
      totals: [['税抜金額', yen(m.subtotal)], ['消費税（10％）', yen(m.tax)], ['税込金額', yen(m.total)]],
      conditions: m.conditions.map(function (c) {
        var lbl = String(c[0]).replace(/[\s　]+/g, '');
        return {
          label: lbl,
          value: lbl === '出荷期限' ? jdate(c[1]) : String(c[1] || ''),
          adv: lbl === '支払条件' && adv ? [adv.line] : null          // R32 前金 금액 = adv.line 한 줄만 (率 은 支払条件 문구에 있음)
        };
      }),
      biko: m.biko.slice(),
      tokki: m.notesRight.concat(m.tokki ? ['', m.tokki] : []),
      sign: [
        { label: '甲（売主）', name: s.name || '' },
        { label: '乙（買主）', name: repLine(b) }
      ]
    };
  }

  // PNG 크기 (IHDR) — 그림 비율 (없으면 null)
  function pngSize(u8) {
    try {
      if (!u8 || u8.length < 24 || u8[1] !== 0x50 || u8[2] !== 0x4E || u8[3] !== 0x47) return null;
      var w = ((u8[16] << 24) | (u8[17] << 16) | (u8[18] << 8) | u8[19]) >>> 0;
      var h = ((u8[20] << 24) | (u8[21] << 16) | (u8[22] << 8) | u8[23]) >>> 0;
      return w > 0 && h > 0 ? { w: w, h: h } : null;
    } catch (e) { return null; }
  }
  function toU8(x) {
    if (!x) return null;
    if (typeof Uint8Array !== 'undefined' && x instanceof Uint8Array) return x;
    if (typeof ArrayBuffer !== 'undefined' && x instanceof ArrayBuffer) return new Uint8Array(x);
    return null;
  }
  function imgUrl(x) {                    // 미리보기용: 문자열 URL 그대로 · 바이트 → data:image/png;base64
    if (!x) return '';
    if (typeof x === 'string') return /^(data:image\/|blob:|https?:|\.{0,2}\/)/.test(x) ? x : '';
    var u8 = toU8(x);
    if (!u8) return '';
    var s = '';
    for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    var b64 = typeof btoa === 'function' ? btoa(s) : (typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : '');
    return b64 ? 'data:image/png;base64,' + b64 : '';
  }
  function imgW(x, h, ratio) {            // 높이 h 에 맞춘 너비 (PNG 비율 · 없으면 ratio)
    var sz = pngSize(toU8(x));
    return Math.round(h * (sz ? sz.w / sz.h : ratio));
  }

  /** renderHtml(model, assets?) v0.6 — 디자인 A · assets = {logo, sign, stamp} (Uint8Array / URL · 없으면 회색 자리) · 흰 바탕 고정 */
  function renderHtml(m, assets) {
    assets = assets || {};
    var v = viewA(m), A = '#' + DA.accent, py = v.dense ? 4 : 7;
    var k = v.dense ? 0.6 : 1, lh = v.dense ? 1.35 : 1.5;               // dense = 칸 사이 간격 · 줄 높이만 줄임 (Word 와 같은 규칙)
    function mt(px) { return 'margin-top:' + Math.round(px * k) + 'px'; }
    var sans = SANS_CSS.replace(/'/g, '&#39;'), serif = SERIF_CSS.replace(/'/g, '&#39;');
    function pic(k, h, w, alt) {
      var u = imgUrl(assets[k]);
      if (u) return '<img class="ln-img-' + k + '" src="' + esc(u) + '" alt="' + alt + '" style="height:' + h + 'px;width:' + w + 'px;display:block">';
      return '<span class="ln-img-' + k + ' ln-ph" style="display:inline-flex;align-items:center;justify-content:center;height:' + h + 'px;width:' + w + 'px;background:#e5e7eb;color:#' + DA.ph + ';font-size:10px">' + alt + '</span>';
    }
    var al = { c: 'center', l: 'left', r: 'right' };
    var th = ITEM_HEAD.map(function (h, i) {
      return '<th style="padding:6px 6px;font-weight:500;white-space:nowrap;text-align:' + al[h[1]] + (i === 0 ? ';width:28px' : '') + '">' + h[0] + '</th>';
    }).join('');
    function tds(cells, cls) {
      return cells.map(function (c, i) {
        return '<td' + (cls && cls[i] ? ' class="' + cls[i] + '"' : '') + ' style="padding:' + py + 'px 6px;text-align:' + al[ITEM_HEAD[i][1]] + '">' + esc(c) + '</td>';
      }).join('');
    }
    var rows = v.rows.map(function (r) { return '<tr style="border-bottom:1px solid #' + DA.rule + '">' + tds(r) + '</tr>'; }).join('') +
      '<tr style="border-bottom:1.5px solid #' + DA.ink + ';font-weight:700">' + tds(v.sum, ['', '', 'ln-qty']) + '</tr>';
    var party = v.parties.map(function (p) {
      return '<div><div style="font-size:11px;color:' + A + ';font-weight:700;letter-spacing:0.1em">' + p.label + '</div>' +
        '<div style="margin-top:4px;font-size:' + v.nameSize + 'px;font-weight:700;border-bottom:1px solid #' + DA.ink + ';padding-bottom:3px">' + esc(p.name) + '</div>' +
        '<div style="margin-top:5px;color:#' + DA.addr + '">' + p.lines.map(esc).join('<br>') + '</div></div>';
    }).join('');
    var cond = v.conditions.map(function (c) {
      return '<span style="color:#' + DA.sub + '">' + esc(c.label) + '</span><span>' + esc(c.value) +
        (c.adv ? '<br><span class="ln-adv">' + esc(c.adv[0]) + '</span>' : '') + '</span>';
    }).join('');
    function colHead(t) { return '<div style="font-weight:700;color:' + A + ';border-bottom:1px solid ' + A + ';padding-bottom:2px;margin-bottom:5px">' + t + '</div>'; }
    var logoW = imgW(assets.logo, 38, 311 / 81), signW = imgW(assets.sign, 54, 816 / 435);
    return '' +
      '<div class="ln-doc" data-doc-version="' + VERSION + '" data-design="A" style="width:100%;max-width:794px;min-height:1123px;box-sizing:border-box;padding:44px 52px 32px;background:#ffffff;color:#' + DA.ink + ';font-family:' + sans + ';font-size:12px;line-height:' + lh + ';display:flex;flex-direction:column;text-align:left">' +
      // 1. 머리
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px">' + pic('logo', 38, logoW, 'ロゴ') +
      '<table style="border-collapse:collapse;font-size:12px">' + v.head.map(function (h) {
        return '<tr><td style="padding:2px 10px 2px 0;color:#' + DA.sub + '">' + h[0] + '</td><td' + (h[2] ? ' class="' + h[2] + '"' : '') + ' style="padding:2px 0' + (h[2] ? ';font-weight:700;letter-spacing:0.04em' : '') + '">' + esc(h[1]) + '</td></tr>';
      }).join('') + '</table></div>' +
      // 2. 제목
      '<div style="' + mt(18) + ';text-align:center"><div role="heading" aria-level="1" style="margin:0;font-family:' + serif + ';font-weight:700;font-size:30px;line-height:1.3;letter-spacing:0.6em;padding-left:0.6em;color:' + A + '">' + v.title + '</div>' +
      '<div style="margin:8px auto 0;width:100%;border-top:2px solid ' + A + ';border-bottom:1px solid ' + A + ';height:3px"></div></div>' +
      // 3. 甲 · 乙
      '<div style="' + mt(16) + ';display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px">' + party + '</div>' +
      // 4. 문구
      '<p style="margin:' + Math.round(14 * k) + 'px 0 0">' + esc(v.clause) + '</p>' +
      // 5. 契約金額
      '<div style="' + mt(10) + ';display:flex;align-items:center;justify-content:space-between;border:1.5px solid ' + A + ';padding:' + (v.dense ? 6 : 9) + 'px 16px">' +
      '<span style="font-weight:700;letter-spacing:0.15em">' + v.amountLabel + '</span>' +
      '<span class="ln-total" style="font-family:' + serif + ';font-size:24px;font-weight:700;color:' + A + '">' + esc(v.amount) + '</span></div>' +
      // 6. 품목
      '<table style="' + mt(12) + ';width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:' + A + ';color:#ffffff">' + th + '</tr></thead><tbody>' + rows + '</tbody></table>' +
      // 7. 합계
      '<div style="display:flex;justify-content:flex-end;' + mt(6) + '"><table class="ln-sum" style="border-collapse:collapse;font-size:12px;min-width:260px">' +
      v.totals.map(function (t, i) {
        var last = i === v.totals.length - 1;
        return '<tr' + (last ? ' style="border-top:1px solid #' + DA.ink + ';font-weight:700"' : '') + '><td style="padding:' + (last ? '4px 12px 3px 0' : '3px 12px 3px 0;color:#' + DA.sub) + '">' + t[0] + '</td><td style="padding:' + (last ? '4px 0 3px' : '3px 0') + ';text-align:right">' + esc(t[1]) + '</td></tr>';
      }).join('') + '</table></div>' +
      // 8. 조건
      '<div style="' + mt(10) + ';display:grid;grid-template-columns:88px minmax(0,1fr);row-gap:' + (v.dense ? 2 : 4) + 'px;font-size:12px;border-top:1px solid #' + DA.rule + ';padding-top:' + Math.round(10 * k) + 'px">' + cond + '</div>' +
      // 9. 備考 · 特記事項 (10.5px = 본문 12px 보다 작게)
      '<div style="' + mt(12) + ';display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;font-size:10.5px">' +
      '<div class="ln-biko">' + colHead('備考') + '<div style="line-height:' + (v.dense ? 1.4 : 1.55) + ';color:#' + DA.addr + '">' + v.biko.map(function (t) { return esc(t).replace(/\n/g, '<br>'); }).join('<br>') + '</div></div>' +
      '<div class="ln-tokki">' + colHead('特記事項') + '<div style="line-height:' + (v.dense ? 1.45 : 1.6) + '">' + v.tokki.map(function (l) { return esc(l) || '&nbsp;'; }).join('<br>') + '</div></div></div>' +
      // 10. 서명
      '<div style="margin-top:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;padding-top:' + Math.round(14 * k) + 'px">' +
      '<div style="border-top:1px solid #' + DA.ink + ';padding-top:6px"><div style="font-size:11px;color:#' + DA.sub + '">' + v.sign[0].label + '</div>' +
      '<div style="font-weight:700;margin-top:2px">' + esc(v.sign[0].name) + '</div>' +
      '<div style="' + mt(26) + ';display:flex;justify-content:space-between;align-items:flex-end;color:#' + DA.sub + ';font-size:11px"><span>署名</span><span style="width:52px;height:52px;border:1px dashed #' + DA.ph + ';border-radius:50%;display:inline-flex;align-items:center;justify-content:center">印</span></div></div>' +
      '<div style="border-top:1px solid #' + DA.ink + ';padding-top:6px"><div style="font-size:11px;color:#' + DA.sub + '">' + v.sign[1].label + '</div>' +
      '<div style="font-weight:700;margin-top:2px">' + esc(v.sign[1].name) + '</div>' +
      '<div style="margin-top:2px;display:flex;align-items:center;gap:6px">' + pic('sign', 54, signW, '署名') + pic('stamp', 60, 60, '社印') + '</div></div></div>' +
      // 11. ✦
      '<div style="' + mt(10) + ';text-align:right;font-size:10px;color:#' + DA.foot + '">' + POWERED + '</div>' +
      '</div>';
  }

  /**
   * renderDocx(model, assets, lib) v0.6 — 디자인 A (renderHtml 과 같은 viewA 칸) · docx@8.5.0
   * assets = {logo, sign, stamp} (Uint8Array · 레포 밖에서 읽음) · lib = window.docx
   */
  function renderDocx(m, assets, lib) {
    lib = lib || (root && root.docx);
    if (!lib) throw { code: 'DOCX_LIB_MISSING', msg: 'docx ライブラリがありません' };
    assets = assets || {};
    var lack = ['logo', 'sign', 'stamp'].filter(function (k) { return !assets[k]; });
    if (lack.length) throw { code: 'ASSET_MISSING', msg: '画像なし: ' + lack.join(',') };

    var Paragraph = lib.Paragraph, TextRun = lib.TextRun, Table = lib.Table, TableRow = lib.TableRow,
      TableCell = lib.TableCell, ImageRun = lib.ImageRun, AlignmentType = lib.AlignmentType,
      BorderStyle = lib.BorderStyle, WidthType = lib.WidthType, ShadingType = lib.ShadingType,
      VerticalAlign = lib.VerticalAlign;
    var v = viewA(m), dense = v.dense, C = DA, WHITE = 'FFFFFF';
    var PX = 15;                                            // 1px = 15 twip
    var PAGE_W = 11906, PAGE_H = 16838, MX = 52 * PX, MT = (dense ? 34 : 44) * PX, MB = (dense ? 24 : 32) * PX, CW = PAGE_W - MX * 2;
    var LH = dense ? 1.3 : 1.4;                           // 본문 줄 높이 (시안 1.5 보다 조금 줄임 · A4 1쪽)
    function hp(px) { return Math.round(px * 1.5); }        // 글자 px → half-point
    function bd(c, eighth) { return { style: BorderStyle.SINGLE, size: eighth || 6, color: c }; }
    function nob() { return { style: BorderStyle.NONE, size: 0, color: WHITE }; }
    var NOB = { top: nob(), bottom: nob(), left: nob(), right: nob(), insideHorizontal: nob(), insideVertical: nob() };
    var CNOB = { top: nob(), bottom: nob(), left: nob(), right: nob() };
    function tx(t, o) {
      o = o || {};
      var r = { text: String(t == null ? '' : t), font: o.font || SANS_W, size: hp(o.px || 12), bold: !!o.bold, color: o.color || C.ink };
      if (o.cs) r.characterSpacing = o.cs;
      if (o.br) r.break = 1;
      return new TextRun(r);
    }
    // 글자 단락 = 줄 높이 정확히 (px × lh) · 그림 단락 = auto
    function pr(ch, o) {
      o = o || {};
      var sp = { before: Math.round((o.before || 0) * PX), after: Math.round((o.after || 0) * PX) };
      if (!o.img) { sp.line = Math.round((o.px || 12) * (o.lh || LH) * PX); sp.lineRule = 'exact'; }
      var p = { children: ch, spacing: sp, autoSpaceEastAsianText: false };   // Word 숫자 ↔ 일본어 자동 공백 끔 (시안 · 미리보기와 같게)
      if (o.align) p.alignment = o.align;
      if (o.border) p.border = o.border;
      if (o.indent) p.indent = o.indent;
      return new Paragraph(p);
    }
    function gap(px) { return pr([tx('', { px: 2 })], { px: px, lh: 1 }); }      // 빈 단락 높이 = px
    function cell(ch, w, o) {
      o = o || {};
      var mg = o.mar || [0, 0, 0, 0];
      var c = { children: ch, width: { size: w, type: WidthType.DXA }, borders: o.borders || CNOB,
        verticalAlign: o.va || VerticalAlign.TOP,
        margins: { top: mg[0] * PX, right: mg[1] * PX, bottom: mg[2] * PX, left: mg[3] * PX } };
      if (o.bg) c.shading = { fill: o.bg, type: ShadingType.CLEAR, color: 'auto' };
      if (o.rowSpan) c.rowSpan = o.rowSpan;
      if (o.colSpan) c.columnSpan = o.colSpan;
      return new TableCell(c);
    }
    function tbl(cw, rows, o) {
      o = o || {};
      var w = cw.reduce(function (a, b) { return a + b; }, 0);
      var t = { width: { size: w, type: WidthType.DXA }, columnWidths: cw, rows: rows, borders: o.borders || NOB };
      if (lib.TableLayoutType) t.layout = lib.TableLayoutType.FIXED;
      if (o.indent) t.indent = { size: o.indent, type: WidthType.DXA };
      if (o.float) t.float = o.float;
      return new Table(t);
    }
    var children = [];

    // 1. 머리 — 왼쪽 로고 (높이 38px) · 오른쪽 契約番号 / 契約日 / Revise
    var logoH = 38, logoW = imgW(assets.logo, logoH, 311 / 81);
    var hLab = 70 * PX, hVal = 150 * PX, hLogo = CW - hLab - hVal;
    children.push(tbl([hLogo, hLab, hVal], v.head.map(function (h, i) {
      var cs = [];
      if (i === 0) cs.push(cell([pr([new ImageRun({ data: assets.logo, transformation: { width: logoW, height: logoH } })], { img: true })], hLogo, { rowSpan: 3 }));
      cs.push(cell([pr([tx(h[0], { color: C.sub })])], hLab, { mar: [2, 10, 2, 0] }));
      cs.push(cell([pr([tx(h[1], { bold: i === 0, cs: i === 0 ? 8 : 0 })])], hVal, { mar: [2, 0, 2, 0] }));
      return new TableRow({ children: cs });
    })));

    // 2. 제목 (명조 · 글자 사이 0.6em · 아래 두 줄 괘선 = 굵은 2 + 가는 1)
    children.push(pr([tx(v.title, { font: SERIF_W, px: 30, bold: true, color: C.accent, cs: 18 * PX })], {
      align: AlignmentType.CENTER, px: 30, lh: 1.3, before: dense ? 10 : 18, indent: { left: 18 * PX }
    }));
    children.push(pr([tx('', { px: 2 })], { px: 8, lh: 1,
      border: { bottom: { style: BorderStyle.THICK_THIN_SMALL_GAP || BorderStyle.DOUBLE, size: 12, color: C.accent, space: 0 } } }));

    // 3. 甲 · 乙 (사명 아래 밑줄 · 주소 · TEL/FAX)
    var pG = 24 * PX, pW = Math.round((CW - pG) / 2), pW2 = CW - pW - pG;
    function partyCell(p, w) {
      return cell([
        pr([tx(p.label, { px: 11, bold: true, color: C.accent, cs: 15 })], { px: 11 }),
        pr([tx(p.name, { px: v.nameSize, bold: true })], { px: 15, before: 4, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.ink, space: 2 } } })
      ].concat(p.lines.map(function (l, i) { return pr([tx(l, { color: C.addr })], { before: i ? 0 : 5 }); })), w);
    }
    children.push(gap(dense ? 10 : 16));
    children.push(tbl([pW, pG, pW2], [new TableRow({ children: [partyCell(v.parties[0], pW), cell([pr([tx('')])], pG), partyCell(v.parties[1], pW2)] })]));

    // 4. 문구
    children.push(pr([tx(v.clause)], { before: dense ? 10 : 14 }));
    children.push(gap(dense ? 6 : 10));

    // 5. 契約金額（税込） 테두리 박스
    var aL = Math.round(CW * 0.45), aR = CW - aL, AB = bd(C.accent, 9), apad = dense ? 6 : 9;
    children.push(tbl([aL, aR], [new TableRow({ children: [
      cell([pr([tx(v.amountLabel, { bold: true, cs: 27 })])], aL, { va: VerticalAlign.CENTER, mar: [apad, 0, apad, 16], borders: { top: AB, bottom: AB, left: AB, right: nob() } }),
      cell([pr([tx(v.amount, { font: SERIF_W, px: 24, bold: true, color: C.accent })], { px: 24, lh: 1.25, align: AlignmentType.RIGHT })], aR, { va: VerticalAlign.CENTER, mar: [apad, 16, apad, 0], borders: { top: AB, bottom: AB, left: nob(), right: AB } })
    ] })]));
    children.push(gap(dense ? 8 : 12));

    // 6. 품목 표 (머리 남색 · 合計 굵게)
    var cw = [36, 0, 84, 52, 78, 120, 96].map(function (x) { return x * PX; });
    cw[1] = CW - cw.reduce(function (a, b) { return a + b; }, 0);
    var AL = { c: AlignmentType.CENTER, l: AlignmentType.LEFT, r: AlignmentType.RIGHT };
    var py = dense ? 3 : 6, hpy = dense ? 4 : 6;
    var headRow = new TableRow({ tableHeader: true, children: ITEM_HEAD.map(function (h, i) {
      var HB = bd(C.accent, 4);           // 같은 남색 테두리 = PDF 에서 칸 사이 흰 이음매 안 보이게
      return cell([pr([tx(h[0], { color: WHITE })], { align: AL[h[1]] })], cw[i], { bg: C.accent, va: VerticalAlign.CENTER, mar: [hpy, 6, hpy, 6],
        borders: { top: HB, bottom: HB, left: HB, right: HB } });
    }) });
    function itemRow(cells, last) {
      var bb = last ? bd(C.ink, 9) : bd(C.rule, 6);
      return new TableRow({ children: cells.map(function (t, i) {
        return cell([pr([tx(t, { bold: last })], { align: AL[ITEM_HEAD[i][1]] })], cw[i], { va: VerticalAlign.CENTER, mar: [py, 6, py, 6],
          borders: { top: nob(), left: nob(), right: nob(), bottom: bb } });
      }) });
    }
    children.push(tbl(cw, [headRow].concat(v.rows.map(function (r) { return itemRow(r, false); }), [itemRow(v.sum, true)])));

    // 7. 오른쪽 작은 합계 표
    var tW = 260 * PX, tL = 110 * PX, tR = tW - tL;
    children.push(gap(dense ? 4 : 6));
    children.push(tbl([tL, tR], v.totals.map(function (t, i) {
      var last = i === v.totals.length - 1;
      var b = { top: last ? bd(C.ink, 6) : nob(), bottom: nob(), left: nob(), right: nob() };
      return new TableRow({ children: [
        cell([pr([tx(t[0], { color: last ? C.ink : C.sub, bold: last })])], tL, { borders: b, mar: [last ? 4 : 3, 12, 3, 0] }),
        cell([pr([tx(t[1], { bold: last })], { align: AlignmentType.RIGHT })], tR, { borders: b, mar: [last ? 4 : 3, 0, 3, 0] })
      ] });
    }), { indent: CW - tW }));

    // 8. 조건 칸 (前金 계약 = 支払条件 아래 前金 줄)
    var kL = 88 * PX, kR = CW - kL, k1 = dense ? 6 : 10, kB = dense ? 2 : 4;
    children.push(gap(dense ? 6 : 10));
    children.push(tbl([kL, kR], v.conditions.map(function (c, i) {
      var b = { top: i === 0 ? bd(C.rule, 6) : nob(), bottom: nob(), left: nob(), right: nob() };
      var val = [pr([tx(c.value)])];
      if (c.adv) val.push(pr([tx(c.adv[0])]));
      return new TableRow({ children: [
        cell([pr([tx(c.label, { color: C.sub })])], kL, { borders: b, mar: [i === 0 ? k1 : 0, 0, kB, 0] }),
        cell(val, kR, { borders: b, mar: [i === 0 ? k1 : 0, 0, kB, 0] })
      ] });
    })));

    // 9. 備考 (1.6) · 特記事項 (1) — 10.5px = 본문 12px 보다 작게
    var bG = 20 * PX, bL = Math.round((CW - bG) * 1.6 / 2.6), bR = CW - bG - bL, SM = 10.5;
    function colHead(t) {
      return pr([tx(t, { px: SM, bold: true, color: C.accent })], { px: SM, after: 5, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.accent, space: 1 } } });
    }
    function smallLines(t, color, lh) {        // '\n' = 같은 단락 안 줄 바꿈
      var L = String(t).split('\n');
      return pr(L.map(function (ln, i) { return tx(ln, { px: SM, color: color, br: i > 0 }); }), { px: SM, lh: lh });
    }
    children.push(gap(dense ? 8 : 12));
    children.push(tbl([bL, bG, bR], [new TableRow({ children: [
      cell([colHead('備考')].concat(v.biko.map(function (t) { return smallLines(t, C.addr, dense ? 1.4 : 1.5); })), bL),
      cell([pr([tx('')])], bG),
      cell([colHead('特記事項')].concat(v.tokki.map(function (t) { return smallLines(t, C.ink, dense ? 1.45 : 1.55); })), bR)
    ] })]));

    // 10. 서명 + 11. ✦ — R32: 쪽 아래에 붙임 (미리보기 margin-top:auto 와 같게)
    //   Word 에는 「아래 붙이기」 가 없음 → 떠 있는 표 (w:tblpPr · vertAnchor=margin · tblpYSpec=bottom) = 표 아래 끝이 아래 여백 선에 붙음
    //   본문이 길어 겹치면 Word 가 본문을 표 위로 비켜 감 (tblOverlap=never · 위 간격 topFromText) → 1쪽 넘는지는 시험 (r32_check) 이 셈
    var sH = dense ? 46 : 54, stH = dense ? 52 : 60, sW = imgW(assets.sign, sH, 816 / 435);
    var TOPB = { top: bd(C.ink, 6), bottom: nob(), left: nob(), right: nob() };
    var iL = Math.round(pW * 0.6), iR = pW - iL;
    var inner = tbl([iL, iR], [new TableRow({ children: [
      cell([pr([tx('署名', { px: 11, color: C.sub })], { px: 11 })], iL, { va: VerticalAlign.BOTTOM }),
      cell([pr([tx('㊞', { px: 40, color: C.ph })], { px: 40, lh: 1.1, align: AlignmentType.RIGHT })], iR, { va: VerticalAlign.BOTTOM })
    ] })]);
    var FLOAT = {
      horizontalAnchor: (lib.TableAnchorType || {}).MARGIN || 'margin', relativeHorizontalPosition: (lib.RelativeHorizontalPosition || {}).LEFT || 'left',
      verticalAnchor: (lib.TableAnchorType || {}).MARGIN || 'margin', relativeVerticalPosition: (lib.RelativeVerticalPosition || {}).BOTTOM || 'bottom',
      topFromText: Math.round((dense ? 10 : 18) * PX), bottomFromText: 0, leftFromText: 0, rightFromText: 0,
      overlap: (lib.OverlapType || {}).NEVER || 'never'
    };
    children.push(tbl([pW, pG, pW2], [
      new TableRow({ children: [
        cell([pr([tx(v.sign[0].label, { px: 11, color: C.sub })], { px: 11 }), pr([tx(v.sign[0].name, { bold: true })], { before: 2 }),
          gap(dense ? 4 : 10), inner, gap(1)], pW, { borders: TOPB, mar: [6, 0, 0, 0] }),
        cell([pr([tx('')])], pG),
        cell([pr([tx(v.sign[1].label, { px: 11, color: C.sub })], { px: 11 }), pr([tx(v.sign[1].name, { bold: true })], { before: 2 }),
          pr([new ImageRun({ data: assets.sign, transformation: { width: sW, height: sH } }), tx('　', { px: 6 }),
            new ImageRun({ data: assets.stamp, transformation: { width: stH, height: stH } })], { img: true, before: 2 })], pW2, { borders: TOPB, mar: [6, 0, 0, 0] })
      ] }),
      new TableRow({ children: [
        cell([pr([tx(POWERED, { px: 10, color: C.foot })], { px: 10, align: AlignmentType.RIGHT, before: dense ? 6 : 10 })], CW, { colSpan: 3 })
      ] })
    ], { float: FLOAT }));
    children.push(pr([tx('', { px: 2 })], { px: 1, lh: 1 }));     // 떠 있는 표가 붙는 마지막 단락 (높이 1px)

    return new lib.Document({
      creator: 'LEENAI CONTRACT_TOOL v3 doc.js v' + VERSION,
      title: '売買契約書 ' + m.contractNo,
      styles: { default: { document: { run: { font: SANS_W, size: hp(12) } } } },
      sections: [{ properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MT, right: MX, bottom: MB, left: MX, header: 0, footer: 0 } } }, children: children }]
    });
  }

  /** toDocxBytes(model, assets, lib) v0.1 → Promise<Uint8Array> */
  function toDocxBytes(m, assets, lib) {
    lib = lib || (root && root.docx);
    var doc = renderDocx(m, assets, lib);
    return lib.Packer.toBlob(doc).then(function (blob) { return blob.arrayBuffer(); })
      .then(function (ab) { return new Uint8Array(ab); });
  }

  var API = {
    VERSION: VERSION, POWERED: POWERED, TEXT: TEXT,
    buildContractModel: buildContractModel, checkContractModel: checkContractModel,
    splitByAdvance: splitByAdvance, renderHtml: renderHtml, renderDocx: renderDocx, toDocxBytes: toDocxBytes,
    priceText: priceText,
    _payPct: payPct, _lineAmount: lineAmount, _viewA: viewA, _jdate: jdate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.LEENAI_DOC = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
