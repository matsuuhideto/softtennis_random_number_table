/*
 * 翻訳辞書（全アプリ共通の土台・schema.md P-8）
 * - 共通の辞書：データベースに入る決まった値のうち、どのアプリでも同じ言葉で出すもの（opt.<キー>.<値>）。
 *   キーと値は schema.md 12章「値の辞書」の「キー」の列にそろえ、アプリごとに opt.* のキーを作らない（R-9）。
 *   同じ値をアプリだけの言い回しで出したいとき（「後衛のみ」など）は ui.<グループ>.<値> に置く。
 * - アプリだけの言葉は、各アプリが register() で足す（乱数表は js/i18n-ranshu.js）。
 *   同じキーがあればアプリの言葉が使われる。共通の言葉を上書きするのは避け、言い回しを変えたいときは別のグループを作る。
 * - いまは日本語だけ。言語を足すときは register('en', {...})（ないキーは日本語に戻る）。
 */
(function (root) {
  'use strict';
  const COMMON = {
    ja: {
      // 12章「ポジション」（players.pos。試合の中の選手は back / front）
      'opt.pos.back': '後衛', 'opt.pos.front': '前衛', 'opt.pos.all': '両方'
    }
  };
  const DICT = { ja: Object.assign({}, COMMON.ja) };
  let lang = 'ja';

  /** 言葉を足す。アプリの辞書は共通の辞書のあとに足す */
  function register(l, words) { DICT[l] = Object.assign(DICT[l] || {}, words); }
  function t(k, p) {
    let s = DICT[lang] && DICT[lang][k] !== undefined ? DICT[lang][k] : DICT.ja[k] !== undefined ? DICT.ja[k] : k;
    if (p) s = s.replace(/\{(\w+)\}/g, (m, x) => (p[x] !== undefined ? p[x] : m));
    return s;
  }
  function setLang(l) { if (DICT[l]) lang = l; return lang; }
  /** opt.<キー>.<値> の言葉の一覧（{値: 言葉}）。選択肢を作るときに使う。ns に 'ui' を渡すとアプリだけの言い回し（ui.<グループ>.<値>） */
  function opts(group, values, ns) { const o = {}; for (const v of values) o[v] = t((ns || 'opt') + '.' + group + '.' + v); return o; }

  const api = { t, setLang, opts, register, DICT, COMMON };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.I18N = api;
})(typeof self !== 'undefined' ? self : this);
