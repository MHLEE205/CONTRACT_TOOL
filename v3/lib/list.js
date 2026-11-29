/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/list.js v0.1 (A-01 R7 · 2026-11-29) — ④ 契約書・送付 ① 一覧 의 데이터 부품
 *
 *   parseAddressBook(aoa)            購買先住所録 「Address」 시트 (2차원 배열) → 업체 목록 [{id, name, code, ryakugo, title, person, pay, to[], cc[]}]
 *   matchAddress(packer, book)       COMPASS 업체 → 住所録 행 (PA_ID → 코드 → 이름 순)
 *   matchPrepay(packer, addr, rules) prepay.json rules → 그 업체 규칙 (없으면 null)
 *   buildListRows(src, D)            COMPASS 계약 · 명세 · 업체 + 住所録 + 前金 규칙 + 송부 기록 → 화면 행 · 칩 수
 *
 * 원칙:
 *  - 이 파일 안에 fetch 0 · 실제 업체 값 0 (값은 모두 호출하는 쪽이 넘김)
 *  - 宛先 = 住所録 MAIL1 = To · MAIL2 이후 = CC (결정 #12) · 甲欄 · 支払条件 = 住所録 1순위 (R7 지시서 · 인수인계서 §3 신뢰 순서)
 *  - 금액 · 수량 계산 = doc.js buildContractModel 그대로 (10kg 미만 버림 · 税 = floor(税抜×0.10))
 *  - 前金 = prepay.json 이 있을 때만 · 품목별 率 이 다르면 doc.js splitByAdvance 로 나눔 (KP1 / KP2 꼴)
 *  - 송부 기록 리스트가 없으면 상태 = 「作成待ち」
 */
(function (root) {
  'use strict';

  var VERSION = '0.1';
  var STATUS = ['作成待ち', '作成済', '承認済', '保留', '送付中', '送付済', '送付失敗'];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function nfkc(s) { s = str(s); return s.normalize ? s.normalize('NFKC') : s; }
  function normName(s) {
    return nfkc(s).replace(/株式会社|有限会社|合同会社|合資会社|\(株\)|\(有\)/g, '').replace(/[\s　・.,、]/g, '').toUpperCase();
  }
  // 支払条件 비교용: NFKC · 빈칸 제거 · 「未締」 = 「末締」 의 오기 (인수인계서 §7-4) 는 같은 것으로 봄
  function normPay(s) { return nfkc(s).replace(/\s+/g, '').replace(/未締/g, '末締'); }
  function paNum(v) { var m = nfkc(v).toUpperCase().match(/^(?:PA)?\s*(\d+)$/); return m ? String(Number(m[1])) : ''; }
  function ymd(s) { return str(s).split('T')[0]; }
  function isMail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(s)); }

  // ── 住所録 ──
  function findCol(head, tests) {
    for (var t = 0; t < tests.length; t++) {
      for (var i = 0; i < head.length; i++) {
        var h = nfkc(head[i]).replace(/\s+/g, '');
        if (tests[t] instanceof RegExp ? tests[t].test(h) : h === tests[t]) return i;
      }
    }
    return -1;
  }

  /**
   * parseAddressBook(aoa) — aoa = SheetJS sheet_to_json(ws, {header:1}) 꼴
   * 머리 줄 = 「MAIL1」 로 시작하는 칸이 있는 첫 줄 (위 10줄 안)
   * → {ok, rows:[…], cols:{…}, error?}
   */
  function parseAddressBook(aoa) {
    aoa = aoa || [];
    var hr = -1;
    for (var r = 0; r < Math.min(aoa.length, 10); r++) {
      if ((aoa[r] || []).some(function (c) { return /^MAIL\s*1/i.test(nfkc(c)); })) { hr = r; break; }
    }
    if (hr < 0) return { ok: false, rows: [], cols: {}, error: 'HEADER_NOT_FOUND' };
    var head = aoa[hr].map(str);
    var cols = {
      id: findCol(head, [/^PACKER_?ID$/i, /^PA_?ID$/i, 'ID']),
      name: findCol(head, ['社名', /社名/]),
      code: findCol(head, ['正式コード', /COMPASSコード/i, /コード$/]),
      ryakugo: findCol(head, ['2字略号', /略号/]),
      title: findCol(head, ['役職']),
      person: findCol(head, ['担当者']),
      pay: findCol(head, ['支払条件'])
    };
    var mailCols = [];
    head.forEach(function (h, i) {
      var m = nfkc(h).match(/^MAIL\s*(\d+)/i);
      if (m) mailCols.push({ i: i, n: Number(m[1]) });
    });
    mailCols.sort(function (a, b) { return a.n - b.n; });
    var rows = [];
    for (var k = hr + 1; k < aoa.length; k++) {
      var row = aoa[k] || [];
      var name = cols.name >= 0 ? str(row[cols.name]) : '';
      if (!name) continue;
      var to = [], cc = [];
      mailCols.forEach(function (mc) {
        var v = str(row[mc.i]);
        if (!isMail(v)) return;
        if (mc.n === 1) to.push(v); else if (cc.indexOf(v) < 0 && to.indexOf(v) < 0) cc.push(v);   // MAIL1 = To · MAIL2~ = CC (#12)
      });
      rows.push({
        line: k + 1,
        id: cols.id >= 0 ? str(row[cols.id]) : '',
        name: name,
        code: cols.code >= 0 ? str(row[cols.code]) : '',
        ryakugo: cols.ryakugo >= 0 ? str(row[cols.ryakugo]) : '',
        title: cols.title >= 0 ? str(row[cols.title]) : '',
        person: cols.person >= 0 ? str(row[cols.person]) : '',
        pay: cols.pay >= 0 ? str(row[cols.pay]) : '',
        to: to,
        cc: cc
      });
    }
    return { ok: true, rows: rows, cols: cols, mailCols: mailCols.length };
  }

  /** packer = {cr49f_id, code, name} (COMPASS) → {row, by:'id'|'code'|'name'} 또는 null */
  function matchAddress(packer, book) {
    if (!packer || !book || !book.length) return null;
    var pid = paNum(packer.cr49f_id), i;
    if (pid) for (i = 0; i < book.length; i++) if (paNum(book[i].id) === pid) return { row: book[i], by: 'id' };
    var code = nfkc(packer.code).toUpperCase();
    if (code) for (i = 0; i < book.length; i++) if (book[i].code && nfkc(book[i].code).toUpperCase() === code) return { row: book[i], by: 'code' };
    var nm = normName(packer.name);
    if (nm) for (i = 0; i < book.length; i++) if (normName(book[i].name) === nm) return { row: book[i], by: 'name' };
    return null;
  }

  /** prepay.json rules → 그 업체 규칙 (pa_id 1순위 · 이름 2순위) */
  function matchPrepay(packer, addr, rules) {
    if (!rules || !rules.length) return null;
    var pid = packer ? paNum(packer.cr49f_id) : '';
    var i;
    if (pid) for (i = 0; i < rules.length; i++) if (paNum(rules[i].pa_id) === pid) return rules[i];
    var names = [packer && packer.name, addr && addr.name].filter(Boolean).map(normName);
    for (i = 0; i < rules.length; i++) if (rules[i].name && names.indexOf(normName(rules[i].name)) >= 0) return rules[i];
    return null;
  }

  function itemRate(rule, code) {
    if (!rule) return 0;
    var c = nfkc(code).toUpperCase();
    var by = rule.by_item || [];
    for (var i = 0; i < by.length; i++) {
      if ((by[i].items || []).some(function (x) { return nfkc(x).toUpperCase() === c; })) return Number(by[i].prepay_pct) || 0;
    }
    return Number((rule.default || {}).prepay_pct) || 0;
  }

  // 송부 기록 (SharePoint 리스트 A01_契約書送付 · 장부 T-1) → {契約番号: {status, rev}}
  function sendIndex(items) {
    var idx = {};
    (items || []).forEach(function (it) {
      var f = it.fields || it;
      var t = str(f.Title);
      var no = str(f.contract_no) || t.split('#')[0];
      var rev = Number(t.split('#')[1] || f.rev || 0) || 0;
      var st = str(f.status);
      if (!no || STATUS.indexOf(st) < 0) return;
      if (!idx[no] || rev >= idx[no].rev) idx[no] = { status: st, rev: rev };
    });
    return idx;
  }

  function yenTxt(n) { return Number(n || 0).toLocaleString('ja-JP'); }

  /**
   * buildListRows(src, D)
   * src = {contracts, details, packers, addressBook (parseAddressBook 결과 또는 null), prepay (JSON 또는 null),
   *        sendLog (리스트 items 또는 null), period:{from:'YYYY-MM-DD', to:'YYYY-MM-DD'}}
   * D = LEENAI_DOC (doc.js)
   * → {rows:[…], counts:{…}, flags:{addrBook, prepay, sendLog}}
   */
  function buildListRows(src, D) {
    src = src || {};
    var book = src.addressBook && src.addressBook.ok ? src.addressBook.rows : null;
    var rules = src.prepay && src.prepay.rules ? src.prepay.rules : null;
    var sidx = src.sendLog ? sendIndex(src.sendLog) : null;
    var from = (src.period || {}).from || '', to = (src.period || {}).to || '';
    var pk = {};
    (src.packers || []).forEach(function (p) {
      pk[str(p.cr49f_packerid).toLowerCase()] = {
        id: p.cr49f_packerid, cr49f_id: p.cr49f_id, code: str(p.cr49f_packer_code || p.cr49f_packer),
        name: str(p.cr49f_packer_name), pay: str(p.cr49f_payment_term)
      };
    });
    var det = {};
    (src.details || []).forEach(function (d) {
      var k = str(d._cr49f_purchase_contract_id_value).toLowerCase();
      (det[k] = det[k] || []).push(d);
    });

    var rows = [];
    (src.contracts || []).forEach(function (c) {
      var date = ymd(c.cr49f_contract_date);
      if ((from && date < from) || (to && date > to)) return;
      var no = str(c.cr49f_purchase_contract_no);
      var packer = pk[str(c._cr49f_packer_id_value).toLowerCase()] || { name: '', code: '', pay: '' };
      var hit = book ? matchAddress(packer, book) : null;
      var addr = hit ? hit.row : null;
      var rule = rules ? matchPrepay(packer, addr, rules) : null;
      var kind = /^UC-/i.test(no) ? 'furugi' : 'kosi';
      var items = (det[str(c.cr49f_purchase_contractid).toLowerCase()] || []).map(function (d) {
        var it = d.cr49f_item_id || {};
        var code = str(it.cr49f_item);
        return {
          code: code, nameJa: str(it.crcf9_item_japan),
          qtyKg: Math.round(Number(d.cr49f_quantity || 0) * 1000),     // COMPASS 수량 = 톤 (v2.0 index.html:596 과 같음)
          count: Number(d.cr49f_count || 0), price: Number(d.cr49f_price || 0),
          port: str(d.cr49f_loading_port), incoterms: str(d.cr49f_incoterms) || '港',
          advanceRate: itemRate(rule, code)
        };
      });
      var payAddr = addr ? addr.pay : '';
      var payDv = str(c.cr49f_payment_term) || packer.pay;
      var pay = payAddr || payDv;
      var m = D.buildContractModel({ kind: kind, contractNo: no, contractDate: date, items: items, paymentTerm: pay });
      var checks = [];
      function chk(code, msg) { checks.push({ code: code, msg: msg }); }

      if (!items.length) chk('NO_DETAILS', '明細なし (COMPASS)');
      if (!book) chk('ADDR_UNAVAILABLE', '住所録を読めません');
      else if (!addr) chk('NO_ADDR', '住所録に業者なし → 手動送付');
      else if (!addr.to.length) chk('NO_TO', '宛先メールなし → 手動送付');
      if (addr && payAddr && payDv && normPay(payAddr) !== normPay(payDv)) chk('PAY_DIFF', '支払条件が COMPASS と違う (住所録を使用)');

      // 前金
      var prepay = { text: '—', sub: pay, rates: [] };
      if (rules && rule && items.length) {
        var nums = {};
        items.forEach(function (it) { nums[String(Math.round(it.advanceRate))] = no; });
        var parts = D.splitByAdvance({ kind: kind, contractNo: no, contractDate: date, items: items, paymentTerm: pay }, nums);
        prepay.rates = parts.map(function (p) { return p.advance ? Math.round(p.advance.rate) : 0; });
        if (parts.length > 1) {
          prepay.text = prepay.rates.map(function (r) { return r + '%'; }).join(' / ');
          prepay.sub = '品目別前金 → 契約を分ける';
          chk('ADVANCE_SPLIT', '前金率が品目で違う (' + prepay.text + ') → 契約を分ける');
        } else if (prepay.rates[0] > 0) {
          var mm = D.buildContractModel({ kind: kind, contractNo: no, contractDate: date, items: items, paymentTerm: pay,
            advance: { rate: prepay.rates[0], date: '' } });
          prepay.text = mm.advance.pct + '% ¥' + yenTxt(mm.advance.amount);
          prepay.sub = '振込日 未入力';
          D.checkContractModel(mm).forEach(function (w) {
            if (w.code === 'PAY_PCT_MISMATCH' || w.code === 'PAY_PCT_UNKNOWN') chk(w.code, w.msg);
          });
        }
      } else if (rules && pay) {
        // 前金 규칙이 없는 업체인데 支払条件 문구에 %前金 → doc.js 점검 그대로
        D.checkContractModel(m).forEach(function (w) { if (w.code === 'PAY_PCT_MISMATCH') chk(w.code, w.msg + ' (前金規則なし)'); });
      }

      var status = sidx ? ((sidx[no] || {}).status || '作成待ち') : '作成待ち';
      var manual = checks.some(function (x) { return x.code === 'NO_TO' || x.code === 'NO_ADDR'; });
      rows.push({
        id: str(c.cr49f_purchase_contractid),
        no: no, date: date, kind: kind, status: status,
        vendor: (addr && addr.name) || packer.name || '(不明)',
        vendorSub: [addr && addr.ryakugo, packer.code].filter(Boolean).join(' · ') + (hit && hit.by !== 'id' ? ' · 住所録照合=' + hit.by : ''),
        items: items.map(function (i) { return i.code; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(' · '),
        vans: m.totalCount, kg: m.totalQty, total: m.total, subtotal: m.subtotal,
        prepay: prepay,
        to: manual ? '手動送付' : (addr ? ((addr.person || '担当') + ' 様') : '—'),
        toSub: manual ? 'PDF のみ (FAX 等)' : (addr ? ('To ' + addr.to.length + (addr.cc.length ? ' · CC ' + addr.cc.length : '')) : ''),
        toList: addr ? addr.to.slice() : [], ccList: addr ? addr.cc.slice() : [],
        manual: manual,
        pay: pay, payAddr: payAddr, payCompass: payDv,
        checks: checks,
        input: { kind: kind, contractNo: no, contractDate: date, items: items, paymentTerm: pay,
          seller: { name: (addr && addr.name) || packer.name }, to: addr ? addr.to.slice() : [], cc: addr ? addr.cc.slice() : [] }
      });
    });
    rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.no < b.no ? -1 : 1); });

    var counts = { all: rows.length, unsent: 0 };
    STATUS.forEach(function (s) { counts[s] = 0; });
    rows.forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + 1; if (r.status !== '送付済') counts.unsent++; });
    return { rows: rows, counts: counts, flags: { addrBook: !!book, prepay: !!rules, sendLog: !!sidx } };
  }

  var API = {
    VERSION: VERSION, STATUS: STATUS,
    parseAddressBook: parseAddressBook, matchAddress: matchAddress, matchPrepay: matchPrepay,
    buildListRows: buildListRows, normPay: normPay, sendIndex: sendIndex
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.LEENAI_LIST = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
