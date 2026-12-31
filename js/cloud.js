/*
 * 乱数表のクラウドに送る形（schema.md 版5.6：ranshu_sessions・pairs）
 * - いまは作るだけで送らない（shared/store.js の SUPABASE = null）。
 * - ゲスト（player_id が空のメンバー）は送らない。名前はどこにも入れない。
 * - タイプ診断（R-3）：診断から6か月を過ぎたものは使わない。画面にタイプ名・相性の記号を出さない。相性の表は shared/compat.js を読むだけ。
 * - 名簿の選手（R-5）・1人チーム（R-6）の決まりもここ。
 */
(function (root) {
  'use strict';
  const Shared = root.SharedStore || (typeof require === 'function' ? require('../shared/store.js') : null);
  const Migrate = root.RanshuMigrate || (typeof require === 'function' ? require('./migrate.js') : null);
  const today = Shared.today;

  /** クラウドに送ってよいメンバー（名簿の選手だけ。ゲストは送らない） */
  function cloudMembers(st) { return st.members.filter(Shared.isLinked); }

  // ---- R-2：ranshu_sessions・R-1：pairs ----
  const SETTINGS_V = 1;   // ranshu_sessions.settings の中身の版

  /**
   * R-2：ranshu_sessions に送る1行。
   * - メンバーの ID は名簿の player_id に読みかえる。ゲストは null（人数だけ分かる）。名前はどこにも入れない
   * - 指定ペアは、2人とも名簿の選手のものだけ settings.pair_rules に入れる（R-1）
   * - 警告（warn）・条件のしるし（sig）は端末だけのもので、送らない
   */
  function toSessionRow(st, teamId) {
    const pidOf = {}; for (const m of st.members) pidOf[m.id] = m.player_id || null;
    const pid = id => pidOf[id] || null;
    const team = t => ({ type: t.type, p: t.p.map(x => ({ id: pid(x.id), role: x.role })) });
    const ses = st.session || {};
    return {
      id: ses.id,
      team_id: teamId || null,
      held_on: ses.held_on || today(),
      title: ses.title || '',
      courts: st.courts,
      settings: {
        rules: { double_back: st.rules.double_back, double_front: st.rules.double_front },
        pair_rules: st.pair_rules.map(p => ({ player_a: pid(p.a), player_b: pid(p.b), kind: p.kind })).filter(p => p.player_a && p.player_b)
      },
      settings_v: SETTINGS_V,
      doc: {
        rounds: st.rounds.map((r, i) => ({
          no: i + 1, done: !!r.done, manual: !!r.manual,
          present: r.present.map(pid), rest: r.rest.map(pid),
          matches: r.matches.map(m => ({ court: m.court, t1: team(m.t1), t2: team(m.t2) }))
        }))
      },
      sv: Migrate.SV
    };
  }

  /** R-1：正式なペア（pairs の行）から、絶対ペアの候補を作る。解消したペア・乱数表にいない選手は除く（読むだけ） */
  function pairRulesFromPairs(rows, st) {
    const byPid = {}; for (const m of st.members) if (m.player_id) byPid[m.player_id] = m.id;
    return (rows || []).filter(r => !r.ended_on && !r.deleted_at)
      .map(r => ({ a: byPid[r.player_a], b: byPid[r.player_b], kind: 'must' }))
      .filter(p => p.a && p.b && p.a !== p.b);
  }

  /** R-1：顧問が「正式なペアとして登録」を押したときに pairs に足す1行。どちらかがゲストなら null（登録できない） */
  function toPairRow(rule, st, teamId, on) {
    const m = id => st.members.find(x => x.id === id);
    const a = m(rule.a), b = m(rule.b);
    if (!a || !b || !a.player_id || !b.player_id) return null;
    return { team_id: teamId || null, player_a: a.player_id, player_b: b.player_id, started_on: on || today(), ended_on: null };
  }

  // ---- R-3：タイプ診断 ----
  const DIAG_MONTHS = 6;   // 診断から6か月を過ぎたものは使わない（版5.6 1-8章 R-3）
  /** 使ってよい最も古い診断日時（今日から6か月前の同じ日の0時・端末の時刻） */
  function diagCutoff(now) { const d = now ? new Date(now) : new Date(); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - DIAG_MONTHS); return d; }

  /**
   * type_diagnoses の行から、選手・位置ごとに使う1件を選ぶ。
   * 顧問の診断（context = team）を優先し、なければ本人の診断（self）。match・消したもの・6か月より前は使わない。
   * 返す値：{ <player_id>: { back: type_code, front: type_code } }
   */
  function pickDiagnoses(rows, now) {
    const cut = diagCutoff(now).getTime(), best = {};
    for (const r of rows || []) {
      if (!r || r.deleted_at || !r.player_id || !r.type_code) continue;
      if (r.position !== 'back' && r.position !== 'front') continue;
      if (r.context !== 'team' && r.context !== 'self') continue;
      const at = Date.parse(r.diagnosed_at); if (!(at >= cut)) continue;
      const k = r.player_id + '|' + r.position, rank = r.context === 'team' ? 1 : 0, cur = best[k];
      if (!cur || rank > cur.rank || (rank === cur.rank && at > cur.at)) best[k] = { rank, at, r };
    }
    const out = {};
    for (const k in best) { const r = best[k].r; (out[r.player_id] = out[r.player_id] || {})[r.position] = r.type_code; }
    return out;
  }

  // 相性の表 shared/compat.js（タイプ診断が持つ）の、乱数表が対応している版。版が変わったら data-mapping.md の対応も直す（schema.md 8-4）
  const COMPAT_VERSION = 1;

  /**
   * 組み合わせの計算に渡す「相性」の関数を作る：(後衛になる人の ID, 前衛になる人の ID) → score 3〜0、分からなければ null。
   * compat は shared/compat.js（window.COMPAT）。compat.score(後衛のタイプ, 前衛のタイプ) が 3（◎）〜0（×）を返す前提。
   * - 「両方可」の人も、後衛として見るときは後衛の診断、前衛として見るときは前衛の診断を使う（その回戦の役割に合う診断）
   * - 診断がない・6か月を過ぎた（pickDiagnoses で除いた）・ゲストの人は null（相性を足さない）
   * - タイプ名・相性の記号は、この関数の外に出さない（画面に出さない）
   */
  function makeAffinity(st, picked, compat) {
    if (!compat || typeof compat.score !== 'function' || !picked) return null;
    if (compat.VERSION !== COMPAT_VERSION && typeof console !== 'undefined') console.warn('[乱数表] shared/compat.js の版が ' + compat.VERSION + ' です（乱数表は版' + COMPAT_VERSION + 'に対応）。docs/data-mapping.md の対応を確かめてください');
    const diag = {}; for (const m of st.members) if (m.player_id && picked[m.player_id]) diag[m.id] = picked[m.player_id];
    return (back, front) => {
      const B = diag[back], F = diag[front];
      if (!B || !F || !B.back || !F.front) return null;
      let v; try { v = compat.score(B.back, F.front); } catch (e) { return null; }
      return Number.isInteger(v) && v >= 0 && v <= 3 ? v : null;
    };
  }

  // ---- R-5：名簿の選手を乱数表のメンバーにする ----
  /** players の行から、乱数表に入れる選手を作る。kind = own・status = active・消していない人だけ。ポジションは players.pos（空なら all）。名簿は書きかえない */
  function membersFromRoster(rows, st) {
    const have = new Set(st.members.map(m => m.player_id).filter(Boolean));
    return (rows || []).filter(r => r && r.id && r.kind === 'own' && (r.status || 'active') === 'active' && !r.deleted_at && !have.has(r.id))
      .map(r => ({ id: Shared.newId(), legacy_id: null, player_id: r.id, name: String(r.name || ''), pos: ['back', 'front', 'all'].indexOf(r.pos) >= 0 ? r.pos : 'all', active: true }));
  }

  // ---- R-6：1人チームはクラウドに残さない ----
  /** このチームで乱数表をクラウドに残してよいか。1人チーム（solo）は端末だけ（create_solo_team も呼ばない） */
  const canSync = team => !!team && team.kind !== 'solo';

  const api = { SETTINGS_V, COMPAT_VERSION, cloudMembers, toSessionRow, pairRulesFromPairs, toPairRow, DIAG_MONTHS, diagCutoff, pickDiagnoses, makeAffinity, membersFromRoster, canSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RanshuCloud = api;
})(typeof self !== 'undefined' ? self : this);
