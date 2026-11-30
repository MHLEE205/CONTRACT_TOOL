/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — test/doc.test.js v0.4 (A-01 R6 · R25 ③④ 시험 2 · R31 디자인 A 시험 6 · R32 単価 · 前金 한 줄 · 서명 아래 시험 5) — lib/doc.js 시험 (의존 없음)
 * 브라우저: doc_test.html 이 runDocTests(LEENAI_DOC, fixtures) 를 부름 (node 가 이 PC 에 없어 Playwright 로 돌림)
 * node:    node doc.test.js  (fixtures/contracts_r6.json 을 읽음 · node 있을 때)
 */
(function (root) {
  'use strict';

  function esc0(s) {                     // renderHtml 의 esc 와 같은 꼴 (미리보기 글자 찾기용)
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function runDocTests(D, fx) {
    var results = [];
    function t(name, fn) {
      try { fn(); results.push({ name: name, ok: true }); }
      catch (e) { results.push({ name: name, ok: false, err: String(e && (e.message || e.msg) || e) }); }
    }
    function eq(a, b, what) {
      if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(what + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
    }
    function n(v) { return v == null ? null : Number(String(v).replace(/,/g, '')); }   // 기대값 '12,647,500' → 숫자
    function codes(ws) { return ws.map(function (w) { return w.code; }); }
    function codesNP(ws) { return codes(ws).filter(function (c) { return c !== 'PRICE_DECIMALS'; }); }   // R32: 가명 c2 単価 18.75 · 12.15 경고 빼고 봄

    // 케이스 → 계약 입력 목록 (① 은 率 별로 나눔)
    function inputsOf(c) {
      var inp = JSON.parse(JSON.stringify(c.input));
      inp.buyer = fx.buyer;
      return c.split ? D.splitByAdvance(inp, c.split) : [inp];
    }

    fx.cases.forEach(function (c) {
      var inputs;
      t(c.id + ' 계약 수', function () { inputs = inputsOf(c); eq(inputs.length, c.expect.length, '계약 수'); });
      (inputs || []).forEach(function (inp, i) {
        var ex = c.expect[i], m = D.buildContractModel(inp), w = D.checkContractModel(m);
        var p = c.id + '#' + (i + 1) + ' ';
        t(p + '契約番号', function () { eq(m.contractNo, ex.contractNo, '契約番号'); });
        t(p + '数量 합계 = 실제 합', function () { eq([m.totalQty, m.totalCount], [n(ex.totalQty), ex.totalCount], '数量 · 本数'); });
        t(p + '税抜 · 税 · 税込', function () { eq([m.subtotal, m.tax, m.total], [n(ex.subtotal), n(ex.tax), n(ex.total)], '金額'); });
        t(p + '税 = floor(税抜 × 0.10)', function () { eq(m.tax, Math.floor(m.subtotal * 0.1 + 1e-9), '税'); });
        t(p + '前金', function () {
          eq(m.advance ? m.advance.pct : null, ex.advancePct, '前金率');
          eq(m.advance ? m.advance.amount : null, n(ex.advanceAmount), '前金額');
          if (m.advance) eq(m.advance.amount, Math.floor(m.total * m.advance.pct / 100), '前金額 = floor(税込×率)');
        });
        t(p + '점검 경고', function () { eq(codes(w), ex.warn, '경고'); });
        if (ex.notes) t(p + '알림 (10kg 버림)', function () { eq(m.notes.map(function (n) { return n.code; }), ex.notes, '알림'); });
        if (ex.ports) t(p + '港 = 행마다', function () {
          eq(m.items.map(function (d) { return d.port; }), ex.ports, '港');
          m.items.forEach(function (d) { if (d.condition.indexOf(d.port) !== 0) throw new Error(d.no + '行 条件 ' + d.condition); });
        });
        t(p + 'HTML 글자', function () {
          var h = D.renderHtml(m);
          [m.contractNo, m.total.toLocaleString('ja-JP'), D.POWERED].forEach(function (s) {
            if (h.indexOf(s) < 0) throw new Error('HTML 에 없음: ' + s);
          });
          if (m.advance && h.indexOf(m.advance.amount.toLocaleString('ja-JP')) < 0) throw new Error('HTML 前金額 없음');
          if (m.kind === 'kosi' && h.indexOf('７．重量は10kg単位（10kg未満切り捨て）') < 0) throw new Error('古紙 備考７ 없음');
          if (m.kind === 'furugi' && h.indexOf('４．重量は10kg単位（10kg未満切り捨て）') < 0) throw new Error('古着 備考４ 없음');
        });
      });
    });

    // R7 — 古着 문구 = 설계서 부록 D-3 (자리 표시 없어짐)
    t('古着 문구 = 부록 D-3 (納入条件 · 梱包 · 向け先 · 備考 5줄 · 照合待ち 0)', function () {
      var F = D.TEXT.furugi;
      eq(F.delivery, '水分12％以下、規格外品2％以下、禁忌品2％以下', '納入条件');   // R25 D-12 ③ ％ 전각
      eq(F.packing, '輸出用ベール(BALES)', '梱包');
      eq(F.destination, 'マレーシア、韓国向け', '向け先');
      eq(F.biko.length, 5, '備考 줄 수');
      eq(F.biko[3], '４．重量は10kg単位（10kg未満切り捨て）にて計算いたします。', '備考４');
      if (JSON.stringify(D.TEXT).indexOf('照合待ち') >= 0) throw new Error('照合待ち 남음');
      eq(D.TEXT.kosi.biko[6], '７．重量は10kg単位（10kg未満切り捨て）にて計算いたします。', '古紙 備考７');
    });

    // R25 — D-12 ③ 계약서 고정 문구 ％ 전각 하나로 · ④ 備考 ４ 두 줄
    t('R25 ③ 고정 문구 반각 % 0 (古紙 · 古着 · 미리보기 · 前金 줄)', function () {
      var bad = [];
      ['kosi', 'furugi'].forEach(function (k) {
        var T = D.TEXT[k];
        [T.delivery, T.packing, T.destination].concat(T.biko).forEach(function (x) { if (x.indexOf('%') >= 0) bad.push(x); });
      });
      if (bad.length) throw new Error('반각 % 남음: ' + bad.join(' / '));
      var inp = JSON.parse(JSON.stringify(fx.cases[1].input)); inp.buyer = fx.buyer; inp.advance = { rate: 90, date: '2026-11-11' };
      inp.paymentTerm = '90％前金、10％翌月15日払い';
      var m = D.buildContractModel(inp), h = D.renderHtml(m);
      if (h.indexOf('消費税（10％）') < 0) throw new Error('미리보기 消費税（10％） 없음');   // R31 디자인 A 라벨 (전각 괄호)
      if (h.indexOf('10%') >= 0) throw new Error('미리보기 반각 10% 남음');
      eq(D.TEXT.kosi.delivery, '湿度12％以下、禁忌品の紙５％以下、禁忌品の紙以外のものは１％以下', '古紙 納入条件');
      eq(D.TEXT.kosi.biko[1], '２．契約量の±10％は、変動可能', '古紙 備考２');
      eq(D.TEXT.furugi.biko[1], '２．契約量の±10％は、変動可能', '古着 備考２');
    });
    t('R25 ④ 古紙 備考 ４ = 두 줄 (줄 바꿈 1 · 미리보기 <br>)', function () {
      var b4 = D.TEXT.kosi.biko[3], L = b4.split('\n');
      eq(L, ['４．コンテナの平均重量を次のように合わせてくださるようお願いいたします。', '　　＊ 全ての品種 ： 25,000kgまで'], '備考４ 줄');
      var inp = JSON.parse(JSON.stringify(fx.cases[1].input)); inp.buyer = fx.buyer;
      var h = D.renderHtml(D.buildContractModel(inp));
      if (h.indexOf('お願いいたします。<br>　　＊ 全ての品種 ： 25,000kgまで') < 0) throw new Error('미리보기 備考４ 줄 바꿈 없음');
      eq(D.TEXT.kosi.biko.length, 7, '古紙 備考 줄 수');
    });

    // R31 — 디자인 A (端正) · PDF 와 미리보기가 같은 viewA 칸
    function inpOf(i, adv) {
      var x = JSON.parse(JSON.stringify(fx.cases[i].input)); x.buyer = fx.buyer;
      if (adv) { x.advance = { rate: 90, date: '2026-11-11' }; x.paymentTerm = '90％前金、10％翌月15日払い'; }
      return x;
    }
    t('R31 모델 변경 0 (御中 · 年月日 은 표시만)', function () {
      var m = D.buildContractModel(inpOf(1));
      if (m.seller.name.indexOf('御中') >= 0) throw new Error('모델 甲 이름에 御中');
      if (!/^\d{4}\/\d{2}\/\d{2}$/.test(m.contractDate)) throw new Error('모델 日付 꼴 바뀜 ' + m.contractDate);
      eq(m.clause, '甲乙は次の通り売買契約を締結する。', '문구');
      eq(m.conditions.map(function (c) { return c[0]; }), ['納入条件', '梱　　包', '出荷期限', '支払条件', '向け先　'], '조건 칸 이름 (모델)');
    });
    t('R31 viewA 칸 (머리 · 甲 御中 · 契約日 年月日 · 金額 박스 · 표 머리 · 합계 3줄)', function () {
      var m = D.buildContractModel(inpOf(1)), v = D._viewA(m);
      eq(v.head.map(function (h) { return h[0]; }), ['契約番号', '契約日', 'Revise'], '머리');
      eq(v.head[1][1], D._jdate(m.contractDate), '契約日');
      if (!/^\d{4}年\d{1,2}月\d{1,2}日$/.test(v.head[1][1])) throw new Error('契約日 꼴 ' + v.head[1][1]);
      eq(v.parties[0].name, m.seller.name + '　御中', '甲 御中');
      eq(v.parties[1].name, m.buyer.name, '乙');
      eq(v.amount, '¥' + m.total.toLocaleString('ja-JP') + ' −', '契約金額');
      eq(v.totals.map(function (x) { return x[0]; }), ['税抜金額', '消費税（10％）', '税込金額'], '합계 표');
      eq(v.rows.length, m.items.length, '품목 행');
      eq(v.sum[1], '合計', '合計 행');
      eq(v.conditions.map(function (c) { return c.label; }), ['納入条件', '梱包', '出荷期限', '支払条件', '向け先'], '조건 칸');
      eq(D._jdate('2026/01/05'), '2026年1月5日', 'jdate');
    });
    t('R31 · R32 前金 = 支払条件 아래 前金 줄 1개 (금액 한 번 · 문구 · 계산 그대로)', function () {
      var m = D.buildContractModel(inpOf(1, true)), v = D._viewA(m);
      var pay = v.conditions.filter(function (c) { return c.label === '支払条件'; })[0];
      eq(pay.adv, [m.advance.line], '前金 줄 1개');
      var h = D.renderHtml(m);
      if (h.indexOf('class="ln-adv"') < 0 || h.indexOf(esc0(m.advance.line)) < 0) throw new Error('미리보기 前金 줄 없음');
      eq((h.match(/ln-adv/g) || []).length, 1, '미리보기 前金 줄 수');
      eq(h.split(m.advance.amount.toLocaleString('ja-JP')).length - 1, 1, '미리보기 前金 금액 나오는 수');
      if (h.indexOf('％（税込）：') >= 0) throw new Error('옛 「前金 NN％（税込）：」 줄 남음');
      eq(D._viewA(D.buildContractModel(inpOf(1))).conditions[3].adv, null, '前金 없으면 줄 없음');
    });
    t('R31 미리보기 = viewA 글자 전부 · 그림 3 (없으면 회색 자리 3)', function () {
      var m = D.buildContractModel(inpOf(0)), v = D._viewA(m);
      var png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      var h = D.renderHtml(m, { logo: png, sign: png, stamp: png });
      var all = [v.title, v.clause, v.amountLabel, v.amount, v.parties[0].name, v.parties[1].name, v.sign[1].name]
        .concat(v.head.map(function (x) { return x[1]; }), v.totals.map(function (x) { return x[1]; }),
          v.rows.reduce(function (a, r) { return a.concat(r); }, []), v.conditions.map(function (c) { return c.value; }));
      var miss = all.filter(function (x) { return x && h.indexOf(esc0(x)) < 0; });
      if (miss.length) throw new Error('미리보기에 없음: ' + miss.join(' / '));
      eq((h.match(/<img /g) || []).length, 3, '그림 수');
      var h0 = D.renderHtml(m);
      eq([(h0.match(/<img /g) || []).length, (h0.match(/ln-ph/g) || []).length], [0, 3], '그림 없을 때 자리 표시');
      if (h.indexOf('data-design="A"') < 0) throw new Error('data-design 없음');
    });
    t('R31 備考 · 特記事項 글자 (10.5px) < 본문 (12px)', function () {
      var h = D.renderHtml(D.buildContractModel(inpOf(1)));
      if (h.indexOf('grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;font-size:10.5px') < 0) throw new Error('備考 칸 10.5px · 1.6 : 1 없음');
      if (h.indexOf('font-size:12px;line-height:1.5') < 0) throw new Error('본문 12px 없음');
    });
    t('R31 줄 간격 줄임 (dense) = 품목 5행 이상 · 또는 前金 + 3행', function () {
      var base = inpOf(1);
      var d3 = D._viewA(D.buildContractModel(base)).dense;
      var d3a = D._viewA(D.buildContractModel(inpOf(1, true))).dense;
      var six = inpOf(1); while (six.items.length < 6) six.items.push(JSON.parse(JSON.stringify(six.items[0])));
      var d6 = D._viewA(D.buildContractModel(six)).dense;
      var one = inpOf(1); one.items = one.items.slice(0, 1);
      eq([base.items.length, d3, d3a, d6, D._viewA(D.buildContractModel(one)).dense], [3, false, true, true, false], 'dense');
    });

    // R32 — 単価 소수 첫째 자리 (D-16) · 표시만 · 계산 변경 0
    t('R32 単価 표기 28 → ¥28.0 · 29.4 → ¥29.4 · 34.5 → ¥34.5 · 29.45 → ¥29.45 (반올림 0)', function () {
      eq([D.priceText(28), D.priceText(29.4), D.priceText(34.5), D.priceText(29.45), D.priceText('43'), D.priceText(0.1 + 0.2)],
        ['¥28.0', '¥29.4', '¥34.5', '¥29.45', '¥43.0', '¥0.3'], 'priceText');
    });
    t('R32 viewA · 미리보기 単価 칸 = priceText', function () {
      var x = inpOf(1); x.items[0].price = 28; x.items[1].price = 29.4;
      var m = D.buildContractModel(x), v = D._viewA(m), h = D.renderHtml(m);
      eq(v.rows.map(function (r) { return r[4]; }), m.items.map(function (d) { return D.priceText(d.price); }), '単価 칸');
      eq([v.rows[0][4], v.rows[1][4]], ['¥28.0', '¥29.4'], '単価 칸 값');
      if (h.indexOf('>¥28.0<') < 0) throw new Error('미리보기 ¥28.0 없음');
    });
    t('R32 単価 29.45 → PRICE_DECIMALS 경고 (금액 계산 그대로)', function () {
      var x = inpOf(1); x.items[0].price = 29.45; x.items[1].price = 28; x.items[2].price = 29.4;
      var m = D.buildContractModel(x), w = D.checkContractModel(m);
      eq(codes(w).filter(function (c) { return c === 'PRICE_DECIMALS'; }).length, 1, 'PRICE_DECIMALS 수');
      if (w[codes(w).indexOf('PRICE_DECIMALS')].msg.indexOf('1行目') !== 0) throw new Error('행 번호 없음');
      eq(m.items[0].amount, D._lineAmount(m.items[0].qtyKg, 29.45), '금액 = lineAmount 그대로');
      eq(D._viewA(m).rows[0][4], '¥29.45', '표시 반올림 0');
    });

    // 경계 시험
    t('빈 입력 → MODEL_INVALID · NO_ITEMS · ZERO_TOTAL · NO_TO', function () {
      var w = codes(D.checkContractModel(D.buildContractModel({})));
      ['MODEL_INVALID', 'NO_ITEMS', 'ZERO_TOTAL', 'NO_TO'].forEach(function (k) { if (w.indexOf(k) < 0) throw new Error(k + ' 없음: ' + w); });
    });
    t('前金 없는데 문구에 前金 % → PAY_PCT_MISMATCH', function () {
      var inp = JSON.parse(JSON.stringify(fx.cases[1].input)); inp.buyer = fx.buyer; inp.paymentTerm = '50%前金、50%翌月末払い';
      eq(codesNP(D.checkContractModel(D.buildContractModel(inp))), ['PAY_PCT_MISMATCH'], '경고');
    });
    t('前金 있는데 문구에 % 없음 → PAY_PCT_UNKNOWN', function () {
      var inp = JSON.parse(JSON.stringify(fx.cases[1].input)); inp.buyer = fx.buyer; inp.advance = { rate: 0.9, date: '2026-11-11' };
      eq(codesNP(D.checkContractModel(D.buildContractModel(inp))), ['PAY_PCT_UNKNOWN'], '경고');
    });
    t('率 0.9 = 90', function () {
      var inp = JSON.parse(JSON.stringify(fx.cases[1].input)); inp.buyer = fx.buyer; inp.advance = { rate: 0.9, date: '2026-11-11' };
      eq(D.buildContractModel(inp).advance.pct, 90, '率');
    });
    t('支払条件 % 뽑기', function () {
      eq([D._payPct('90%前金、10%翌月15日払い'), D._payPct('前金50％、残金翌月末'), D._payPct('月末締め翌月末払い')], [90, 50, null], 'payPct');
    });
    t('단가 소수 금액 = floor (부동소수 오차 0)', function () {
      eq([D._lineAmount(100000, 0.1 + 0.2), D._lineAmount(75010, 12.15), D._lineAmount(3, 33.3)], [30000, 911371, 99], 'lineAmount');
    });
    t('splitByAdvance 번호 없음 → NO_CONTRACT_NO', function () {
      var ok = false;
      try { D.splitByAdvance(fx.cases[0].input, { '90': 'X' }); } catch (e) { ok = e.code === 'NO_CONTRACT_NO'; }
      if (!ok) throw new Error('오류가 안 남');
    });
    t('수신자 To 없음 → NO_TO', function () {
      var inp = JSON.parse(JSON.stringify(fx.cases[2].input)); inp.buyer = fx.buyer; inp.to = [];
      eq(codes(D.checkContractModel(D.buildContractModel(inp))), ['NO_TO'], '경고');
    });
    t('HTML 이스케이프', function () {
      var inp = JSON.parse(JSON.stringify(fx.cases[2].input)); inp.buyer = fx.buyer; inp.seller.name = '<b>x</b>';
      if (D.renderHtml(D.buildContractModel(inp)).indexOf('<b>x</b>') >= 0) throw new Error('이스케이프 안 됨');
    });
    t('이미지 없음 → ASSET_MISSING', function () {
      var ok = false;
      try { D.renderDocx(D.buildContractModel(fx.cases[2].input), {}, { Document: function () {} }); } catch (e) { ok = e.code === 'ASSET_MISSING'; }
      if (!ok) throw new Error('오류가 안 남');
    });
    return results;
  }

  if (root) root.runDocTests = runDocTests;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = runDocTests;
    if (typeof require !== 'undefined' && require.main === module) {
      var path = require('path');
      var D = require(path.join(__dirname, '..', 'lib', 'doc.js'));
      var fx = require(path.join(__dirname, 'fixtures', 'contracts_r6.json'));
      var r = runDocTests(D, fx), bad = r.filter(function (x) { return !x.ok; });
      r.forEach(function (x) { console.log((x.ok ? 'ok  ' : 'NG  ') + x.name + (x.err ? ' — ' + x.err : '')); });
      console.log(r.length - bad.length + '/' + r.length + ' 통과');
      process.exit(bad.length ? 1 : 0);
    }
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
