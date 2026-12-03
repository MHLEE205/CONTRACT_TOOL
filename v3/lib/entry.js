/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/entry.js v0.8 (A-01 R58 · 2026-12-03) — ③ 契約入力 のデータ部品 (fetch 0)
 * v0.2 (R44): 変更 の明細は 順番ではなく 行ごとの変更元明細 ID (srcId) で合わせる (決定 D-9 ② 同じ行を変更)
 * v0.3 (R45): 登録後の読み直し照合 compareAfter (設計 v0.5 §③ · 表示だけ · 違いがあっても 書き直し · 削除 0)
 * v0.4 (R52): テスト契約番号 LR-TEST-YYMM… を ③ の点検で受ける (決定 D-20 ① · UC-TEST は受けない) ·
 *             一括送信 (Dataverse バッチ) の本文作り batchBody · 応答の読み取り batchParse (決定 D-20 ② (가) · 純粋関数 · まだ どこからも呼ばない)
 * v0.5 (R54): batchParse の unknown 文言を 「応答を読めません (理由)」 だけに短く (画面の unknown 案内と 二重に出ない · 判定 · 戻り値の形は 変更 0)
 * v0.6 (R55): batchParse の rejected 文言から 「一括なので 何も登録されていません」 を外す (原因 「COMPASS 一括送信 {code} (Content-ID {cid}): 応答」 だけ · 案内は 画面一か所 · 判定 · 戻り値の形は 変更 0)
 * v0.7 (R57): 書き込み ON の間の TEST 番号だけの錠 writeLock (決定 D-9 ⑦ · D-20 ① · スイッチ OFF なら 何も足さない = 点検 · ドライラン 変更 0)
 * v0.8 (R58): writeLock の flags.doneNo (この画面で 登録に成功した番号) があれば 番号に関係なく WRITE_ONE_DONE (書き込み ON の間は 1 件だけ · 決定 D-9 ⑦ · OFF = 変更 0)
 *
 *   packerStats(pid, contracts, detailsBy)   過去実績 (最多品目 · 最多 POL · 最多 渡し) — v2.0.8 getPackerStats と同じ数え方
 *   itemStats(stats, code)                   同じ業者 · 同じ品目の直近 (単価 · POL · 渡し · 本数) と単価の推移 3 件
 *   priceWarn(price, last)                   直近単価から ±20% を超えたら {pct, dir} (v2.0.8 isPriceWarn と同じ条件)
 *   inferRyakugo(contracts)                  過去の契約番号 → 業者 GUID ごとの 2 字略号 (v2.0.8 と同じ · 95% 以上の時だけ)
 *   suggestNo(kind, date, ryakugo, nos)      {kind}-YYMM{略号}{同じ頭の最大番号 + 1} (YYMM = 契約日)
 *   tonOf(kg)                                kg → COMPASS 数量 (整数トン) · 1 トンで割り切れない時は ok:false (丸めない · 決定 D-9 ①)
 *   pickFxEntity(defs) / pickFxFields(attrs) / pickRate(rows, f, date)
 *                                            COMPASS 為替表を メタデータ (GET) から探す · 契約日以前で一番新しい値
 *   checkEntry(e, ctx)                       登録前の点検 → [{code, msg, block}]
 *   buildPlan(e)                             COMPASS に送る要求 [{method, path, body, note}] (新規 = POST · 変更 = srcId の行を PATCH · srcId なし = POST · D-9 ②)
 *   writeAllowed(method, path)               書き込み先の許可 (cr49f_purchase_contracts · cr49f_purchase_details の POST · PATCH だけ · DELETE なし)
 *   resolveRef(body, id)                     明細の契約 bind の {{HEADER_ID}} を作った契約の ID に置き換え
 *   afterHeaderId(sent)                      送った結果 → 照合する契約 ID (新規 = 契約 POST の応答 ID · 変更 = PATCH の ID)
 *   compareAfter(sent, rb)                   送った結果 sent ([{method, path, body, id}]) と 読み直し rb ({header, details}) を比べる
 *                                            → {ok, headerId, diffs:[{where, field, want, got, rowId}], extra:[明細 ID]} (fetch 0 · 表示用)
 *   isTestNo(no)                             テスト契約番号 (LR-TEST-YYMM…) か (決定 D-20 ①)
 *   writeLock(e, flags)                      flags = {write: A01_COMPASS_WRITE, testOnly: A01_WRITE_TEST_ONLY, doneNo} · write · testOnly 両方 true の時だけ
 *                                            TEST 番号でない → WRITE_TEST_ONLY · 変更 (Revise) → WRITE_NO_REVISE · doneNo あり → WRITE_ONE_DONE (どれも block) · それ以外 = [] (checkEntry と同じ形)
 *   batchBody(plan, base, batchId, csId)     buildPlan の結果 → 一括送信の本文 {contentType, url, body, parts} (changeset 1 つ · Content-ID 1.. ·
 *                                            新規の明細の契約 bind = 「$ + 契約ヘッダーの Content-ID」 · 許可外 (DELETE · GET · PUT · 他の表) は throw)
 *   batchParse(status, contentType, text, parts)  一括送信の応答 → {state: ok | rejected | unknown, made, ids, statuses, error}
 *                                            ok = 全部 2xx (ids = 行ごとの ID) · rejected = 4xx/5xx が 1 つでも (一括なので 0 行 · error = 原因だけ) ·
 *                                            unknown = 読めない (error = 「応答を読めません (理由)」 · 案内は 呼ぶ側の画面)
 *
 * 原則: この中で fetch 0 · 実際の業者値 0 (値は呼ぶ側が渡す) · 自動番号 2 列 (cr49f_purchase_contract_id · cr49f_purchase_detail_id) は送らない (D-9 ③) ·
 *       remark · remark_no は送らない (空のまま · D-9 ⑧) · 日付は YYYY-MM-DD だけ (DateOnly)
 */
(function (root) {
  'use strict';

  var VERSION = '0.8';
  var WRITE_SETS = ['cr49f_purchase_contracts', 'cr49f_purchase_details'];
  var HEADER_REF = '{{HEADER_ID}}';
  var BIND = '@odata.bind';   // Lookup の書き込み = {列}@odata.bind (D365 §12-4)
  var GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var NO_RE = /^(LR|UC)-\d{4}[A-Z0-9]+$/;
  var NO_TEST_RE = /^LR-TEST-\d{4}[A-Z0-9]+$/;   // テスト契約番号 (決定 D-20 ① · 例 LR-TEST-2612A1 · UC-TEST は無し)

  function str(v) { return v == null ? '' : String(v).trim(); }
  function lc(v) { return str(v).toLowerCase(); }
  function ymd(s) { return str(s).split('T')[0]; }
  function count(o, k) { if (k) o[k] = (o[k] || 0) + 1; }
  function top(o) {
    var best = null;
    Object.keys(o).forEach(function (k) { if (!best || o[k] > o[best]) best = k; });
    return best;
  }

  /** 過去実績 — contracts = COMPASS 契約行 · detailsBy = {契約ID: [{item_code, price, pol, inco, count}]} */
  function packerStats(pid, contracts, detailsBy) {
    var my = (contracts || []).filter(function (c) { return lc(c._cr49f_packer_id_value) === lc(pid); });
    var pol = {}, inco = {}, items = {}, n = 0;
    my.forEach(function (c) {
      (detailsBy[c.cr49f_purchase_contractid] || []).forEach(function (d) {
        n++;
        count(pol, d.pol); count(inco, d.inco);
        if (d.item_code) (items[d.item_code] = items[d.item_code] || []).push({
          price: d.price, pol: d.pol, inco: d.inco, count: d.count, date: ymd(c.cr49f_contract_date), no: c.cr49f_purchase_contract_no });
      });
    });
    var tp = top(pol), it = null;
    Object.keys(items).forEach(function (k) { if (!it || items[k].length > items[it].length) it = k; });
    return { contracts: my.length, details: n, topPol: tp || '', topPolPct: tp ? Math.round(pol[tp] / n * 100) : 0,
      topInco: top(inco) || '港', topItem: it || '', items: items };
  }

  function itemStats(stats, code) {
    var h = ((stats && stats.items) || {})[code];
    if (!h || !h.length) return null;
    h = h.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return { lastPrice: Number(h[0].price) || 0, lastPol: h[0].pol || '', lastInco: h[0].inco || '', lastCount: Number(h[0].count) || 0,
      lastDate: h[0].date, history: h.slice(0, 3).map(function (x) { return x.price; }), total: h.length };
  }

  function priceWarn(price, last) {
    price = Number(price) || 0; last = Number(last) || 0;
    if (!price || !last || Math.abs(price - last) / last <= 0.2) return null;
    return { pct: Math.round(Math.abs((price - last) / last * 100)), dir: price > last ? '高い' : '低い' };
  }

  function inferRyakugo(contracts) {
    var cnt = {};
    (contracts || []).forEach(function (c) {
      var no = str(c.cr49f_purchase_contract_no), g = lc(c._cr49f_packer_id_value);
      if (!no || !g || no.indexOf('LR-') !== 0 || no.length < 10) return;
      var r = no.substring(7, 9).toUpperCase();
      if (!/^[A-Z]{2}$/.test(r)) return;
      cnt[r] = cnt[r] || {};
      cnt[r][g] = (cnt[r][g] || 0) + 1;
    });
    var out = {};
    Object.keys(cnt).forEach(function (r) {
      var e = Object.keys(cnt[r]).map(function (g) { return [g, cnt[r][g]]; }).sort(function (a, b) { return b[1] - a[1]; });
      var total = e.reduce(function (s, x) { return s + x[1]; }, 0);
      if (e[0][1] / total >= 0.95 && !out[e[0][0]]) out[e[0][0]] = r;
    });
    return out;
  }

  function suggestNo(kind, date, ryakugo, nos) {
    var d = ymd(date), rk = str(ryakugo).toUpperCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { no: '', prefix: '', why: '契約日なし' };
    if (!/^[A-Z0-9]{2}$/.test(rk)) return { no: '', prefix: '', why: '略号なし (購買先住所録 · 過去の番号に無い) — 手で入力' };
    var prefix = (kind === 'UC' ? 'UC' : 'LR') + '-' + d.slice(2, 4) + d.slice(5, 7) + rk;
    var max = 0;
    (nos || []).forEach(function (n) {
      n = str(n).toUpperCase();
      if (n.indexOf(prefix) !== 0) return;
      var k = n.slice(prefix.length);
      if (/^\d+$/.test(k)) max = Math.max(max, Number(k));
    });
    return { no: prefix + (max + 1), prefix: prefix, why: '' };
  }

  function tonOf(kg) {
    kg = Number(kg);
    if (!isFinite(kg) || kg <= 0 || Math.floor(kg) !== kg) return { ok: false, t: null };
    return kg % 1000 === 0 ? { ok: true, t: kg / 1000 } : { ok: false, t: null };
  }

  function price2(p) {
    p = Number(p);
    if (!isFinite(p) || p <= 0) return null;
    var r = Math.round(p * 100) / 100;
    return Math.abs(r - p) < 1e-9 ? r : null;
  }

  // ── 為替表 (COMPASS) — 名前は決め打ちしない · メタデータ GET の結果から選ぶ ──
  function pickFxEntity(defs) {
    var c = (defs || []).filter(function (d) { return /^(cr49f_|crcf9_)/.test(str(d.LogicalName)) && /exchange/i.test(str(d.LogicalName)) && d.EntitySetName; });
    c.sort(function (a, b) {
      var s = function (x) { return /exchange_?rate/i.test(x.LogicalName) ? 0 : 1; };
      return s(a) - s(b) || String(a.LogicalName).localeCompare(String(b.LogicalName));
    });
    return { pick: c[0] || null, candidates: c.map(function (x) { return x.LogicalName; }) };
  }

  function pickFxFields(attrs) {
    var own = (attrs || []).filter(function (a) { return /^(cr49f_|crcf9_)/.test(str(a.LogicalName)); });
    var dates = own.filter(function (a) { return a.AttributeType === 'DateTime'; });
    var nums = own.filter(function (a) { return ['Double', 'Decimal', 'Money'].indexOf(a.AttributeType) >= 0; });
    var pref = function (list, re) { var x = list.filter(function (a) { return re.test(a.LogicalName); }); return (x[0] || list[0] || {}).LogicalName || ''; };
    return { dateField: pref(dates, /date|day/i), rateField: pref(nums, /usd|rate|ttb|tts/i),
      dates: dates.map(function (a) { return a.LogicalName; }), nums: nums.map(function (a) { return a.LogicalName; }) };
  }

  function pickRate(rows, f, date) {
    var d = ymd(date), best = null;
    (rows || []).forEach(function (r) {
      var rd = ymd(r[f.dateField]), v = Number(r[f.rateField]);
      if (!rd || !(v > 0) || (d && rd > d)) return;
      if (!best || rd > best.date) best = { date: rd, rate: Math.round(v * 100) / 100 };
    });
    return best;
  }

  /**
   * 登録前の点検
   * e = {mode:'new'|'revise', kind, no, date, deadline, pay, rate, packerId, details:[{itemId, itemCode, count, kg, price, pol, inco, srcId}],
   *      srcId = 変更元の明細 ID (変更で読み込んだ行だけ · 新しく足した行 = null)
   *      revise:{id, details:[{id}]} (変更のとき · 読み込んだ COMPASS の行)}
   * ctx = {dup: null (未確認) | 0 | n (同じ番号の行数), payBook: 住所録の支払条件}
   */
  function checkEntry(e, ctx) {
    ctx = ctx || {};
    var out = [];
    var add = function (code, msg, block) { out.push({ code: code, msg: msg, block: block !== false }); };
    if (!e.packerId) add('NO_PACKER', '業者 (甲) を選んでください');
    if (!str(e.no)) add('NO_NO', '契約番号がありません');
    else if (!NO_RE.test(str(e.no)) && !NO_TEST_RE.test(str(e.no))) add('BAD_NO', '契約番号の形が違います (LR-YYMM略号N / UC-…): ' + e.no);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd(e.date))) add('NO_DATE', '契約日がありません');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd(e.deadline))) add('NO_DEADLINE', '出荷期限がありません');
    else if (ymd(e.deadline) < ymd(e.date)) add('DEADLINE_BEFORE', '出荷期限が契約日より前です', false);
    if (!str(e.pay)) add('NO_PAY', '支払条件がありません (購買先住所録)');
    else if (ctx.payBook && str(ctx.payBook) !== str(e.pay)) add('PAY_EDITED', '支払条件が購買先住所録 (' + ctx.payBook + ') と違います', false);
    if (!(Number(e.rate) > 0)) add('NO_RATE', '為替 (COMPASS 為替表 · 契約日以前の最新) がありません — 登録できません');
    var ds = e.details || [];
    if (!ds.length) add('NO_DETAILS', '品目がありません');
    ds.forEach(function (d, i) {
      var h = (i + 1) + '. ' + (d.itemCode || '品目?') + ': ';
      if (!d.itemId) add('NO_ITEM', h + '品目を選んでください (COMPASS 品目表)');
      if (!(Number(d.count) > 0) || Math.floor(Number(d.count)) !== Number(d.count)) add('BAD_COUNT', h + '本数は 1 以上の整数');
      if (!tonOf(d.kg).ok) add('QTY_NOT_TON', h + '数量 ' + (Number(d.kg) || 0).toLocaleString('ja-JP') + ' kg は 1 トン (1,000 kg) で割り切れません — COMPASS の数量は整数トン (丸めません)');
      if (price2(d.price) == null) add('BAD_PRICE', h + '単価は 0 より大きく 小数 2 桁まで');
      if (!str(d.pol)) add('NO_POL', h + '積み地 (POL) がありません');
      if (['港', '店頭'].indexOf(str(d.inco)) < 0) add('NO_INCO', h + '渡し条件 (港 / 店頭) がありません');
    });
    if (e.mode === 'new') {
      if (ctx.dup == null) add('DUP_UNCHECKED', '同じ契約番号が COMPASS にないか まだ確認していません');
      else if (ctx.dup > 0) add('DUP_NO', '同じ契約番号 ' + e.no + ' が COMPASS に既にあります (' + ctx.dup + ' 件) — 新規登録できません');
    } else {
      var rv = e.revise;
      if (!rv || !GUID.test(str(rv.id))) add('REVISE_NOT_LOADED', '変更元の契約を読み込んでください');
      else if (ctx.dup != null && ctx.dup !== 1) add('REVISE_AMBIG', '変更元 ' + e.no + ' が COMPASS に ' + ctx.dup + ' 件 — 1 件でないので変更できません');
      else {
        var oldIds = (rv.details || []).map(function (x) { return lc(x.id); }), seen = {};
        ds.forEach(function (d, i) {
          var s = lc(d.srcId);
          if (!s) return;
          var h = (i + 1) + '. ' + (d.itemCode || '品目?') + ': ';
          if (seen[s]) add('REVISE_SRC_BAD', h + '変更元の同じ明細行を ' + seen[s] + ' 行目も指しています — 変更元を読み込み直してください');
          else if (oldIds.indexOf(s) < 0) add('REVISE_SRC_BAD', h + '変更元にない明細行を指しています — 変更元を読み込み直してください');
          else seen[s] = i + 1;
        });
        var kept = oldIds.filter(function (x) { return seen[x]; }).length;
        if (kept < oldIds.length) add('REVISE_EXTRA', '変更元の明細 ' + oldIds.length + ' 行 > 入力 (変更元の行) ' + kept + ' 行 — 余る明細の削除はこの版ではできません (COMPASS で削除してから)');
      }
    }
    return out;
  }

  function headerBody(e) {
    var h = {
      cr49f_purchase_contract_no: str(e.no),
      cr49f_contract_date: ymd(e.date),
      cr49f_latest_vanning: ymd(e.deadline),
      cr49f_payment_term: str(e.pay),
      cr49f_exchange_rate: Math.round(Number(e.rate) * 100) / 100
    };
    h['cr49f_packer_id' + BIND] = '/cr49f_packers(' + lc(e.packerId) + ')';
    return h;
  }
  function detailBody(d, ref, isNew) {
    var b = {};
    if (ref) b['cr49f_purchase_contract_id' + BIND] = '/cr49f_purchase_contracts(' + ref + ')';
    b['cr49f_item_id' + BIND] = '/cr49f_items(' + lc(d.itemId) + ')';
    b.cr49f_quantity = tonOf(d.kg).t;
    b.cr49f_count = Number(d.count);
    b.cr49f_price = price2(d.price);
    b.cr49f_incoterms = str(d.inco);
    b.cr49f_loading_port = str(d.pol);
    if (isNew) b.cr49f_closing = false;
    return b;
  }

  /** COMPASS に送る要求 (順番どおり) — 点検 NG の時は呼ばない */
  function buildPlan(e) {
    var plan = [], ds = e.details || [];
    if (e.mode === 'revise') {
      var rid = lc(e.revise.id);
      plan.push({ method: 'PATCH', path: 'cr49f_purchase_contracts(' + rid + ')', body: headerBody(e), note: '契約 (ヘッダー) を同じ行で変更' });
      ds.forEach(function (d, i) {
        if (d.srcId) plan.push({ method: 'PATCH', path: 'cr49f_purchase_details(' + lc(d.srcId) + ')', body: detailBody(d, null, false), note: '明細 ' + (i + 1) + ' を同じ行 (変更元の明細) で変更' });
        else plan.push({ method: 'POST', path: 'cr49f_purchase_details', body: detailBody(d, rid, true), note: '明細 ' + (i + 1) + ' を追加' });
      });
      return plan;
    }
    plan.push({ method: 'POST', path: 'cr49f_purchase_contracts', body: headerBody(e), note: '契約 (ヘッダー) を作る' });
    ds.forEach(function (d, i) {
      plan.push({ method: 'POST', path: 'cr49f_purchase_details', body: detailBody(d, HEADER_REF, true), note: '明細 ' + (i + 1) + ' を作る (契約 = 1 の応答 ID)' });
    });
    return plan;
  }

  function writeAllowed(method, path) {
    path = str(path);
    if (method === 'POST') return WRITE_SETS.indexOf(path) >= 0;
    if (method === 'PATCH') {
      var m = path.match(/^([a-z0-9_]+)\(([^)]+)\)$/);
      return !!m && WRITE_SETS.indexOf(m[1]) >= 0 && GUID.test(m[2]);
    }
    return false;
  }

  function resolveRef(body, id) {
    var o = {};
    Object.keys(body).forEach(function (k) {
      o[k] = typeof body[k] === 'string' ? body[k].split(HEADER_REF).join(lc(id)) : body[k];
    });
    return o;
  }


  // ── 登録後の読み直し照合 (R45 · 設計 v0.5 §③) — 送った値 = 期待値 · 読み直した COMPASS 行 = 実際 ──
  function pathId(path) { var m = str(path).match(/\(([^)]+)\)$/); return m ? lc(m[1]) : ''; }
  function bindId(v) { return pathId(v); }
  function isSet(path, set) { return str(path) === set || str(path).indexOf(set + '(') === 0; }

  function afterHeaderId(sent) {
    var h = (sent || []).filter(function (r) { return isSet(r.path, 'cr49f_purchase_contracts'); })[0];
    if (!h) return '';
    return pathId(h.path) || lc(h.id);   // 変更 = パスの ID · 新規 = 応答 ID
  }

  var H_FIELDS = [
    ['cr49f_purchase_contract_no', '契約番号', 's'], ['cr49f_contract_date', '契約日', 'd'], ['cr49f_latest_vanning', '出荷期限', 'd'],
    ['cr49f_payment_term', '支払条件', 's'], ['cr49f_exchange_rate', '為替', 'n2'], ['cr49f_packer_id' + BIND, '業者', 'g', '_cr49f_packer_id_value']];
  var D_FIELDS = [
    ['cr49f_item_id' + BIND, '品目', 'g', '_cr49f_item_id_value'], ['cr49f_quantity', '数量 (t)', 'n2'], ['cr49f_count', '本数', 'n2'],
    ['cr49f_price', '単価', 'n2'], ['cr49f_incoterms', '渡し', 's'], ['cr49f_loading_port', '積み地', 's']];

  // 1 項目の比べ方 → [期待 (表示), 実際 (表示), 同じ?]
  function cmp1(kind, want, got) {
    if (kind === 'd') { var a = ymd(want), b = ymd(got); return [a, b, a === b]; }
    if (kind === 'n2') {
      var x = Number(want), y = Number(got);
      var ok = got != null && str(got) !== '' && isFinite(x) && isFinite(y) && Math.round(x * 100) === Math.round(y * 100);
      return [want == null ? '' : String(want), got == null ? '' : String(got), ok];
    }
    if (kind === 'g') { var g1 = bindId(want), g2 = lc(got); return [g1, g2, !!g1 && g1 === g2]; }
    return [str(want), str(got), str(want) === str(got)];
  }
  function cmpRow(fields, body, row, where, rowId, diffs) {
    fields.forEach(function (f) {
      if (!Object.prototype.hasOwnProperty.call(body || {}, f[0])) return;   // 送っていない項目は比べない
      var r = cmp1(f[2], body[f[0]], row[f[3] || f[0]]);
      if (!r[2]) diffs.push({ where: where, field: f[1], want: r[0], got: r[1], rowId: rowId });
    });
  }

  function compareAfter(sent, rb) {
    sent = sent || []; rb = rb || {};
    var diffs = [], hid = afterHeaderId(sent), hdr = rb.header || null;
    var hReq = sent.filter(function (r) { return isSet(r.path, 'cr49f_purchase_contracts'); })[0];
    if (!hid) diffs.push({ where: '契約', field: 'ID', want: '応答 ID', got: '見つかりません', rowId: '' });
    else if (!hdr || lc(hdr.cr49f_purchase_contractid) !== hid) diffs.push({ where: '契約', field: '行', want: hid, got: '見つかりません', rowId: hid });
    else if (hReq) cmpRow(H_FIELDS, hReq.body, hdr, '契約', hid, diffs);
    var rows = rb.details || [], byId = {}, used = {};
    rows.forEach(function (d) { byId[lc(d.cr49f_purchase_detailid)] = d; });
    var dReq = sent.filter(function (r) { return isSet(r.path, 'cr49f_purchase_details'); });
    dReq.forEach(function (r, i) {
      var where = '明細 ' + (i + 1), id = pathId(r.path) || lc(r.id);   // 変更 = srcId (パス) · 追加 · 新規 = 応答 ID
      if (!id) { diffs.push({ where: where, field: 'ID', want: '応答 ID', got: '見つかりません', rowId: '' }); return; }
      var row = byId[id];
      if (!row) { diffs.push({ where: where, field: '行', want: id, got: '見つかりません', rowId: id }); return; }
      used[id] = true;
      cmpRow(D_FIELDS, r.body, row, where, id, diffs);
    });
    var extra = rows.map(function (d) { return lc(d.cr49f_purchase_detailid); }).filter(function (x) { return !used[x]; });
    if (hid && hdr && rows.length !== dReq.length)
      diffs.push({ where: '明細', field: '行数', want: String(dReq.length), got: String(rows.length), rowId: extra.join(' ') });
    return { ok: !diffs.length, headerId: hid, diffs: diffs, extra: extra };
  }

  function isTestNo(no) { return NO_TEST_RE.test(str(no).toUpperCase()); }

  /** 書き込み ON の間の錠 (R57 · 決定 D-9 ⑦ 最初の実際の書き込み = TEST 1 件 · D-20 ① TEST 番号はスイッチ ON の試験の時だけ)
   *  flags.write === true && flags.testOnly === true の時だけ点検の行を返す (それ以外 = [] · スイッチ OFF の点検 · ドライランは 変わらない)
   *  ① 契約番号が TEST 番号 (LR-TEST-…) でない → WRITE_TEST_ONLY ② 変更 (Revise) → WRITE_NO_REVISE (TEST 1 件の 2 回目 · 変更は しない)
 *  ③ flags.doneNo (この画面で 登録に成功した番号 · 空でない) → WRITE_ONE_DONE (R58 · 番号に関係なく 2 件目を止める) */
  function writeLock(e, flags) {
    var f = flags || {};
    if (f.write !== true || f.testOnly !== true) return [];
    var out = [], no = str(e && e.no);
    if (!isTestNo(no)) out.push({ code: 'WRITE_TEST_ONLY', msg: '書き込み ON の間は TEST 番号 (LR-TEST-…) だけ登録できます' + (no ? ': ' + no : ''), block: true });
    if (!e || e.mode !== 'new') out.push({ code: 'WRITE_NO_REVISE', msg: '書き込み ON の間は 変更 (Revise) は登録できません (TEST 番号の新規 1 件だけ)', block: true });
    var done = str(f.doneNo);
    if (done) out.push({ code: 'WRITE_ONE_DONE', msg: '書き込み ON の間は 1 件だけ登録できます (この画面で登録済み: ' + done + ' · 次の登録は 決定のあとで)', block: true });
    return out;
  }

  // ── 一括送信 (Dataverse バッチ · R52 · 決定 D-20 ② (가)) — changeset 1 つ = 全部入るか 何も入らないか · fetch 0 · まだ どこからも呼ばない ──
  var CRLF = '\r\n';
  var DV_API = '/api/data/v9.2/';
  var B_BOUNDARY_RE = /boundary=\x22?([^\x22;\s]+)\x22?/i;
  var B_STATUS_RE = /^HTTP\/1\.1 (\d{3})/m;
  var B_CID_RE = /^Content-ID:\s*(\S+)/mi;
  var B_ENTITY_RE = /^OData-EntityId:\s*\S*\(([0-9a-f-]{36})\)\s*$/mi;

  /** 新規の契約ヘッダー POST の Content-ID (1 から) · 無ければ 0 */
  function batchHeaderCid(plan) {
    for (var i = 0; i < (plan || []).length; i++) {
      if (plan[i].method === 'POST' && str(plan[i].path) === WRITE_SETS[0]) return i + 1;
    }
    return 0;
  }

  /** 明細の契約 bind {{HEADER_ID}} → 「$n」 (n = 契約ヘッダーの Content-ID) · ほかの値は そのまま */
  function batchRefBody(body, hcid) {
    var o = {};
    Object.keys(body || {}).forEach(function (k) {
      var v = body[k];
      if (typeof v === 'string' && v.indexOf(HEADER_REF) >= 0) {
        var okRef = v === '/' + WRITE_SETS[0] + '(' + HEADER_REF + ')' || v === WRITE_SETS[0] + '(' + HEADER_REF + ')';
        if (!hcid || k.slice(-BIND.length) !== BIND || !okRef) throw new Error('一括送信: 契約ヘッダーの参照を置き換えられません (' + k + ')');
        o[k] = '$' + hcid;
      } else o[k] = v;
    });
    return o;
  }

  function batchBody(plan, base, batchId, csId) {
    plan = plan || [];
    if (!plan.length) throw new Error('一括送信: 計画が空です');
    base = str(base).replace(/\/+$/, '');
    batchId = str(batchId) || 'batch_a01';
    csId = str(csId) || 'changeset_a01';
    var hcid = batchHeaderCid(plan), parts = [], L = ['--' + batchId, 'Content-Type: multipart/mixed; boundary=\x22' + csId + '\x22', ''];
    plan.forEach(function (p, i) {
      var cid = i + 1, m = str(p.method), isPost = m === 'POST';
      if (!isPost && m !== 'PATCH') throw new Error('一括送信: POST · PATCH だけ (' + (m || '?') + ')');
      if (!writeAllowed(m, p.path)) throw new Error('一括送信: 書き込み先が許可外 (' + m + ' ' + str(p.path) + ')');
      var body = batchRefBody(p.body, hcid);
      parts.push({ cid: cid, method: m, path: str(p.path), body: body });
      L.push('--' + csId, 'Content-Type: application/http', 'Content-Transfer-Encoding: binary', 'Content-ID: ' + cid, '',
        m + ' ' + base + DV_API + str(p.path) + ' HTTP/1.1', 'Content-Type: application/json; type=entry');
      if (isPost) L.push('Prefer: return=representation');
      L.push('', JSON.stringify(body));
    });
    L.push('--' + csId + '--', '', '--' + batchId + '--', '');
    return { contentType: 'multipart/mixed; boundary=\x22' + batchId + '\x22', url: base + '/api/data/v9.2/$batch', body: L.join(CRLF), parts: parts };
  }

  // multipart 文 → 部分の配列 (閉じる境界が無ければ null)
  function batchSplit(text, boundary) {
    var t = String(text || '').split(CRLF).join('\n'), d = '--' + boundary;
    if (t.indexOf(d + '--') < 0) return null;
    var k = t.indexOf(d + '\n');
    if (k < 0) return null;
    var body = t.slice(k + d.length + 1).split('\n' + d + '--')[0];
    return body.split('\n' + d + '\n').map(function (x) { return x.replace(/^\n+|\n+$/g, ''); });
  }

  // 応答 1 つ → 作った行の ID (OData-EntityId · または 本文 JSON の ID 列) · 変更 (PATCH) はパスの ID でもよい
  function batchIdOf(part, p) {
    var m = part.match(B_ENTITY_RE);
    if (m) return m[1].toLowerCase();
    var a = part.indexOf('{'), b = part.lastIndexOf('}');
    if (a >= 0 && b > a) {
      var o;
      try { o = JSON.parse(part.slice(a, b + 1)); } catch (e) { return ''; }
      var v = str(o && o[isSet(p.path, WRITE_SETS[0]) ? 'cr49f_purchase_contractid' : 'cr49f_purchase_detailid']);
      if (GUID.test(v)) return v.toLowerCase();
    }
    return p.method === 'PATCH' ? pathId(p.path) : '';
  }

  function batchParse(status, contentType, text, parts) {
    parts = parts || [];
    var st = Number(status) || 0, okHttp = st >= 200 && st < 300, statuses = [];
    var unk = function (why) {
      return { state: 'unknown', made: null, ids: [], statuses: statuses, error: '応答を読めません (' + why + ')' };   // (v0.5) 「登録された可能性」 「重複確認」 の案内は 画面 (index.html dryFailMsgE) 一か所だけ
    };
    var rej = function (code, cid, msg) {
      return { state: 'rejected', made: 0, ids: [], statuses: statuses,
        error: 'COMPASS 一括送信 ' + code + (cid ? ' (Content-ID ' + cid + ')' : '') + (msg ? ': ' + msg : '') };   // (v0.6) 「何も 登録されていません」 の案内は 画面 (index.html dryFailMsgE) 一か所だけ
    };
    try {
      var ct = String(contentType || ''), bm = ct.match(B_BOUNDARY_RE);
      if (!bm || !/multipart\/mixed/i.test(ct)) {
        if (st >= 400 && st < 500 && st !== 408) return rej(st, '', '');   // 要求ごと断られた (changeset は動いていない)
        return unk(st ? 'HTTP ' + st + ' · 区切りなし' : '通信が切れた');
      }
      var outer = batchSplit(text, bm[1]);
      if (!outer) return unk('バッチの区切りなし');
      var resp = {}, err = '';
      for (var i = 0; i < outer.length; i++) {
        var o = outer[i], head = o.split('\n\n')[0], cm = head.match(B_BOUNDARY_RE);
        if (cm && /multipart\/mixed/i.test(head)) {          // changeset の応答 (成功のとき)
          var inner = batchSplit(o, cm[1]);
          if (!inner) return unk('changeset の区切りなし');
          for (var j = 0; j < inner.length; j++) {
            var sm = inner[j].match(B_STATUS_RE), ci = inner[j].match(B_CID_RE);
            if (!sm || !ci) return unk('状態 / Content-ID なし');
            statuses.push([ci[1], Number(sm[1])]);
            resp[ci[1]] = inner[j];
          }
        } else {                                              // 1 つだけの応答 (changeset が失敗したとき)
          var s1 = o.match(B_STATUS_RE), c1 = o.match(B_CID_RE);
          if (!s1) return unk('状態なし');
          statuses.push([c1 ? c1[1] : '', Number(s1[1])]);
          if (Number(s1[1]) >= 400 && !err) {
            var a = o.indexOf('{'), b = o.lastIndexOf('}');
            try { err = str(((JSON.parse(o.slice(a, b + 1)) || {}).error || {}).message).slice(0, 200); } catch (e) { err = ''; }
          }
        }
      }
      var bad = statuses.filter(function (x) { return x[1] >= 300; });
      if (bad.length) return rej(bad[0][1], bad[0][0] || '?', err);
      var want = parts.map(function (p) { return String(p.cid); }).sort().join(','), got = statuses.map(function (x) { return x[0]; }).sort().join(',');
      if (!parts.length || want !== got) return unk('応答の数 / Content-ID が要求と合いません');
      var ids = [];
      for (var k = 0; k < parts.length; k++) {
        var id = batchIdOf(resp[String(parts[k].cid)], parts[k]);
        if (!id) return unk('Content-ID ' + parts[k].cid + ' の ID なし');
        ids.push(id);
      }
      if (!okHttp) return unk('HTTP ' + st + ' なのに 中身は全部成功');
      return { state: 'ok', made: parts.length, ids: ids, statuses: statuses, error: '' };
    } catch (e) {
      return unk((e && e.name) || 'Error');
    }
  }

  root.LEENAI_ENTRY = {
    VERSION: VERSION, WRITE_SETS: WRITE_SETS, HEADER_REF: HEADER_REF,
    packerStats: packerStats, itemStats: itemStats, priceWarn: priceWarn, inferRyakugo: inferRyakugo, suggestNo: suggestNo,
    tonOf: tonOf, price2: price2, pickFxEntity: pickFxEntity, pickFxFields: pickFxFields, pickRate: pickRate,
    checkEntry: checkEntry, buildPlan: buildPlan, writeAllowed: writeAllowed, resolveRef: resolveRef,
    afterHeaderId: afterHeaderId, compareAfter: compareAfter,
    isTestNo: isTestNo, writeLock: writeLock, batchHeaderCid: batchHeaderCid, batchBody: batchBody, batchParse: batchParse
  };
})(typeof window !== 'undefined' ? window : this);
/* ✦ Powered by LEENAI Automation System */
