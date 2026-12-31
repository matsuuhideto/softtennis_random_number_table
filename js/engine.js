/*
 * 乱数表の計算（組み合わせの作り方）
 * - 画面（DOM）には触らない。ブラウザでは window.RanshuEngine、node では module.exports。
 * - 版1（index.html の //ENGINE 部分）と同じ手順・同じ乱数の使い方。変えたのは値の名前だけ：
 *     ポジション B/F/A → back/front/all、役割 B/F → back/front、
 *     ペアの種類 N/DB/DF → normal/double_back/double_front、ID は数 → 文字（UUID）。
 *   同じ乱数なら版1と同じ組み合わせになることを tests/engine_equivalence.test.js で確かめている。
 * - 版1から2か所直した。①試合数の公平さ（v2.4.0）：休む人を選ぶ重さを「出場率」から「期待より何試合少ないか」に変えた。
 *   ②下の固定のしるしの不具合。テストは「この2か所を直した版1」と比べている。
 * - ②：対戦相手の重さを数えるとき、絶対ペアの「固定のしるし」（数の 1）を
 *   メンバー ID 1 として数えていた。UUID では起きないが、意図をはっきりさせるため先頭の2人だけを見るようにした。
 *   絶対ペアがないときは版1と完全に同じ。絶対ペアがあるときは「この1か所を直した版1」と完全に同じ。
 * - 何かを変えるときは、このテストが通ることを確かめること（結果を変えるなら、テストの期待も直す）。
 */
(function (root) {
  'use strict';

  const BACK = 'back', FRONT = 'front', ALL = 'all';
  const T_NORMAL = 'normal', T_DB = 'double_back', T_DF = 'double_front';
  // ダブル後衛・前衛の許容度（rules の値）ごとの重さ
  const RCOST = { ng: 1e6, avoid: 600, ok: 0 };
  // タイプ診断の相性（R-3・schema.md 8-4）の重さ：(3 − score) × AFF_STEP。score は shared/compat.js の 3（◎）〜0（×）。
  // いちばん重い×でも 300 で、できればペア（700）より弱く、休みの偏り（数千）よりずっと弱い。×でも組めなくはしない
  const AFF_STEP = 100;
  // 相性の重さ（後衛になる人, 前衛になる人）。相性が分からない（診断がない・6か月より前・ゲスト）なら 0（足さない）
  function affCost(affinity, back, front) {
    const sc = affinity(back, front);
    return typeof sc === 'number' && sc >= 0 && sc <= 3 ? (3 - sc) * AFF_STEP : 0;
  }

  const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /** これまでの回戦から、試合数・休み・ペア・対戦・後衛前衛の回数を数える */
  function stats(rounds) {
    const s = { played: {}, present: {}, streak: {}, partner: {}, opp: {}, back: {}, front: {}, db: {}, df: {}, last: {} };
    const inc = (o, k) => (o[k] = (o[k] || 0) + 1);
    for (const r of rounds) {
      const on = new Set(); s.last = {};
      for (const m of r.matches) {
        for (const t of [m.t1, m.t2]) {
          for (const p of t.p) { inc(s.played, p.id); on.add(p.id); inc(p.role === BACK ? s.back : s.front, p.id); }
          if (t.type === T_DB) t.p.forEach(p => inc(s.db, p.id));
          if (t.type === T_DF) t.p.forEach(p => inc(s.df, p.id));
          const [a, b] = t.p.map(p => p.id); inc(s.partner, key(a, b)); s.last[a] = b; s.last[b] = a;
        }
        for (const x of m.t1.p) for (const y of m.t2.p) inc(s.opp, key(x.id, y.id));
      }
      for (const id of r.present) { inc(s.present, id); s.streak[id] = on.has(id) ? 0 : (s.streak[id] || 0) + 1; }
    }
    return s;
  }

  /** 2人のポジション（登録）から、ペアの種類を決める */
  function pairType(pa, pb) {
    return pa === BACK && pb === BACK ? T_DB : pa === FRONT && pb === FRONT ? T_DF : T_NORMAL;
  }

  /** 組んだ2人の役割（後衛・前衛）から、ペアの種類を決める（手動で変えたあとに使う） */
  function teamTypeOf(t) {
    return t.p[0].role !== t.p[1].role ? T_NORMAL : t.p[0].role === BACK ? T_DB : T_DF;
  }

  /**
   * ペアの中で後衛・前衛を決める。「両方可」の人は、これまでの後衛・前衛の回数が少ない方へ。
   * affinity を渡したときだけ：どちらの向きでも組めて、向きによって相性の重さが違えば、軽いほう（その役割に合う診断で相性がよいほう）にする
   */
  function assignRoles(a, b, pos, S, affinity) {
    const pa = pos[a], pb = pos[b], type = pairType(pa, pb);
    if (type === T_DB) return { type, p: [{ id: a, role: BACK }, { id: b, role: BACK }] };
    if (type === T_DF) return { type, p: [{ id: a, role: FRONT }, { id: b, role: FRONT }] };
    const ok1 = pa !== FRONT && pb !== BACK, ok2 = pb !== FRONT && pa !== BACK;
    let backA;
    if (ok1 && ok2 && affinity) {
      const c1 = affCost(affinity, a, b), c2 = affCost(affinity, b, a);
      if (c1 !== c2) return c1 < c2 ? { type, p: [{ id: a, role: BACK }, { id: b, role: FRONT }] } : { type, p: [{ id: b, role: BACK }, { id: a, role: FRONT }] };
    }
    if (ok1 && ok2) { const d = id => (S.back[id] || 0) - (S.front[id] || 0); const s1 = d(a) - d(b); backA = s1 < 0 || (s1 === 0 && Math.random() < 0.5); }
    else backA = ok1;
    return backA ? { type, p: [{ id: a, role: BACK }, { id: b, role: FRONT }] } : { type, p: [{ id: b, role: BACK }, { id: a, role: FRONT }] };
  }

  /**
   * 1回戦分を作る。
   * st: { courts, rules:{double_back, double_front}, members:[{id,pos,active}], pair_rules:[{a,b,kind:'must'|'prefer'}] }
   * hist: これまでの回戦（この回戦より前）
   * opt.affinity: （任意）(後衛になる人の ID, 前衛になる人の ID) → 相性の score 3〜0（分からなければ null）。
   *   js/cloud.js の makeAffinity() で作る。「両方可」の人は、その向きの役割に合う診断で相性を見る。
   *   渡さなければ相性は使わない（そのときの結果は相性を入れる前とまったく同じ）
   * 返す値：{ present, matches:[{court,t1,t2}], rest, warn:[コード] }
   *   warn のコード：'too_few'（4人未満）、'ng_unavoidable:double_back' / 'ng_unavoidable:double_front'
   */
  function genRound(st, hist, opt) {
    const affinity = opt && typeof opt.affinity === 'function' ? opt.affinity : null;
    const S = stats(hist);
    const act = st.members.filter(m => m.active);
    const pos = Object.fromEntries(st.members.map(m => [m.id, m.pos]));
    const actSet = new Set(act.map(m => m.id));
    const inMust = new Set(), units = [];
    for (const p of st.pair_rules) if (p.kind === 'must' && actSet.has(p.a) && actSet.has(p.b) && !inMust.has(p.a) && !inMust.has(p.b)) { inMust.add(p.a); inMust.add(p.b); units.push([p.a, p.b]); }
    for (const m of act) if (!inMust.has(m.id)) units.push([m.id]);
    const pref = st.pair_rules.filter(p => p.kind === 'prefer' && actSet.has(p.a) && actSet.has(p.b));
    const prefKey = new Set([...pref.map(p => key(p.a, p.b)), ...units.filter(u => u.length === 2).map(u => key(u[0], u[1]))]);
    const courts = Math.min(st.courts, Math.floor(act.length / 4));
    const round = { present: act.map(m => m.id), matches: [], rest: [], warn: [] };
    if (courts < 1) { round.rest = round.present.slice(); round.warn.push('too_few'); return round; }
    const slots = courts * 4;
    const known = act.filter(m => S.present[m.id]);
    const avg = known.length ? known.reduce((a, m) => a + (S.played[m.id] || 0) / S.present[m.id], 0) / known.length : 0.5;
    const streak = id => S.streak[id] || 0;
    // 期待より何試合少ないか（いた回数 × みんなの平均の出場率 − 出た試合数）。途中参加の人はほんの少しだけ前に。
    // v2.4.0 で「出場率」から「何試合少ないか」に変えた：出場率だと回戦が増えるほど1試合の差が小さく見え、
    // 30回戦ほどで同じペアを避ける重さに負けて、試合数の差が2〜3に開いていたため（docs/data-mapping.md 8章）
    const behind = id => (S.present[id] ? avg * S.present[id] - (S.played[id] || 0) : 0.05);
    const restCost = id => 6000 * behind(id) + 3000 * streak(id);
    const rule = { [T_DB]: st.rules.double_back, [T_DF]: st.rules.double_front };
    const teamCost = (a, b) => {
      let c = 0; const t = pairType(pos[a], pos[b]);
      if (t !== T_NORMAL) { c += RCOST[rule[t]]; if (rule[t] === 'avoid') c += 80 * ((S[t === T_DB ? 'db' : 'df'][a] || 0) + (S[t === T_DB ? 'db' : 'df'][b] || 0)); }
      if (!prefKey.has(key(a, b))) { const pc = S.partner[key(a, b)] || 0; c += 90 * pc * pc + (S.last[a] === b ? 400 : 0); }
      if (affinity && t === T_NORMAL) {
        // 組める向き（a が後衛／b が後衛）のうち、相性の重さが軽いほう。assignRoles も同じ向きを選ぶ
        const pa = pos[a], pb = pos[b], o1 = pa !== FRONT && pb !== BACK, o2 = pb !== FRONT && pa !== BACK;
        c += Math.min(o1 ? affCost(affinity, a, b) : Infinity, o2 ? affCost(affinity, b, a) : Infinity);
      }
      return c;
    };
    const cost = teams => {
      let c = 0; const tm = {};
      teams.forEach((t, i) => { c += teamCost(t[0], t[1]); tm[t[0]] = i; tm[t[1]] = i; });
      // teams[i] は [選手, 選手, 固定のしるし]。しるしを選手として数えないよう、先頭の2人だけを見る（版1の不具合の修正）
      for (let i = 0; i < teams.length; i += 2) for (const x of teams[i].slice(0, 2)) for (const y of teams[i + 1].slice(0, 2)) c += 25 * (S.opp[key(x, y)] || 0);
      for (const p of pref) if (p.a in tm && p.b in tm && tm[p.a] !== tm[p.b]) c += 700;
      return c;
    };
    let best = null;
    for (let t = 0; t < 14; t++) {
      const noise = 0.02 + t * 0.05;
      const sc = units.map(u => ({ u, k: u.reduce((a, id) => a - behind(id) - 0.6 * streak(id), 0) / u.length + (Math.random() - 0.5) * noise }));
      sc.sort((a, b) => a.k - b.k);
      let sel = [], rest = [], rem = slots;
      for (const x of sc) { if (x.u.length <= rem) { sel.push(x.u); rem -= x.u.length; } else rest.push(x.u); }
      if (rem === 1) {
        const pi = rest.findIndex(u => u.length === 2); let si = -1;
        for (let i = sel.length - 1; i >= 0; i--) if (sel[i].length === 1) { si = i; break; }
        if (pi >= 0 && si >= 0) { const pu = rest.splice(pi, 1)[0]; rest.push(sel.splice(si, 1)[0]); sel.push(pu); rem = 0; }
      }
      if (rem !== 0) continue;
      const restIds = rest.flat();
      let c = restIds.reduce((a, id) => a + restCost(id), 0);
      const locked = sel.filter(u => u.length === 2), singles = sel.filter(u => u.length === 1).map(u => u[0]);
      let bt = null, bc = Infinity;
      for (let r = 0; r < 8; r++) {
        const sg = shuffle(singles.slice());
        const teams = locked.map(u => [u[0], u[1], 1]);
        for (let i = 0; i < sg.length; i += 2) teams.push([sg[i], sg[i + 1], 0]);
        shuffle(teams);
        let cur = cost(teams);
        for (let it = 0; it < 260; it++) {
          if (singles.length >= 2 && Math.random() < 0.65) {
            const i = rnd(teams.length), j = rnd(teams.length); if (i === j || teams[i][2] || teams[j][2]) continue;
            const si = rnd(2), sj = rnd(2); [teams[i][si], teams[j][sj]] = [teams[j][sj], teams[i][si]];
            const nc = cost(teams); if (nc <= cur) cur = nc; else [teams[i][si], teams[j][sj]] = [teams[j][sj], teams[i][si]];
          } else {
            const i = rnd(teams.length), j = rnd(teams.length); if ((i >> 1) === (j >> 1)) continue;
            [teams[i], teams[j]] = [teams[j], teams[i]];
            const nc = cost(teams); if (nc <= cur) cur = nc; else [teams[i], teams[j]] = [teams[j], teams[i]];
          }
        }
        if (cur < bc) { bc = cur; bt = teams.map(t => t.slice()); }
      }
      c += bc;
      if (!best || c < best.c) best = { c, teams: bt, rest: restIds };
    }
    const tm = best.teams.map(t => assignRoles(t[0], t[1], pos, S, affinity));
    for (let i = 0; i < tm.length; i += 2) round.matches.push({ court: i / 2 + 1, t1: tm[i], t2: tm[i + 1] });
    round.rest = best.rest;
    for (const t of tm) if (t.type !== T_NORMAL && rule[t.type] === 'ng') { round.warn.push('ng_unavoidable:' + t.type); break; }
    return round;
  }

  /** 組み合わせに影響する条件の「しるし」。回戦を作ったときと違えば「条件変更あり」 */
  function signature(st) {
    return JSON.stringify([
      st.courts, st.rules.double_back, st.rules.double_front,
      st.members.filter(m => m.active).map(m => m.id + ':' + m.pos).sort(),
      st.pair_rules.map(p => key(p.a, p.b) + ':' + p.kind).sort()
    ]);
  }

  const api = { BACK, FRONT, ALL, T_NORMAL, T_DB, T_DF, RCOST, AFF_STEP, key, stats, pairType, teamTypeOf, assignRoles, genRound, signature };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RanshuEngine = api;
})(typeof self !== 'undefined' ? self : this);
