/*
 * 乱数表だけの言葉（共通の辞書 shared/i18n.js に足す）
 * - 共通の言葉（opt.pos：後衛・前衛・両方）は shared/i18n.js にある。ここには乱数表だけのグループと画面の文を置く。
 * - opt.* は schema.md 12章の「キー」の列だけ（R-9：アプリごとに作らない）：
 *   opt.rule・opt.pair_kind・opt.team_type・opt.round_state（play / rest）・opt.round_role（back / front）。opt.pos は共通（shared/i18n.js）。
 * - 同じ値の乱数表だけの言い回しと、保存しない画面の言葉は ui.* に置く：
 *   ui.pos_only（後衛のみ…）・ui.pos_short・ui.round_role_short（後・前）・ui.pair_kind_short・ui.member_state・ui.round_status（回戦のカードの表示）・ui.auto_name
 * - 画面の文は ui.* / msg.* / warn.*。{name} のような印は、呼ぶときに渡した値に置きかわる。
 */
(function (root) {
  'use strict';
  const I18N = root.I18N || (typeof require === 'function' ? require('../shared/i18n.js') : null);
  I18N.register('ja', {
      // ---- 決まった値（opt.<グループ>.<値>） ----
      // 登録するポジション（players.pos の値）を、乱数表では「できること」として出す言い回し
      'ui.pos_only.back': '後衛のみ', 'ui.pos_only.front': '前衛のみ', 'ui.pos_only.all': '両方可',
      'ui.pos_short.back': '後衛', 'ui.pos_short.front': '前衛', 'ui.pos_short.all': '両方可',
      'opt.round_role.back': '後衛', 'opt.round_role.front': '前衛',                            // 12章「回戦での役割」
      'ui.round_role_short.back': '後', 'ui.round_role_short.front': '前',
      'opt.round_state.play': '出場', 'opt.round_state.rest': '休み',                           // 12章「回戦での状態」
      'opt.team_type.normal': '', 'opt.team_type.double_back': 'ダブル後衛', 'opt.team_type.double_front': 'ダブル前衛',
      'opt.rule.ng': '絶対NG', 'opt.rule.avoid': 'なるべく避ける', 'opt.rule.ok': '問題なし',
      'opt.pair_kind.must': '絶対ペア', 'opt.pair_kind.prefer': 'できればペア',
      'ui.pair_kind_short.must': '絶対', 'ui.pair_kind_short.prefer': 'できれば',
      'ui.member_state.active': '参加中', 'ui.member_state.away': '抜け',
      // 回戦のカードの表示（保存しない・乱数表だけ）
      'ui.round_status.done': '終了', 'ui.round_status.current': '進行中', 'ui.round_status.stale': '条件変更あり', 'ui.round_status.planned': '予定',
      'ui.auto_name.back': '後衛', 'ui.auto_name.front': '前衛', 'ui.auto_name.all': '両方',   // 自動で付ける名前の頭

      // ---- 画面の部品 ----
      'ui.round': '第{n}回戦', 'ui.round_done_suffix': '（終了）', 'ui.court': '{n}コート', 'ui.vs': 'vs',
      'ui.deleted': '（削除）', 'ui.manual': '手動変更', 'ui.guest': 'ゲスト',
      'ui.mark_done': '終了にする', 'ui.mark_undone': '未終了に戻す', 'ui.regen_here': 'ここから組み直す',
      'ui.done_rounds': '終了した回戦（{n}）', 'ui.empty_rounds': 'まだ組み合わせがありません。<br>「次の回戦を作成」を押してください（参加中 {n} 人）',
      'ui.banner_stale': 'メンバーか条件が変わりました。未終了の回戦（第{n}回戦〜）を今のメンバーで組み直せます。', 'ui.regen': '組み直す',
      'ui.member_stats': '{played}試合・休み{rest}回', 'ui.no_members': 'メンバーがいません。上で人数を入れるか、下から追加してください。',
      'ui.name': '名前', 'ui.delete': '削除',
      'ui.court_note': '参加中 {a} 人 → 1回戦に {p} 人が試合、{r} 人が休み',
      'ui.no_pairs': '指定ペアはありません', 'ui.pair_becomes': '（{type}になります）',
      'ui.st_name': '名前', 'ui.st_state': '状態', 'ui.st_played': '試合', 'ui.st_rest': '休み', 
      'ui.st_double': 'ダブル後/前', 'ui.st_partner': '一番多く組んだ相手',
      'ui.text': 'テキスト', 'ui.close': '閉じる', 'ui.reset': 'リセット', 'ui.reset_q': 'どこまで消しますか？',
      'ui.clear_rounds': '新しい練習を始める（メンバーと条件は残す）', 'ui.clear_all': '初期状態に戻す（後衛5・前衛5）', 'ui.cancel': 'やめる',
      'ui.a2hs_title': 'ホーム画面に追加', 'ui.a2hs_body': 'Safariの下にある共有ボタン（□に↑）をタップし、「ホーム画面に追加」を選んでください。次からはアイコンから全画面で開けます。',

      // ---- 回戦の警告（warn.<コード>） ----
      'warn.too_few': '参加者が4人未満のため試合を組めません',
      'warn.ng_unavoidable': '{type}を「絶対NG」にしていますが、人数の都合で避けられませんでした',
      'warn.out_of_pos': '{name} が{role}に入っています（登録は{pos}）',
      'warn.ng_team': '{type}（絶対NG）：{names}',
      'warn.must_split': '絶対ペアが分かれています：{a}・{b}',
      'warn.deleted_in': '削除した人が入っています。休みの人と入れ替えるか、組み直してください',
      'warn.away_in': '抜けた人が入っています。休みの人と入れ替えるか、組み直してください',

      // ---- お知らせ ----
      'msg.need4': '参加中が4人以上必要です', 'msg.made_one': '第{n}回戦を作成しました', 'msg.made_many': '{n}回戦分を作成しました',
      'msg.regen': '第{n}回戦から組み直しました', 'msg.undo': '元に戻しました', 'msg.no_rounds': 'まだ組み合わせがありません',
      'msg.copied': 'コピーしました。LINE等に貼り付けできます', 'msg.cleared': '新しい練習を始めました', 'msg.reset': '初期状態に戻しました',
      'msg.back': '{name}さんが復帰', 'msg.away': '{name}さんが抜けました。乱数表で組み直せます', 'msg.added': '{name}さんを追加しました。乱数表で組み直せます',
      'msg.pick_two': '違う2人を選んでください', 'msg.already_must': 'すでに別の絶対ペアに入っている人がいます',
      'msg.role_swapped': '後衛・前衛を交代しました', 'msg.swapped': '{a} と {b} を入れ替えました',
      'msg.swapped_hint': '（後の予定も合わせるなら次の回戦で「ここから組み直す」）', 'msg.installed': 'インストールしました',
      'msg.making': '作成中… {i} / {n}',
      'msg.save_failed': 'この端末に保存できませんでした（空き容量・プライベートモードなど）。閉じると消えるのでご注意ください',
      'msg.repaired': '保存データの一部が壊れていたので直しました（読めない回戦 {n} 件を外しました）。もとのデータは端末に残してあります',
      'msg.repaired0': '保存データの一部が壊れていたので直しました。もとのデータは端末に残してあります',
      'msg.broken': '保存データを読めなかったので、初期状態で始めました。もとのデータは端末に残してあります',
      'msg.synced': '別の画面で変更されたので、読みこみ直しました',
      'ui.newer_title': '新しい版のデータです', 'ui.newer_body': 'このデータは、新しい版の乱数表で保存されています。ページを再読み込みして最新版にしてください。データは消さずにそのまま残してあります（この画面での変更は保存されません）。',
      'msg.migrated': '保存データを新しい形式に変換しました。変換前のデータは端末に残してあります'
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = I18N;
})(typeof self !== 'undefined' ? self : this);
