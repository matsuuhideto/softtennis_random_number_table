/* =====================================================================
   ソフトテニス 統合アプリ 共通：ペアの相性の表（shared/compat.js）
   後衛のタイプ × 前衛のタイプで、ペアとして組んだときの相性を引く。
   タイプ診断（チーム内のペア相性・大会のペア対策）と、乱数表（チーム内の相性）が同じ表を使う。

   ・タイプは type_code（schema.md 版5.3 の12章「値の辞書」）で引く
   ・相性の値は英字：best（◎最適）/ good（○良い）/ weak（△噛み合いにくい）/ bad（×弱点が出る）
     画面の言葉は各アプリの翻訳辞書（キー sym.<値>）で出す。記号（◎○△×）は言語によらず同じ
   ・ペアの型・弱点・得点源は「キー」だけを返す。文言はタイプ診断の content/<言語>.js
     （pairTypes / weak / source）にある
   ・表を変えたら VERSION を上げ、docs/data-mapping.md の「相性の表」も直す
   ・相性は観察した傾向からの目安。決めつける書き方をしない

   使い方
     ブラウザ（classic script）：<script src="shared/compat.js"></script> → window.COMPAT
     Node：const COMPAT = require('./shared/compat.js')
     COMPAT.fit('high_power','poach_forward')     → 'best'
     COMPAT.symbol('lob_rally','poach_forward')   → '×'
     COMPAT.score('midlob','smash')               → 3
     COMPAT.pairStyle('cut','read_lure')          → 'read'
     COMPAT.weakness('midlob','net_hug')          → 'midlob_net_hug'
     COMPAT.source('high_power','poach_forward')  → 'poach_atk'
     COMPAT.rank([{id,back:'cut'}…],[{id,front:'smash'}…]) → 組めるペアを相性の高い順に
   ===================================================================== */
(function (root) {
  'use strict';
  const VERSION = 1;

  // タイプ（並びは画面の並び。後衛 A〜F・前衛 ①〜⑥）
  const BACK = ['fast_shoot', 'high_power', 'low_power', 'midlob', 'lob_rally', 'cut'];
  const FRONT = ['poach_forward', 'all_attack', 'smash', 'net_hug', 'defense_follow', 'read_lure'];

  // 相性の表（行＝後衛、列＝前衛）。画面の記号では
  //            ①  ②  ③  ④  ⑤  ⑥
  //   A 速攻    ◎  ◎  ○  △  △  ○
  //   B 高打点  ◎  ◎  ○  ○  △  ◎
  //   C 低打点  ○  ◎  ○  ○  △  ○
  //   D 中ロブ  △  ◎  ◎  △  ○  ○
  //   E ロブ    ×  ○  ○  ○  ◎  △
  //   F カット  ◎  ◎  ○  ○  △  ◎
  const GRID = {
    fast_shoot: { poach_forward: 'best', all_attack: 'best', smash: 'good', net_hug: 'weak', defense_follow: 'weak', read_lure: 'good' },
    high_power: { poach_forward: 'best', all_attack: 'best', smash: 'good', net_hug: 'good', defense_follow: 'weak', read_lure: 'best' },
    low_power:  { poach_forward: 'good', all_attack: 'best', smash: 'good', net_hug: 'good', defense_follow: 'weak', read_lure: 'good' },
    midlob:     { poach_forward: 'weak', all_attack: 'best', smash: 'best', net_hug: 'weak', defense_follow: 'good', read_lure: 'good' },
    lob_rally:  { poach_forward: 'bad',  all_attack: 'good', smash: 'good', net_hug: 'good', defense_follow: 'best', read_lure: 'weak' },
    cut:        { poach_forward: 'best', all_attack: 'best', smash: 'good', net_hug: 'good', defense_follow: 'weak', read_lure: 'best' }
  };

  const FITS = ['best', 'good', 'weak', 'bad'];
  const SYMBOL = { best: '◎', good: '○', weak: '△', bad: '×' };
  const SCORE = { best: 3, good: 2, weak: 1, bad: 0 };

  // 攻撃型の後衛（強打やカットで相手に浮き球・苦しい返球をさせる）
  const ATTACK_BACK = ['fast_shoot', 'high_power', 'low_power', 'cut'];

  // 手強いペアの型（後衛のタイプ × 前衛のタイプ）。文言は content の pairTypes.<id>
  const PAIR_STYLES = [
    { id: 'speed', back: ['fast_shoot', 'high_power'], front: ['poach_forward'] },
    { id: 'rally', back: ['low_power'], front: ['all_attack'] },
    { id: 'build', back: ['midlob'], front: ['all_attack', 'smash'] },
    { id: 'wall', back: ['lob_rally'], front: ['defense_follow'] },
    { id: 'shake', back: ['cut'], front: ['poach_forward', 'all_attack'] },
    { id: 'read', back: ['high_power', 'cut'], front: ['read_lure'] }
  ];

  const known = (b, f) => BACK.includes(b) && FRONT.includes(f);

  // 相性（'best' / 'good' / 'weak' / 'bad'）。分からないタイプは null
  function fit(back, front) { return known(back, front) ? GRID[back][front] : null; }
  function symbol(back, front) { const v = fit(back, front); return v ? SYMBOL[v] : ''; }
  function score(back, front) { const v = fit(back, front); return v ? SCORE[v] : null; }

  // ペアの型のキー（当てはまらなければ null）
  function pairStyle(back, front) {
    const p = PAIR_STYLES.find(x => x.back.includes(back) && x.front.includes(front));
    return p ? p.id : null;
  }

  // 弱点のキー（content の weak.<キー>。無ければ ''）
  function weakness(back, front) {
    if (front === 'poach_forward' && (back === 'midlob' || back === 'lob_rally')) return 'head_open';
    if (front === 'defense_follow' && ATTACK_BACK.includes(back)) return 'back_alone';
    if (back === 'fast_shoot' && front === 'net_hug') return 'fast_shoot_net_hug';
    if (back === 'midlob' && front === 'net_hug') return 'midlob_net_hug';
    if (back === 'lob_rally' && front === 'read_lure') return 'lob_rally_read_lure';
    return '';
  }

  // 得点源のキー（content の source.<キー>）
  function source(back, front) {
    const atk = ATTACK_BACK.includes(back);
    if (front === 'poach_forward' || front === 'all_attack') return atk ? 'poach_atk' : 'poach';
    if (front === 'smash') return 'smash';
    if (front === 'read_lure') return 'read';
    return atk ? 'back' : 'few';
  }

  // 組めるペアを相性の高い順に並べる（乱数表のチーム内の相性などで使う）
  //   backs：[{id, back:type_code}…]、fronts：[{id, front:type_code}…]
  //   同じ人（同じ id）どうしは組まない。タイプが分からない人は除く
  //   返り値：[{back:後衛の要素, front:前衛の要素, fit, score, style}…]（score の高い順。同じなら渡した順）
  function rank(backs, fronts) {
    const out = [];
    (backs || []).forEach(b => (fronts || []).forEach(f => {
      if (!b || !f || (b.id != null && b.id === f.id)) return;
      const v = fit(b.back, f.front);
      if (v) out.push({ back: b, front: f, fit: v, score: SCORE[v], style: pairStyle(b.back, f.front) });
    }));
    return out.map((x, i) => [x, i]).sort((a, z) => z[0].score - a[0].score || a[1] - z[1]).map(x => x[0]);
  }

  const COMPAT = Object.freeze({
    VERSION, BACK, FRONT, GRID, FITS, SYMBOL, SCORE, ATTACK_BACK, PAIR_STYLES,
    fit, symbol, score, pairStyle, weakness, source, rank
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = COMPAT;
  else root.COMPAT = COMPAT;
})(typeof window !== 'undefined' ? window : globalThis);
