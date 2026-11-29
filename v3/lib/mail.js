/* ✦ Powered by LEENAI Automation System
 * CONTRACT_TOOL v3 — lib/mail.js v0.1 (A-01 R9 · 2026-11-29) — ④ 契約書・送付 ③ メール確認・送付 の部品
 *
 *   buildGroups(rows, o)           承認済 の行 → 業者ごとのメール束 [{key, vendor, person, to[], cc[], rows[], subject, body, problems[]}]
 *                                  (同じ業者 · 同じ To = 1 通 · 添付 = 契約ごとの保存済み PDF)
 *   subjectOf(nos, tag)            件名 「[LR-YYMMXX1,2] 御契約書のご送付　{tag}」 (モックアップ ③ Mail.dc.html)
 *   bodyOf(g, company)             本文 (モックアップ ③ の文言 · 前金のご案内 · 署名 = 自社設定 company.mail.sign · 末尾 ✦)
 *   buildMessage(g, atts, o)       Graph message JSON (Text 本文 · 添付 fileAttachment · X-LEENAI-MailGroup ヘッダー)
 *                                  o.mode = 'live' (業者へ) | 'test' (自分宛 1 名 · CC 0 · 件名 [test] · 本文の上に本来の宛先)
 *   sendGroup(io, cfg, g, o)       送付の流れ (R5 P2 設計 = HANNYU 方式 ③):
 *                                  ① 記録をもう一度読む (全部 承認済 か) → ② 保存済み PDF を読みハッシュ照合 → ③ 下書き作成
 *                                  → ④ 下書きを読み直して照合 (件名 · To · CC · BCC 0 · 添付名) → ⑤ 記録 送付中 (ロック)
 *                                  → ⑥ 下書きを送る → ⑦ 記録 送付済 + sent_by · sent_at · mail_group · internet_message_id · mode
 *                                  失敗: ①〜④ = 記録を変えずに止める · ⑤ 途中 / ⑥ = 送付中 → 承認済 に戻す ·
 *                                        ⑦ (送った後の記録失敗) = 戻さない (送付中 のまま · 二重送付を防ぐ · 手で確認)
 *                                  io = {get(url), patch(url, body), pdfBytes(path), sha256(bytes), createDraft(msg), getDraft(id), sendDraft(id)}
 *   pdfPath(dir, row) · sha256Hex(bytes) · b64(bytes)
 *
 * 原則:
 *  - このファイルの中に fetch 0 · 実際の業者値 0 · 自社の名前・署名も 0 (company.json から)
 *  - 差出人 = 押した社員本人 (/me · 決定 #18) · To = MAIL1 · CC = MAIL2〜 (決定 #12) + 自社 CC (company.mail.cc · 任意)
 *  - 同じ契約・回 (Title = 契約番号#Rev) は 承認済 の時だけ送る · 送付中 / 送付済 は送らない (二重送付なし · 매크로 부록 A 버그는 옮기지 않음)
 */
(function (root) {
  'use strict';

  var VERSION = '0.1';
  var POWERED = '✦ Powered by LEENAI Automation System';
  var MAX_ATTACH = 2900000;      // 下書き 1 回で付ける上限 (HANNYU 2,900,000 B と同じ) — 超えたら止める
  var SUBJECT_BASE = '御契約書のご送付';

  function str(v) { return v == null ? '' : String(v).trim(); }
  function uniq(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }
  function lower(a) { return a.map(function (x) { return str(x).toLowerCase(); }); }
  function sameSet(a, b) {
    var x = uniq(lower(a)).sort(), y = uniq(lower(b)).sort();
    return x.length === y.length && x.every(function (v, i) { return v === y[i]; });
  }
  function yen(n) { return Number(n || 0).toLocaleString('ja-JP'); }
  function md(d) { var m = str(d).match(/^\d{4}-(\d{2})-(\d{2})/); return m ? Number(m[1]) + '/' + Number(m[2]) : ''; }

  /** 件名の番号: 同じ頭 (例 LR-YYMMXX) で末尾の数字だけ違えば 「LR-YYMMXX1,2」 · 違う頭は 「, 」 で並べる */
  function compactNos(nos) {
    var groups = [], by = {};
    uniq(nos.map(str)).forEach(function (no) {
      var m = no.match(/^(.*?)(\d+)$/);
      var head = m ? m[1] : no, tail = m ? m[2] : '';
      if (!m) { groups.push({ head: no, tails: [] }); return; }
      if (!by[head]) { by[head] = { head: head, tails: [] }; groups.push(by[head]); }
      by[head].tails.push(tail);
    });
    return groups.map(function (g) { return g.head + g.tails.join(','); }).join(', ');
  }
  function subjectOf(nos, tag) {
    return '[' + compactNos(nos) + '] ' + SUBJECT_BASE + (str(tag) ? '　' + str(tag) : '');
  }

  function mailCfg(company) { return (company && company.mail) || {}; }

  /**
   * bodyOf(g, company) — モックアップ ③ の文言そのまま (宛名 · 挨拶 · 添付の案内 · 前金のご案内 · 結び · 署名 · 自動送信の一文 · ✦)
   */
  function bodyOf(g, company) {
    var mc = mailCfg(company);
    var L = [];
    L.push(g.vendor);
    L.push('  ' + (str(g.person) || 'ご担当者') + ' 様');
    L.push('いつも大変お世話になっております。');
    L.push('');
    L.push('添付の通り、契約書を送付させて頂きますので、ご確認後サインバックお願い致します。');
    L.push('');
    var adv = g.rows.filter(function (r) { return r.adv && r.adv.amount > 0; });
    if (adv.length) {
      var dates = uniq(adv.map(function (r) { return md(r.adv.date); }));
      L.push('前金のご案内 (' + (dates.length === 1 && dates[0] ? dates[0] + ' ' : '') + '振込予定・税込)');
      adv.forEach(function (r) {
        L.push('　' + r.no + '　¥' + yen(r.adv.amount) + ' (' + r.adv.pct + '%)' + (dates.length > 1 && md(r.adv.date) ? '　' + md(r.adv.date) + ' 振込予定' : ''));
      });
    }
    L.push('どうぞよろしくお願い致します。');
    L.push('');
    L.push(str(company && company.name));
    str(mc.sign).split(/\r?\n/).forEach(function (s) { L.push(s); });
    L.push('');
    L.push('このメールは担当者確認後自動送信させて頂いております。');
    L.push(POWERED);
    return L.join('\n');
  }

  /**
   * buildGroups(rows, o) — rows = list.js buildListRows の行 (status 承認済 だけ使う)
   * o = {company, user}
   * 行の記録 (row.log.fields) から: Title · rev · itemId · pdf_path · pdf_sha256 · prepay_rate · prepay_amount · prepay_date
   */
  function buildGroups(rows, o) {
    o = o || {};
    var mc = mailCfg(o.company);
    var extraCc = (mc.cc || []).map(str).filter(Boolean);
    var groups = [], by = {};
    (rows || []).forEach(function (r) {
      if (r.status !== '承認済' || !r.log) return;
      var to = uniq((r.toList || []).map(str));
      var key = (r.paId || r.vendor) + '|' + lower(to).sort().join(',');
      var g = by[key];
      if (!g) {
        g = by[key] = { key: key, vendor: r.vendor, paId: r.paId || '', person: '', to: to, cc: [], rows: [], problems: [] };
        groups.push(g);
      }
      (r.ccList || []).concat(extraCc).forEach(function (c) {
        c = str(c);
        if (c && lower(g.to).indexOf(c.toLowerCase()) < 0 && lower(g.cc).indexOf(c.toLowerCase()) < 0) g.cc.push(c);
      });
      var f = r.log.fields || {};
      if (!g.person) g.person = str(r.person);
      g.rows.push({
        no: r.no, rev: r.log.rev || 0, title: r.log.title, itemId: r.log.itemId,
        pdfPath: str(f.pdf_path), pdfSha: str(f.pdf_sha256).toLowerCase(),
        adv: Number(f.prepay_amount) > 0 ? { pct: Number(f.prepay_rate) || 0, amount: Number(f.prepay_amount), date: str(f.prepay_date).slice(0, 10) } : null,
        attach: r.no + (r.log.rev ? '_R' + r.log.rev : '') + '.pdf'
      });
    });
    groups.forEach(function (g) {
      g.rows.sort(function (a, b) { return a.no < b.no ? -1 : 1; });
      g.subject = subjectOf(g.rows.map(function (x) { return x.no; }), mc.tag);
      g.body = bodyOf(g, o.company);
      g.advance = g.rows.some(function (x) { return !!x.adv; });
      if (!g.to.length) g.problems.push({ code: 'NO_TO', msg: '宛先 (To) なし → 手動送付' });
      g.rows.forEach(function (x) {
        if (!x.pdfPath || !x.pdfSha) g.problems.push({ code: 'NO_PDF', msg: x.no + ': 保存した PDF がない (② で PDF 作成)' });
        if (x.rev > 0) g.problems.push({ code: 'REVISE', msg: x.no + ': Revise #' + x.rev + ' の送付は次の版' });
      });
      if (!str(o.company && o.company.name) || !str(mc.sign)) g.problems.push({ code: 'NO_SIGN', msg: '自社メール設定 (company.json の name · mail.sign) がない' });
      if (!str(o.user)) g.problems.push({ code: 'NO_USER', msg: 'ログインした人のメールが分からない' });
    });
    return groups;
  }

  function rcp(list) { return list.map(function (a) { return { emailAddress: { address: a } }; }); }

  /**
   * buildMessage(g, atts, o) — atts = [{name, b64}] · o = {mode:'live'|'test', user, mailGroup}
   */
  function buildMessage(g, atts, o) {
    o = o || {};
    var test = o.mode === 'test';
    var body = g.body;
    if (test) body = '【テスト送付 — 本来の宛先】 To: ' + g.to.join(', ') + ' / CC: ' + (g.cc.join(', ') || '—') + '\n\n' + body;
    return {
      subject: (test ? '[test] ' : '') + g.subject,
      body: { contentType: 'Text', content: body },
      toRecipients: rcp(test ? [o.user] : g.to),
      ccRecipients: rcp(test ? [] : g.cc),
      bccRecipients: [],
      attachments: (atts || []).map(function (a) {
        return { '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: 'application/pdf', contentBytes: a.b64 };
      }),
      internetMessageHeaders: [{ name: 'X-LEENAI-MailGroup', value: o.mailGroup || '' }]
    };
  }

  function addrs(list) { return (list || []).map(function (x) { return str(x && x.emailAddress && x.emailAddress.address); }); }

  /** 下書きを読み直した結果 (Graph message) ↔ 作った message */
  function verifyDraft(d, msg) {
    var bad = [];
    if (!d) return ['下書きを読めない'];
    if (str(d.subject) !== str(msg.subject)) bad.push('件名');
    if (!sameSet(addrs(d.toRecipients), addrs(msg.toRecipients))) bad.push('To');
    if (!sameSet(addrs(d.ccRecipients), addrs(msg.ccRecipients))) bad.push('CC');
    if (addrs(d.bccRecipients).filter(Boolean).length) bad.push('BCC');
    var an = ((d.attachments || []).filter(function (a) { return !a.isInline; })).map(function (a) { return str(a.name); }).sort();
    var want = msg.attachments.map(function (a) { return a.name; }).sort();
    if (an.join('|') !== want.join('|')) bad.push('添付 (' + an.length + '/' + want.length + ')');
    return bad;
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function groupId(g, at) {
    var d = new Date(at);
    return 'MG-' + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) +
      '-' + (g.paId || 'X') + '-' + g.rows.length;
  }

  function listBase(cfg) {
    return 'https://graph.microsoft.com/v1.0/sites/' + cfg.siteId + '/lists/' + encodeURIComponent(cfg.listName) + '/items';
  }
  function findByTitle(io, cfg, title) {
    var url = listBase(cfg) + '?$expand=fields&$filter=' + encodeURIComponent("fields/Title eq '" + title.replace(/'/g, "''") + "'");
    return Promise.resolve(io.get(url)).then(function (r) { return (r && r.value && r.value[0]) || null; });
  }
  function patchItem(io, cfg, id, fields) {
    return Promise.resolve(io.patch(listBase(cfg) + '/' + encodeURIComponent(id) + '/fields', fields));
  }

  function fail(code, msg, extra) { var e = { code: code, msg: msg }; for (var k in (extra || {})) e[k] = extra[k]; return e; }

  /**
   * sendGroup(io, cfg, g, o) — o = {mode:'live'|'test', user, at (ISO · 試験用)}
   * → Promise {ok:true, mode, mailGroup, internetMessageId, sentAt, items:[{title, itemId}], steps:[…]}
   *   失敗 = reject {code, msg, steps, reverted?}
   *   code: LIST_NOT_READY · PROBLEMS · NOT_APPROVED (二重送付) · PDF_MISSING · PDF_HASH · ATTACH_TOO_LARGE · DRAFT_FAIL ·
   *         VERIFY_FAIL · LOCK_FAIL · SEND_FAIL · RECORD_FAIL (送った後)
   */
  function sendGroup(io, cfg, g, o) {
    o = o || {};
    var mode = o.mode === 'test' ? 'test' : 'live';
    var steps = [];
    var at = o.at || new Date().toISOString();
    var mg = groupId(g, at);
    function step(s) { steps.push(s); }
    if (!cfg || !cfg.siteId) return Promise.reject(fail('LIST_NOT_READY', '送付記録リスト 作成待ち', { steps: steps }));
    var probs = (g.problems || []).filter(function (p) { return !(mode === 'test' && p.code === 'NO_TO'); });
    if (probs.length) return Promise.reject(fail('PROBLEMS', probs.map(function (p) { return p.msg; }).join(' / '), { steps: steps }));
    var items = [], atts = [], msg = null, draft = null, locked = [];

    // ① 記録をもう一度読む (全部 承認済)
    return g.rows.reduce(function (p, x) {
      return p.then(function () {
        return findByTitle(io, cfg, x.title).then(function (cur) {
          var st = cur ? str((cur.fields || {}).status) : '';
          step('read ' + x.title + ' ' + (st || 'なし'));
          if (!cur || st !== '承認済') throw fail('NOT_APPROVED', x.title + ' は ' + (st || '記録なし') + ' — 送れません (二重送付なし)');
          items.push({ title: x.title, itemId: String(cur.id), fields: cur.fields || {} });
        });
      });
    }, Promise.resolve()).then(function () {
      // ② 保存済み PDF → ハッシュ照合 (記録した pdf_path · pdf_sha256 は いま読んだ行のもの)
      var total = 0;
      return items.reduce(function (p, it, i) {
        return p.then(function () {
          var path = str(it.fields.pdf_path), want = str(it.fields.pdf_sha256).toLowerCase();
          if (!path || !want) throw fail('PDF_MISSING', it.title + ': 保存した PDF の記録がない');
          return Promise.resolve(io.pdfBytes(path)).then(function (bytes) {
            if (!bytes) throw fail('PDF_MISSING', it.title + ': PDF がない (' + path + ')');
            return Promise.resolve(io.sha256(bytes)).then(function (h) {
              step('pdf ' + g.rows[i].attach + ' ' + (h === want ? 'ハッシュ一致' : 'ハッシュ不一致'));
              if (h !== want) throw fail('PDF_HASH', it.title + ': PDF のハッシュが記録と違う');
              total += bytes.byteLength || bytes.length || 0;
              atts.push({ name: g.rows[i].attach, b64: b64(bytes) });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        if (total > MAX_ATTACH) throw fail('ATTACH_TOO_LARGE', '添付が大きい (' + total + ' B) — Outlook で送ってください');
      });
    }).then(function () {
      // ③ 下書き
      msg = buildMessage(g, atts, { mode: mode, user: o.user, mailGroup: mg });
      return Promise.resolve(io.createDraft(msg)).catch(function (e) {
        throw fail('DRAFT_FAIL', '下書きを作れません: ' + ((e && (e.msg || e.message)) || e));
      });
    }).then(function (d) {
      draft = d || {};
      step('draft ' + (draft.id ? 'ok' : 'なし'));
      if (!draft.id) throw fail('DRAFT_FAIL', '下書き ID がない');
      // ④ 読み直して照合
      return Promise.resolve(io.getDraft(draft.id)).then(function (back) {
        var bad = verifyDraft(back, msg);
        step('verify ' + (bad.length ? 'NG ' + bad.join(',') : 'ok'));
        if (bad.length) throw fail('VERIFY_FAIL', '下書きの照合が合わない (' + bad.join(' · ') + ') — 下書きは残して送りません');
        if (back && back.internetMessageId) draft.internetMessageId = back.internetMessageId;
      });
    }).then(function () {
      if (mode === 'test') return null;     // テスト送付 = 記録を変えない
      // ⑤ 送付中 (ロック)
      return items.reduce(function (p, it) {
        return p.then(function () {
          return patchItem(io, cfg, it.itemId, { status: '送付中', mail_group: mg }).then(function () { locked.push(it); step('lock ' + it.title); });
        });
      }, Promise.resolve()).catch(function (e) {
        return revert().then(function () { throw fail('LOCK_FAIL', '送付中にできません: ' + ((e && (e.msg || e.message)) || e), { reverted: true }); });
      });
    }).then(function () {
      // ⑥ 送る
      return Promise.resolve(io.sendDraft(draft.id)).then(function () { step('send ok'); }, function (e) {
        step('send NG');
        return revert().then(function () { throw fail('SEND_FAIL', '送付できません: ' + ((e && (e.msg || e.message)) || e) + ' — 承認済 に戻しました', { reverted: true }); });
      });
    }).then(function () {
      var sentAt = new Date().toISOString();
      if (mode === 'test') return { ok: true, mode: mode, mailGroup: mg, internetMessageId: str(draft.internetMessageId), sentAt: sentAt, items: [], steps: steps };
      // ⑦ 送付済
      var fields = { status: '送付済', sent_by: o.user || '', sent_at: sentAt, mail_group: mg, internet_message_id: str(draft.internetMessageId), mode: mode };
      return items.reduce(function (p, it) {
        return p.then(function () { return patchItem(io, cfg, it.itemId, fields).then(function () { step('sent ' + it.title); }); });
      }, Promise.resolve()).then(function () {
        return { ok: true, mode: mode, mailGroup: mg, internetMessageId: fields.internet_message_id, sentAt: sentAt,
          items: items.map(function (it) { return { title: it.title, itemId: it.itemId }; }), steps: steps };
      }, function (e) {
        throw fail('RECORD_FAIL', 'メールは送りました が 記録 (送付済) に失敗 — 送付中 のまま (もう一度送らないで、リストを確認): ' + ((e && (e.msg || e.message)) || e));
      });
    }).catch(function (e) {
      if (!e || !e.code) e = fail('ERROR', (e && e.message) || String(e));
      e.steps = steps;
      throw e;
    });

    // 送付中 → 承認済 に戻す (ロックしたものだけ)
    function revert() {
      return locked.reduce(function (p, it) {
        return p.then(function () {
          return patchItem(io, cfg, it.itemId, { status: '承認済', mail_group: '' }).then(function () { step('revert ' + it.title); }, function () { step('revert NG ' + it.title); });
        });
      }, Promise.resolve());
    }
  }

  // ── 小物 ──
  /** PDF 保存場所: {dir}{契約日 YYYY-MM}/{契約番号}[_R{rev}].pdf */
  function pdfPath(dir, row, rev) {
    var ym = str(row.date).slice(0, 7);
    return str(dir).replace(/\/?$/, '/') + ym + '/' + row.no + (rev ? '_R' + rev : '') + '.pdf';
  }
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function sha256Hex(bytes) {
    var c = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : null;
    if (!c) return Promise.reject(new Error('crypto.subtle なし'));
    return c.subtle.digest('SHA-256', bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes)).then(hex);
  }
  function b64(bytes) {
    var u = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
    var s = '';
    for (var i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(u).toString('base64');
  }

  var API = {
    VERSION: VERSION, MAX_ATTACH: MAX_ATTACH,
    compactNos: compactNos, subjectOf: subjectOf, bodyOf: bodyOf, buildGroups: buildGroups, buildMessage: buildMessage,
    verifyDraft: verifyDraft, sendGroup: sendGroup, pdfPath: pdfPath, sha256Hex: sha256Hex, b64: b64
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.LEENAI_MAIL = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
// ✦ Powered by LEENAI Automation System
