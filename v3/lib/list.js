/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/list.js v0.4 (A-01 R7 v0.1 · R8 v0.2 · R9 v0.3 · R10 v0.4 · 2026-11-29) — ④ 契約書・送付 ① 一覧 · ② 確認・承認 의 데이터 부품
 *
 *   parseAddressBook(aoa)            購買先住所録 「Address」 시트 (2차원 배열) → 업체 목록 [{id, name, code, ryakugo, title, person, pay, to[], cc[]}]
 *   matchAddress(packer, book)       COMPASS 업체 → 住所録 행 (PA_ID → 코드 → 이름 순)
 *   matchPrepay(packer, addr, rules) prepay.json rules → 그 업체 규칙 (없으면 null)
 *   buildListRows(src, D)            COMPASS 계약 · 명세 · 업체 + 住所録 + 前金 규칙 + 송부 기록 → 화면 행 · 칩 수
 *   sendChecks(row, model, ctx)      (v0.2) 송부 전 점검 7 (목업 ② 문구) → [{key, label, state:'ok'|'ng'|'next'|'na', msg}]
 *   buildSendFields(row, model, o)   (v0.2) 송부 기록 리스트 한 행 (장부 T-1 열 이름 그대로)
 *   approveRow(io, cfg, row, model, o) / holdRow(io, cfg, row, model, o)
 *                                    (v0.2) 承認済 / 保留 기록 — 같은 Title 이면 그 행 고침 · 送付中/送付済 은 막음 (Revise 안내)
 *                                    io = {get(url), post(url, body), patch(url, body)} (호출하는 쪽이 넘김 · 시험은 가짜) · cfg = {siteId, listName}
 *   recordPdf(io, cfg, row, model, o) (v0.3) 저장한 PDF 의 pdf_path · pdf_sha256 기록 — 행이 있으면 그 두 칸만 고침 (상태 그대로) ·
 *                                    없으면 새 행 (作成済) · 送付中/送付済 은 막음
 *   manualSendRow(io, cfg, row, model, o) (v0.4) 手動送付 (PDF のみ · 메일 0) — 送付済 · mode 手動 · sent_by · sent_at · note ·
 *                                    送付中/送付済 은 막음
 *
 * 원칙:
 *  - 이 파일 안에 fetch 0 · 실제 업체 값 0 (값은 모두 호출하는 쪽이 넘김 · 리스트 쓰기도 io 로만)
 *  - 宛先 = 住所録 MAIL1 = To · MAIL2 이후 = CC (결정 #12) · 甲欄 · 支払条件 = 住所録 1순위 (R7 지시서 · 인수인계서 §3 신뢰 순서)
 *  - 금액 · 수량 계산 = doc.js buildContractModel 그대로 (10kg 미만 버림 · 税 = floor(税抜×0.10))
 *  - 前金 = prepay.json 이 있을 때만 · 품목별 率 이 다르면 doc.js splitByAdvance 로 나눔 (KP1 / KP2 꼴)
 *  - 송부 기록 리스트가 없으면 상태 = 「作成待ち」
 */
(function (root) {
  'use strict';

  var VERSION = '0.4';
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
      pay: findCol(head, ['支払条件']),
      address: findCol(head, ['住所', /^住所/]),        // v0.2 甲欄 (없으면 빈칸)
      tel: findCol(head, ['TEL', /^TEL/i, '電話']),
      fax: findCol(head, ['FAX', /^FAX/i])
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
        address: cols.address >= 0 ? str(row[cols.address]) : '',
        tel: cols.tel >= 0 ? str(row[cols.tel]) : '',
        fax: cols.fax >= 0 ? str(row[cols.fax]) : '',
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

  // 송부 기록 (SharePoint 리스트 A01_契約書送付 · 장부 T-1) → {契約番号: {status, rev, itemId, title, fields}} (v0.2 itemId · fields)
  function sendIndex(items) {
    var idx = {};
    (items || []).forEach(function (it) {
      var f = it.fields || it;
      var t = str(f.Title);
      var no = str(f.contract_no) || t.split('#')[0];
      var rev = Number(t.split('#')[1] || f.rev || 0) || 0;
      var st = str(f.status);
      if (!no || STATUS.indexOf(st) < 0) return;
      if (!idx[no] || rev >= idx[no].rev) idx[no] = { status: st, rev: rev, itemId: str(it.id || f.id), title: t || (no + '#' + rev), fields: f };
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

      var log = sidx ? (sidx[no] || null) : null;
      var status = log ? log.status : '作成待ち';
      var logDate = log && log.fields ? ymd(log.fields.prepay_date) : '';     // v0.2 기록된 振込予定日
      if (logDate && prepay.sub === '振込日 未入力') prepay.sub = '振込日 ' + logDate;
      var manual = checks.some(function (x) { return x.code === 'NO_TO' || x.code === 'NO_ADDR'; });
      rows.push({
        id: str(c.cr49f_purchase_contractid),
        no: no, date: date, kind: kind, status: status,
        vendor: (addr && addr.name) || packer.name || '(不明)',
        vendorSub: [addr && addr.ryakugo, packer.code].filter(Boolean).join(' · ') + (hit && hit.by !== 'id' ? ' · 住所録照合=' + hit.by : ''),
        items: items.map(function (i) { return i.code; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(' · '),
        vans: m.totalCount, kg: m.totalQty, total: m.total, subtotal: m.subtotal,
        prepay: prepay,
        person: addr ? addr.person : '',      // v0.3 メール宛名
        to: manual ? '手動送付' : (addr ? ((addr.person || '担当') + ' 様') : '—'),
        toSub: manual ? 'PDF のみ (FAX 等)' : (addr ? ('To ' + addr.to.length + (addr.cc.length ? ' · CC ' + addr.cc.length : '')) : ''),
        toList: addr ? addr.to.slice() : [], ccList: addr ? addr.cc.slice() : [],
        manual: manual,
        pay: pay, payAddr: payAddr, payCompass: payDv,
        checks: checks,
        // v0.2 (② 確認・承認 용)
        contractId: str(c.cr49f_purchase_contractid),
        paId: paNum(packer.cr49f_id) ? 'PA' + paNum(packer.cr49f_id) : '',
        compassModified: str(c.modifiedon),
        log: log, rule: rule, rules: !!rules,
        input: { kind: kind, contractNo: no, contractDate: date, deadline: ymd(c.cr49f_latest_vanning), items: items, paymentTerm: pay,
          seller: { name: (addr && addr.name) || packer.name, address: (addr && addr.address) || '', tel: (addr && addr.tel) || '', fax: (addr && addr.fax) || '' },
          to: addr ? addr.to.slice() : [], cc: addr ? addr.cc.slice() : [] }
      });
    });
    rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.no < b.no ? -1 : 1); });

    var counts = { all: rows.length, unsent: 0 };
    STATUS.forEach(function (s) { counts[s] = 0; });
    rows.forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + 1; if (r.status !== '送付済') counts.unsent++; });
    return { rows: rows, counts: counts, flags: { addrBook: !!book, prepay: !!rules, sendLog: !!sidx } };
  }

  // ── v0.2 · ② 確認・承認 ──

  /** 리스트 기록을 고치면 안 되는 상태 (보내는 중 · 보낸 뒤) */
  function isSentLike(st) { return st === '送付中' || st === '送付済'; }

  /**
   * sendChecks(row, model, ctx) — 송부 전 점검 7 (문구 = 목업 ② Detail.dc.html · 설계서 v0.5 §2-7 은 이 PC 에서 못 읽음)
   * ctx = {listReady: 리스트 siteId 있음 · 읽힘, split: 前金率 품목별 2종 이상,
   *        pdf: (v0.3) 저장한 PDF 를 읽어 본 결과 {ok: 해시 같음, msg} · 아직 안 읽었으면 없음}
   * state: ok = 통과 · ng = 막음 (承認 꺼짐) · next = 次の版 (이번 판에서 못 봄 · 막지 않음) · na = 해당 없음
   */
  function sendChecks(row, m, ctx) {
    ctx = ctx || {};
    var out = [];
    var L = ['この契約・回はまだ送付していない (二重送付なし)', 'PDF 作成後に COMPASS の契約は変わっていない', '保存した PDF がある (ハッシュ一致)',
      '契約書の宛先 (To) がある', '自動送付の対象業者', 'Revise ではない', '前金: 金額・振込予定日が入っている'];
    function add(i, key, state, msg) { out.push({ no: i + 1, key: key, label: L[i], state: state, msg: msg || '' }); }
    var log = row.log;
    // 1. 二重送付
    if (!ctx.listReady) add(0, 'NOT_SENT', 'next', '送付記録リスト 作成待ち — 確認できません');
    else if (log && isSentLike(log.status)) add(0, 'NOT_SENT', 'ng', log.title + ' は ' + log.status + ' — Revise が必要');
    else add(0, 'NOT_SENT', 'ok', log ? log.title + ' = ' + log.status : '記録なし');
    // 2. COMPASS 変更 (記録の compass_modified ↔ いまの modifiedon)
    var rec = log && log.fields ? str(log.fields.compass_modified) : '';
    if (!ctx.listReady || !log || !rec) add(1, 'COMPASS_SAME', 'na', '記録なし (はじめての承認)');
    else if (!row.compassModified) add(1, 'COMPASS_SAME', 'ng', 'COMPASS 更新日時が分かりません');
    else if (new Date(rec).getTime() !== new Date(row.compassModified).getTime())
      add(1, 'COMPASS_SAME', 'ng', '記録 ' + rec + ' → いま ' + row.compassModified + ' (COMPASS が変わった · もう一度確認)');
    else add(1, 'COMPASS_SAME', 'ok', rec);
    // 3. PDF 保存 · ハッシュ (v0.3) — 記録の pdf_path を読んで sha256 が pdf_sha256 と同じか (読むのは呼ぶ側 · ctx.pdf)
    var pf = log && log.fields ? log.fields : {};
    if (!ctx.listReady) add(2, 'PDF_SAVED', 'next', '送付記録リスト 作成待ち — PDF 保存はリスト作成後 (いまは docx をこの PC に保存のみ)');
    else if (!str(pf.pdf_path)) add(2, 'PDF_SAVED', 'na', 'PDF 未保存 — メール送付の前に「PDF 作成」');
    else if (!ctx.pdf) add(2, 'PDF_SAVED', 'na', '確認中… (' + str(pf.pdf_path) + ')');
    else if (ctx.pdf.ok) add(2, 'PDF_SAVED', 'ok', str(pf.pdf_path) + ' · sha256 一致');
    else add(2, 'PDF_SAVED', 'ng', ctx.pdf.msg || ('PDF のハッシュが記録と違う (' + str(pf.pdf_path) + ')'));
    // 4. 宛先 To
    if (m.to && m.to.length) add(3, 'HAS_TO', 'ok', 'To ' + m.to.length + (m.cc && m.cc.length ? ' · CC ' + m.cc.length : ''));
    else add(3, 'HAS_TO', 'ng', '宛先メールなし → 手動送付 (PDF のみ)');
    // 5. 自動送付 — v3.4
    add(4, 'AUTO_TARGET', 'next', '自動送付は v3.4 (いまは手で送付)');
    // 6. Revise
    var rev = log ? log.rev : 0;
    add(5, 'NOT_REVISE', rev > 0 ? 'ng' : 'ok', rev > 0 ? 'Revise #' + rev + ' — 変更の送付は次の版' : '#0');
    // 7. 前金
    if (ctx.split) add(6, 'ADVANCE', 'ng', '前金率が品目で違う → 契約を分ける (COMPASS)');
    else if (!m.advance) add(6, 'ADVANCE', 'na', '前金なし');
    else if (!m.advance.date) add(6, 'ADVANCE', 'ng', '振込予定日がありません');
    else if (!(m.advance.amount > 0)) add(6, 'ADVANCE', 'ng', '前金額が 0');
    else add(6, 'ADVANCE', 'ok', m.advance.pct + '% ¥' + yenTxt(m.advance.amount) + ' · ' + m.advance.date);
    return out;
  }

  function nowIso() { return new Date().toISOString(); }

  /**
   * buildSendFields(row, model, o) — 장부 T-1 (relay/staged/R5/P3b_테이블후보장부_v0.1.md) 열 이름 그대로
   * o = {status, user, note, rev, at}
   */
  function buildSendFields(row, m, o) {
    o = o || {};
    var rev = o.rev != null ? o.rev : (row.log ? row.log.rev : 0);
    var f = {
      Title: row.no + '#' + rev,
      contract_no: row.no,
      rev: rev,
      contract_id: row.contractId || '',
      pa_id: row.paId || '',
      status: o.status,
      compass_modified: row.compassModified || null,
      amount_ex: m.subtotal,
      amount_in: m.total,
      to: (m.to || []).join('\n'),
      cc: (m.cc || []).join('\n')
    };
    if (m.advance) {
      f.prepay_rate = m.advance.pct;
      f.prepay_amount = m.advance.amount;
      f.prepay_date = m.advance.date || null;
    }
    if (o.status === '承認済') { f.approved_by = o.user || ''; f.approved_at = o.at || nowIso(); }
    if (o.note != null) f.note = o.note;
    return f;
  }

  function listBase(cfg) {
    return 'https://graph.microsoft.com/v1.0/sites/' + cfg.siteId + '/lists/' + encodeURIComponent(cfg.listName) + '/items';
  }

  // 같은 Title 행 찾기 (Title = 고유값 + 색인 · 장부 T-1)
  function findByTitle(io, cfg, title) {
    var url = listBase(cfg) + '?$expand=fields&$filter=' + encodeURIComponent("fields/Title eq '" + title.replace(/'/g, "''") + "'");
    return Promise.resolve(io.get(url)).then(function (r) { return (r && r.value && r.value[0]) || null; });
  }

  function writeRow(io, cfg, row, m, o) {
    if (!cfg || !cfg.siteId) return Promise.reject({ code: 'LIST_NOT_READY', msg: '送付記録リスト 作成待ち' });
    if (!row || !row.no || !m) return Promise.reject({ code: 'NO_ROW', msg: '契約がありません' });
    var fields = buildSendFields(row, m, o);
    return findByTitle(io, cfg, fields.Title).then(function (cur) {
      if (cur) {
        var st = str((cur.fields || {}).status);
        if (isSentLike(st)) throw { code: 'ALREADY_SENT', msg: fields.Title + ' は ' + st + ' — 直さずに Revise が必要です' };
        return Promise.resolve(io.patch(listBase(cfg) + '/' + encodeURIComponent(cur.id) + '/fields', fields))
          .then(function () { return { action: 'update', itemId: String(cur.id), fields: fields }; });
      }
      return Promise.resolve(io.post(listBase(cfg), { fields: fields }))
        .then(function (r) { return { action: 'create', itemId: String((r && r.id) || ''), fields: fields }; });
    });
  }

  /** approveRow — status 承認済 · approved_by = 로그인한 사람 (결정 #18) */
  function approveRow(io, cfg, row, m, o) {
    o = o || {};
    return writeRow(io, cfg, row, m, { status: '承認済', user: o.user, at: o.at, note: o.note });
  }
  /** holdRow — status 保留 · note = 理由 (비면 막음) */
  function holdRow(io, cfg, row, m, o) {
    o = o || {};
    if (!str(o.note)) return Promise.reject({ code: 'NO_REASON', msg: '保留の理由を入れてください' });
    return writeRow(io, cfg, row, m, { status: '保留', note: str(o.note) });
  }

  /**
   * recordPdf(io, cfg, row, m, o) — o = {path, sha256}
   * 같은 Title 행 있음 → pdf_path · pdf_sha256 만 PATCH (상태 · 承認 기록 그대로) / 없음 → POST 作成済 (T-1 전체 칸)
   */
  function recordPdf(io, cfg, row, m, o) {
    o = o || {};
    if (!cfg || !cfg.siteId) return Promise.reject({ code: 'LIST_NOT_READY', msg: '送付記録リスト 作成待ち' });
    if (!str(o.path) || !/^[0-9a-f]{64}$/.test(str(o.sha256))) return Promise.reject({ code: 'NO_PDF', msg: 'PDF の場所・ハッシュがない' });
    var fields = buildSendFields(row, m, { status: '作成済' });
    fields.pdf_path = str(o.path);
    fields.pdf_sha256 = str(o.sha256);
    return findByTitle(io, cfg, fields.Title).then(function (cur) {
      if (cur) {
        var st = str((cur.fields || {}).status);
        if (isSentLike(st)) throw { code: 'ALREADY_SENT', msg: fields.Title + ' は ' + st + ' — Revise が必要です' };
        var part = { pdf_path: fields.pdf_path, pdf_sha256: fields.pdf_sha256 };   // compass_modified は変えない (点検 2 の基準)
        return Promise.resolve(io.patch(listBase(cfg) + '/' + encodeURIComponent(cur.id) + '/fields', part))
          .then(function () { return { action: 'update', itemId: String(cur.id), fields: part, status: st }; });
      }
      return Promise.resolve(io.post(listBase(cfg), { fields: fields }))
        .then(function (r) { return { action: 'create', itemId: String((r && r.id) || ''), fields: fields, status: '作成済' }; });
    });
  }

  /**
   * manualSendRow(io, cfg, row, m, o) — (v0.4) 手動送付 (PDF のみ · メール 0)
   * o = {user, at, path, sha256, note} — PDF は呼ぶ側が保存済 (pdf_path · pdf_sha256 は記録と同じ値)
   * 같은 Title 행을 다시 읽음 → 送付中/送付済 이면 멈춤 (二重送付なし) → status 送付済 · mode 手動 · sent_by · sent_at · note
   */
  function manualSendRow(io, cfg, row, m, o) {
    o = o || {};
    if (!cfg || !cfg.siteId) return Promise.reject({ code: 'LIST_NOT_READY', msg: '送付記録リスト 作成待ち' });
    if (!row || !row.no || !m) return Promise.reject({ code: 'NO_ROW', msg: '契約がありません' });
    if (!str(o.user)) return Promise.reject({ code: 'NO_USER', msg: 'ログインした人が分かりません' });
    if (!str(o.path) || !/^[0-9a-f]{64}$/.test(str(o.sha256))) return Promise.reject({ code: 'NO_PDF', msg: 'PDF の場所・ハッシュがない' });
    var fields = buildSendFields(row, m, { status: '送付済', note: str(o.note) || '手動送付 (PDF のみ)' });
    fields.pdf_path = str(o.path);
    fields.pdf_sha256 = str(o.sha256);
    fields.sent_by = str(o.user);
    fields.sent_at = o.at || nowIso();
    fields.mode = '手動';
    return findByTitle(io, cfg, fields.Title).then(function (cur) {
      if (cur) {
        var st = str((cur.fields || {}).status);
        if (isSentLike(st)) throw { code: 'ALREADY_SENT', msg: fields.Title + ' は ' + st + ' — もう一度は送付済にしません' };
        return Promise.resolve(io.patch(listBase(cfg) + '/' + encodeURIComponent(cur.id) + '/fields', fields))
          .then(function () { return { action: 'update', itemId: String(cur.id), fields: fields }; });
      }
      return Promise.resolve(io.post(listBase(cfg), { fields: fields }))
        .then(function (r) { return { action: 'create', itemId: String((r && r.id) || ''), fields: fields }; });
    });
  }

  var API = {
    VERSION: VERSION, STATUS: STATUS,
    parseAddressBook: parseAddressBook, matchAddress: matchAddress, matchPrepay: matchPrepay,
    buildListRows: buildListRows, normPay: normPay, sendIndex: sendIndex,
    sendChecks: sendChecks, buildSendFields: buildSendFields, approveRow: approveRow, holdRow: holdRow, isSentLike: isSentLike, recordPdf: recordPdf, manualSendRow: manualSendRow
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.LEENAI_LIST = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
