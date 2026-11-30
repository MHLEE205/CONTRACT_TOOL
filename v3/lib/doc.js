/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/doc.js v0.4 (A-01 R6 v0.1 · R7 v0.2 古着 문구 = 설계서 부록 D-3 · R8 v0.3 품목 5행 이상 = 표 여백 줄임 (A4 1쪽) · R25 v0.4 D-12 ③ 고정 문구 ％ 전각 하나로 · ④ 備考 ４ 두 줄 · 2026-11-30)
 *
 * 계약서 (売買契約書) 서류 부품:
 *   buildContractModel(input)        입력 → 문서 모델 (계산 · 문구 채우기)
 *   checkContractModel(model)        모델 → 경고 목록 [{code, msg}]
 *   splitByAdvance(input, numbers)   前金率 이 다른 품목 → 계약 여러 장 (KP1 / KP2 꼴)
 *   renderHtml(model)                화면 미리보기 HTML (흰 바탕 고정)
 *   renderDocx(model, assets, lib)   Word (docx@8.5.0 · A-02 v7 디자인) → docx.Document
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

  var VERSION = '0.4';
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

  /** renderHtml(model) v0.1 — 목업 ② 계약서 부분 모양 · 흰 바탕 · 검은 글자 고정 */
  function renderHtml(m) {
    var td = 'border:1px solid #999;padding:4px';
    var rows = m.items.map(function (d) {
      return '<tr><td style="' + td + ';text-align:center">' + d.no + '</td>' +
        '<td style="' + td + '">' + esc(d.name) + '</td>' +
        '<td style="' + td + ';text-align:right">' + comma(d.qtyKg) + ' (' + comma(d.count) + '本)</td>' +
        '<td style="' + td + ';text-align:right">' + esc(d.price) + '</td>' +
        '<td style="' + td + '">' + esc(d.condition) + '</td>' +
        '<td style="' + td + ';text-align:right">' + comma(d.amount) + '</td></tr>';
    }).join('');
    var b = m.buyer, s = m.seller;
    var cond = m.conditions.map(function (c) {
      var hi = c[0] === '支払条件' && m.advance ? ' style="background:#e8f6ea;font-weight:700"' : '';
      return '<span>' + esc(c[0]) + ':</span><span' + hi + '>' + esc(c[1]) + '</span>';
    }).join('');
    return '' +
      '<div class="ln-doc" data-doc-version="' + VERSION + '" style="width:100%;max-width:720px;background:#ffffff;color:#1b1b1b;font-family:\'Meiryo\',\'Noto Sans JP\',sans-serif;padding:36px 40px;box-sizing:border-box;font-size:12px;line-height:1.6">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px">' +
      '<div style="font-size:11px">' + esc(b.name) + '<br>TEL: ' + esc(b.tel) + ' FAX: ' + esc(b.fax) + '</div>' +
      '<div style="font-size:11px;text-align:right">日付: ' + esc(m.contractDate) + '<br>契約番号: <b class="ln-no">' + esc(m.contractNo) + '</b><br>Revise 日付: ' + (esc(m.reviseDate) || '—') + '</div></div>' +
      '<h2 style="text-align:center;font-size:22px;letter-spacing:8px;margin:14px 0 16px">売買契約書</h2>' +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;font-size:11px">' +
      '<div><b>甲 (売主)</b><br>' + esc(s.name) + '<br>' + esc(s.address) + '<br>TEL ' + esc(s.tel) + ' FAX ' + esc(s.fax) + '</div>' +
      '<div><b>乙 (買主)</b><br>' + esc(b.name) + '<br>' + esc((b.zip ? '〒' + b.zip + ' ' : '') + b.address) + '<br>TEL ' + esc(b.tel) + ' FAX ' + esc(b.fax) + '</div></div>' +
      '<p style="margin:14px 0 6px">' + esc(m.clause) + '</p>' +
      (m.advance ? '<p class="ln-adv" style="margin:0 0 10px;padding:6px 10px;background:#fff4d6;border:1px dashed #c08a00">' + esc(m.advance.line) + '</p>' : '') +
      '<table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr style="background:#f0f0f0">' +
      ['No.', '品名', '数量 (KG)', '単価 (税抜)', '条件', '金額 (JPY)'].map(function (h) { return '<th style="' + td + '">' + h + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows +
      '<tr><td style="' + td + '" colspan="2"><b>合計</b></td><td class="ln-qty" style="' + td + ';text-align:right;background:#e8f6ea"><b>' + comma(m.totalQty) + ' (' + comma(m.totalCount) + '本)</b></td>' +
      '<td style="' + td + '" colspan="2">税抜 / 消費税(10％) / 税込</td><td class="ln-sum" style="' + td + ';text-align:right">' + comma(m.subtotal) + '<br>' + comma(m.tax) + '<br><b>' + comma(m.total) + '</b></td></tr>' +
      '</tbody></table>' +
      '<div style="display:grid;grid-template-columns:90px minmax(0,1fr);gap:2px 8px;margin-top:10px;font-size:11px">' + cond + '</div>' +
      '<div style="margin-top:6px;font-size:10.5px">' + m.notesRight.map(function (l) { return esc(l) || '&nbsp;'; }).join('<br>') + '</div>' +
      '<p style="margin:10px 0 2px;font-size:11px"><b>＜備考＞</b></p>' +
      '<p style="margin:0;font-size:10.5px;line-height:1.5">' + m.biko.map(function (t) { return esc(t).replace(/\n/g, '<br>'); }).join('<br>') + '</p>' +
      (m.tokki ? '<p style="margin:8px 0 2px;font-size:11px"><b>＜特記事項＞</b></p><p style="margin:0;font-size:10.5px">' + esc(m.tokki) + '</p>' : '') +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:18px;font-size:11px">' +
      '<div>' + esc(b.name) + '<br>' + esc(b.rep) + ' <span style="display:inline-block;width:36px;height:36px;border:2px solid #c0392b;border-radius:50%;vertical-align:middle;color:#c0392b;font-size:9px;text-align:center;line-height:32px">印</span></div>' +
      '<div>' + esc(s.name) + '<br><span style="color:#777">(署名)</span></div></div>' +
      '<p style="margin:16px 0 0;font-size:9px;color:#777;text-align:right">' + POWERED + '</p>' +
      '</div>';
  }

  /**
   * renderDocx(model, assets, lib) v0.1 — A-02 CONTRACT_SEND a02-v2.2-final index.html:887-1125 buildContractDoc 의 v7 디자인
   * assets = {logo, sign, stamp} (Uint8Array · 레포 밖에서 읽음) · lib = window.docx (docx@8.5.0)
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

    var BLACK = '1A1A1A', DGRAY = '4A4A4A', MGRAY = '888888', LGRAY = 'F5F5F5', XLGRAY = 'EBEBEB',
      BORDER = 'D1D5DB', WHITE = 'FFFFFF', HILITE = 'E8F6EA', ADVBG = 'FFF4D6';
    var PAGE_W = 11906, PAGE_H = 16838, MARGIN = 680, CW = PAGE_W - MARGIN * 2;

    function bd(c, s) { return { style: BorderStyle.SINGLE, size: s || 4, color: c || BORDER }; }
    function nob() { return { style: BorderStyle.NONE, size: 0, color: WHITE }; }
    var NOB = { top: nob(), bottom: nob(), left: nob(), right: nob(), insideHorizontal: nob(), insideVertical: nob() };
    function tx(t, o) {
      o = o || {};
      return new TextRun({ text: String(t == null ? '' : t), font: 'Meiryo', size: o.size || 16, bold: !!o.bold, color: o.color || BLACK });
    }
    function pr(ch, o) {
      o = o || {};
      var p = { children: ch, spacing: Object.assign({ before: 0, after: 0 }, o.spacing || {}) };
      if (o.alignment) p.alignment = o.alignment;
      if (o.shading) p.shading = o.shading;
      if (o.border) p.border = o.border;
      return new Paragraph(p);
    }
    function ep(h) { return pr([tx('', { size: h || 2 })]); }
    function mkC(ch, w, o) {
      o = o || {};
      return new TableCell({
        children: ch, width: w ? { size: w, type: WidthType.DXA } : undefined,
        shading: o.bg ? { fill: o.bg, type: ShadingType.CLEAR } : undefined,
        borders: o.borders || NOB, verticalAlign: o.va || VerticalAlign.CENTER,
        margins: { top: 50, bottom: 50, left: 120, right: 120 }, columnSpan: o.span || 1
      });
    }
    function tbl(cw, rows, borders) {
      return new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: cw, rows: rows, borders: borders || NOB });
    }
    var b = m.buyer, s = m.seller;
    var children = [];

    // 여백 = A-02 보다 조금 좁힘 (前金 줄 · 合計 줄 · 備考７ 이 늘어도 A4 1쪽 · R6 Word 변환으로 확인)
    // 1. 머리 (로고 · 日付 · 契約番号 · Revise)
    var hL = Math.round(CW * 0.5), hR = CW - hL;
    var head = [
      pr([tx('日　　付：', { size: 15, color: MGRAY }), tx(m.contractDate, { size: 15, bold: true })], { alignment: AlignmentType.RIGHT, spacing: { after: 40 } }),
      pr([tx('契約番号：', { size: 15, color: MGRAY }), tx(m.contractNo, { size: 15, bold: true })], { alignment: AlignmentType.RIGHT, spacing: { after: 40 } })
    ];
    if (m.reviseDate) head.push(pr([tx('Revise 日付：', { size: 15, color: MGRAY }), tx(m.reviseDate, { size: 15, bold: true })], { alignment: AlignmentType.RIGHT, spacing: { after: 60 } }));
    children.push(tbl([hL, hR], [new TableRow({ children: [
      mkC([pr([new ImageRun({ data: assets.logo, transformation: { width: 210, height: 55 } })], { spacing: { after: 40 } })], hL),
      mkC(head, hR)
    ] })], Object.assign({}, NOB, { bottom: bd(BORDER, 6) })));

    // 2. 제목
    children.push(pr([tx('売　買　契　約　書', { size: 32, bold: true, color: WHITE })], {
      alignment: AlignmentType.CENTER, spacing: { before: 80, after: 80 }, shading: { fill: BLACK, type: ShadingType.CLEAR }
    }));

    // 3. 甲 · 乙
    var pW = Math.round((CW - 160) / 2);
    function party(badge, role, name, lines, bg) {
      return mkC([
        pr([tx(badge + '（' + role + '）', { size: 14, bold: true, color: WHITE })], { spacing: { before: 40, after: 40 }, shading: { fill: bg, type: ShadingType.CLEAR } }),
        pr([tx(name, { size: 19, bold: true })], { spacing: { before: 40, after: 25 } })
      ].concat(lines.map(function (l) { return pr([tx(l, { size: 13, color: DGRAY })], { spacing: { after: 18 } }); })).concat([ep(4)]),
      pW, { bg: LGRAY, va: VerticalAlign.TOP, borders: { top: bd(bg, 10), bottom: bd(BORDER, 4), left: bd(BORDER, 4), right: bd(BORDER, 4) } });
    }
    children.push(tbl([pW, 160, pW], [new TableRow({ children: [
      party('甲', '売主', s.name, [s.address, 'TEL: ' + s.tel + '　FAX: ' + s.fax].filter(Boolean), BLACK),
      mkC([ep()], 160),
      party('乙', '買主', b.name, [(b.zip ? '〒' + b.zip + ' ' : '') + b.address, 'TEL: ' + b.tel + '　FAX: ' + b.fax], DGRAY)
    ] })]));
    children.push(pr([tx(m.clause, { size: 15, color: MGRAY })], { spacing: { before: 80, after: 60 } }));

    // 3-1. 前金 줄 (있을 때만 · 옛 판에는 없음 → 목업 ② · KOKUSAI 사례)
    if (m.advance) {
      children.push(pr([tx(m.advance.line, { size: 15, bold: true })], {
        spacing: { before: 0, after: 60 }, shading: { fill: ADVBG, type: ShadingType.CLEAR }
      }));
    }

    // 4. 품목 표 (행 수 제한 없음 · 옛 판 slice(0,6) 안 옮김) + 合計 줄 (실제 합)
    var cNo = 400, cNm = 3000, cQty = 1900, cCnt = 900, cPrc = 950, cCnd = 1700;
    var cAmt = CW - cNo - cNm - cQty - cCnt - cPrc - cCnd;
    var rowBd = { top: nob(), bottom: bd(BORDER, 2), left: nob(), right: nob() };
    var hdrBd = { top: bd(BLACK, 10), bottom: bd(DGRAY, 6), left: nob(), right: nob() };
    // v0.3 (R8): 품목 5행 이상이면 표 칸 위아래 여백 · 쪽 위아래 여백 · 서명 그림을 줄여 A4 1쪽에 맞춤
    //   (6행 + 前金 에서 ✦ 줄이 2쪽으로 넘쳤음 · Word 변환으로 확인) · 4행 이하는 v0.2 그대로
    var dense = m.items.length >= 5, padY = dense ? 15 : 45, padT = dense ? 20 : 35, padH = dense ? 50 : 80;
    var marginY = dense ? 450 : MARGIN, signH = dense ? 56 : 70, stampW = dense ? 56 : 68;
    function hC(t, w, a) {
      return new TableCell({ children: [pr([tx(t, { size: 15, bold: true })], { alignment: a || AlignmentType.CENTER })],
        width: { size: w, type: WidthType.DXA }, shading: { fill: LGRAY, type: ShadingType.CLEAR }, borders: hdrBd,
        margins: { top: padH, bottom: padH, left: 100, right: 100 } });
    }
    function dC(t, w, a, bg, c, bold) {
      return new TableCell({ children: [pr([tx(t, { size: 15, color: c || BLACK, bold: bold })], { alignment: a || AlignmentType.LEFT })],
        width: { size: w, type: WidthType.DXA }, shading: { fill: bg || WHITE, type: ShadingType.CLEAR }, borders: rowBd,
        margins: { top: padY, bottom: padY, left: 100, right: 100 } });
    }
    var itemRows = m.items.map(function (d, i) {
      var bg = i % 2 ? XLGRAY : WHITE;
      return new TableRow({ children: [
        dC(String(d.no), cNo, AlignmentType.CENTER, bg, MGRAY),
        dC(d.name, cNm, AlignmentType.LEFT, bg),
        dC(comma(d.qtyKg) + ' KG', cQty, AlignmentType.RIGHT, bg),
        dC(comma(d.count) + '本', cCnt, AlignmentType.CENTER, bg),
        dC('¥' + d.price, cPrc, AlignmentType.RIGHT, bg),
        dC(d.condition, cCnd, AlignmentType.CENTER, bg),
        dC(yen(d.amount), cAmt, AlignmentType.RIGHT, bg, DGRAY)
      ] });
    });
    var sumRow = new TableRow({ children: [
      dC('', cNo, AlignmentType.CENTER, HILITE),
      dC('合計', cNm, AlignmentType.LEFT, HILITE, BLACK, true),
      dC(comma(m.totalQty) + ' KG', cQty, AlignmentType.RIGHT, HILITE, BLACK, true),
      dC(comma(m.totalCount) + '本', cCnt, AlignmentType.CENTER, HILITE, BLACK, true),
      dC('', cPrc, AlignmentType.RIGHT, HILITE),
      dC('', cCnd, AlignmentType.CENTER, HILITE),
      dC(yen(m.subtotal), cAmt, AlignmentType.RIGHT, HILITE, BLACK, true)
    ] });
    children.push(tbl([cNo, cNm, cQty, cCnt, cPrc, cCnd, cAmt], [new TableRow({ children: [
      hC('No', cNo), hC('品名', cNm, AlignmentType.LEFT), hC('数量(KG)', cQty), hC('本数', cCnt),
      hC('単価', cPrc), hC('条件', cCnd), hC('金額(JPY)', cAmt)
    ] })].concat(itemRows, [sumRow])));

    // 5. 税抜 · 税 · 税込
    var totW = Math.round(CW * 0.35), tLW = Math.round(totW * 0.52), tRW = totW - tLW;
    function tRow(lbl, val, dark) {
      var cell = function (t, w, sz, c) {
        return new TableCell({ children: [pr([tx(t, { size: sz, color: dark ? WHITE : c, bold: dark })], { alignment: AlignmentType.RIGHT })],
          width: { size: w, type: WidthType.DXA }, shading: { fill: dark ? BLACK : 'FAFAFA', type: ShadingType.CLEAR },
          borders: { top: nob(), bottom: bd(BORDER, 2), left: nob(), right: nob() }, margins: { top: padT, bottom: padT, left: 100, right: 100 } });
      };
      return new TableRow({ children: [cell(lbl, tLW, 14, MGRAY), cell(val, tRW, dark ? 16 : 15, BLACK)] });
    }
    children.push(new Table({ width: { size: totW, type: WidthType.DXA }, columnWidths: [tLW, tRW], borders: NOB,
      indent: { size: CW - totW, type: WidthType.DXA },
      rows: [tRow('税抜き', yen(m.subtotal)), tRow('消費税(10％)', yen(m.tax)), tRow('税込み', yen(m.total), true)] }));
    if (m.advance) {
      children.push(pr([tx('前金 ' + m.advance.pct + '％（税込）：' + yen(m.advance.amount), { size: 14, bold: true, color: DGRAY })],
        { alignment: AlignmentType.RIGHT, spacing: { before: 40, after: 0 } }));
    }

    // 6. 조건 (왼쪽) · 韓国向け · 写真お送り先 (오른쪽)
    var cLW = Math.round(CW * 0.62), cRW = CW - cLW;
    var cLines = m.conditions.map(function (c) {
      return pr([tx(c[0] + '：', { size: 15, bold: true }), tx(c[1], { size: 15, color: DGRAY })], { spacing: { after: 14 } });
    });
    var rLines = m.notesRight.map(function (l) {
      var head2 = l.indexOf('＊') === 0;
      return pr([tx(l, { size: head2 ? 15 : 14, bold: head2, color: head2 ? BLACK : DGRAY })], { spacing: { after: 18 } });
    });
    children.push(tbl([cLW, cRW], [new TableRow({ children: [
      mkC([ep(4)].concat(cLines, [ep(4)]), cLW, { bg: 'FAFAFA', va: VerticalAlign.TOP }),
      mkC([ep(4)].concat(rLines, [ep(4)]), cRW, { bg: 'F9F9F9', va: VerticalAlign.TOP })
    ] })], Object.assign({}, NOB, { top: bd(BORDER, 6), bottom: bd(BORDER, 4), left: bd(BORDER, 4), right: bd(BORDER, 4), insideVertical: bd(BORDER, 4) })));

    // 7. 備考 · 特記事項
    var bLW = Math.round(CW * 0.58), bRW = CW - bLW;
    function bikoRuns(t) {                 // '\n' → 같은 단락 안 줄 바꿈 (TextRun break)
      return String(t).split('\n').map(function (ln, i) {
        return new TextRun({ text: ln, font: 'Meiryo', size: 14, color: DGRAY, break: i ? 1 : 0 });
      });
    }
    children.push(tbl([bLW, bRW], [new TableRow({ children: [
      mkC([pr([tx('＜備考＞', { size: 15, bold: true })], { spacing: { before: 50, after: 20 } })]
        .concat(m.biko.map(function (t) { return pr(bikoRuns(t), { spacing: { after: 4 } }); }), [ep(4)]),
        bLW, { va: VerticalAlign.TOP }),
      mkC([pr([tx('＜特記事項＞', { size: 15, bold: true })], { spacing: { before: 50, after: 20 } }),
        pr([tx(m.tokki, { size: 14, color: DGRAY })], { spacing: { after: 10 } }), ep(4)],
        bRW, { va: VerticalAlign.TOP, borders: { top: nob(), bottom: nob(), left: bd(BORDER, 4), right: nob() } })
    ] })], Object.assign({}, NOB, { bottom: bd(BORDER, 4), left: bd(BORDER, 4), right: bd(BORDER, 4) })));

    // 8. 서명란 (甲 = 빈칸 · 乙 = 대표자 + 서명 + 도장) — 甲 빈 줄은 ep(4) (A-02 ep(80) 은 前金 줄 · 合計 줄이 늘면 ✦ 가 2쪽으로 넘침 · 줄 높이는 乙 이미지가 정함)
    function signBlock(badge, role, name, hasSign) {
      return mkC([
        pr([tx(badge + '（' + role + '）', { size: 14, bold: true, color: WHITE })], { spacing: { before: 40, after: 40 }, shading: { fill: badge === '甲' ? BLACK : DGRAY, type: ShadingType.CLEAR } }),
        pr([tx(name, { size: 19, bold: true })], { spacing: { before: 40, after: 16 } })
      ].concat(hasSign ? [
        pr([tx(b.rep, { size: 14, color: DGRAY })], { spacing: { after: 20 } }),
        pr([new ImageRun({ data: assets.sign, transformation: { width: Math.round(130 * signH / 70), height: signH } }),
          new ImageRun({ data: assets.stamp, transformation: { width: stampW, height: stampW } })], { alignment: AlignmentType.LEFT, spacing: { after: 10 } })
      ] : [ep(4)]).concat([ep(4)]), pW, { va: VerticalAlign.TOP });
    }
    children.push(tbl([pW, 160, pW], [new TableRow({ children: [
      signBlock('甲', '売主', s.name, false), mkC([ep()], 160), signBlock('乙', '買主', b.name, true)
    ] })]));

    // 9. ✦
    children.push(pr([tx(POWERED, { size: 12, color: 'BBBBBB' })], {
      alignment: AlignmentType.RIGHT, border: { top: { style: BorderStyle.SINGLE, size: 2, color: 'EEEEEE' } }, spacing: { before: 60 }
    }));

    return new lib.Document({
      creator: 'LEENAI CONTRACT_TOOL v3 doc.js v' + VERSION,
      title: '売買契約書 ' + m.contractNo,
      sections: [{ properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: marginY, right: MARGIN, bottom: marginY, left: MARGIN } } }, children: children }]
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
    _payPct: payPct, _lineAmount: lineAmount
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.LEENAI_DOC = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
